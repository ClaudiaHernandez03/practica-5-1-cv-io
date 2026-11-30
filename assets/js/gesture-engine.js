/**
 * @file gesture-engine.js
 * @description Motor geométrico optimizado para reconocimiento de gestos naturales y sencillos
 * basados en conteo y combinación de dedos extendidos (☝️, ✌️, 🤟, 🖖, 🖐️, ✊, 👌).
 *
 * Mapeo Anatómico de los 21 Landmarks:
 * - 0: Muñeca (Wrist)
 * - 1-4: Pulgar (CMC=1, MCP=2, IP=3, TIP=4)
 * - 5-8: Índice (MCP=5, PIP=6, DIP=7, TIP=8)
 * - 9-12: Medio (MCP=9, PIP=10, DIP=11, TIP=12)
 * - 13-16: Anular (MCP=13, PIP=14, DIP=15, TIP=16)
 * - 17-20: Meñique (MCP=17, PIP=18, DIP=19, TIP=20)
 */

import { APP_CONFIG } from './config.js';

/**
 * Distancia euclidiana 2D/3D entre dos puntos anatómicos.
 */
export function distance(p1, p2, use3D = false) {
  if (!p1 || !p2) return 0;
  const dx = p1.x - p2.x;
  const dy = p1.y - p2.y;
  if (!use3D) {
    return Math.sqrt(dx * dx + dy * dy);
  }
  const dz = (p1.z || 0) - (p2.z || 0);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/**
 * Longitud de referencia de la palma (0 Muñeca -> 9 MCP Medio).
 */
export function getPalmLength(landmarks) {
  if (!landmarks || landmarks.length < 10) return 1.0;
  return Math.max(0.001, distance(landmarks[0], landmarks[9]));
}

/**
 * Detecta qué dedos están extendidos evaluando si la punta (Tip)
 * está más alejada de la muñeca que su articulación PIP/MCP.
 * @param {Array} landmarks Array de 21 landmarks
 * @param {string} handedness 'Left' | 'Right'
 * @returns {object} Estado de cada dedo y lista de dedos activos
 */
export function getFingersState(landmarks, handedness = 'Left') {
  if (!landmarks || landmarks.length < 21) {
    return {
      thumb: false,
      index: false,
      middle: false,
      ring: false,
      pinky: false,
      count: 0,
      activeFingers: []
    };
  }

  const wrist = landmarks[0];
  const palmLen = getPalmLength(landmarks);

  // 1. Dedo Índice (Tip: 8, PIP: 6, MCP: 5)
  const dIndexTip = distance(wrist, landmarks[8]);
  const dIndexPip = distance(wrist, landmarks[6]);
  const index = dIndexTip > dIndexPip * 1.12 && (landmarks[8].y < landmarks[6].y || dIndexTip > palmLen * 1.2);

  // 2. Dedo Medio (Tip: 12, PIP: 10, MCP: 9)
  const dMiddleTip = distance(wrist, landmarks[12]);
  const dMiddlePip = distance(wrist, landmarks[10]);
  const middle = dMiddleTip > dMiddlePip * 1.12 && (landmarks[12].y < landmarks[10].y || dMiddleTip > palmLen * 1.2);

  // 3. Dedo Anular (Tip: 16, PIP: 14, MCP: 13)
  const dRingTip = distance(wrist, landmarks[16]);
  const dRingPip = distance(wrist, landmarks[14]);
  const ring = dRingTip > dRingPip * 1.12 && (landmarks[16].y < landmarks[14].y || dRingTip > palmLen * 1.2);

  // 4. Dedo Meñique (Tip: 20, PIP: 18, MCP: 17)
  const dPinkyTip = distance(wrist, landmarks[20]);
  const dPinkyPip = distance(wrist, landmarks[18]);
  const pinky = dPinkyTip > dPinkyPip * 1.12 && (landmarks[20].y < landmarks[18].y || dPinkyTip > palmLen * 1.1);

  // 5. Dedo Pulgar (Tip: 4, IP: 3, MCP: 2)
  // Se evalúa separación horizontal respecto al nudillo del índice (MCP 5)
  const thumbDist = distance(landmarks[4], landmarks[2]);
  const thumbToMcp5 = distance(landmarks[4], landmarks[5]);
  const thumb = thumbDist > palmLen * 0.45 && thumbToMcp5 > palmLen * 0.38;

  const active = [];
  if (thumb) active.push('PULGAR');
  if (index) active.push('ÍNDICE');
  if (middle) active.push('MEDIO');
  if (ring) active.push('ANULAR');
  if (pinky) active.push('MEÑIQUE');

  return {
    thumb,
    index,
    middle,
    ring,
    pinky,
    count: active.length,
    activeFingers: active
  };
}

/**
 * Determina si la mano está en puño cerrado (todos los 5 dedos flexionados, incluido el pulgar).
 */
export function isFist(landmarks) {
  if (!landmarks || landmarks.length < 21) return false;
  const f = getFingersState(landmarks);
  // Si el pulgar está extendido (Pulgar Arriba 👍), no es puño
  if (f.thumb) return false;
  return f.count === 0 || (!f.index && !f.middle && !f.ring && !f.pinky);
}

/**
 * Calcula la relación de apertura de pinza (yema del pulgar 4 a yema del índice 8).
 */
export function getPinchRatio(landmarks) {
  if (!landmarks || landmarks.length < 9) return 1.0;
  const palmLen = getPalmLength(landmarks);
  const pinchDist = distance(landmarks[4], landmarks[8]);
  return pinchDist / palmLen;
}

/**
 * Vector de inclinación de la muñeca (0) al dedo medio (9).
 */
export function getWristToMiddleVector(landmarks) {
  if (!landmarks || landmarks.length < 10) return { dx: 0, dy: 0, nx: 0, ny: 0 };
  const dx = landmarks[9].x - landmarks[0].x;
  const dy = landmarks[9].y - landmarks[0].y;
  const len = Math.max(0.001, Math.sqrt(dx * dx + dy * dy));
  return { dx, dy, nx: dx / len, ny: dy / len };
}

/**
 * Interpreta la Mano Izquierda (Desplazamiento / Orugas del vehículo).
 * Mapeo amigable e intuitivo:
 * - 🖐️ Mano abierta (4-5 dedos): Neutro / Parada suave
 * - ☝️ 1 Dedo (Índice): Avanzar [Código 9]
 * - ✌️ 2 Dedos (Índice + Medio): Retroceder [Código 11]
 * - 👈 Inclinación o pulgar izquierda (o 3 dedos): Girar Izquierda [Código 2]
 * - 👉 Inclinación o pulgar derecha (o 4 dedos): Girar Derecha [Código 4]
 * - ✊ Puño: Detener
 */
export function interpretLeftHand(landmarks, config = APP_CONFIG) {
  if (!landmarks || landmarks.length < 21) {
    return { gesture: 'NINGUNO', command: null, confidence: 0, fingersCount: 0, fingersDesc: 'Sin mano' };
  }

  const f = getFingersState(landmarks, 'Left');
  const vec = getWristToMiddleVector(landmarks);
  const pinch = getPinchRatio(landmarks);

  // 1. Puño cerrado
  if (isFist(landmarks)) {
    return {
      gesture: 'PUÑO_CERRADO',
      command: null,
      isFist: true,
      confidence: 0.95,
      fingersCount: 0,
      fingersDesc: '0 dedos (Puño)'
    };
  }

  // 2. Inclinación lateral pronunciada de la mano para giros fáciles
  if (vec.nx < -0.35) {
    return {
      gesture: 'INCLINACION_IZQUIERDA',
      command: config.CATALOG.TURN_LEFT, // Girar Izquierda (id: 2, cod: 2)
      confidence: 0.9,
      fingersCount: f.count,
      fingersDesc: `Inclinada Izq (${f.count} dedos)`
    };
  } else if (vec.nx > 0.35) {
    return {
      gesture: 'INCLINACION_DERECHA',
      command: config.CATALOG.TURN_RIGHT, // Girar Derecha (id: 4, cod: 4)
      confidence: 0.9,
      fingersCount: f.count,
      fingersDesc: `Inclinada Der (${f.count} dedos)`
    };
  }

  // 3. Conteo de Dedos Extendidos para Marcha Adelante / Atrás
  // ☝️ 1 DEDO (Índice solo levantado) -> AVANZAR
  if (f.index && !f.middle && !f.ring && !f.pinky) {
    return {
      gesture: '1_DEDO_INDICE',
      command: config.CATALOG.FORWARD, // Avanzar (id: 9, cod: 9)
      confidence: 0.95,
      fingersCount: 1,
      fingersDesc: '1 Dedo (Índice ➔ Avanzar)'
    };
  }

  // ✌️ 2 DEDOS (Índice + Medio en V / Señal de Paz) -> RETROCEDER
  if (f.index && f.middle && !f.ring && !f.pinky) {
    return {
      gesture: '2_DEDOS_PAZ',
      command: config.CATALOG.BACKWARD, // Retroceder (id: 11, cod: 11)
      confidence: 0.95,
      fingersCount: 2,
      fingersDesc: '2 Dedos (Paz ➔ Retroceder)'
    };
  }

  // 👈 Alternativa: 3 Dedos -> Girar Izquierda
  if (f.count === 3 && f.index && f.middle) {
    return {
      gesture: '3_DEDOS_IZQUIERDA',
      command: config.CATALOG.TURN_LEFT, // Girar Izquierda (id: 2, cod: 2)
      confidence: 0.88,
      fingersCount: 3,
      fingersDesc: '3 Dedos ➔ Girar Izquierda'
    };
  }

  // 👉 Alternativa: 4 Dedos -> Girar Derecha
  if (f.count === 4 && !f.thumb) {
    return {
      gesture: '4_DEDOS_DERECHA',
      command: config.CATALOG.TURN_RIGHT, // Girar Derecha (id: 4, cod: 4)
      confidence: 0.88,
      fingersCount: 4,
      fingersDesc: '4 Dedos ➔ Girar Derecha'
    };
  }

  // 🖐️ Mano abierta (4 o 5 dedos) -> Neutro
  if (f.count >= 4) {
    return {
      gesture: 'MANO_ABIERTA_NEUTRO',
      command: null,
      confidence: 0.8,
      fingersCount: f.count,
      fingersDesc: `${f.count} Dedos (Mano Abierta ➔ Neutro)`
    };
  }

  // Estado intermedio
  return {
    gesture: 'NEUTRO',
    command: null,
    confidence: 0.6,
    fingersCount: f.count,
    fingersDesc: `${f.count} dedos (${f.activeFingers.join('+') || 'Neutro'})`
  };
}

/**
 * Interpreta la Mano Derecha (Mecanismos: Brazo, Torre y Luces).
 * Mapeo amigable e intuitivo:
 * - 🖐️ Mano abierta: Neutro
 * - ☝️ 1 Dedo (Índice): Mover Brazo Arriba [Código 1]
 * - ✌️ 2 Dedos (Índice + Medio): Mover Brazo Abajo [Código 3]
 * - 🤟 3 Dedos (Pulgar + Índice + Medio): Girar Torre Izquierda [Código 10]
 * - 🖖 4 Dedos (Sin pulgar): Girar Torre Derecha [Código 12]
 * - 👌 Gesto OK / Pinza (Pulgar 4 tocando Índice 8): Luces de Trabajo [Código 8]
 * - ✊ Puño: Neutro
 */
export function interpretRightHand(landmarks, config = APP_CONFIG) {
  if (!landmarks || landmarks.length < 21) {
    return { gesture: 'NINGUNO', command: null, confidence: 0, fingersCount: 0, fingersDesc: 'Sin mano' };
  }

  const f = getFingersState(landmarks, 'Right');
  const pinch = getPinchRatio(landmarks);

  // 1. Puño cerrado
  if (isFist(landmarks)) {
    return {
      gesture: 'PUÑO_CERRADO',
      command: null,
      isFist: true,
      confidence: 0.95,
      fingersCount: 0,
      fingersDesc: '0 dedos (Puño)'
    };
  }

  // 2. 👌 Gesto de Pinza / OK (Yema del pulgar 4 muy cerca de la yema del índice 8)
  if (pinch < config.GEOMETRY.PINCH_RATIO_THRESHOLD) {
    return {
      gesture: 'GESTO_OK_PINZA',
      command: config.CATALOG.LIGHT, // Luces de Trabajo (id: 8, cod: 8)
      confidence: 0.92,
      fingersCount: f.count,
      fingersDesc: '👌 Pinza / OK ➔ Luces'
    };
  }

  // 3. 🤙 Gesto Shaka / Teléfono (Pulgar + Meñique extendidos) -> SONIDO [Código 6]
  if (f.thumb && f.pinky && !f.middle && !f.ring) {
    return {
      gesture: 'GESTO_SHAKA_SONIDO',
      command: config.CATALOG.SOUND, // Sonido / Claxon (id: 6, cod: 6)
      confidence: 0.94,
      fingersCount: 2,
      fingersDesc: '🤙 Gesto Teléfono ➔ Sonido'
    };
  }

  // 4. 👍 Pulgar Arriba (Solo el pulgar levantado) -> DEMO [Código 7]
  if (f.thumb && !f.index && !f.middle && !f.ring && !f.pinky) {
    return {
      gesture: 'PULGAR_ARRIBA_DEMO',
      command: config.CATALOG.DEMO, // Modo Demostración (id: 7, cod: 7)
      confidence: 0.94,
      fingersCount: 1,
      fingersDesc: '👍 Pulgar Arriba ➔ Demo'
    };
  }

  // 5. Inclinación lateral de la mano (¡Súper fácil y ergonómico para girar la torre!)
  const vec = getWristToMiddleVector(landmarks);
  if (vec.nx < -0.32) {
    return {
      gesture: 'INCLINACION_IZQ_TORRE',
      command: config.CATALOG.TURRET_LEFT, // Girar Torre Izquierda (id: 10, cod: 10)
      confidence: 0.92,
      fingersCount: f.count,
      fingersDesc: '👈 Mano Inclinada Izq ➔ Torre Izq'
    };
  } else if (vec.nx > 0.32) {
    return {
      gesture: 'INCLINACION_DER_TORRE',
      command: config.CATALOG.TURRET_RIGHT, // Girar Torre Derecha (id: 12, cod: 12)
      confidence: 0.92,
      fingersCount: f.count,
      fingersDesc: '👉 Mano Inclinada Der ➔ Torre Der'
    };
  }

  // 6. ☝️ 1 DEDO (Índice solo levantado) -> BRAZO ARRIBA
  if (f.index && !f.middle && !f.ring && !f.pinky) {
    return {
      gesture: '1_DEDO_INDICE',
      command: config.CATALOG.ARM_UP, // Mover Brazo Arriba (id: 1, cod: 1)
      confidence: 0.95,
      fingersCount: 1,
      fingersDesc: '1 Dedo ➔ Brazo Arriba'
    };
  }

  // 7. ✌️ 2 DEDOS (Índice + Medio levantados) -> BRAZO ABAJO
  if (f.index && f.middle && !f.ring && !f.pinky) {
    return {
      gesture: '2_DEDOS_MEDIO',
      command: config.CATALOG.ARM_DOWN, // Mover Brazo Abajo (id: 3, cod: 3)
      confidence: 0.95,
      fingersCount: 2,
      fingersDesc: '2 Dedos ➔ Brazo Abajo'
    };
  }

  // 8. 3 DEDOS LEVANTADOS (cualquier combinación de 3 dedos, ej. Índice + Medio + Anular) -> TORRE IZQUIERDA
  if (f.count === 3) {
    return {
      gesture: '3_DEDOS_TORRE_IZQ',
      command: config.CATALOG.TURRET_LEFT, // Girar Torre Izquierda (id: 10, cod: 10)
      confidence: 0.92,
      fingersCount: 3,
      fingersDesc: '3 Dedos ➔ Torre Izquierda'
    };
  }

  // 9. 4 DEDOS LEVANTADOS (sin el pulgar o 4 dedos) -> TORRE DERECHA
  if (f.count === 4) {
    return {
      gesture: '4_DEDOS_TORRE_DER',
      command: config.CATALOG.TURRET_RIGHT, // Girar Torre Derecha (id: 12, cod: 12)
      confidence: 0.92,
      fingersCount: 4,
      fingersDesc: '4 Dedos ➔ Torre Derecha'
    };
  }

  // 7. 🖐️ Mano abierta completa (5 dedos) -> Neutro
  if (f.count >= 4) {
    return {
      gesture: 'MANO_ABIERTA_NEUTRO',
      command: null,
      confidence: 0.8,
      fingersCount: f.count,
      fingersDesc: `${f.count} Dedos (Mano Abierta ➔ Neutro)`
    };
  }

  // Estado intermedio
  return {
    gesture: 'NEUTRO',
    command: null,
    confidence: 0.6,
    fingersCount: f.count,
    fingersDesc: `${f.count} dedos (${f.activeFingers.join('+') || 'Neutro'})`
  };
}

/**
 * Evaluación global simultánea de ambas manos y arbitraje seguro.
 */
export function evaluateCandidateGestures(detectionResults, config = APP_CONFIG) {
  if (!detectionResults || !detectionResults.landmarks || detectionResults.landmarks.length === 0) {
    return {
      hasHands: false,
      handsCount: 0,
      activeCommand: null,
      gestureName: 'SIN_MANOS',
      isEmergencyStop: false,
      confidence: 0,
      leftHand: null,
      rightHand: null
    };
  }

  let leftLandmarks = null;
  let rightLandmarks = null;

  for (let i = 0; i < detectionResults.landmarks.length; i++) {
    const lms = detectionResults.landmarks[i];
    const handedness = detectionResults.handednesses?.[i]?.[0]?.categoryName;
    if (handedness === 'Left') {
      leftLandmarks = lms;
    } else if (handedness === 'Right') {
      rightLandmarks = lms;
    } else {
      if (!leftLandmarks) leftLandmarks = lms;
      else if (!rightLandmarks) rightLandmarks = lms;
    }
  }

  const leftAnalysis = leftLandmarks ? interpretLeftHand(leftLandmarks, config) : null;
  const rightAnalysis = rightLandmarks ? interpretRightHand(rightLandmarks, config) : null;

  // REGLA DE SEGURIDAD CRÍTICA: Ambos Puños Cerrados = STOP INMEDIATO
  const bothFists = (leftAnalysis?.isFist && rightAnalysis?.isFist);
  if (bothFists) {
    return {
      hasHands: true,
      handsCount: detectionResults.landmarks.length,
      activeCommand: config.CATALOG.STOP,
      gestureName: '✊✊ AMBOS_PUÑOS_CERRADOS',
      isEmergencyStop: true,
      confidence: 1.0,
      leftHand: leftAnalysis,
      rightHand: rightAnalysis
    };
  }

  // Arbitraje: Prioridad a Desplazamiento (Mano Izquierda), luego Mecanismo (Mano Derecha)
  let activeCommand = null;
  let gestureName = 'NEUTRO';
  let confidence = 0.5;

  if (leftAnalysis && leftAnalysis.command) {
    activeCommand = leftAnalysis.command;
    gestureName = `Izquierda: ${leftAnalysis.fingersDesc}`;
    confidence = leftAnalysis.confidence;
  } else if (rightAnalysis && rightAnalysis.command) {
    activeCommand = rightAnalysis.command;
    gestureName = `Derecha: ${rightAnalysis.fingersDesc}`;
    confidence = rightAnalysis.confidence;
  }

  return {
    hasHands: true,
    handsCount: detectionResults.landmarks.length,
    activeCommand,
    gestureName,
    isEmergencyStop: false,
    confidence,
    leftHand: leftAnalysis,
    rightHand: rightAnalysis
  };
}
