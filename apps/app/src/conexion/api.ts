/**
 * Llamadas a la API HTTP del servidor (cuentas y monedas).
 * Si el servidor responde con error, lanza un Error con el mensaje para mostrar.
 */
import type { ErrorApi } from '@domino/servidor/protocolo';
import { urlServidor } from './url';

export class ErrorDeApi extends Error {
  constructor(
    mensaje: string,
    readonly estado: number,
  ) {
    super(mensaje);
  }
}

export async function llamarApi<T>(ruta: string, opciones: { metodo?: 'GET' | 'POST'; cuerpo?: unknown; token?: string | null } = {}): Promise<T> {
  let respuesta: Response;
  try {
    respuesta = await fetch(urlServidor() + ruta, {
      method: opciones.metodo ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(opciones.token ? { Authorization: `Bearer ${opciones.token}` } : {}),
      },
      ...(opciones.cuerpo === undefined ? {} : { body: JSON.stringify(opciones.cuerpo) }),
    });
  } catch {
    throw new ErrorDeApi('No se pudo conectar con el servidor. ¿Está encendido?', 0);
  }
  const datos = (await respuesta.json().catch(() => ({}))) as T | ErrorApi;
  if (!respuesta.ok) {
    throw new ErrorDeApi((datos as ErrorApi).error ?? `Error ${respuesta.status}`, respuesta.status);
  }
  return datos as T;
}
