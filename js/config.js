/**
 * @file config.js
 * @description Configuración centralizada para la Práctica 5.1: Visión por Computadora para IoT
 * Reconocimiento de gestos de ambas manos con MediaPipe, REST y WebSocket en AWS.
 *
 * Datos recuperados de la infraestructura de CONTROL (Práctica 4.1):
 * - Desarrolladora: Claudia America Hernandez Jimenez (L21200607)
 * - Vehículo: Excavadora IoT CAT-320 (ESP8266, id_vehiculo: 1)
 * - Backend: https://vehiculo-iot-api.duckdns.org (FastAPI + Amazon RDS MySQL)
 * - WebSocket: wss://vehiculo-iot-api.duckdns.org/ws/vehiculos/1
 */

export const APP_CONFIG = Object.freeze({
  PROJECT_NAME: 'Visión por Computadora para IoT · Práctica 5.1',
  DEVELOPER_NAME: 'Claudia America Hernandez Jimenez',
  DEVELOPER_ID: 'L21200607',
  ACADEMIC_YEAR: 2026,
  APP_VERSION: '1.0.0',
  COMMAND_ORIGIN: 'CV_GESTURE_APP',

  // 1. Infraestructura AWS real existente (Práctica 4.1)
  API_BASE_URL: 'https://vehiculo-iot-api.duckdns.org',
  WS_BASE_URL: 'wss://vehiculo-iot-api.duckdns.org',
  SWAGGER_URL: 'https://vehiculo-iot-api.duckdns.org/docs',
  OPENAPI_URL: 'https://vehiculo-iot-api.duckdns.org/openapi.json',

  // 2. Vehículo de pruebas asignado
  VEHICLE_ID: 1,
  VEHICLE_DEFAULTS: Object.freeze({
    id_vehiculo: 1,
    nombre: 'Excavadora IoT',
    modelo: 'CAT-320',
    microcontrolador: 'ESP8266',
    descripcion: 'Excavadora IoT con 12 movimientos'
  }),

  // 3. Contratos de Endpoints REST
  ENDPOINTS: Object.freeze({
    HEALTH: '/health',
    VEHICULO_DETALLE: (id = 1) => `/api/vehiculos/${encodeURIComponent(id)}`,
    VEHICULO_COMANDOS: (id = 1) => `/api/vehiculos/${encodeURIComponent(id)}/comandos`,
    MOVIMIENTOS: '/api/movimientos',
    VEHICULO_DETENER: (id = 1) => `/api/vehiculos/${encodeURIComponent(id)}/detener`,
    VEHICULO_ESTADO: (id = 1) => `/api/vehiculos/${encodeURIComponent(id)}/estado`,
    WS_VEHICULO: (id = 1) => `/ws/vehiculos/${encodeURIComponent(id)}`
  }),

  // 4. Catálogo real de comandos verificados de la Excavadora IoT
  CATALOG: Object.freeze({
    ARM_UP:       { id_comando: 1,  codigo: 1,  nombre: 'Mover brazo arriba',    tipo: 'mecanismo' },
    TURN_LEFT:    { id_comando: 2,  codigo: 2,  nombre: 'Girar izquierda',       tipo: 'desplazamiento' },
    ARM_DOWN:     { id_comando: 3,  codigo: 3,  nombre: 'Mover brazo abajo',     tipo: 'mecanismo' },
    TURN_RIGHT:   { id_comando: 4,  codigo: 4,  nombre: 'Girar derecha',         tipo: 'desplazamiento' },
    SPEED:        { id_comando: 5,  codigo: 5,  nombre: 'Velocidad',             tipo: 'auxiliar' },
    SOUND:        { id_comando: 6,  codigo: 6,  nombre: 'Sonido',                tipo: 'mecanismo' },
    DEMO:         { id_comando: 7,  codigo: 7,  nombre: 'Demo',                  tipo: 'secuencia' },
    LIGHT:        { id_comando: 8,  codigo: 8,  nombre: 'Luz',                   tipo: 'mecanismo' },
    FORWARD:      { id_comando: 9,  codigo: 9,  nombre: 'Avanzar',               tipo: 'desplazamiento' },
    TURRET_LEFT:  { id_comando: 10, codigo: 10, nombre: 'Girar torre izquierda', tipo: 'mecanismo' },
    BACKWARD:     { id_comando: 11, codigo: 11, nombre: 'Retroceder',            tipo: 'desplazamiento' },
    TURRET_RIGHT: { id_comando: 12, codigo: 12, nombre: 'Girar torre derecha',  tipo: 'mecanismo' },
    STOP:         { id_comando: null, codigo: 0, nombre: 'DETENER (Prioritario)', tipo: 'seguridad' }
  }),

  // 5. Parámetros de Seguridad, Filtrado Temporal y Calibración
  GESTURE_CONFIRM_MS: 250,            // Tiempo mínimo de permanencia para confirmar un gesto estable
  GESTURE_AMBIGUITY_TIMEOUT_MS: 200,   // Tiempo de tolerancia ante pérdida de mano o ambigüedad antes de STOP
  HTTP_TIMEOUT_MS: 6000,              // Timeout de peticiones REST
  HEALTH_POLL_INTERVAL_MS: 20000,     // Sondeo periódico de la API
  WS_RECONNECT_BASE_MS: 1500,         // Intervalo base de reconexión WebSocket
  WS_RECONNECT_MAX_MS: 15000,         // Intervalo máximo de reconexión

  // 6. Umbrales Geométricos
  GEOMETRY: Object.freeze({
    DEADZONE_TILT_X: 0.14,            // Zona muerta horizontal para inclinación (giro orugas / torre)
    DEADZONE_TILT_Y: 0.13,            // Zona muerta vertical para inclinación (avance / retroceso)
    PINCH_RATIO_THRESHOLD: 0.32,      // Relación distancia pulgar(4)-índice(8) / largo_palma(0-9)
    FIST_RATIO_THRESHOLD: 0.70,       // Relación de puntas flexionadas hacia la muñeca
    OPEN_HAND_RATIO_THRESHOLD: 1.25   // Relación de dedos extendidos
  }),

  // 7. Dependencias y Recursos MediaPipe Tasks Vision
  MEDIAPIPE: Object.freeze({
    VISION_VERSION: '0.10.14',
    WASM_PATH: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm',
    MODEL_ASSET_PATH: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
    NUM_HANDS: 2,
    MIN_HAND_DETECTION_CONFIDENCE: 0.55,
    MIN_HAND_PRESENCE_CONFIDENCE: 0.55,
    MIN_TRACKING_CONFIDENCE: 0.55
  })
});

