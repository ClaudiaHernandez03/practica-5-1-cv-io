/**
 * @file api-client.js
 * @description Cliente HTTP REST modular para interactuar con la API FastAPI en AWS.
 * Implementa Fetch con async/await, timeouts vía AbortController, gestión de errores HTTP
 * y los contratos reales de la Excavadora IoT (Práctica 4.1).
 */

import { APP_CONFIG, buildApiUrl } from './config.js';

export class ApiClient {
  /**
   * @param {object} [options]
   * @param {number} [options.timeoutMs=APP_CONFIG.HTTP_TIMEOUT_MS]
   * @param {(status: string, meta?: object) => void} [options.onStatusChange]
   * @param {(logMsg: string, tag?: string) => void} [options.onLog]
   */
  constructor({ timeoutMs = APP_CONFIG.HTTP_TIMEOUT_MS, onStatusChange = null, onLog = null } = {}) {
    this.timeoutMs = timeoutMs;
    this.onStatusChange = onStatusChange;
    this.onLog = onLog;
    this.activeController = null;
  }

  /**
   * Petición genérica con control estricto de timeout y JSON.
   */
  async request(endpoint, options = {}) {
    const url = buildApiUrl(endpoint);
    const controller = new AbortController();
    this.activeController = controller;

    const timeoutId = setTimeout(() => {
      controller.abort();
    }, options.timeoutMs || this.timeoutMs);

    const startTime = performance.now();

    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
          ...(options.headers || {})
        }
      });

      clearTimeout(timeoutId);
      const latencyMs = Math.round(performance.now() - startTime);

      let payload = null;
      const text = await response.text();
      try {
        payload = text ? JSON.parse(text) : {};
      } catch {
        payload = { raw: text };
      }

      if (!response.ok) {
        const errorDetail = payload?.detail || payload?.mensaje || `HTTP ${response.status} ${response.statusText}`;
        throw new Error(errorDetail);
      }

      return {
        ok: true,
        status: response.status,
        data: payload,
        latencyMs
      };

    } catch (error) {
      clearTimeout(timeoutId);
      const latencyMs = Math.round(performance.now() - startTime);

      let errorMessage = error.message;
      if (error.name === 'AbortError') {
        errorMessage = `Tiempo de espera agotado (${this.timeoutMs} ms) al contactar API AWS.`;
      }

      return {
        ok: false,
        status: 0,
        error: errorMessage,
        latencyMs
      };
    } finally {
      this.activeController = null;
    }
  }

  /**
   * 1. Consulta el estado del servidor (`GET /health`)
   */
  async checkHealth() {
    return this.request(APP_CONFIG.ENDPOINTS.HEALTH, { method: 'GET', timeoutMs: 4000 });
  }

  /**
   * 2. Consulta el catálogo real de comandos asignados al vehículo (`GET /api/vehiculos/{id}/comandos`)
   */
  async getCommands(vehicleId = APP_CONFIG.VEHICLE_ID) {
    return this.request(APP_CONFIG.ENDPOINTS.VEHICULO_COMANDOS(vehicleId), { method: 'GET' });
  }

  /**
   * 3. Envía una orden de movimiento al backend y RDS (`POST /api/movimientos`)
   * IMPORTANTE: Nunca se envía por GET, conforme a las reglas de la API.
   *
   * @param {number} commandId Identificador numérico del comando en el catálogo
   * @param {number} [vehicleId=APP_CONFIG.VEHICLE_ID]
   */
  async sendMovement(commandId, vehicleId = APP_CONFIG.VEHICLE_ID) {
    if (!commandId || commandId <= 0) {
      throw new Error(`ID de comando inválido: ${commandId}`);
    }

    const payload = {
      id_vehiculo: Number(vehicleId),
      id_comando: Number(commandId),
      origen: APP_CONFIG.COMMAND_ORIGIN
    };

    return this.request(APP_CONFIG.ENDPOINTS.MOVIMIENTOS, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }

  /**
   * 4. Envía orden prioritaria de DETENER al backend (`POST /api/vehiculos/{id}/detener`)
   *
   * @param {number} [vehicleId=APP_CONFIG.VEHICLE_ID]
   */
  async stopVehicle(vehicleId = APP_CONFIG.VEHICLE_ID) {
    const payload = {
      origen: APP_CONFIG.COMMAND_ORIGIN,
      esperar_confirmacion_ms: 120
    };

    return this.request(APP_CONFIG.ENDPOINTS.VEHICULO_DETENER(vehicleId), {
      method: 'POST',
      body: JSON.stringify(payload),
      timeoutMs: 4000 // Timeout corto para órdenes de emergencia
    });
  }

  /**
   * Cancela peticiones pendientes si las hay.
   */
  abortPending() {
    if (this.activeController) {
      try {
        this.activeController.abort();
      } catch {
        // Ignorar
      }
      this.activeController = null;
    }
  }
}
