/**
 * Validación con Zod de TODO lo que llega de la app.
 *
 * Los tipos de TypeScript desaparecen al compilar: en tiempo de ejecución el
 * servidor recibe JSON de quien sea, y un tramposo puede mandar lo que quiera
 * (`{ ficha: { a: 99 } }`, strings, null...). Zod revisa los datos reales
 * y, si algo no cuadra, los rechaza antes de que toquen la lógica del juego.
 */
import { z } from 'zod';
import { ficha, type Accion, type Valor } from '@domino/juego';

export const esquemaConexion = z.object({
  nombre: z.string().trim().min(2, 'El nombre debe tener al menos 2 letras.').max(20, 'Máximo 20 letras.'),
  // Si el token no existe en el servidor, simplemente se crea una sesión nueva.
  token: z.string().max(100).optional(),
});

export const esquemaCrearMesa = z.object({
  modo: z.enum(['2v2', '1v1', 'pintintin']),
  conRobo: z.boolean().optional(),
  puntosParaGanar: z.number().int().min(50).max(500).optional(),
});

export const esquemaUnirse = z.object({
  codigo: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{6}$/, 'El código tiene 6 letras o números.'),
});

const esquemaValor = z.number().int().min(0).max(6);

export const esquemaAccion = z
  .discriminatedUnion('tipo', [
    z.object({
      tipo: z.literal('jugar'),
      jugada: z.object({
        ficha: z.object({ a: esquemaValor, b: esquemaValor }),
        lado: z.enum(['izquierda', 'derecha']),
      }),
    }),
    z.object({ tipo: z.literal('robar') }),
    z.object({ tipo: z.literal('pasar') }),
  ])
  // Convertimos a nuestro tipo `Accion`, normalizando la ficha (el cliente puede mandar 5-3 o 3-5).
  .transform((a): Accion => {
    if (a.tipo !== 'jugar') return a;
    const { ficha: f, lado } = a.jugada;
    return { tipo: 'jugar', jugada: { ficha: ficha(f.a as Valor, f.b as Valor), lado } };
  });

/** Primer mensaje de error de Zod, en un texto corto para mostrar en la app. */
export function mensajeDeError(error: z.ZodError): string {
  const primero = error.issues[0];
  if (!primero) return 'Datos inválidos.';
  const campo = primero.path.join('.');
  return campo ? `Datos inválidos (${campo}): ${primero.message}` : `Datos inválidos: ${primero.message}`;
}
