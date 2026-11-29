/**
 * @file hand-tracker.js
 * @description Integración con MediaPipe Tasks Vision HandLandmarker en modo VIDEO.
 * Ejecuta inferencias asíncronas con tiempo monotónico (`detectForVideo`),
 * evita reprocesamiento de fotogramas idénticos y dibuja los 21 puntos anatómicos y conexiones.
 */

import { APP_CONFIG } from './config.js';

// Conexiones anatómicas oficiales de los 21 landmarks de MediaPipe Hands
export const HAND_CONNECTIONS = Object.freeze([
  // Palma y muñeca
  [0, 1], [0, 5], [5, 9], [9, 13], [13, 17], [0, 17],
  // Pulgar
  [1, 2], [2, 3], [3, 4],
  // Índice
  [5, 6], [6, 7], [7, 8],
  // Medio
  [9, 10], [10, 11], [11, 12],
  // Anular
  [13, 14], [14, 15], [15, 16],
  // Meñique
  [17, 18], [18, 19], [19, 20]
]);

export class HandTrackerService {
  /**
   * @param {HTMLVideoElement} videoElement
   * @param {HTMLCanvasElement} canvasElement
   * @param {object} [options]
   * @param {(results: object) => void} [options.onResults]
   * @param {(fps: number) => void} [options.onFps]
   * @param {(error: Error) => void} [options.onError]
   */
  constructor(videoElement, canvasElement, { onResults = null, onFps = null, onError = null } = {}) {
    this.video = videoElement;
    this.canvas = canvasElement;
    this.ctx = canvasElement.getContext('2d');
    this.onResults = onResults;
    this.onFps = onFps;
    this.onError = onError;

    this.landmarker = null;
    this.isRunning = false;
    this.animationFrameId = null;
    this.lastVideoTime = -1;
    this.lastFpsUpdateTime = performance.now();
    this.frameCount = 0;
    this.currentFps = 0;
  }

  /**
   * Carga asíncrona de FilesetResolver y HandLandmarker desde CDN oficial.
   */
  async initialize() {
    if (this.landmarker) return;

    try {
      // Importación dinámica del módulo de visión de MediaPipe
      const vision = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs');
      const filesetResolver = await vision.FilesetResolver.forVisionTasks(
        APP_CONFIG.MEDIAPIPE.WASM_PATH
      );

      this.landmarker = await vision.HandLandmarker.createFromOptions(filesetResolver, {
        baseOptions: {
          modelAssetPath: APP_CONFIG.MEDIAPIPE.MODEL_ASSET_PATH,
          delegate: 'GPU'
        },
        runningMode: 'VIDEO',
        numHands: APP_CONFIG.MEDIAPIPE.NUM_HANDS,
        minHandDetectionConfidence: APP_CONFIG.MEDIAPIPE.MIN_HAND_DETECTION_CONFIDENCE,
        minHandPresenceConfidence: APP_CONFIG.MEDIAPIPE.MIN_HAND_PRESENCE_CONFIDENCE,
        minTrackingConfidence: APP_CONFIG.MEDIAPIPE.MIN_TRACKING_CONFIDENCE
      });

      return true;
    } catch (err) {
      console.error('Error inicializando MediaPipe HandLandmarker:', err);
      if (typeof this.onError === 'function') {
        this.onError(err);
      }
      throw err;
    }
  }

  /**
   * Inicia el bucle continuo de detección por fotograma.
   */
  startLoop() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.lastVideoTime = -1;
    this.frameCount = 0;
    this.lastFpsUpdateTime = performance.now();

    const loop = (timestamp) => {
      if (!this.isRunning) return;

      this.processVideoFrame(timestamp);
      this.animationFrameId = requestAnimationFrame(loop);
    };

