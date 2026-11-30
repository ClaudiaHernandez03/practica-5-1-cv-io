# Práctica 5.1: Visión por Computadora para IoT

**Reconocimiento de gestos de ambas manos con MediaPipe, JavaScript, REST y WebSockets en AWS**

* **Desarrolladora:** Claudia America Hernandez Jimenez (`L21200607`)
* **Asignatura:** Internet de las Cosas (IoT) y Visión Artificial · 2026
* **Vehículo de Pruebas:** Excavadora IoT CAT-320 (`id_vehiculo: 1`, ESP8266)
* **Backend Cloud AWS:** FastAPI + Amazon RDS MySQL (`https://vehiculo-iot-api.duckdns.org`)

---

## 📋 Descripción

Aplicación web independiente, modular y responsiva en **1 sola pantalla sin desplazamiento (`100dvh`)**, construida con **HTML5, CSS3, Bootstrap 5 y JavaScript ES6+**. Utiliza **Google MediaPipe Tasks Vision (HandLandmarker)** en modo `VIDEO` para detectar los **21 puntos anatómicos** por cada mano en tiempo real, interpretando gestos naturales y traduciéndolos a comandos del vehículo IoT a través de **REST (`fetch`)** y **WebSockets (`WSS`)** en AWS.

---

## 🏛️ Estructura del Proyecto

```
practica-5-1-cv-iot/
├── assets/
│   ├── css/
│   │   └── styles.css           # Estilos Negro Obsidiana y Morado Neón (1 pantalla sin scroll)
│   ├── js/
│   │   ├── config.js            # Contratos centralizados de AWS, catálogo y umbrales
│   │   ├── camera.js            # Gestión de WebRTC getUserMedia y ResizeObserver
│   │   ├── hand-tracker.js      # Inferencia MediaPipe Tasks Vision a 2 manos y renderizado 2D
│   │   ├── gesture-engine.js    # Motor geométrico puro para gestos naturales de ambas manos
│   │   ├── command-controller.js # Máquina de estados, filtro 250ms, timeout 200ms y STOP
│   │   ├── api-client.js        # Cliente HTTP REST Fetch con timeouts y control de ráfagas
│   │   ├── ws-client.js         # Cliente WebSocket nativo con reconexión exponencial
│   │   ├── ui.js                # Renderizado reactivo, cápsula de indicadores y consola
│   │   └── app.js               # Orquestador principal de la aplicación
│   ├── icons/
│   │   └── favicon.svg          # Ícono vectorial del proyecto
│   ├── img/                     # Recursos gráficos
│   └── fonts/                   # Tipografías locales
├── index.html                   # Interfaz de cabina CAT-320, visor Canvas y telemetría
├── README.md                    # Documentación técnica del proyecto
├── vercel.json                  # Reglas de proxy HTTPS para Vercel
└── .gitignore                   # Exclusión de documentos locales y archivos no requeridos
```

---

## 🕹️ Correspondencia de Gestos y Catálogo Real

| Mano | Gesto Físico | Comando IoT | Código | Endpoint Invocado |
| :---: | :--- | :--- | :---: | :--- |
| **Izquierda** | ☝️ **1 Dedo arriba** (Índice) | **Avanzar** | `9` | `POST /api/movimientos` (`id_comando: 9`) |
| **Izquierda** | ✌️ **2 Dedos arriba** (Índice + Medio) | **Retroceder** | `11` | `POST /api/movimientos` (`id_comando: 11`) |
| **Izquierda** | 👈 **Inclinada a la Izquierda** | **Girar Izquierda** | `2` | `POST /api/movimientos` (`id_comando: 2`) |
| **Izquierda** | 👉 **Inclinada a la Derecha** | **Girar Derecha** | `4` | `POST /api/movimientos` (`id_comando: 4`) |
| **Derecha** | ☝️ **1 Dedo arriba** (Índice) | **Brazo Arriba** | `1` | `POST /api/movimientos` (`id_comando: 1`) |
| **Derecha** | ✌️ **2 Dedos arriba** (Índice + Medio) | **Brazo Abajo** | `3` | `POST /api/movimientos` (`id_comando: 3`) |
| **Derecha** | 👈 **Inclinada Izq** (o 3 dedos) | **Torre Izquierda** | `10` | `POST /api/movimientos` (`id_comando: 10`) |
| **Derecha** | 👉 **Inclinada Der** (o 4 dedos) | **Torre Derecha** | `12` | `POST /api/movimientos` (`id_comando: 12`) |
| **Derecha** | 👌 **Gesto OK / Pinza** (Pulgar + Índice) | **Luces de Trabajo** | `8` | `POST /api/movimientos` (`id_comando: 8`) |
| **Derecha** | 🤙 **Gesto Teléfono** (Pulgar + Meñique) | **Sonido / Claxon** | `6` | `POST /api/movimientos` (`id_comando: 6`) |
| **Derecha** | 👍 **Pulgar Arriba** | **Modo Demo** | `7` | `POST /api/movimientos` (`id_comando: 7`) |
| **Ambas** | ✊✊ **Ambos Puños Cerrados** | **DETENER PRIORITARIO** | `0` | `POST /api/vehiculos/1/detener` |

---

## 🛡️ Seguridad e Integración Futura con CONTROL (Práctica 4.1)

* **Desarme inicial y Modo Local:** Inicia en modo simulación local para calibración sin emitir peticiones remotas.
* **Estabilidad y Detención Automática:** Filtra gestos durante `250 ms` y dispara `STOP` automático ante pérdida de seguimiento por más de `200 ms`, cambio de pestaña (`visibilitychange`), teclas `Espacio` / `Esc` o ambos puños cerrados.
* **Integración Modular con CONTROL:** `gesture-engine.js` es una función pura desacoplada del DOM y `command-controller.js` gestiona el arbitraje temporal, listos para integrarse junto al mando Joystick de la Práctica 4.1 mediante un selector de fuente exclusiva con emisión automática de `STOP` al conmutar.
