/**
 * Usuarios: registro, inicio de sesión y consultas.
 * Todo el SQL usa parámetros ($1, $2...): NUNCA se pega texto del usuario dentro
 * de la consulta. Así es imposible una inyección SQL.
 */
import type { BaseDatos, Consultor } from '../bd/conexion.js';
import { ErrorParaUsuario } from '../errores.js';
import { REGLAS_MONEDAS } from '../monedas/reglas.js';
import { progresoDesdeXp } from '../progreso/niveles.js';
import type { UsuarioPublico } from '../protocolo.js';
import { hashearContrasena, verificarContrasena } from './contrasenas.js';

export interface Usuario {
  id: number;
  nombre: string;
  monedas: number;
  xp: number;
}

const COLUMNAS = 'id, nombre, monedas, xp';

/** Lo que se le manda a la app: la fila de la base de datos + el nivel calculado. */
export function usuarioPublico(u: Usuario): UsuarioPublico {
  return { id: u.id, nombre: u.nombre, monedas: u.monedas, ...progresoDesdeXp(u.xp) };
}

export async function registrar(bd: BaseDatos, nombre: string, contrasena: string): Promise<Usuario> {
  const hash = await hashearContrasena(contrasena);
  try {
    // Crear el usuario y anotar el regalo de bienvenida van juntos en una transacción.
    return await bd.transaccion(async (tx) => {
      const [usuario] = await tx.consultar<Usuario>(
        `INSERT INTO usuarios (nombre, hash_contrasena, monedas) VALUES ($1, $2, $3) RETURNING ${COLUMNAS}`,
        [nombre, hash, REGLAS_MONEDAS.regaloBienvenida],
      );
      await tx.consultar(
        `INSERT INTO movimientos (usuario_id, cantidad, motivo, saldo_despues) VALUES ($1, $2, 'registro', $2)`,
        [usuario!.id, REGLAS_MONEDAS.regaloBienvenida],
      );
      return usuario!;
    });
  } catch (e) {
    // 23505 = violación de índice único (el nombre ya existe).
    if ((e as { code?: string }).code === '23505') throw new ErrorParaUsuario('Ese nombre ya está en uso.', 409);
    throw e;
  }
}

export async function iniciarSesion(bd: Consultor, nombre: string, contrasena: string): Promise<Usuario> {
  const [fila] = await bd.consultar<Usuario & { hash_contrasena: string }>(
    `SELECT ${COLUMNAS}, hash_contrasena FROM usuarios WHERE lower(nombre) = lower($1)`,
    [nombre],
  );
  // Mismo mensaje si no existe el usuario o si la contraseña está mal:
  // así no le decimos a un atacante qué nombres existen.
  if (!fila || !(await verificarContrasena(contrasena, fila.hash_contrasena))) {
    throw new ErrorParaUsuario('Usuario o contraseña incorrectos.', 401);
  }
  return { id: fila.id, nombre: fila.nombre, monedas: fila.monedas, xp: fila.xp };
}

export async function buscarUsuario(bd: Consultor, id: number): Promise<Usuario | null> {
  const [u] = await bd.consultar<Usuario>(`SELECT ${COLUMNAS} FROM usuarios WHERE id = $1`, [id]);
  return u ?? null;
}
