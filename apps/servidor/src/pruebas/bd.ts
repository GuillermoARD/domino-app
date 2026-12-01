/**
 * Base de datos para tests.
 * - Por defecto: PGlite en memoria (Postgres real dentro de Node, nueva en cada llamada).
 * - Con BD_PRUEBAS_URL=postgres://...: un Postgres de verdad, con un esquema
 *   nuevo y vacío para cada llamada (así los tests no se pisan).
 */
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { crearBaseDatos, type BaseDatos } from '../bd/conexion.js';
import { migrar } from '../bd/migraciones.js';

export async function crearBdPrueba(): Promise<BaseDatos> {
  const url = process.env['BD_PRUEBAS_URL'];
  let bd: BaseDatos;
  if (!url) {
    bd = await crearBaseDatos();
  } else {
    const esquema = `prueba_${randomUUID().replaceAll('-', '')}`;
    const admin = new pg.Client({ connectionString: url });
    await admin.connect();
    await admin.query(`CREATE SCHEMA ${esquema}`);
    await admin.end();
    bd = await crearBaseDatos({ url, esquema });
  }
  await migrar(bd);
  return bd;
}