/**
 * Construye la URL para un endpoint REST.
 * En Vercel (*.vercel.app) utiliza el proxy de vercel.json del mismo origen para evitar bloqueo CORS;
 * en localhost o GitHub Pages invoca directamente la URL HTTPS de AWS.
 * @param {string} path Ruta relativa del endpoint
 * @returns {string} URL HTTPS
 */
export function buildApiUrl(path) {
  const cleanPath = String(path || '').startsWith('/') ? path : `/${path}`;
  if (typeof window !== 'undefined' && window.location.hostname.endsWith('.vercel.app')) {
    return cleanPath;
  }
  const cleanBase = APP_CONFIG.API_BASE_URL.replace(/\/+$/, '');
  return `${cleanBase}${cleanPath}`;
}

/**
 * Construye la URL absoluta para el canal WebSocket del vehículo.
 * @param {number} [vehicleId=APP_CONFIG.VEHICLE_ID] Identificador del vehículo
 * @returns {string} URL completa WSS
 */
export function buildWsUrl(vehicleId = APP_CONFIG.VEHICLE_ID) {
  const cleanBase = APP_CONFIG.WS_BASE_URL.replace(/\/+$/, '');
  const wsPath = APP_CONFIG.ENDPOINTS.WS_VEHICULO(vehicleId);
  return `${cleanBase}${wsPath}`;
}
