import type { Status } from '../types/robot';

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function request<T>(pin: string, path: string, method: 'GET' | 'POST' = 'GET', body?: object): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: {
        'X-Control-Pin': pin,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Não foi possível alcançar o backend', 0);
  }

  if (!response.ok) {
    let detail = `Erro HTTP ${response.status}`;
    try {
      const payload = (await response.json()) as { detail?: string | Array<{ msg?: string }> };
      if (typeof payload.detail === 'string') detail = payload.detail;
      else if (Array.isArray(payload.detail)) detail = payload.detail.map((d) => d.msg ?? '').join('; ');
    } catch {
      // keep default message
    }
    throw new ApiError(detail, response.status);
  }
  return (await response.json()) as T;
}

export const api = {
  status: (pin: string) => request<Status>(pin, '/api/status'),
  startDriver: (pin: string) => request(pin, '/api/driver/start', 'POST'),
  stopDriver: (pin: string) => request(pin, '/api/driver/stop', 'POST'),
  enableMotors: (pin: string) => request(pin, '/api/motors/enable', 'POST'),
  disableMotors: (pin: string) => request(pin, '/api/motors/disable', 'POST'),
  stop: (pin: string) => request(pin, '/api/control/stop', 'POST'),
  estop: (pin: string) => request(pin, '/api/control/estop', 'POST'),
  resetEstop: (pin: string) => request(pin, '/api/control/reset-estop', 'POST'),
  resume: (pin: string) => request(pin, '/api/control/resume', 'POST'),
  spin360: (pin: string, direction: 'left' | 'right', angularSpeed: number) =>
    request(pin, '/api/control/spin-360', 'POST', { direction, angular_speed: angularSpeed }),
};
