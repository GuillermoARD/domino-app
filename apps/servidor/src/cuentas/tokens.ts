/**
 * Tokens de sesión con JWT (JSON Web Token).
 *
 * Al iniciar sesión, el servidor firma un token que dice "este es el usuario 42".
 * La app lo guarda y lo manda en cada petición. Como está FIRMADO con un secreto
 * que solo conoce el servidor, nadie puede inventarse uno ni cambiar el id.
 *
 * Ojo: un JWT no está cifrado. Cualquiera puede LEER lo que lleva dentro,
 * así que nunca se meten datos privados en él.
 */
import { randomBytes } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';

export interface Firmador {
  firmar(usuarioId: number): Promise<string>;
  /** Devuelve el id del usuario, o null si el token es falso, está alterado o venció. */
  verificar(token: string): Promise<number | null>;
}

const DURACION = '30d';

export function crearFirmador(secreto: string): Firmador {
  if (secreto.length < 32) throw new Error('El secreto de JWT debe tener al menos 32 caracteres.');
  const clave = new TextEncoder().encode(secreto);
  return {
    firmar: (usuarioId) =>
      new SignJWT({}).setProtectedHeader({ alg: 'HS256' }).setSubject(String(usuarioId)).setIssuedAt().setExpirationTime(DURACION).sign(clave),
    async verificar(token) {
      try {
        const { payload } = await jwtVerify(token, clave, { algorithms: ['HS256'] });
        const id = Number(payload.sub);
        return Number.isInteger(id) && id > 0 ? id : null;
      } catch {
        return null;
      }
    },
  };
}

/**
 * El secreto sale de la variable JWT_SECRETO. En desarrollo, si no existe,
 * inventamos uno (y avisamos): las sesiones se pierden al reiniciar el servidor.
 * En producción es obligatorio.
 */
export function secretoDesdeEntorno(): string {
  const s = process.env['JWT_SECRETO'];
  if (s) return s;
  if (process.env['NODE_ENV'] === 'production') throw new Error('Falta la variable de entorno JWT_SECRETO.');
  console.warn('⚠️  JWT_SECRETO no está definido: uso uno aleatorio (las sesiones se pierden al reiniciar).');
  return randomBytes(32).toString('hex');
}
