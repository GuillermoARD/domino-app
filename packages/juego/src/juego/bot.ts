/**
 * Un bot sencillo que decide su jugada SOLO con la vista del jugador.
 *
 * Usa únicamente lo que un jugador humano podría ver (su mano, la mesa,
 * cuántas fichas tiene cada uno). Así el bot nunca hace trampa, y el mismo
 * código sirve para:
 *   - jugar por alguien que se desconectó o se le acabó el tiempo,
 *   - el modo "contra la IA".
 *
 * Estrategia (la que usa un jugador de barrio decente):
 *   1. Si lleva, juega la ficha con mejor puntuación:
 *      - Soltar dobles pronto (son difíciles de colocar después): +10.
 *      - Soltar fichas de muchos puntos (si se tranca, pesan menos en la mano).
 *      - Dejar en la mesa un número que me queda en la mano (para seguir llevando): +3 por cada ficha mía con ese número.
 *   2. Si no lleva: roba si puede; si no, pasa.
 */
import { esDoble, puntos, type Ficha, type Valor } from './fichas.js';
import type { Accion } from './estado-mano.js';
import { puntas, type Jugada } from './mesa.js';
import type { VistaJugador } from './vista.js';

export function elegirAccion(vista: VistaJugador): Accion {
  const mejor = mejorJugada(vista);
  if (mejor) return { tipo: 'jugar', jugada: mejor };
  if (vista.puedoRobar) return { tipo: 'robar' };
  return { tipo: 'pasar' };
}

function mejorJugada(vista: VistaJugador): Jugada | null {
  let mejor: Jugada | null = null;
  let mejorPuntaje = -Infinity;
  for (const jugada of vista.misJugadas) {
    const p = puntajeJugada(vista, jugada);
    if (p > mejorPuntaje) {
      mejor = jugada;
      mejorPuntaje = p;
    }
  }
  return mejor;
}

/** Qué tan buena es una jugada. Más alto = mejor. Exportada para poder testearla. */
export function puntajeJugada(vista: VistaJugador, jugada: Jugada): number {
  const { ficha, lado } = jugada;
  let puntaje = puntos(ficha);
  if (esDoble(ficha)) puntaje += 10;

  // ¿Qué número queda en esa punta después de jugar?
  const nuevaPunta = puntaQueDeja(vista, jugada);
  const resto = quitarUna(vista.miMano, ficha);
  const meQuedanDeEseNumero = resto.filter((f) => f.a === nuevaPunta || f.b === nuevaPunta).length;
  puntaje += 3 * meQuedanDeEseNumero;

  // Desempate estable: preferir la derecha (solo importa si todo lo demás es igual).
  if (lado === 'derecha') puntaje += 0.01;
  return puntaje;
}

function puntaQueDeja(vista: VistaJugador, { ficha, lado }: Jugada): Valor {
  const p = puntas(vista.mesa);
  if (!p) return ficha.b; // mesa vacía: queda expuesto el otro lado (da igual cuál)
  const tocando = lado === 'izquierda' ? p.izquierda : p.derecha;
  return ficha.a === tocando ? ficha.b : ficha.a;
}

function quitarUna(mano: readonly Ficha[], f: Ficha): Ficha[] {
  const i = mano.findIndex((m) => m.a === f.a && m.b === f.b);
  return i === -1 ? [...mano] : [...mano.slice(0, i), ...mano.slice(i + 1)];
}
