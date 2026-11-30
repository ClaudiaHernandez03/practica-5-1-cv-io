/**
 * @file command-controller.js
 * @description Controlador de seguridad y máquina de estados finitos para la interacción visual-IoT.
 *
 * Estados FSM:
 * - `DESARMADO`: Cámara activa o inactiva pero sin permiso de transmisión; el operador no transmite.
 * - `LOCAL`: Modo de simulación local; visualiza gestos sin invocar endpoints remotos.
 * - `ARMADO`: Sistema listo y autorizado para despachar comandos a AWS ante transiciones estables.
 * - `ENVIANDO`: Solicitud HTTP REST en curso hacia la API; bloquea nuevos envíos para evitar ráfagas.
 * - `ERROR`: Fallo de conectividad (HTTP/WSS) o timeout; exige rearme manual.
 *
 * Reglas de Seguridad:
 * - Filtro temporal de 250 ms: Un gesto debe mantenerse idéntico y estable durante al menos 250 ms antes de disparar HTTP.
 * - Timeout de ambigüedad/pérdida de 200 ms: Si se pierden las manos o el gesto es ambiguo por más de 200 ms, se emite STOP inmediato.
 * - Bloqueo de duplicados: No se reenvía el mismo comando si ya está activo.
 * - Prioridad absoluta de STOP (Ambos puños o botón de emergencia).
 */

import { APP_CONFIG } from './config.js';

export const SYSTEM_STATES = Object.freeze({
  DESARMADO: 'DESARMADO',
  LOCAL: 'LOCAL',
  ARMADO: 'ARMADO',
  ENVIANDO: 'ENVIANDO',
  ERROR: 'ERROR'
});

export class CommandController {
  /**
   * @param {object} options
   * @param {(command: object, isEmergency: boolean) => Promise<boolean>} options.onDispatchCommand Callback de envío real
   * @param {(state: string, meta?: object) => void} [options.onStateChange]
   * @param {(telemetry: object) => void} [options.onTelemetry]
   * @param {(logMsg: string, tag?: string) => void} [options.onLog]
   */
  constructor({ onDispatchCommand, onStateChange = null, onTelemetry = null, onLog = null }) {
    if (typeof onDispatchCommand !== 'function') {
      throw new Error('CommandController requiere un callback onDispatchCommand válido.');
    }

    this.onDispatchCommand = onDispatchCommand;
    this.onStateChange = onStateChange;
    this.onTelemetry = onTelemetry;
    this.onLog = onLog;

    // Estado inicial seguro
    this.state = SYSTEM_STATES.DESARMADO;
    this.isLocalMode = true; // Inicia en simulación local por seguridad

    // Control de transiciones y filtrado temporal
    this.candidateCommand = null;
    this.candidateSince = 0;
    this.lastDispatchedCommand = null;
    this.lastHandsDetectedTime = performance.now();
    this.isSending = false;

    // Configuración ajustable
    this.confirmDurationMs = APP_CONFIG.GESTURE_CONFIRM_MS; // 250 ms
    this.ambiguityTimeoutMs = APP_CONFIG.GESTURE_AMBIGUITY_TIMEOUT_MS; // 200 ms
  }

  /**
   * Cambia el estado de la máquina FSM y notifica.
   */
  setState(newState, meta = {}) {
    if (this.state === newState) return;
    const oldState = this.state;
    this.state = newState;
    this.log(`Transición de estado: ${oldState} ➔ ${newState}`, 'info');
    if (typeof this.onStateChange === 'function') {
      this.onStateChange(this.state, meta);
    }
  }

  /**
   * Alterna entre modo Simulación Local y Modo Real.
   */
  setLocalMode(isLocal) {
    this.isLocalMode = isLocal;
    if (this.isLocalMode) {
      this.setState(SYSTEM_STATES.LOCAL);
      this.log('Modo Simulación Local activado (No se enviarán peticiones a AWS).', 'warn');
    } else {
      this.setState(SYSTEM_STATES.DESARMADO);
      this.log('Modo Red AWS seleccionado. Se requiere ARMAR para transmitir.', 'warn');
    }
  }

  /**
   * Arma el sistema para permitir envíos a la API de AWS.
   */
  armSystem() {
    if (this.isLocalMode) {
      this.log('No es posible armar en modo Local; desactiva el modo local primero.', 'warn');
      return false;
    }
    this.setState(SYSTEM_STATES.ARMADO);
    this.log('SISTEMA ARMADO: Los gestos estables se enviarán a AWS.', 'success');
    return true;
  }

  /**
   * Desarma el sistema de inmediato.
   */
  disarmSystem(reason = 'Desarme solicitado') {
    this.candidateCommand = null;
    this.candidateSince = 0;
    this.setState(this.isLocalMode ? SYSTEM_STATES.LOCAL : SYSTEM_STATES.DESARMADO, { reason });
    this.log(`Sistema desarmado: ${reason}`, 'warn');
  }

