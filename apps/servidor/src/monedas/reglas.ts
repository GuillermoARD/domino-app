/** Las reglas de la economía del juego, en un solo lugar para poder ajustarlas. */
export const REGLAS_MONEDAS = {
  /** Monedas al crear la cuenta. */
  regaloBienvenida: 1000,
  /** Bono diario (una vez por día, según la hora de RD). */
  bonoDiario: 100,
  /** Bono de rescate: si tienes menos de `rescateSiMenosDe`, te damos `rescate` (una vez cada 24 h). */
  rescate: 300,
  rescateSiMenosDe: 100,
  /** Lo que se queda la casa del bote (10 %). */
  comision: 0.1,
  /** Apuestas permitidas en mesas privadas. */
  apuestaMaxima: 10_000,
  zonaHoraria: 'America/Santo_Domingo',
} as const;

/** Reparte un bote: comisión para la casa y el resto, en partes iguales, para los ganadores. */
export function repartirBote(bote: number, ganadores: number): { premioPorJugador: number; comision: number } {
  if (ganadores <= 0) throw new Error('Tiene que haber al menos un ganador.');
  const paraGanadores = bote - Math.floor(bote * REGLAS_MONEDAS.comision);
  // Todo en enteros: si no se divide exacto, la moneda que sobra va a la casa.
  const premioPorJugador = Math.floor(paraGanadores / ganadores);
  return { premioPorJugador, comision: bote - premioPorJugador * ganadores };
}
