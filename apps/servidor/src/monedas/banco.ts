/**
 * El BANCO: todo lo que mueve monedas.
 *
 * Reglas de oro:
 * 1. Cada operación es una TRANSACCIÓN: o pasa todo, o no pasa nada.
 *    (Ej.: si a uno de los 4 jugadores no le alcanza para la entrada,
 *    no se le cobra a NINGUNO.)
 * 2. Cada cambio de saldo se anota en `movimientos` (el libro contable).
 * 3. Las condiciones van DENTRO del UPDATE (`WHERE monedas >= $2`, `WHERE ... no cobrado hoy`).
 *    Así, si llegan dos peticiones a la vez, la base de datos garantiza que solo
 *    una gana. Revisar primero con un SELECT y luego actualizar NO es seguro.
 */
import type { ModoJuego } from '@domino/juego';
import type { BaseDatos, Consultor } from '../bd/conexion.js';
import { ErrorParaUsuario } from '../errores.js';
import { REGLAS_XP } from '../progreso/niveles.js';
import { REGLAS_MONEDAS, repartirBote } from './reglas.js';

type Motivo = 'entrada' | 'premio' | 'bono_diario' | 'rescate' | 'reembolso';

/** Suma (o resta, si `cantidad` < 0) y lo anota. Devuelve el saldo nuevo, o null si no alcanzaba. */
async function mover(tx: Consultor, usuarioId: number, cantidad: number, motivo: Motivo, partidaId: number | null = null): Promise<number | null> {
  const [fila] = await tx.consultar<{ monedas: number }>(
    // Si es un cobro, solo se actualiza si alcanza. Si no alcanza, no devuelve filas.
    `UPDATE usuarios SET monedas = monedas + $2 WHERE id = $1 AND monedas + $2 >= 0 RETURNING monedas`,
    [usuarioId, cantidad],
  );
  if (!fila) return null;
  await tx.consultar(
    `INSERT INTO movimientos (usuario_id, cantidad, motivo, partida_id, saldo_despues) VALUES ($1, $2, $3, $4, $5)`,
    [usuarioId, cantidad, motivo, partidaId, fila.monedas],
  );
  return fila.monedas;
}

export interface JugadorPartida {
  usuarioId: number;
  nombre: string;
  asiento: number;
  equipo: number;
}

export interface SaldoNuevo {
  usuarioId: number;
  monedas: number;
}

export class Banco {
  constructor(private readonly bd: BaseDatos) {}

  async saldo(usuarioId: number): Promise<number> {
    const [f] = await this.bd.consultar<{ monedas: number }>('SELECT monedas FROM usuarios WHERE id = $1', [usuarioId]);
    return f?.monedas ?? 0;
  }

