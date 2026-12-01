import { describe, it, expect } from 'vitest';
import { ficha, idFicha } from './fichas.js';
import { repartir } from './repartir.js';
import { salidaPrimeraMano } from './salida.js';
import { aleatorioConSemilla } from '../test-utils/aleatorio-con-semilla.js';

describe('salidaPrimeraMano', () => {
  it('sale quien tiene el doble seis', () => {
    const manos = [
      [ficha(1, 2), ficha(5, 5)],
      [ficha(0, 0), ficha(6, 5)],
      [ficha(6, 6), ficha(0, 1)],
    ];
    expect(salidaPrimeraMano(manos)).toEqual({ jugador: 2, ficha: ficha(6, 6) });
  });

  it('si nadie tiene el doble seis, sale el doble más alto', () => {
    const manos = [
      [ficha(6, 5), ficha(4, 4)],
      [ficha(5, 5), ficha(0, 1)],
    ];
    expect(salidaPrimeraMano(manos)).toEqual({ jugador: 1, ficha: ficha(5, 5) });
  });

  it('un doble bajo gana a una ficha alta sin doble', () => {
    const manos = [[ficha(6, 5)], [ficha(0, 0)]];
    expect(salidaPrimeraMano(manos)).toEqual({ jugador: 1, ficha: ficha(0, 0) });
  });

  it('si nadie tiene dobles, sale la ficha con más puntos', () => {
    const manos = [[ficha(6, 4), ficha(1, 2)], [ficha(6, 5)]];
    expect(salidaPrimeraMano(manos)).toEqual({ jugador: 1, ficha: ficha(6, 5) });
  });

  it('en 2v2 siempre sale el doble seis (están las 28 fichas repartidas)', () => {
    for (let semilla = 0; semilla < 50; semilla++) {
      const { manos } = repartir('2v2', aleatorioConSemilla(semilla));
      expect(idFicha(salidaPrimeraMano(manos).ficha)).toBe('6-6');
    }
  });
});
