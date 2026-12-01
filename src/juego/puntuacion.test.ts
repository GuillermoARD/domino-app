import { describe, it, expect } from 'vitest';
import { ficha, type Ficha } from './fichas.js';
import { crearConfig, type ModoJuego, type OpcionesConfig } from './modos.js';
import { aplicarAccion, iniciarMano, type Accion, type EstadoMano } from './estado-mano.js';
import { equipoDe, puntuarMano } from './puntuacion.js';

const der = (f: Ficha): Accion => ({ tipo: 'jugar', jugada: { ficha: f, lado: 'derecha' } });
const izq = (f: Ficha): Accion => ({ tipo: 'jugar', jugada: { ficha: f, lado: 'izquierda' } });
const PASAR: Accion = { tipo: 'pasar' };

/**
 * Juega una mano preparada. Siempre sale el jugador 0 y el turno va en orden,
 * así que cada acción de la lista es del jugador al que le toca.
 */
function jugarMano(
  modo: ModoJuego,
  manos: Ficha[][],
  acciones: Accion[],
  opciones: OpcionesConfig = {},
): EstadoMano {
  let e = iniciarMano(crearConfig(modo, opciones), { manos, pozo: [] }, { tipo: 'libre', jugador: 0 });
  for (const a of acciones) e = aplicarAccion(e, e.turno, a);
  return e;
}

describe('equipos', () => {
  it('en 2v2 los asientos 0 y 2 son un equipo, 1 y 3 el otro', () => {
    expect([0, 1, 2, 3].map((j) => equipoDe('2v2', j))).toEqual([0, 1, 0, 1]);
  });
  it('en pintintín cada uno es su propio equipo', () => {
    expect([0, 1, 2].map((j) => equipoDe('pintintin', j))).toEqual([0, 1, 2]);
  });
});

describe('dominada', () => {
  it('el ganador se lleva los puntos que quedan en las manos', () => {
    const e = jugarMano(
      '1v1',
      [
        [ficha(6, 6), ficha(6, 1)],
        [ficha(6, 2), ficha(4, 5)],
      ],
      [der(ficha(6, 6)), der(ficha(6, 2)), izq(ficha(6, 1))],
    );
    expect(puntuarMano(e)).toEqual({
      tipo: 'dominada',
      ganador: 0,
      equipoGanador: 0,
      puntosFichas: 9, // el 4-5 que le quedó a J1
      bonoCapicua: 0,
      bonosPase: [],
      puntosPorEquipo: [9, 0],
    });
  });

  it('capicúa (+30) y pase (+30): J1 no va, y J0 domina con una ficha que pega en las dos puntas', () => {
    const e = jugarMano(
      '1v1',
      [
        [ficha(6, 6), ficha(5, 3), ficha(3, 6)],
        [ficha(6, 5), ficha(0, 0)],
      ],
      [
        der(ficha(6, 6)), // 6 | 6
        der(ficha(6, 5)), // 6 | 5
        der(ficha(5, 3)), // 6 | 3
        PASAR, // J1 no va → pase para J0
        der(ficha(3, 6)), // pega en el 6 y en el 3 → capicúa
      ],
    );
    const p = puntuarMano(e);
    expect(p.bonoCapicua).toBe(30);
    expect(p.bonosPase).toEqual([{ jugador: 0, puntos: 30 }]);
    expect(p.puntosFichas).toBe(0); // a J1 solo le quedó el 0-0
    expect(p.puntosPorEquipo).toEqual([60, 0]);
  });

  describe('capicúa con las dos puntas iguales', () => {
    // Solo está el 6-6 en la mesa (puntas 6 | 6) y J0 domina con el 6-1.
    const manos = [[ficha(6, 6), ficha(6, 1)], [ficha(0, 0)]];
    const acciones = [der(ficha(6, 6)), PASAR, der(ficha(6, 1))];

    it('por defecto NO cuenta', () => {
      expect(puntuarMano(jugarMano('1v1', manos, acciones)).bonoCapicua).toBe(0);
    });

    it('cuenta si se activa en la configuración', () => {
      const e = jugarMano('1v1', manos, acciones, { reglasPuntos: { capicuaConPuntasIguales: true } });
      expect(puntuarMano(e).bonoCapicua).toBe(30);
    });
  });

  it('2v2: la pareja ganadora suma TODAS las manos, y el pase cuenta cuando pasan los otros 3', () => {
    const e = jugarMano(
      '2v2',
      [[ficha(6, 6), ficha(6, 0)], [ficha(1, 1)], [ficha(2, 2)], [ficha(3, 3)]],
      [der(ficha(6, 6)), PASAR, PASAR, PASAR, der(ficha(6, 0))],
    );
    const p = puntuarMano(e);
    expect(p.puntosFichas).toBe(2 + 4 + 6); // incluye el 2-2 del compañero (J2)
    expect(p.bonosPase).toEqual([{ jugador: 0, puntos: 30 }]);
    expect(p.puntosPorEquipo).toEqual([42, 0]);
  });
});

