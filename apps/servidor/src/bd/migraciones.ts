/**
 * MIGRACIONES: los cambios a la estructura de la base de datos, en orden.
 *
 * Nunca se edita una migración que ya se aplicó: si hace falta cambiar algo,
 * se agrega una NUEVA al final. La tabla `migraciones` recuerda cuáles ya
 * se aplicaron, así cada una corre una sola vez en cada base de datos.
 */
import type { BaseDatos } from './conexion.js';

const MIGRACIONES: readonly { nombre: string; sql: string }[] = [
  {
    nombre: '001_usuarios_monedas_partidas',
    sql: /* sql */ `
      CREATE TABLE usuarios (
        id                 INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        nombre             TEXT NOT NULL CHECK (length(nombre) BETWEEN 3 AND 20),
        hash_contrasena    TEXT NOT NULL,
        -- La base de datos misma impide saldos negativos: si un UPDATE intentara
        -- dejar monedas < 0, falla y la transacción entera se deshace.
        monedas            INTEGER NOT NULL DEFAULT 0 CHECK (monedas >= 0),
        ultimo_bono_diario DATE,
        ultimo_rescate     TIMESTAMPTZ,
        creado_en          TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      -- "Ana" y "ana" no pueden existir a la vez.
      CREATE UNIQUE INDEX usuarios_nombre_unico ON usuarios (lower(nombre));

      CREATE TABLE partidas (
        id             INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        codigo_mesa    TEXT NOT NULL,
        modo           TEXT NOT NULL CHECK (modo IN ('2v2', '1v1', 'pintintin')),
        apuesta        INTEGER NOT NULL CHECK (apuesta >= 0),
        bote           INTEGER NOT NULL CHECK (bote >= 0),
        comision       INTEGER CHECK (comision >= 0),
        estado         TEXT NOT NULL DEFAULT 'jugando' CHECK (estado IN ('jugando', 'terminada', 'cancelada')),
        equipo_ganador INTEGER,
        iniciada_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
        terminada_en   TIMESTAMPTZ
      );

      CREATE TABLE partida_jugadores (
        partida_id INTEGER NOT NULL REFERENCES partidas (id),
        usuario_id INTEGER NOT NULL REFERENCES usuarios (id),
        asiento    INTEGER NOT NULL,
        equipo     INTEGER NOT NULL,
        PRIMARY KEY (partida_id, usuario_id)
      );

      -- Libro contable: cada cambio de monedas queda anotado con su motivo.
      -- La suma de los movimientos de un usuario SIEMPRE es igual a su saldo.
      CREATE TABLE movimientos (
        id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        usuario_id    INTEGER NOT NULL REFERENCES usuarios (id),
        cantidad      INTEGER NOT NULL CHECK (cantidad <> 0),
        motivo        TEXT NOT NULL CHECK (motivo IN ('registro', 'entrada', 'premio', 'bono_diario', 'rescate', 'reembolso')),
        partida_id    INTEGER REFERENCES partidas (id),
        saldo_despues INTEGER NOT NULL,
        creado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX movimientos_por_usuario ON movimientos (usuario_id, creado_en DESC);
    `,
  },
  {
    nombre: '002_experiencia',
    sql: /* sql */ `
      -- Experiencia acumulada: el nivel se calcula a partir de ella (no se guarda).
      ALTER TABLE usuarios ADD COLUMN xp INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0);
      ALTER TABLE partidas ADD COLUMN ciudad TEXT;
    `,
  },
];

export async function migrar(bd: BaseDatos): Promise<string[]> {
  await bd.ejecutarScript(`
    CREATE TABLE IF NOT EXISTS migraciones (
      nombre      TEXT PRIMARY KEY,
      aplicada_en TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  const hechas = new Set((await bd.consultar<{ nombre: string }>('SELECT nombre FROM migraciones')).map((f) => f.nombre));

  const aplicadas: string[] = [];
  for (const m of MIGRACIONES) {
    if (hechas.has(m.nombre)) continue;
    // Cada migración + su registro van en una transacción: o se aplica entera o nada.
    await bd.transaccion(async (tx) => {
      for (const sentencia of separarSentencias(m.sql)) await tx.consultar(sentencia);
      await tx.consultar('INSERT INTO migraciones (nombre) VALUES ($1)', [m.nombre]);
    });
    aplicadas.push(m.nombre);
  }
  return aplicadas;
}

/** Separa un script en sentencias (por ";"), quitando comentarios. Suficiente para nuestras migraciones. */
function separarSentencias(sql: string): string[] {
  return sql
    .split('\n')
    .map((linea) => linea.replace(/--.*$/, ''))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
}
