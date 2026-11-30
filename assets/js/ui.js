/**
 * @file ui.js
 * @description Gestión de la interfaz de usuario (DOM), renderizado reactivo y consola de auditoría.
 * Aplica textContent estrictamente para evitar inyecciones XSS con datos remotos (Requisito 10.4).
 */

export class UiManager {
  constructor() {
    // Indicadores superiores
    this.dotCamera = document.getElementById('dotCamera');
    this.textCamera = document.getElementById('textCamera');
    this.dotWs = document.getElementById('dotWs');
    this.textWs = document.getElementById('textWs');
    this.dotApi = document.getElementById('dotApi');
    this.textApi = document.getElementById('textApi');
    this.dotRds = document.getElementById('dotRds');
    this.textRds = document.getElementById('textRds');

    // Visor y overlay
    this.videoContainer = document.getElementById('videoContainer');
    this.cameraPlaceholder = document.getElementById('cameraPlaceholder');
    this.badgeFpvStatus = document.getElementById('badgeFpvStatus');
    this.badgeFps = document.getElementById('badgeFps');
    this.badgeHandsCount = document.getElementById('badgeHandsCount');

    // Botones y controles
    this.btnToggleCamera = document.getElementById('btnToggleCamera');
    this.btnToggleCameraText = document.getElementById('btnToggleCameraText');
    this.btnCalibrate = document.getElementById('btnCalibrate');
    this.switchTransmissionMode = document.getElementById('switchTransmissionMode');
    this.labelTransmissionMode = document.getElementById('labelTransmissionMode');
    this.btnArmSystem = document.getElementById('btnArmSystem');
    this.btnArmSystemText = document.getElementById('btnArmSystemText');
    this.btnEmergencyStop = document.getElementById('btnEmergencyStop');
    this.btnClearConsole = document.getElementById('btnClearConsole');

    // Telemetría central
    this.badgeSystemState = document.getElementById('badgeSystemState');
    this.valGestureDetected = document.getElementById('valGestureDetected');
    this.barGestureConfidence = document.getElementById('barGestureConfidence');
    this.valCommandRequested = document.getElementById('valCommandRequested');
    this.valCommandCode = document.getElementById('valCommandCode');
    this.valHttpAcceptance = document.getElementById('valHttpAcceptance');
    this.valHttpLatency = document.getElementById('valHttpLatency');
    this.valWsLastEvent = document.getElementById('valWsLastEvent');
    this.valWsTimestamp = document.getElementById('valWsTimestamp');

    // Desglose manos
    this.handLeftStatus = document.getElementById('handLeftStatus');
    this.valLeftPitch = document.getElementById('valLeftPitch');
    this.valLeftRoll = document.getElementById('valLeftRoll');
    this.valLeftGesture = document.getElementById('valLeftGesture');

    this.handRightStatus = document.getElementById('handRightStatus');
    this.valRightPinch = document.getElementById('valRightPinch');
    this.valRightIndex = document.getElementById('valRightIndex');
    this.valRightGesture = document.getElementById('valRightGesture');

    // Consola
    this.consoleOutput = document.getElementById('consoleOutput');
  }

  /**
   * Actualiza indicador visual de Cámara en la cápsula.
   */
  setCameraStatus(status) {
    if (!this.textCamera) return;
    const item = this.textCamera.closest('.status-capsule-item');

    if (status === 'ACTIVA') {
      if (item) item.className = 'status-capsule-item conn-ok';
      this.textCamera.className = 'conn-badge badge-ok';
      this.textCamera.textContent = 'Activa';
      if (this.cameraPlaceholder) this.cameraPlaceholder.style.display = 'none';
      if (this.btnToggleCameraText) this.btnToggleCameraText.textContent = 'Cerrar Cámara';
      if (this.btnToggleCamera) {
        this.btnToggleCamera.classList.remove('btn-cat-purple');
        this.btnToggleCamera.classList.add('btn-outline-danger');
      }
      if (this.btnCalibrate) this.btnCalibrate.disabled = false;
      if (this.btnArmSystem) this.btnArmSystem.disabled = false;
    } else if (status === 'SOLICITANDO_PERMISO') {
      if (item) item.className = 'status-capsule-item conn-warn';
      this.textCamera.className = 'conn-badge badge-warn';
      this.textCamera.textContent = 'Solicitando';
    } else {
      if (item) item.className = 'status-capsule-item conn-neutral';
      this.textCamera.className = 'conn-badge badge-neutral';
      this.textCamera.textContent = 'Inactiva';
      if (this.cameraPlaceholder) this.cameraPlaceholder.style.display = 'flex';
      if (this.btnToggleCameraText) this.btnToggleCameraText.textContent = 'Iniciar Cámara';
      if (this.btnToggleCamera) {
        this.btnToggleCamera.classList.remove('btn-outline-danger');
        this.btnToggleCamera.classList.add('btn-cat-purple');
      }
      if (this.btnCalibrate) this.btnCalibrate.disabled = true;
      if (this.btnArmSystem) this.btnArmSystem.disabled = true;
    }
  }

