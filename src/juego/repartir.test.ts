import { describe, it, expect } from 'vitest';
import { repartir } from './repartir.js';
import { idFicha } from './fichas.js';
import { tamanoPozo, type ModoJuego } from './modos.js';
import { aleatorioConSemilla } from '../test-utils/aleatorio-con-semilla.js';

// `it.each` corre el mismo test con cada fila de la tabla.
describe.each([
  { modo: '2v2', jugadores: 4, pozo: 0 },
  { modo: '1v1', jugadores: 2, pozo: 14 },
  { modo: 'pintintin', jugadores: 3, pozo: 7 },
] as const satisfies readonly { modo: ModoJuego; jugadores: number; pozo: number }[])(
  'repartir $modo',
  ({ modo, jugadores, pozo }) => {
    const reparto = repartir(modo, aleatorioConSemilla(123));

    it(`da ${jugadores} manos de 7 fichas`, () => {
      expect(reparto.manos).toHaveLength(jugadores);
      for (const mano of reparto.manos) expect(mano).toHaveLength(7);
    });

    it(`deja ${pozo} fichas en el pozo`, () => {
      expect(reparto.pozo).toHaveLength(pozo);
      expect(tamanoPozo(modo)).toBe(pozo);
    });

    it('usa las 28 fichas, sin repetir ni perder ninguna', () => {
      const todas = [...reparto.manos.flat(), ...reparto.pozo].map(idFicha);
      expect(todas).toHaveLength(28);
      expect(new Set(todas).size).toBe(28);
    });
  },
);

describe('repartir es aleatorio', () => {
  it('dos repartos con semillas distintas no dan las mismas manos', () => {
    const r1 = repartir('2v2', aleatorioConSemilla(1));
    const r2 = repartir('2v2', aleatorioConSemilla(2));
    expect(r1.manos).not.toEqual(r2.manos);
  });
});