  /**
   * Al empezar la partida: registra la partida y cobra la entrada a todos.
   * Devuelve el id de la partida y los saldos nuevos.
   */
  async cobrarEntradas(
    codigoMesa: string,
    modo: ModoJuego,
    apuesta: number,
    jugadores: readonly JugadorPartida[],
    ciudad: string | null = null,
  ): Promise<{ partidaId: number; saldos: SaldoNuevo[] }> {
    return this.bd.transaccion(async (tx) => {
      const [p] = await tx.consultar<{ id: number }>(
        `INSERT INTO partidas (codigo_mesa, modo, apuesta, bote, ciudad) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [codigoMesa, modo, apuesta, apuesta * jugadores.length, ciudad],
      );
      const partidaId = p!.id;
      const saldos: SaldoNuevo[] = [];
      for (const j of jugadores) {
        await tx.consultar(`INSERT INTO partida_jugadores (partida_id, usuario_id, asiento, equipo) VALUES ($1, $2, $3, $4)`, [
          partidaId,
          j.usuarioId,
          j.asiento,
          j.equipo,
        ]);
        if (apuesta === 0) continue;
        const monedas = await mover(tx, j.usuarioId, -apuesta, 'entrada', partidaId);
        // Lanzar dentro de la transacción la deshace entera: nadie paga.
        if (monedas === null) throw new ErrorParaUsuario(`${j.nombre} no tiene monedas suficientes para la entrada.`, 409);
        saldos.push({ usuarioId: j.usuarioId, monedas });
      }
      return { partidaId, saldos };
    });
  }

  /**
   * Al terminar: la casa se queda su comisión y el resto se reparte entre el equipo ganador.
   * Además, todos ganan experiencia (los ganadores, un poco más).
   * Si se llama dos veces para la misma partida, la segunda no hace nada (no se paga doble).
   */
  async pagarPremio(partidaId: number, equipoGanador: number): Promise<SaldoNuevo[]> {
    return this.bd.transaccion(async (tx) => {
      const ganadores = await tx.consultar<{ usuario_id: number }>(
        `SELECT usuario_id FROM partida_jugadores WHERE partida_id = $1 AND equipo = $2 ORDER BY asiento`,
        [partidaId, equipoGanador],
      );
      const [p] = await tx.consultar<{ bote: number }>(`SELECT bote FROM partidas WHERE id = $1 AND estado = 'jugando'`, [partidaId]);
      if (!p || ganadores.length === 0) return [];

      const { premioPorJugador, comision } = repartirBote(p.bote, ganadores.length);
      // El "AND estado = 'jugando'" es el candado contra pagar dos veces.
      const cerrada = await tx.consultar(
        `UPDATE partidas SET estado = 'terminada', comision = $2, equipo_ganador = $3, terminada_en = now()
         WHERE id = $1 AND estado = 'jugando' RETURNING id`,
        [partidaId, comision, equipoGanador],
      );
      if (cerrada.length === 0) return [];

      // Experiencia para todos los de la partida, en una sola consulta (UPDATE ... FROM = UPDATE con JOIN).
      await tx.consultar(
        `UPDATE usuarios u SET xp = u.xp + $2 + CASE WHEN pj.equipo = $3 THEN $4 ELSE 0 END
         FROM partida_jugadores pj
         WHERE pj.partida_id = $1 AND pj.usuario_id = u.id`,
        [partidaId, REGLAS_XP.porPartida, equipoGanador, REGLAS_XP.extraPorGanar],
      );

      const saldos: SaldoNuevo[] = [];
      if (premioPorJugador > 0) {
        for (const g of ganadores) {
          saldos.push({ usuarioId: g.usuario_id, monedas: (await mover(tx, g.usuario_id, premioPorJugador, 'premio', partidaId))! });
        }
      }
      return saldos;
    });
  }

  /**
   * Si el servidor se apagó en medio de partidas, al arrancar devolvemos las entradas
   * de las que quedaron a medias (en memoria se perdieron, el dinero no).
   */
  async reembolsarPartidasColgadas(): Promise<number> {
    return this.bd.transaccion(async (tx) => {
      const colgadas = await tx.consultar<{ id: number; apuesta: number }>(
        `UPDATE partidas SET estado = 'cancelada', terminada_en = now() WHERE estado = 'jugando' RETURNING id, apuesta`,
      );
      for (const p of colgadas) {
        if (p.apuesta === 0) continue;
        const jugadores = await tx.consultar<{ usuario_id: number }>(`SELECT usuario_id FROM partida_jugadores WHERE partida_id = $1`, [p.id]);
        for (const j of jugadores) await mover(tx, j.usuario_id, p.apuesta, 'reembolso', p.id);
      }
      return colgadas.length;
    });
  }

  /** Bono diario: una vez por día (día de RD). Lanza error si ya lo cobró hoy. */
  async cobrarBonoDiario(usuarioId: number): Promise<number> {
    return this.bd.transaccion(async (tx) => {
      const hoy = `(now() AT TIME ZONE '${REGLAS_MONEDAS.zonaHoraria}')::date`;
      const marcado = await tx.consultar(
        `UPDATE usuarios SET ultimo_bono_diario = ${hoy}
         WHERE id = $1 AND (ultimo_bono_diario IS NULL OR ultimo_bono_diario < ${hoy}) RETURNING id`,
        [usuarioId],
      );
      if (marcado.length === 0) throw new ErrorParaUsuario('Ya cobraste el bono de hoy. Vuelve mañana.', 409);
      return (await mover(tx, usuarioId, REGLAS_MONEDAS.bonoDiario, 'bono_diario'))!;
    });
  }

  /** Bono de rescate: si te quedaste casi sin monedas. Una vez cada 24 horas. */
  async cobrarRescate(usuarioId: number): Promise<number> {
    return this.bd.transaccion(async (tx) => {
      const marcado = await tx.consultar(
        `UPDATE usuarios SET ultimo_rescate = now()
         WHERE id = $1 AND monedas < $2 AND (ultimo_rescate IS NULL OR ultimo_rescate < now() - interval '24 hours')
         RETURNING id`,
        [usuarioId, REGLAS_MONEDAS.rescateSiMenosDe],
      );
      if (marcado.length === 0) {
        throw new ErrorParaUsuario(`El rescate es para quien tiene menos de ${REGLAS_MONEDAS.rescateSiMenosDe} monedas, una vez al día.`, 409);
      }
      return (await mover(tx, usuarioId, REGLAS_MONEDAS.rescate, 'rescate'))!;
    });
  }

  /** Qué bonos puede cobrar ahora (para mostrar los botones en la app). */
  async bonosDisponibles(usuarioId: number): Promise<{ bonoDiario: boolean; rescate: boolean }> {
    const [f] = await this.bd.consultar<{ bono_diario: boolean; rescate: boolean }>(
      `SELECT
         (ultimo_bono_diario IS NULL OR ultimo_bono_diario < (now() AT TIME ZONE '${REGLAS_MONEDAS.zonaHoraria}')::date) AS bono_diario,
         (monedas < $2 AND (ultimo_rescate IS NULL OR ultimo_rescate < now() - interval '24 hours')) AS rescate
       FROM usuarios WHERE id = $1`,
      [usuarioId, REGLAS_MONEDAS.rescateSiMenosDe],
    );
    return { bonoDiario: f?.bono_diario ?? false, rescate: f?.rescate ?? false };
  }
}