  /**
   * Actualiza indicador visual de WebSocket en la cápsula.
   */
  setWsStatus(status) {
    if (!this.textWs) return;
    const item = this.textWs.closest('.status-capsule-item');

    if (status === 'ONLINE') {
      if (item) item.className = 'status-capsule-item conn-ok';
      this.textWs.className = 'conn-badge badge-ok';
      this.textWs.textContent = 'En Línea';
    } else if (status === 'CONNECTING') {
      if (item) item.className = 'status-capsule-item conn-warn';
      this.textWs.className = 'conn-badge badge-warn';
      this.textWs.textContent = 'Conectando';
    } else {
      if (item) item.className = 'status-capsule-item conn-err';
      this.textWs.className = 'conn-badge badge-err';
      this.textWs.textContent = 'Desconectado';
    }
  }

  /**
   * Actualiza indicador visual de API REST en la cápsula.
   */
  setApiStatus(isOnline, latencyMs = null) {
    if (!this.textApi) return;
    const item = this.textApi.closest('.status-capsule-item');

    if (isOnline) {
      if (item) item.className = 'status-capsule-item conn-ok';
      this.textApi.className = 'conn-badge badge-ok';
      this.textApi.textContent = latencyMs ? `OK (${latencyMs}ms)` : 'En Línea';
    } else {
      if (item) item.className = 'status-capsule-item conn-err';
      this.textApi.className = 'conn-badge badge-err';
      this.textApi.textContent = 'Error / Offline';
    }
  }

  /**
   * Actualiza indicador de Amazon RDS en la cápsula.
   */
  setRdsStatus(statusText = 'Sin verificar', isVerified = false) {
    if (!this.textRds) return;
    const item = this.textRds.closest('.status-capsule-item');

    if (isVerified) {
      if (item) item.className = 'status-capsule-item conn-ok';
      this.textRds.className = 'conn-badge badge-ok';
      this.textRds.textContent = 'En Línea';
    } else {
      if (item) item.className = 'status-capsule-item conn-neutral';
      this.textRds.className = 'conn-badge badge-neutral';
      this.textRds.textContent = statusText;
    }
  }

  /**
   * Actualiza el estado principal de la máquina FSM.
   */
  setSystemState(state) {
    if (this.badgeSystemState) {
      this.badgeSystemState.textContent = state;
      this.badgeSystemState.className = 'badge border';

      switch (state) {
        case 'ARMADO':
          this.badgeSystemState.classList.add('bg-success', 'border-success');
          if (this.badgeFpvStatus) {
            this.badgeFpvStatus.textContent = 'ARMADO (EN VIVO)';
            this.badgeFpvStatus.className = 'badge bg-success';
          }
          break;
        case 'ENVIANDO':
          this.badgeSystemState.classList.add('bg-primary', 'border-primary');
          if (this.badgeFpvStatus) {
            this.badgeFpvStatus.textContent = 'ENVIANDO A AWS';
            this.badgeFpvStatus.className = 'badge bg-primary';
          }
          break;
        case 'LOCAL':
          this.badgeSystemState.classList.add('bg-info', 'text-dark', 'border-info');
          if (this.badgeFpvStatus) {
            this.badgeFpvStatus.textContent = 'SIMULACIÓN LOCAL';
            this.badgeFpvStatus.className = 'badge bg-info text-dark';
          }
          break;
        case 'ERROR':
          this.badgeSystemState.classList.add('bg-danger', 'border-danger');
          if (this.badgeFpvStatus) {
            this.badgeFpvStatus.textContent = 'ERROR DE RED';
            this.badgeFpvStatus.className = 'badge bg-danger';
          }
          break;
        case 'DESARMADO':
        default:
          this.badgeSystemState.classList.add('bg-dark', 'border-secondary', 'text-white-50');
          if (this.badgeFpvStatus) {
            this.badgeFpvStatus.textContent = 'DESARMADO';
            this.badgeFpvStatus.className = 'badge bg-secondary';
          }
          break;
      }
    }
  }