    this.animationFrameId = requestAnimationFrame(loop);
  }

  /**
   * Detiene el bucle de detección y limpia el canvas.
   */
  stopLoop() {
    this.isRunning = false;
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
    this.clearCanvas();
  }

  /**
   * Procesa un fotograma si ha avanzado el tiempo del video.
   */
  processVideoFrame(nowMs) {
    if (!this.landmarker || !this.video || this.video.paused || this.video.ended) {
      return;
    }

    // Evitar procesar el mismo fotograma dos veces
    if (this.video.currentTime === this.lastVideoTime) {
      return;
    }
    this.lastVideoTime = this.video.currentTime;

    // Medición de FPS
    this.frameCount += 1;
    const elapsed = nowMs - this.lastFpsUpdateTime;
    if (elapsed >= 1000) {
      this.currentFps = Math.round((this.frameCount * 1000) / elapsed);
      this.frameCount = 0;
      this.lastFpsUpdateTime = nowMs;
      if (typeof this.onFps === 'function') {
        this.onFps(this.currentFps);
      }
    }

    try {
      // Inferencia con tiempo monotónico en milisegundos
      const results = this.landmarker.detectForVideo(this.video, nowMs);
      
      // Renderizar los 21 puntos y conexiones en Canvas
      this.renderLandmarks(results);

      // Notificar resultados a los consumidores (motor de gestos)
      if (typeof this.onResults === 'function') {
        this.onResults(results);
      }
    } catch (error) {
      console.warn('Error en inferencia HandLandmarker detectForVideo:', error);
    }
  }

  /**
   * Dibuja los landmarks en el Canvas aplicando espejo para alinear con el video CSS.
   * Diseño visual minimalista, elegante, estético y futurista.
   * @param {object} results Resultados devueltos por HandLandmarker
   */
  renderLandmarks(results) {
    if (!this.ctx || !this.canvas) return;
    const width = this.canvas.width;
    const height = this.canvas.height;

    this.ctx.clearRect(0, 0, width, height);

    if (!results || !results.landmarks || results.landmarks.length === 0) {
      return;
    }

    this.ctx.save();

    for (let h = 0; h < results.landmarks.length; h++) {
      const landmarks = results.landmarks[h];
      const handednessInfo = results.handednesses?.[h]?.[0];
      const rawHandName = handednessInfo?.categoryName || 'Unknown';
      const isLeft = rawHandName === 'Left';

      // Paleta estética futurista y limpia
      const boneColor = isLeft ? 'rgba(56, 189, 248, 0.65)' : 'rgba(192, 132, 252, 0.65)';
      const glowColor = isLeft ? '#38bdf8' : '#c084fc';
      const badgeBg = isLeft ? 'rgba(12, 74, 110, 0.75)' : 'rgba(88, 28, 135, 0.75)';

      // 1. Conexiones anatómicas: Líneas finas, estéticas y fluidas
      this.ctx.strokeStyle = boneColor;
      this.ctx.lineWidth = 1.8;
      this.ctx.lineCap = 'round';
      this.ctx.lineJoin = 'round';

      for (const [startIndex, endIndex] of HAND_CONNECTIONS) {
        const start = landmarks[startIndex];
        const end = landmarks[endIndex];

        const x1 = width * (1 - start.x);
        const y1 = height * start.y;
        const x2 = width * (1 - end.x);
        const y2 = height * end.y;

        this.ctx.beginPath();
        this.ctx.moveTo(x1, y1);
        this.ctx.lineTo(x2, y2);
        this.ctx.stroke();
      }

      // 2. Articulaciones y puntas anatómicas (pequeñas, delicadas y limpias)
      for (let i = 0; i < landmarks.length; i++) {
        const lm = landmarks[i];
        const x = width * (1 - lm.x);
        const y = height * lm.y;

        const isTip = [4, 8, 12, 16, 20].includes(i);
        const isWrist = i === 0;

        if (isTip) {
          // Puntas de los dedos: Punto blanco con aro delicado alrededor
          this.ctx.beginPath();
          this.ctx.arc(x, y, 4.5, 0, 2 * Math.PI);
          this.ctx.strokeStyle = glowColor;
          this.ctx.lineWidth = 1.5;
          this.ctx.stroke();

          this.ctx.beginPath();
          this.ctx.arc(x, y, 2.5, 0, 2 * Math.PI);
          this.ctx.fillStyle = '#ffffff';
          this.ctx.fill();
        } else if (isWrist) {
          // Muñeca: Círculo sutil
          this.ctx.beginPath();
          this.ctx.arc(x, y, 4, 0, 2 * Math.PI);
          this.ctx.fillStyle = glowColor;
          this.ctx.fill();
          this.ctx.strokeStyle = '#ffffff';
          this.ctx.lineWidth = 1.2;
          this.ctx.stroke();
        } else {
          // Nudillos y falanges: Puntos micro-precisos
          this.ctx.beginPath();
          this.ctx.arc(x, y, 2.2, 0, 2 * Math.PI);
          this.ctx.fillStyle = '#ffffff';
          this.ctx.fill();
          this.ctx.strokeStyle = boneColor;
          this.ctx.lineWidth = 1.0;
          this.ctx.stroke();
        }
      }

      // 3. Etiqueta flotante estética (cápsula moderna redondeada tipo chip)
      const wrist = landmarks[0];
      const wx = width * (1 - wrist.x);
      const wy = Math.max(22, height * wrist.y + 22);

      const labelText = isLeft ? 'MANO IZQUIERDA' : 'MANO DERECHA';
      this.ctx.font = '600 11px system-ui, sans-serif';
      const textWidth = this.ctx.measureText(labelText).width;
      const pillWidth = textWidth + 18;
      const pillHeight = 20;

      // Fondo cápsula semitransparente con esquinas redondeadas
      this.ctx.fillStyle = badgeBg;
      this.ctx.strokeStyle = glowColor;
      this.ctx.lineWidth = 1;
      this.ctx.beginPath();
      this.ctx.roundRect(wx - pillWidth / 2, wy - pillHeight / 2, pillWidth, pillHeight, 10);
      this.ctx.fill();
      this.ctx.stroke();

      // Texto blanco nítido dentro de la cápsula
      this.ctx.fillStyle = '#ffffff';
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText(labelText, wx, wy);
    }

    this.ctx.restore();
  }

  /**
   * Limpia el contenido del canvas.
   */
  clearCanvas() {
    if (this.ctx && this.canvas) {
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }
}
