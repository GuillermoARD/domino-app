/**
 * Ayudas para DIBUJAR la partida. No deciden nada del juego (eso lo hace el
 * servidor); solo traducen el estado a cosas de pantalla.
 *
 * Nota: aquí solo importamos TIPOS de @domino/juego (`import type`). Así la app
 * no carga la lógica del juego: toda la validación vive en el servidor.
 */
import { useEffect, useState } from 'react';
import type { Ficha, Mesa, ModoJuego } from '@domino/juego';
import type { EstadoParaJugador } from '@domino/servidor/protocolo';

export type Sitio = 'abajo' | 'izq' | 'arriba' | 'der';

/**
 * Dónde se ve cada jugador, contando desde ti (0 = tú, 1 = el siguiente en turno...).
 * El turno va hacia tu derecha, como se juega en RD.
 */
const SITIOS: Record<ModoJuego, readonly Sitio[]> = {
  '2v2': ['abajo', 'der', 'arriba', 'izq'],
  '1v1': ['abajo', 'arriba'],
  pintintin: ['abajo', 'der', 'izq'],
};

export function sitioDe(modo: ModoJuego, asiento: number, yo: number): Sitio {
  const n = SITIOS[modo].length;
  return SITIOS[modo][(asiento - yo + n) % n]!;
}

export function nombreEquipo(estado: EstadoParaJugador, equipo: number): string {
  if (estado.mesa.config.modo === '2v2') return equipo === estado.miEquipo ? 'Nosotros' : 'Ellos';
  if (equipo === estado.miEquipo) return 'Tú';
  return estado.mesa.asientos[equipo]?.nombre ?? `Jugador ${equipo + 1}`;
}

export function nombreJugador(estado: EstadoParaJugador, asiento: number): string {
  if (asiento === estado.vista.yo) return 'Tú';
  return estado.mesa.asientos[asiento]?.nombre ?? `Jugador ${asiento + 1}`;
}

export const mismaFicha = (x: Ficha, y: Ficha) => x.a === y.a && x.b === y.b;

export function puntas(mesa: Mesa): { izquierda: number; derecha: number } | null {
  const primera = mesa.fichas[0];
  const ultima = mesa.fichas.at(-1);
  return primera && ultima ? { izquierda: primera.izq, derecha: ultima.der } : null;
}

/** Iniciales para el avatar: "José Luis" → "JL". */
export function iniciales(nombre: string): string {
  const partes = nombre.trim().split(/\s+/);
  return ((partes[0]?.[0] ?? '') + (partes[1]?.[0] ?? partes[0]?.[1] ?? '')).toUpperCase();
}

/** Segundos que faltan hasta `momento` (se actualiza solo). null si no hay reloj. */
export function useSegundosRestantes(momento: number | null): number | null {
  const [segundos, setSegundos] = useState<number | null>(null);
  useEffect(() => {
    if (momento === null) return;
    // Calculamos con la hora de AHORA (no una guardada de antes), apenas cambia el turno
    // y luego 4 veces por segundo.
    const calcular = () => setSegundos(Math.max(0, Math.ceil((momento - Date.now()) / 1000)));
    calcular();
    const t = setInterval(calcular, 250);
    return () => clearInterval(t);
  }, [momento]);
  return momento === null ? null : segundos;
}