describe('tranque en 2v2: el que tranca contra el de su derecha', () => {
  // J0 sale con 6-6, J1 tranca con el 6-5 (puntas 6 | 5, nadie tiene ni 6 ni 5).
  const acciones = [der(ficha(6, 6)), der(ficha(6, 5))];

  it('gana el de la derecha si tiene menos (aunque otro jugador tenga aún menos)', () => {
    const e = jugarMano(
      '2v2',
      [
        [ficha(6, 6), ficha(0, 0)], // J0: 0 puntos (no cuenta para decidir)
        [ficha(6, 5), ficha(4, 4)], // J1 trancó: 8
        [ficha(3, 3)], // J2, a la derecha de J1: 6
        [ficha(2, 1)], // J3: 3
      ],
      acciones,
    );
    expect(e.resultado).toEqual({ tipo: 'tranque', trancador: 1 });
    const p = puntuarMano(e);
    expect(p.ganador).toBe(2);
    expect(p.equipoGanador).toBe(0);
    expect(p.puntosFichas).toBe(0 + 8 + 6 + 3);
  });

  it('si empatan, gana el que trancó', () => {
    const e = jugarMano(
      '2v2',
      [
        [ficha(6, 6), ficha(0, 0)],
        [ficha(6, 5), ficha(4, 4)], // J1: 8
        [ficha(3, 2), ficha(2, 1)], // J2: 8
        [ficha(1, 1)],
      ],
      acciones,
    );
    const p = puntuarMano(e);
    expect(p.ganador).toBe(1);
    expect(p.equipoGanador).toBe(1);
  });
});

describe('tranque en pintintín', () => {
  const acciones = [der(ficha(6, 6)), der(ficha(6, 5))]; // J1 tranca

  it('gana el de menos puntos y se lleva lo de los otros dos', () => {
    const e = jugarMano(
      'pintintin',
      [
        [ficha(6, 6), ficha(2, 2)], // 4
        [ficha(6, 5), ficha(1, 0)], // 1
        [ficha(3, 4)], // 7
      ],
      acciones,
    );
    const p = puntuarMano(e);
    expect(p.ganador).toBe(1);
    expect(p.puntosFichas).toBe(4 + 7);
    expect(p.puntosPorEquipo).toEqual([0, 11, 0]);
  });

  it('empate con el que trancó: gana el que trancó', () => {
    const e = jugarMano(
      'pintintin',
      [
        [ficha(6, 6), ficha(2, 2)], // 4
        [ficha(6, 5), ficha(3, 1)], // 4, trancó
        [ficha(3, 4)], // 7
      ],
      acciones,
    );
    expect(puntuarMano(e).ganador).toBe(1);
  });

  it('empate entre los otros dos: gana el primero que juega después del que trancó', () => {
    const e = jugarMano(
      'pintintin',
      [
        [ficha(6, 6), ficha(2, 0)], // 2
        [ficha(6, 5), ficha(4, 4)], // 8, trancó
        [ficha(1, 1)], // 2
      ],
      acciones,
    );
    expect(puntuarMano(e).ganador).toBe(2); // después de J1 viene J2
  });
});

describe('tranque en 1v1', () => {
  const acciones = [der(ficha(6, 6)), der(ficha(6, 5))]; // J1 tranca

  it('gana el de menos puntos y se lleva lo del otro', () => {
    const e = jugarMano(
      '1v1',
      [
        [ficha(6, 6), ficha(1, 1)], // 2
        [ficha(6, 5), ficha(2, 2)], // 4
      ],
      acciones,
    );
    const p = puntuarMano(e);
    expect(p.ganador).toBe(0);
    expect(p.puntosFichas).toBe(4);
  });

  it('si empatan, gana el que trancó', () => {
    const e = jugarMano(
      '1v1',
      [
        [ficha(6, 6), ficha(2, 2)], // 4
        [ficha(6, 5), ficha(1, 3)], // 4
      ],
      acciones,
    );
    expect(puntuarMano(e).ganador).toBe(1);
  });
});

it('no se puede contar una mano que no ha terminado', () => {
  const e = jugarMano('1v1', [[ficha(6, 6), ficha(6, 1)], [ficha(6, 2)]], []);
  expect(() => puntuarMano(e)).toThrow('no ha terminado');
});
