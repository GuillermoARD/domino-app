/**
 * La salida: quién pone la primera ficha de la mano.
 *
 * - Primera mano de la partida: sale quien tenga el doble más alto, y
 *   está OBLIGADO a jugarlo. En 2v2 siempre es el doble seis (están todas
 *   las fichas repartidas). En 1v1 y pintintín el doble seis puede estar
 *   en el pozo, así que se busca el siguiente doble más alto.
 *   Si nadie tiene dobles, sale la ficha que más puntos tenga.
 *   (PENDIENTE de confirmar con el dueño del proyecto.)
 * - Manos siguientes: sale el ganador de la mano anterior, con la ficha que quiera.
 */
import { esDoble, puntos, type Ficha } from './fichas.js';

export interface SalidaObligada {
  readonly jugador: number;
  readonly ficha: Ficha;
}

/** Ordena para la salida: primero los dobles (del más alto al más bajo), luego el resto por puntos. */
function prioridad(f: Ficha): number {
  // Los dobles suman 100 extra para ir siempre delante. 6-6 → 112, 0-0 → 100, 6-5 → 11.
  return (esDoble(f) ? 100 : 0) + puntos(f);
}

/** Para la PRIMERA mano: quién sale y con qué ficha. */
export function salidaPrimeraMano(manos: readonly (readonly Ficha[])[]): SalidaObligada {
  let mejor: SalidaObligada | null = null;
  manos.forEach((mano, jugador) => {
    for (const ficha of mano) {
      if (!mejor || prioridad(ficha) > prioridad(mejor.ficha)) {
        mejor = { jugador, ficha };
      }
    }
  });
  if (!mejor) throw new Error('No hay fichas repartidas.');
  return mejor;
}