  /**
   * Actualiza el cuadro de telemetría con la evaluación actual.
   */
  updateTelemetry(evalData) {
    if (!evalData) return;

    if (this.badgeHandsCount) {
      this.badgeHandsCount.textContent = `${evalData.handsCount} Mano${evalData.handsCount !== 1 ? 's' : ''}`;
    }

    if (this.valGestureDetected) {
      this.valGestureDetected.textContent = evalData.gestureName || 'NINGUNO';
    }

    if (this.barGestureConfidence) {
      const pct = Math.round((evalData.confidence || 0) * 100);
      this.barGestureConfidence.style.width = `${pct}%`;
    }

    if (this.valCommandRequested && this.valCommandCode) {
      if (evalData.activeCommand) {
        this.valCommandRequested.textContent = evalData.activeCommand.nombre;
        this.valCommandCode.textContent = `Código: ${evalData.activeCommand.codigo}`;
      } else {
        this.valCommandRequested.textContent = evalData.hasHands ? 'NEUTRO (PARADA)' : 'NINGUNO';
        this.valCommandCode.textContent = 'Código: --';
      }
    }

    // Telemetría Mano Izquierda
    if (this.handLeftStatus && this.valLeftPitch && this.valLeftRoll && this.valLeftGesture) {
      if (evalData.leftHand) {
        this.handLeftStatus.textContent = 'Rastreada';
        this.handLeftStatus.className = 'text-info';
        this.valLeftPitch.textContent = `${evalData.leftHand.fingersCount} dedos`;
        this.valLeftRoll.textContent = evalData.leftHand.gesture;
        this.valLeftGesture.textContent = evalData.leftHand.fingersDesc;
      } else {
        this.handLeftStatus.textContent = 'No detectada';
        this.handLeftStatus.className = 'text-muted';
        this.valLeftPitch.textContent = '0 dedos';
        this.valLeftRoll.textContent = '--';
        this.valLeftGesture.textContent = 'Ninguno';
      }
    }

    // Telemetría Mano Derecha
    if (this.handRightStatus && this.valRightPinch && this.valRightIndex && this.valRightGesture) {
      if (evalData.rightHand) {
        this.handRightStatus.textContent = 'Rastreada';
        this.handRightStatus.className = 'text-purple';
        this.valRightPinch.textContent = `${evalData.rightHand.fingersCount} dedos`;
        this.valRightIndex.textContent = evalData.rightHand.gesture;
        this.valRightGesture.textContent = evalData.rightHand.fingersDesc;
      } else {
        this.handRightStatus.textContent = 'No detectada';
        this.handRightStatus.className = 'text-muted';
        this.valRightPinch.textContent = '0 dedos';
        this.valRightIndex.textContent = '--';
        this.valRightGesture.textContent = 'Ninguno';
      }
    }
  }

  /**
   * Actualiza telemetría de respuesta HTTP REST.
   */
  setHttpAcceptance(statusText, latencyMs = null) {
    if (this.valHttpAcceptance) {
      this.valHttpAcceptance.textContent = statusText;
    }
    if (this.valHttpLatency && latencyMs !== null) {
      this.valHttpLatency.textContent = `Latencia: ${latencyMs} ms`;
    }
  }

  /**
   * Actualiza telemetría del último evento WebSocket recibido.
   */
  setWsEvent(eventName, timeString = null) {
    if (this.valWsLastEvent) {
      this.valWsLastEvent.textContent = eventName;
    }
    if (this.valWsTimestamp) {
      const now = timeString || new Date().toLocaleTimeString();
      this.valWsTimestamp.textContent = `Hora: ${now}`;
    }
  }

  /**
   * Actualiza el medidor de FPS en el visor.
   */
  setFps(fps) {
    if (this.badgeFps) {
      this.badgeFps.textContent = `${fps} FPS`;
    }
  }

  /**
   * Agrega una entrada formateada a la consola de auditoría con marca de tiempo.
   * Emplea createElement y textContent exclusivamente (Protección XSS).
   */
  appendConsole(message, tag = 'info') {
    if (!this.consoleOutput) return;

    const row = document.createElement('div');
    row.className = 'console-entry';

    const now = new Date();
    const timeStr = `[${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}]`;

    const timeSpan = document.createElement('span');
    timeSpan.className = 'console-time';
    timeSpan.textContent = timeStr;

    const tagSpan = document.createElement('span');
    tagSpan.className = `console-tag ${tag}`;
    tagSpan.textContent = `[${tag.toUpperCase()}]`;

    const msgSpan = document.createElement('span');
    msgSpan.textContent = ` ${message}`;

    row.appendChild(timeSpan);
    row.appendChild(tagSpan);
    row.appendChild(msgSpan);

    this.consoleOutput.appendChild(row);

    // Limitar historial a 80 líneas para optimizar memoria
    while (this.consoleOutput.children.length > 80) {
      this.consoleOutput.removeChild(this.consoleOutput.firstChild);
    }

    // Auto-scroll hacia el último mensaje
    this.consoleOutput.scrollTop = this.consoleOutput.scrollHeight;
  }

  /**
   * Limpia el contenido de la consola.
   */
  clearConsole() {
    if (this.consoleOutput) {
      this.consoleOutput.innerHTML = '';
      this.appendConsole('Consola de eventos limpiada por el operador.', 'info');
    }
  }
}
