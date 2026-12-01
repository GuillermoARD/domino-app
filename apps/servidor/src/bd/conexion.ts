/**
 * Conexión a PostgreSQL.
 *
 * Definimos una interfaz pequeña (`BaseDatos`) y dos implementaciones:
 * - `pg`: un PostgreSQL de verdad (producción, o tu PC con Postgres instalado).
 *   Se usa cuando existe la variable DATABASE_URL.
 * - PGlite: PostgreSQL compilado a WebAssembly que corre DENTRO de Node.
 *   Es Postgres real (mismo SQL), sin instalar nada. Lo usamos en los tests
 *   y en desarrollo si no tienes Postgres.
 *
 * El resto del servidor solo conoce `BaseDatos`, así que no le importa cuál es.
 */
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

/** Algo a lo que se le pueden hacer consultas (la base de datos o una transacción). */
export interface Consultor {
  /** Ejecuta UNA consulta con parámetros ($1, $2...) y devuelve las filas. */
  consultar<T extends object>(sql: string, parametros?: unknown[]): Promise<T[]>;
}

export interface BaseDatos extends Consultor {
  /**
   * Ejecuta `fn` dentro de una transacción: o se guardan TODOS los cambios,
   * o (si algo lanza un error) no se guarda NINGUNO.
   */
  transaccion<R>(fn: (tx: Consultor) => Promise<R>): Promise<R>;
  /** Ejecuta un script con varias sentencias (para las migraciones). Sin parámetros. */
  ejecutarScript(sql: string): Promise<void>;
  cerrar(): Promise<void>;
}

/**
 * - Con `url` (ej. "postgres://usuario:clave@localhost:5432/domino") → Postgres real.
 * - Sin `url` → PGlite. `carpeta` = dónde guardar los datos; sin carpeta, solo en memoria.
 */
export async function crearBaseDatos(
  opciones: { url?: string | undefined; carpeta?: string; esquema?: string } = {},
): Promise<BaseDatos> {
  return opciones.url ? conPg(opciones.url, opciones.esquema) : await conPglite(opciones.carpeta);
}

function conPg(url: string, esquema?: string): BaseDatos {
  // Un "pool" mantiene varias conexiones abiertas y las reparte entre las consultas.
  const pool = new pg.Pool({ connectionString: url });
  // Solo para tests con Postgres real: cada archivo de tests usa su propio esquema.
  if (esquema) pool.on('connect', (c) => void c.query(`SET search_path TO ${esquema}`));
  const consultarCon = (c: pg.Pool | pg.PoolClient): Consultor['consultar'] =>
    async (sql, parametros = []) => (await c.query(sql, parametros)).rows;

  return {
    consultar: consultarCon(pool),
    async transaccion(fn) {
      // Una transacción tiene que usar SIEMPRE la misma conexión.
      const cliente = await pool.connect();
      try {
        await cliente.query('BEGIN');
        const r = await fn({ consultar: consultarCon(cliente) });
        await cliente.query('COMMIT');
        return r;
      } catch (e) {
        await cliente.query('ROLLBACK');
        throw e;
      } finally {
        cliente.release();
      }
    },
    async ejecutarScript(sql) {
      await pool.query(sql);
    },
    cerrar: () => pool.end(),
  };
}

async function conPglite(carpeta?: string): Promise<BaseDatos> {
  const db = carpeta ? new PGlite(carpeta) : new PGlite();
  await db.waitReady;
  return {
    async consultar(sql, parametros = []) {
      return (await db.query(sql, parametros)).rows as never;
    },
    transaccion: (fn) =>
      db.transaction((tx) => fn({ consultar: async (sql, parametros = []) => (await tx.query(sql, parametros)).rows as never })),
    async ejecutarScript(sql) {
      await db.exec(sql);
    },
    cerrar: () => db.close(),
  };
}
