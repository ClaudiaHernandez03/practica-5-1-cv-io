/**
 * @file camera.js
 * @description Módulo de gestión del ciclo de vida de la cámara web mediante MediaStream API.
 * Controla permisos, sincronización de resolución intrínseca con Canvas y detención limpia de tracks.
 */

export class CameraService {
  /**
   * @param {HTMLVideoElement} videoElement Elemento de video HTML5
   * @param {HTMLCanvasElement} canvasElement Elemento Canvas para superposición de landmarks
   * @param {object} [options]
   * @param {(status: string, meta?: object) => void} [options.onStatusChange]
   * @param {(error: Error) => void} [options.onError]
   */
  constructor(videoElement, canvasElement, { onStatusChange = null, onError = null } = {}) {
    if (!videoElement || !canvasElement) {
      throw new Error('CameraService requiere elementos válidos de Video y Canvas.');
    }

    this.video = videoElement;
    this.canvas = canvasElement;
    this.onStatusChange = onStatusChange;
    this.onError = onError;

    this.stream = null;
    this.isActive = false;
    this.videoWidth = 640;
    this.videoHeight = 480;
    this.resizeObserver = null;

    // Inicializar observadores responsivos sin necesidad de recargar la página
    this.initResponsiveObservers();
  }

  /**
   * Configura observadores de redimensionamiento dinámico (ResizeObserver y orientationchange).
   * Permite que al girar el móvil o cambiar el tamaño de ventana, el canvas y video
   * se reajusten en caliente de inmediato sin refrescar la página.
   */
  initResponsiveObservers() {
    // 1. Escuchador de redimensionamiento de ventana y cambio de orientación
    const handleResize = () => {
      if (this.isActive) {
        this.syncCanvasDimensions();
      }
    };

    window.addEventListener('resize', handleResize, { passive: true });
    window.addEventListener('orientationchange', () => {
      // Breve espera de 100ms para permitir que el navegador actualice las dimensiones del viewport
      setTimeout(handleResize, 100);
    }, { passive: true });

    // 2. ResizeObserver sobre el contenedor del video
    if (window.ResizeObserver && this.video.parentElement) {
      this.resizeObserver = new ResizeObserver(() => {
        if (this.isActive) {
          this.syncCanvasDimensions();
        }
      });
      this.resizeObserver.observe(this.video.parentElement);
    }
  }

  /**
   * Solicita acceso a la cámara y enlaza el flujo de video al elemento HTML.
   * @returns {Promise<boolean>} Retorna true si la cámara inició correctamente
   */
  async start() {
    if (this.isActive) return true;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const err = new Error('Tu navegador o contexto de seguridad no soporta navigator.mediaDevices.getUserMedia (requiere HTTPS o localhost).');
      this.notifyError(err);
      throw err;
    }

    this.notifyStatus('SOLICITANDO_PERMISO');

    try {
      const constraints = {
        audio: false,
        video: {
          width: { ideal: 640, max: 1280 },
          height: { ideal: 480, max: 720 },
          facingMode: 'user',
          frameRate: { ideal: 30, max: 30 }
        }
      };

      this.stream = await navigator.mediaDevices.getUserMedia(constraints);
      this.video.srcObject = this.stream;

      // Esperar a que se carguen los metadatos de dimensiones del video
      await new Promise((resolve) => {
        this.video.onloadedmetadata = () => {
          this.videoWidth = this.video.videoWidth || 640;
          this.videoHeight = this.video.videoHeight || 480;
          this.syncCanvasDimensions();
          resolve(true);
        };
      });

      await this.video.play();
      this.isActive = true;
      this.notifyStatus('ACTIVA', { width: this.videoWidth, height: this.videoHeight });
      return true;

    } catch (error) {
      this.stop();
      let errorMsg = 'Error al acceder a la cámara.';
      if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
        errorMsg = 'Permiso de cámara denegado por el usuario o navegador.';
      } else if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
        errorMsg = 'No se encontró ningún dispositivo de cámara web conectado.';
      } else if (error.name === 'NotReadableError' || error.name === 'TrackStartError') {
        errorMsg = 'La cámara está siendo utilizada por otra aplicación.';
      }
      const wrappedError = new Error(errorMsg);
      this.notifyError(wrappedError);
      throw wrappedError;
    }
  }

  /**
   * Sincroniza el ancho y alto interno del Canvas con las dimensiones del video
   * y ajusta la variable CSS --video-aspect dinámicamente sin recargar la página.
   */
  syncCanvasDimensions() {
    if (this.canvas && this.videoWidth && this.videoHeight) {
      this.canvas.width = this.videoWidth;
      this.canvas.height = this.videoHeight;

      // Actualizar relación de aspecto exacta en el contenedor CSS
      const container = this.video.parentElement;
      if (container) {
        container.style.setProperty('--video-aspect', `${this.videoWidth} / ${this.videoHeight}`);
      }
    }
  }

  /**
   * Detiene el flujo de video y libera los dispositivos de hardware.
   */
  stop() {
    if (this.resizeObserver) {
      try {
        this.resizeObserver.disconnect();
      } catch {
        // Ignorar
      }
      this.resizeObserver = null;
    }

    if (this.stream) {
      try {
        this.stream.getTracks().forEach((track) => {
          track.stop();
        });
      } catch (e) {
        console.warn('Error al detener tracks de cámara:', e);
      }
      this.stream = null;
    }

    if (this.video) {
      this.video.pause();
      this.video.srcObject = null;
    }

    this.isActive = false;
    this.notifyStatus('INACTIVA');
  }

  /**
   * Notifica cambios de estado a la UI.
   */
  notifyStatus(status, meta = {}) {
    if (typeof this.onStatusChange === 'function') {
      this.onStatusChange(status, meta);
    }
  }

  /**
   * Notifica errores de cámara a la UI.
   */
  notifyError(error) {
    if (typeof this.onError === 'function') {
      this.onError(error);
    }
  }
}
