import { describe, it, expect } from 'vitest';
import { ficha } from './fichas.js';
import { crearConfig } from './modos.js';
import { aplicarAccion, iniciarMano } from './estado-mano.js';
import { vistaJugador } from './vista.js';

describe('vistaJugador (anti-trampas)', () => {
  // 1v1 con robo. J0 sale con 6-6; J1 no lleva y tiene que robar.
  let e = iniciarMano(
    crearConfig('1v1', { conRobo: true }),
    {
      manos: [
        [ficha(6, 6), ficha(1, 2)],
        [ficha(0, 0), ficha(3, 4)],
      ],
      pozo: [ficha(6, 3), ficha(5, 5)],
    },
    { tipo: 'libre', jugador: 0 },
  );
  e = aplicarAccion(e, 0, { tipo: 'jugar', jugada: { ficha: ficha(6, 6), lado: 'derecha' } });
  e = aplicarAccion(e, 1, { tipo: 'robar' }); // J1 roba el 6-3

  it('cada uno ve solo su mano y cuántas fichas tienen los demás', () => {
    const v0 = vistaJugador(e, 0);
    expect(v0.miMano).toEqual([ficha(1, 2)]);
    expect(v0.fichasPorJugador).toEqual([1, 3]);
    expect(v0.fichasEnPozo).toBe(1);
    expect(v0.manosReveladas).toBeNull();
  });

  it('no ve qué ficha robó el otro, pero sí que robó', () => {
    expect(vistaJugador(e, 0).historial.at(-1)).toEqual({ tipo: 'robo', jugador: 1 });
    expect(vistaJugador(e, 1).historial.at(-1)).toEqual({
      tipo: 'robo',
      jugador: 1,
      ficha: ficha(6, 3),
    });
  });

  it('la vista de J0 no contiene en ningún lado las fichas ocultas de J1 ni del pozo', () => {
    const texto = JSON.stringify(vistaJugador(e, 0));
    for (const oculta of [ficha(0, 0), ficha(3, 4), ficha(6, 3), ficha(5, 5)]) {
      expect(texto).not.toContain(JSON.stringify(oculta));
    }
  });

  it('solo el jugador de turno ve sus jugadas posibles', () => {
    expect(vistaJugador(e, 1).esMiTurno).toBe(true);
    // Las puntas son 6 | 6, así que el 6-3 pega en los dos lados.
    expect(vistaJugador(e, 1).misJugadas).toEqual([
      { ficha: ficha(6, 3), lado: 'izquierda' },
      { ficha: ficha(6, 3), lado: 'derecha' },
    ]);
    expect(vistaJugador(e, 0).misJugadas).toEqual([]);
  });

  it('al terminar la mano se destapan todas las fichas', () => {
    let fin = aplicarAccion(e, 1, {
      tipo: 'jugar',
      jugada: { ficha: ficha(6, 3), lado: 'derecha' },
    });
    // Puntas 6 | 3. J0 tiene 1-2 → roba 5-5 → pozo vacío y nadie lleva... J1 tiene 3-4, sí lleva.
    fin = aplicarAccion(fin, 0, { tipo: 'robar' });
    fin = aplicarAccion(fin, 0, { tipo: 'pasar' });
    fin = aplicarAccion(fin, 1, { tipo: 'jugar', jugada: { ficha: ficha(3, 4), lado: 'derecha' } });
    // Puntas 6 | 4. J0: 1-2, 5-5. J1: 0-0. Nadie lleva y no hay pozo → tranque.
    expect(fin.resultado).toEqual({ tipo: 'tranque', trancador: 1 });
    expect(vistaJugador(fin, 0).manosReveladas).toEqual(fin.manos);
  });
});
