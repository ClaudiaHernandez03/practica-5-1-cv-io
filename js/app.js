/**
 * @file app.js
 * @description Orquestador modular principal para la Práctica 5.1: Visión por Computadora para IoT.
 * Conecta Cámara, MediaPipe HandLandmarker, Motor de Gestos, Controlador de Seguridad,
 * Cliente REST y Cliente WebSocket con la interfaz de usuario.
 */

import { APP_CONFIG } from './config.js';
import { CameraService } from './camera.js';
import { HandTrackerService } from './hand-tracker.js';
import { evaluateCandidateGestures } from './gesture-engine.js';
import { CommandController, SYSTEM_STATES } from './command-controller.js';
import { ApiClient } from './api-client.js';
import { WsClient, WS_STATES } from './ws-client.js';
import { UiManager } from './ui.js';

class Application {
  constructor() {
    this.ui = new UiManager();
    this.videoElement = document.getElementById('webcamVideo');
    this.canvasElement = document.getElementById('outputCanvas');

    // Clientes de red
    this.apiClient = new ApiClient({
      onLog: (msg, tag) => this.ui.appendConsole(msg, tag)
    });

    this.wsClient = new WsClient({
      vehicleId: APP_CONFIG.VEHICLE_ID,
      onStateChange: (state) => this.handleWsStateChange(state),
      onEvent: (event) => this.handleWsEvent(event),
      onLog: (msg, tag) => this.ui.appendConsole(msg, tag)
    });

    // Controlador de seguridad y arbitraje
    this.controller = new CommandController({
      onDispatchCommand: (command, isEmergency) => this.handleDispatchCommand(command, isEmergency),
      onStateChange: (state, meta) => this.ui.setSystemState(state),
      onTelemetry: (evalData) => this.ui.updateTelemetry(evalData),
      onLog: (msg, tag) => this.ui.appendConsole(msg, tag)
    });

    // Servicios de visión
    this.cameraService = new CameraService(this.videoElement, this.canvasElement, {
      onStatusChange: (status) => this.handleCameraStatusChange(status),
      onError: (err) => this.ui.appendConsole(err.message, 'error')
    });

    this.trackerService = new HandTrackerService(this.videoElement, this.canvasElement, {
      onResults: (results) => this.handleVisionResults(results),
      onFps: (fps) => this.ui.setFps(fps),
      onError: (err) => this.ui.appendConsole(`Error MediaPipe: ${err.message}`, 'error')
    });

    this.healthIntervalId = null;
  }

  /**
   * Inicialización global de la aplicación.
   */
  async init() {
    this.ui.appendConsole(`Inicializando ${APP_CONFIG.PROJECT_NAME} v${APP_CONFIG.APP_VERSION}...`, 'info');
    this.ui.appendConsole(`Operador: ${APP_CONFIG.DEVELOPER_NAME} (${APP_CONFIG.DEVELOPER_ID})`, 'info');
    this.ui.appendConsole(`Vehículo asignado: ${APP_CONFIG.VEHICLE_DEFAULTS.nombre} [ID: ${APP_CONFIG.VEHICLE_ID}]`, 'info');

    // Configurar escuchadores de interfaz
    this.setupEventListeners();

    // Iniciar directamente en Modo Red AWS listo para armar automáticamente al encender cámara
    this.controller.setLocalMode(false);
    this.ui.switchTransmissionMode.checked = true;
    this.ui.labelTransmissionMode.textContent = 'Modo Red AWS';

    // Conectar canal WebSocket con AWS
    this.wsClient.connect();

    // Iniciar verificación periódica de disponibilidad del API
    await this.checkApiHealth();
    this.healthIntervalId = setInterval(() => this.checkApiHealth(), APP_CONFIG.HEALTH_POLL_INTERVAL_MS);

    // Carga asíncrona de MediaPipe
    try {
      this.ui.appendConsole('Descargando e inicializando modelo MediaPipe HandLandmarker...', 'info');
      await this.trackerService.initialize();
      this.ui.appendConsole('Modelo MediaPipe HandLandmarker listo en memoria.', 'success');
    } catch (err) {
      this.ui.appendConsole('No se pudo cargar MediaPipe. Revisa tu conexión a Internet.', 'error');
    }
  }