  /**
   * Procesa la evaluación candidateada en cada fotograma del ciclo de visión.
   * @param {object} evaluation Resultados del motor geométrico (gesture-engine.js)
   * @param {number} nowMs Timestamp monotónico performance.now()
   */
  async update(evaluation, nowMs = performance.now()) {
    // 1. Notificar telemetría a la interfaz
    if (typeof this.onTelemetry === 'function') {
      this.onTelemetry(evaluation);
    }

    const isCurrentlyStopped = !this.lastDispatchedCommand || this.lastDispatchedCommand.codigo === 0;

    // 2. Seguridad Prioritaria Incondicional: Ambos Puños Cerrados (solo dispara 1 vez por transición)
    if (evaluation.isEmergencyStop) {
      if (!isCurrentlyStopped && !this.isSending && this.state === SYSTEM_STATES.ARMADO) {
        this.log('¡STOP PRIORITARIO POR AMBOS PUÑOS DETECTADOS!', 'stop');
        await this.triggerEmergencyStop('AMBOS_PUÑOS');
      }
      return;
    }

    // 3. Monitoreo de pérdida de manos (Timeout 200 ms) — solo detiene si había un movimiento activo
    if (evaluation.hasHands) {
      this.lastHandsDetectedTime = nowMs;
    } else {
      const handsLostElapsed = nowMs - this.lastHandsDetectedTime;
      if (handsLostElapsed > this.ambiguityTimeoutMs && !isCurrentlyStopped && !this.isSending && this.state === SYSTEM_STATES.ARMADO) {
        this.log(`Pérdida de seguimiento por ${Math.round(handsLostElapsed)}ms ➔ Emitiendo Detener.`, 'warn');
        await this.triggerEmergencyStop('PERDIDA_DE_MANO');
        return;
      }
    }

    // Si estamos en simulación local, solo mostramos el gesto y no llamamos a la red
    if (this.state === SYSTEM_STATES.LOCAL) {
      return;
    }

    // Si está desarmado o con error, no procesar envíos automáticos
    if (this.state !== SYSTEM_STATES.ARMADO) {
      return;
    }

    // Si ya hay una petición HTTP en tránsito, evitar ráfagas
    if (this.isSending) {
      return;
    }

    // 4. Filtrado temporal de estabilidad (250 ms)
    const targetCommand = evaluation.activeCommand;
    const targetCode = targetCommand ? targetCommand.codigo : 0; // Neutro equivale a código 0 (Detener)
    const currentCandidateCode = this.candidateCommand ? this.candidateCommand.codigo : 0;

    if (targetCode !== currentCandidateCode) {
      // Cambio de gesto detectado: reiniciar temporizador de estabilidad
      this.candidateCommand = targetCommand;
      this.candidateSince = nowMs;
      return;
    }

    // Comprobar si el candidato se ha mantenido estable durante al menos confirmDurationMs
    const stableDuration = nowMs - this.candidateSince;
    if (stableDuration >= this.confirmDurationMs) {
      const lastCode = this.lastDispatchedCommand ? this.lastDispatchedCommand.codigo : 0;
      if (targetCode !== lastCode) {
        if (targetCommand === null) {
          // Si el operador abrió la mano a neutro y había un movimiento activo, emitir Detener una sola vez
          await this.dispatch(APP_CONFIG.CATALOG.STOP, false);
        } else {
          // Despachar el nuevo movimiento del catálogo
          await this.dispatch(targetCommand, false);
        }
      }
    }
  }

  /**
   * Ejecuta el despacho seguro hacia el cliente REST.
   */
  async dispatch(command, isEmergency = false) {
    if (this.isSending && !isEmergency) {
      return;
    }

    this.isSending = true;
    if (!isEmergency && this.state === SYSTEM_STATES.ARMADO) {
      this.setState(SYSTEM_STATES.ENVIANDO);
    }

    try {
      this.log(`Despachando comando: ${command?.nombre || 'Detener'} [Cod: ${command?.codigo ?? 0}]`, isEmergency ? 'stop' : 'info');
      const success = await this.onDispatchCommand(command, isEmergency);
      
      if (success) {
        this.lastDispatchedCommand = command;
      } else {
        this.log('Error HTTP al enviar orden. Listo para reintentar en el siguiente gesto.', 'error');
      }
    } catch (err) {
      this.log(`Excepción al despachar comando: ${err?.message || err}`, 'error');
    } finally {
      this.isSending = false;
      // Mantener siempre ARMADO si no está en modo local para poder hacer la siguiente función sin rearmar manualmente
      if (!this.isLocalMode && (this.state === SYSTEM_STATES.ENVIANDO || this.state === SYSTEM_STATES.ERROR)) {
        this.setState(SYSTEM_STATES.ARMADO);
      }
    }
  }

  /**
   * Dispara orden prioritaria de DETENER.
   */
  async triggerEmergencyStop(triggerSource = 'BOTON_EMERGENCIA') {
    this.candidateCommand = null;
    this.candidateSince = 0;
    this.log(`ALERTA: DETENER activado por ${triggerSource}.`, 'stop');
    await this.dispatch(APP_CONFIG.CATALOG.STOP, true);
  }

  /**
   * Registro en consola auxiliar.
   */
  log(message, tag = 'info') {
    if (typeof this.onLog === 'function') {
      this.onLog(message, tag);
    }
  }
}
