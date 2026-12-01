/**
 * Límite de intentos (rate limiting) para el login y el registro.
 *
 * En internet, un atacante puede probar miles de contraseñas por segundo
 * ("fuerza bruta"). Con este límite, cada IP solo puede intentar `maximo` veces
 * en cada ventana de tiempo; después recibe un 429 ("demasiadas peticiones").
 *
 * Es una "ventana fija" en memoria: suficiente para un solo servidor. Si algún
 * día hay varios servidores, esto se movería a Redis para que lo compartan.
 */
import type { NextFunction, Request, Response } from 'express';
import type { ErrorApi } from './protocolo.js';

export interface OpcionesLimitador {
  maximo: number;
  ventanaMs: number;
  /** Para los tests: de dónde sale la hora actual. */
  ahora?: () => number;
}

export function crearLimitador({ maximo, ventanaMs, ahora = Date.now }: OpcionesLimitador) {
  const intentos = new Map<string, { cuenta: number; reinicio: number }>();

  // Cada tanto borramos las entradas viejas para que el Map no crezca para siempre.
  const limpieza = setInterval(() => {
    const t = ahora();
    for (const [clave, v] of intentos) if (v.reinicio <= t) intentos.delete(clave);
  }, ventanaMs);
  limpieza.unref(); // no impedir que Node se cierre por culpa de este timer

  return function limitar(req: Request, res: Response, next: NextFunction): void {
    const clave = req.ip ?? 'desconocida';
    const t = ahora();
    let v = intentos.get(clave);
    if (!v || v.reinicio <= t) {
      v = { cuenta: 0, reinicio: t + ventanaMs };
      intentos.set(clave, v);
    }
    v.cuenta++;
    if (v.cuenta > maximo) {
      const segundos = Math.ceil((v.reinicio - t) / 1000);
      res.setHeader('Retry-After', String(segundos));
      res.status(429).json({
        error: `Demasiados intentos. Espera ${Math.ceil(segundos / 60)} minuto(s) y vuelve a probar.`,
      } satisfies ErrorApi);
      return;
    }
    next();
  };
}