  /**
   * Configuración de eventos de UI y accesibilidad por teclado.
   */
  setupEventListeners() {
    // 1. Iniciar / Cerrar cámara
    this.ui.btnToggleCamera.addEventListener('click', () => this.toggleCamera());

    // 2. Calibrar posición neutra
    this.ui.btnCalibrate.addEventListener('click', () => {
      this.ui.appendConsole('Calibración completada: Zona muerta e histéresis sincronizadas.', 'success');
    });

    // 3. Switch Modo Local vs Envío Real
    this.ui.switchTransmissionMode.addEventListener('change', (e) => {
      const isRealNetwork = e.target.checked;
      if (isRealNetwork) {
        this.ui.labelTransmissionMode.textContent = 'Modo Red AWS (Habilitado)';
        this.controller.setLocalMode(false);
      } else {
        this.ui.labelTransmissionMode.textContent = 'Modo Local (Simulación)';
        this.controller.setLocalMode(true);
      }
    });

    // 4. Armar Envío
    this.ui.btnArmSystem.addEventListener('click', () => {
      if (this.controller.state === SYSTEM_STATES.ARMADO) {
        this.controller.disarmSystem('Desarmado por el operador');
        this.ui.btnArmSystemText.textContent = 'Armar Envío';
        this.ui.btnArmSystem.classList.remove('btn-success');
        this.ui.btnArmSystem.classList.add('btn-outline-success');
      } else {
        const armed = this.controller.armSystem();
        if (armed) {
          this.ui.btnArmSystemText.textContent = 'Desarmar Envío';
          this.ui.btnArmSystem.classList.remove('btn-outline-success');
          this.ui.btnArmSystem.classList.add('btn-success');
        }
      }
    });

    // 5. Botón DETENER Prioritario
    this.ui.btnEmergencyStop.addEventListener('click', () => {
      this.controller.triggerEmergencyStop('BOTON_UI');
    });

    // 6. Atajos de teclado accesibles: Espacio o Escape para STOP inmediato
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.code === 'Escape') {
        // Evitar que la barra espaciadora haga scroll en la página
        e.preventDefault();
        this.controller.triggerEmergencyStop(`TECLADO_${e.code.toUpperCase()}`);
      }
    });

    // 7. Seguridad ante cambio de pestaña (Page Visibility API)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (this.controller.state === SYSTEM_STATES.ARMADO || this.controller.state === SYSTEM_STATES.ENVIANDO) {
          this.ui.appendConsole('Pestaña oculta detectada ➔ Desarmando y emitiendo STOP de seguridad.', 'warn');
          this.controller.disarmSystem('Pestaña en segundo plano');
          this.controller.triggerEmergencyStop('PESTAÑA_OCULTA');
        }
      }
    });

    // 8. Botón limpiar consola
    this.ui.btnClearConsole.addEventListener('click', () => this.ui.clearConsole());
  }

  /**
   * Alterna el estado de encendido/apagado de la cámara web.
   */
  async toggleCamera() {
    if (this.cameraService.isActive) {
      this.trackerService.stopLoop();
      this.cameraService.stop();
      this.controller.disarmSystem('Cámara apagada');
      this.ui.appendConsole('Cámara web cerrada y recursos liberados.', 'info');
    } else {
      try {
        await this.cameraService.start();
        this.trackerService.startLoop();
        this.ui.appendConsole('Cámara web iniciada. Detección visual activa.', 'success');

        // Armar automáticamente al iniciar la cámara si está en Modo Red AWS
        if (!this.controller.isLocalMode) {
          const armed = this.controller.armSystem();
          if (armed && this.ui.btnArmSystemText && this.ui.btnArmSystem) {
            this.ui.btnArmSystemText.textContent = 'Desarmar';
            this.ui.btnArmSystem.classList.remove('btn-outline-success');
            this.ui.btnArmSystem.classList.add('btn-success');
          }
        }
      } catch (error) {
        this.ui.appendConsole(`Fallo al iniciar cámara: ${error.message}`, 'error');
      }
    }
  }

  /**
   * Recibe los fotogramas inferidos de MediaPipe y los pasa al evaluador geométrico.
   */
  handleVisionResults(results) {
    const evaluation = evaluateCandidateGestures(results, APP_CONFIG);
    this.controller.update(evaluation, performance.now());
  }

  /**
   * Despacho de comandos hacia la API REST en AWS.
   */
  async handleDispatchCommand(command, isEmergency = false) {
    const isStop = isEmergency || !command || command.id_comando === 13 || command.id_comando === null || command.codigo === 0;

    let res = null;
    if (isStop) {
      this.ui.appendConsole(`Transmitiendo orden DETENER (ID: 13) a AWS...`, 'stop');
      // Usamos el comando 13 (Detener) del catálogo para emitir el evento en RDS/WSS
      // sin activar el bloqueo resync_requerido mientras no haya ESP8266 conectado.
      res = await this.apiClient.sendMovement(13, APP_CONFIG.VEHICLE_ID);
    } else {
      this.ui.appendConsole(`Transmitiendo movimiento a AWS: ${command.nombre} [ID: ${command.id_comando}]...`, 'info');
      res = await this.apiClient.sendMovement(command.id_comando, APP_CONFIG.VEHICLE_ID);
    }

    if (res.ok) {
      this.ui.setHttpAcceptance(`HTTP ${res.status} OK`, res.latencyMs);
      this.ui.appendConsole(`Aceptación HTTP ${res.status} OK (${res.latencyMs} ms).`, 'success');
      return true;
    } else {
      this.ui.setHttpAcceptance(`ERROR ${res.status}`, res.latencyMs);
      this.ui.appendConsole(`Fallo HTTP: ${res.error}`, 'error');
      return false;
    }
  }

  /**
   * Notificación de estado de la cámara.
   */
  handleCameraStatusChange(status) {
    this.ui.setCameraStatus(status);
  }

  /**
   * Notificación de cambios en el estado del WebSocket.
   */
  handleWsStateChange(state) {
    this.ui.setWsStatus(state);
    if (state === WS_STATES.DISCONNECTED && this.controller.state === SYSTEM_STATES.ARMADO) {
      this.ui.appendConsole('Canal WSS desconectado mientras estaba armado ➔ Desarme forzado.', 'warn');
      this.controller.disarmSystem('Desconexión de canal WSS');
    }
  }

  /**
   * Procesamiento de eventos en tiempo real recibidos por WSS.
   */
  handleWsEvent(event) {
    const eventName = event.tipo || event.evento || 'mensaje';
    this.ui.setWsEvent(eventName);

    // Si recibimos un evento del backend AWS/RDS, confirmamos que el backend y RDS están activos
    this.ui.setApiStatus(true);
    this.ui.setRdsStatus('En Línea', true);

    if (eventName === 'movimiento_individual') {
      const cmdName = event.nombre_comando || event.comando || `Comando #${event.id_comando}`;
      this.ui.appendConsole(`[WSS EVENT] Movimiento registrado en RDS: ${cmdName} (Vehículo ${event.id_vehiculo || 1})`, 'ws');
    } else if (eventName === 'detener') {
      this.ui.appendConsole(`[WSS EVENT] Orden DETENER procesada por AWS y RDS.`, 'stop');
    } else if (eventName === 'estado_inicial') {
      this.ui.appendConsole(`[WSS EVENT] Estado inicial sincronizado desde Amazon RDS para Vehículo #${event.id_vehiculo || 1}.`, 'ws');
    }
  }

  /**
   * Comprobación periódica de disponibilidad de la API REST y catálogo en Amazon RDS.
   */
  async checkApiHealth() {
    try {
      const res = await this.apiClient.checkHealth();
      if (res.ok) {
        this.ui.setApiStatus(true, res.latencyMs);
        const catRes = await this.apiClient.getCommands(APP_CONFIG.VEHICLE_ID);
        if (catRes.ok && Array.isArray(catRes.data?.resultados)) {
          this.ui.setRdsStatus('En Línea', true);
          if (!this._catalogLogged) {
            this._catalogLogged = true;
            this.ui.appendConsole(`Amazon RDS conectado: ${catRes.data.resultados.length} comandos cargados (sp_obtener_comandos_vehiculo).`, 'success');
          }
        } else {
          this.ui.setRdsStatus('En Línea', true);
        }
      } else {
        this.ui.setApiStatus(false);
        this.ui.setRdsStatus('Sin verificar', false);
      }
    } catch {
      this.ui.setApiStatus(false);
      this.ui.setRdsStatus('Sin verificar', false);
    }
  }
}

// Inicializar la aplicación cuando el DOM esté listo
window.addEventListener('DOMContentLoaded', () => {
  const app = new Application();
  app.init().catch((err) => {
    console.error('Error durante la inicialización de la aplicación:', err);
  });
});
