import { describe, it, expect } from 'vitest';
import { ficha } from './fichas.js';
import {
  colocar,
  esJugadaValida,
  jugadasPosibles,
  ladosValidos,
  mesaVacia,
  puntas,
  type Jugada,
  type Mesa,
} from './mesa.js';

/** Ayuda para los tests: juega varias fichas seguidas. */
function jugarVarias(...jugadas: Jugada[]): Mesa {
  return jugadas.reduce(colocar, mesaVacia());
}

/** Muestra la mesa como texto, ej. "[1|6][6|6][6|3]". Hace los tests fáciles de leer. */
function dibujar(mesa: Mesa): string {
  return mesa.fichas.map((f) => `[${f.izq}|${f.der}]`).join('');
}

describe('mesa vacía', () => {
  it('no tiene puntas', () => {
    expect(puntas(mesaVacia())).toBeNull();
  });

  it('acepta cualquier ficha', () => {
    const mesa = colocar(mesaVacia(), { ficha: ficha(6, 6), lado: 'derecha' });
    expect(dibujar(mesa)).toBe('[6|6]');
    expect(puntas(mesa)).toEqual({ izquierda: 6, derecha: 6 });
  });
});

describe('colocar', () => {
  it('gira la ficha para que pegue por la derecha', () => {
    const mesa = jugarVarias(
      { ficha: ficha(6, 6), lado: 'derecha' },
      { ficha: ficha(3, 6), lado: 'derecha' }, // el 3-6 se pone como [6|3]
    );
    expect(dibujar(mesa)).toBe('[6|6][6|3]');
    expect(puntas(mesa)).toEqual({ izquierda: 6, derecha: 3 });
  });

  it('gira la ficha para que pegue por la izquierda', () => {
    const mesa = jugarVarias(
      { ficha: ficha(6, 6), lado: 'derecha' },
      { ficha: ficha(1, 6), lado: 'izquierda' }, // queda como [1|6]
    );
    expect(dibujar(mesa)).toBe('[1|6][6|6]');
    expect(puntas(mesa)).toEqual({ izquierda: 1, derecha: 6 });
  });

  it('una partida corta queda bien encadenada', () => {
    const mesa = jugarVarias(
      { ficha: ficha(6, 6), lado: 'derecha' },
      { ficha: ficha(6, 3), lado: 'derecha' },
      { ficha: ficha(6, 1), lado: 'izquierda' },
      { ficha: ficha(3, 3), lado: 'derecha' },
      { ficha: ficha(1, 0), lado: 'izquierda' },
    );
    expect(dibujar(mesa)).toBe('[0|1][1|6][6|6][6|3][3|3]');
    // Cada ficha toca a la siguiente con el mismo número:
    for (let i = 1; i < mesa.fichas.length; i++) {
      expect(mesa.fichas[i - 1]!.der).toBe(mesa.fichas[i]!.izq);
    }
  });

  it('no modifica la mesa anterior (inmutable)', () => {
    const antes = colocar(mesaVacia(), { ficha: ficha(6, 6), lado: 'derecha' });
    colocar(antes, { ficha: ficha(6, 2), lado: 'derecha' });
    expect(dibujar(antes)).toBe('[6|6]');
  });

  it('lanza error si la ficha no pega', () => {
    const mesa = colocar(mesaVacia(), { ficha: ficha(6, 6), lado: 'derecha' });
    expect(() => colocar(mesa, { ficha: ficha(2, 3), lado: 'derecha' })).toThrow(/no pega/);
  });

  it('lanza error si pega en un lado pero la pones en el otro', () => {
    const mesa = jugarVarias(
      { ficha: ficha(6, 6), lado: 'derecha' },
      { ficha: ficha(6, 3), lado: 'derecha' }, // puntas: 6 y 3
    );
    expect(() => colocar(mesa, { ficha: ficha(3, 1), lado: 'izquierda' })).toThrow();
  });
});

describe('ladosValidos y jugadasPosibles', () => {
  const mesa = jugarVarias(
    { ficha: ficha(6, 6), lado: 'derecha' },
    { ficha: ficha(6, 3), lado: 'derecha' }, // puntas: 6 y 3
  );

  it('dice en qué lados pega cada ficha', () => {
    expect(ladosValidos(mesa, ficha(6, 2))).toEqual(['izquierda']);
    expect(ladosValidos(mesa, ficha(3, 0))).toEqual(['derecha']);
    expect(ladosValidos(mesa, ficha(3, 6))).toEqual(['izquierda', 'derecha']); // pega en las dos
    expect(ladosValidos(mesa, ficha(1, 2))).toEqual([]);
  });

  it('esJugadaValida coincide con ladosValidos', () => {
    expect(esJugadaValida(mesa, { ficha: ficha(6, 2), lado: 'izquierda' })).toBe(true);
    expect(esJugadaValida(mesa, { ficha: ficha(6, 2), lado: 'derecha' })).toBe(false);
  });

  it('lista todas las jugadas de una mano', () => {
    const mano = [ficha(6, 2), ficha(1, 2), ficha(3, 0)];
    expect(jugadasPosibles(mesa, mano)).toEqual([
      { ficha: ficha(6, 2), lado: 'izquierda' },
      { ficha: ficha(3, 0), lado: 'derecha' },
    ]);
  });

  it('si no lleva nada, no hay jugadas (le toca pasar o robar)', () => {
    expect(jugadasPosibles(mesa, [ficha(1, 2), ficha(0, 4)])).toEqual([]);
  });
});
