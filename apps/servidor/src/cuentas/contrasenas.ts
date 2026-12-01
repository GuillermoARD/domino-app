/**
 * Contraseñas: NUNCA se guardan tal cual.
 *
 * Guardamos un "hash" hecho con scrypt (viene con Node, sin librerías):
 * - Es de una sola vía: con el hash no se puede sacar la contraseña.
 * - Lleva una "sal" aleatoria distinta por usuario: dos personas con la misma
 *   contraseña tienen hashes distintos.
 * - Es LENTO a propósito: probar millones de contraseñas cuesta muchísimo.
 *
 * Formato guardado: "scrypt$<sal en hex>$<hash en hex>".
 */
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt) as (clave: string, sal: Buffer, largo: number) => Promise<Buffer>;
const LARGO = 64;

export async function hashearContrasena(contrasena: string): Promise<string> {
  const sal = randomBytes(16);
  const hash = await scryptAsync(contrasena, sal, LARGO);
  return `scrypt$${sal.toString('hex')}$${hash.toString('hex')}`;
}

export async function verificarContrasena(contrasena: string, guardado: string): Promise<boolean> {
  const [algoritmo, salHex, hashHex] = guardado.split('$');
  if (algoritmo !== 'scrypt' || !salHex || !hashHex) return false;
  const esperado = Buffer.from(hashHex, 'hex');
  const calculado = await scryptAsync(contrasena, Buffer.from(salHex, 'hex'), esperado.length);
  // timingSafeEqual tarda lo mismo aunque fallen los primeros bytes: así un
  // atacante no puede adivinar el hash midiendo cuánto tarda la respuesta.
  return timingSafeEqual(calculado, esperado);
}
