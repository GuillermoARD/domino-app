import { describe, it, expect } from 'vitest';
import { ficha, type Ficha } from './fichas.js';
import { crearConfig, type ModoJuego } from './modos.js';
import { repartir } from './repartir.js';
import {
  aplicarAccion,
  iniciarMano,
  JugadaInvalida,
  jugadasDelTurno,
  puedePasar,
  puedeRobar,
  type EstadoMano,
} from './estado-mano.js';
import { aleatorioConSemilla } from '../test-utils/aleatorio-con-semilla.js';

// Atajos para que los tests se lean como una partida.
const jugarDer = (f: Ficha) => ({ tipo: 'jugar', jugada: { ficha: f, lado: 'derecha' } }) as const;
const jugarIzq = (f: Ficha) => ({ tipo: 'jugar', jugada: { ficha: f, lado: 'izquierda' } }) as const;
const ROBAR = { tipo: 'robar' } as const;
const PASAR = { tipo: 'pasar' } as const;

/** Mano 1v1 con fichas elegidas a mano, saliendo el jugador 0. */
function mano1v1(manos: Ficha[][], pozo: Ficha[], conRobo: boolean): EstadoMano {
  return iniciarMano(crearConfig('1v1', { conRobo }), { manos, pozo }, { tipo: 'libre', jugador: 0 });
}

describe('iniciarMano', () => {
  it('en la primera mano sale quien tiene el doble seis, obligado a jugarlo', () => {
    const config = crearConfig('2v2');
    const reparto = repartir('2v2', aleatorioConSemilla(5));
    const estado = iniciarMano(config, reparto, { tipo: 'primera-mano' });

    expect(estado.fichaObligada).toEqual(ficha(6, 6));
    expect(estado.manos[estado.turno]).toContainEqual(ficha(6, 6));
    expect(jugadasDelTurno(estado)).toEqual([{ ficha: ficha(6, 6), lado: 'derecha' }]);
  });

  it('con salida libre empieza el jugador indicado, sin ficha obligada', () => {
    const estado = mano1v1([[ficha(1, 2)], [ficha(3, 4)]], [], false);
    expect(estado.turno).toBe(0);
    expect(estado.fichaObligada).toBeNull();
  });

  it('rechaza un reparto con un número de manos que no corresponde al modo', () => {
    expect(() =>
      iniciarMano(crearConfig('2v2'), { manos: [[], []], pozo: [] }, { tipo: 'primera-mano' }),
    ).toThrow();
  });
});

describe('turnos', () => {
  const inicio = mano1v1(
    [
      [ficha(6, 6), ficha(6, 1)],
      [ficha(6, 2), ficha(0, 0)],
    ],
    [],
    false,
  );

  it('después de jugar, le toca al siguiente', () => {
    const e = aplicarAccion(inicio, 0, jugarDer(ficha(6, 6)));
    expect(e.turno).toBe(1);
    expect(e.manos[0]).toEqual([ficha(6, 1)]);
  });

  it('no deja jugar fuera de turno', () => {
    expect(() => aplicarAccion(inicio, 1, jugarDer(ficha(6, 2)))).toThrow(JugadaInvalida);
    expect(() => aplicarAccion(inicio, 1, jugarDer(ficha(6, 2)))).toThrow('No es tu turno');
  });

  it('no deja jugar una ficha que no tienes', () => {
    expect(() => aplicarAccion(inicio, 0, jugarDer(ficha(5, 5)))).toThrow('No tienes');
  });

  it('no deja jugar una ficha que no pega', () => {
    const e = aplicarAccion(inicio, 0, jugarDer(ficha(6, 6)));
    expect(() => aplicarAccion(e, 1, jugarDer(ficha(0, 0)))).toThrow('no pega');
  });

  it('en la primera mano no deja salir con otra ficha que no sea la obligada', () => {
    const e = iniciarMano(
      crearConfig('1v1'),
      { manos: [[ficha(6, 6), ficha(1, 2)], [ficha(3, 4)]], pozo: [] },
      { tipo: 'primera-mano' },
    );
    expect(() => aplicarAccion(e, 0, jugarDer(ficha(1, 2)))).toThrow('Tienes que salir con el 6-6');
  });

  it('el turno da la vuelta: en pintintín va 0 → 1 → 2 → 0', () => {
    let e = iniciarMano(
      crearConfig('pintintin'),
      {
        manos: [
          [ficha(6, 6), ficha(6, 0)],
          [ficha(6, 5), ficha(0, 0)],
          [ficha(5, 5), ficha(4, 4)],
        ],
        pozo: [],
      },
      { tipo: 'libre', jugador: 0 },
    );
    e = aplicarAccion(e, 0, jugarDer(ficha(6, 6)));
    expect(e.turno).toBe(1);
    e = aplicarAccion(e, 1, jugarDer(ficha(6, 5)));
    expect(e.turno).toBe(2);
    e = aplicarAccion(e, 2, jugarDer(ficha(5, 5)));
    expect(e.turno).toBe(0);
  });
});

describe('pasar y robar', () => {
  // J0 sale con el 6-6. J1 no lleva 6. En el pozo hay: 5-5, 6-3, 2-2 (en ese orden).
  const manos = [
    [ficha(6, 6), ficha(1, 2)],
    [ficha(0, 0), ficha(3, 4)],
  ];
  const pozo = [ficha(5, 5), ficha(6, 3), ficha(2, 2)];

  describe('sin robo', () => {
    // Ojo: con las manos de arriba y sin robo, después del 6-6 NADIE lleva y sería tranque.
    // Por eso aquí J0 tiene además el 6-1, para que la mano siga.
    const manosSinRobo = [[ficha(6, 6), ficha(6, 1)], manos[1]!];
    const e = aplicarAccion(mano1v1(manosSinRobo, pozo, false), 0, jugarDer(ficha(6, 6)));

    it('si no llevas, pasas y le toca al siguiente', () => {
      expect(puedePasar(e)).toBe(true);
      const despues = aplicarAccion(e, 1, PASAR);
      expect(despues.turno).toBe(0);
      expect(despues.historial.at(-1)).toEqual({ tipo: 'paso', jugador: 1 });
    });

    it('no se puede robar', () => {
      expect(puedeRobar(e)).toBe(false);
      expect(() => aplicarAccion(e, 1, ROBAR)).toThrow('sin robo');
    });
  });

  describe('con robo', () => {
    let e = aplicarAccion(mano1v1(manos, pozo, true), 0, jugarDer(ficha(6, 6)));

    it('si no llevas, no puedes pasar: tienes que robar', () => {
      expect(puedePasar(e)).toBe(false);
      expect(puedeRobar(e)).toBe(true);
      expect(() => aplicarAccion(e, 1, PASAR)).toThrow('Tienes que robar');
    });

    it('robas una ficha y sigue siendo tu turno', () => {
      e = aplicarAccion(e, 1, ROBAR); // roba el 5-5, todavía no lleva
      expect(e.turno).toBe(1);
      expect(e.manos[1]).toContainEqual(ficha(5, 5));
      expect(e.pozo).toHaveLength(2);
    });

    it('sigues robando hasta que llevas, y entonces ya no puedes robar ni pasar', () => {
      e = aplicarAccion(e, 1, ROBAR); // roba el 6-3: ahora lleva
      expect(() => aplicarAccion(e, 1, ROBAR)).toThrow('Llevas');
      expect(() => aplicarAccion(e, 1, PASAR)).toThrow('Llevas');
      e = aplicarAccion(e, 1, jugarDer(ficha(6, 3)));
      expect(e.turno).toBe(0);
    });

    it('si el pozo se acaba y sigues sin llevar, pasas', () => {
      e = aplicarAccion(e, 0, ROBAR); // J0 roba el 2-2: no pega con 6 ni con 3
      expect(e.pozo).toHaveLength(0);
      expect(e.resultado).toBeNull(); // J1 todavía lleva (3-4), así que no hay tranque
      expect(puedePasar(e)).toBe(true);
      e = aplicarAccion(e, 0, PASAR);
      expect(e.turno).toBe(1);
    });
  });
});

describe('fin de la mano', () => {
  it('dominada: gana quien se queda sin fichas', () => {
    let e = mano1v1(
      [
        [ficha(6, 6), ficha(6, 1)],
        [ficha(6, 2), ficha(0, 0)],
      ],
      [],
      false,
    );
    e = aplicarAccion(e, 0, jugarDer(ficha(6, 6)));
    e = aplicarAccion(e, 1, jugarDer(ficha(6, 2)));
    e = aplicarAccion(e, 0, jugarIzq(ficha(6, 1)));

    expect(e.resultado).toEqual({
      tipo: 'dominada',
      ganador: 0,
      ultimaJugada: { ficha: ficha(6, 1), lado: 'izquierda' },
      ladosQuePegaban: ['izquierda'],
      puntasAntes: { izquierda: 6, derecha: 2 },
    });
    expect(() => aplicarAccion(e, 1, PASAR)).toThrow('ya terminó');
  });

  it('dominada con una ficha que pegaba en las dos puntas (posible capicúa)', () => {
    let e = mano1v1(
      [
        [ficha(6, 6), ficha(5, 3), ficha(3, 6)],
        [ficha(6, 5), ficha(0, 0)],
      ],
      [],
      false,
    );
    e = aplicarAccion(e, 0, jugarDer(ficha(6, 6))); // puntas 6 | 6
    e = aplicarAccion(e, 1, jugarDer(ficha(6, 5))); // puntas 6 | 5
    e = aplicarAccion(e, 0, jugarDer(ficha(5, 3))); // puntas 6 | 3
    e = aplicarAccion(e, 1, PASAR); // J1 solo tiene el 0-0
    e = aplicarAccion(e, 0, jugarDer(ficha(3, 6))); // el 3-6 pega en las dos

    expect(e.resultado).toMatchObject({ tipo: 'dominada', ganador: 0 });
    expect(e.resultado?.tipo === 'dominada' && e.resultado.ladosQuePegaban).toEqual([
      'izquierda',
      'derecha',
    ]);
  });

  it('tranque: nadie puede jugar y no hay pozo para robar', () => {
    let e = mano1v1(
      [
        [ficha(6, 6), ficha(1, 1)],
        [ficha(6, 5), ficha(2, 2)],
      ],
      [],
      false,
    );
    e = aplicarAccion(e, 0, jugarDer(ficha(6, 6)));
    e = aplicarAccion(e, 1, jugarDer(ficha(6, 5))); // puntas 6 | 5: nadie tiene ni 6 ni 5
    expect(e.resultado).toEqual({ tipo: 'tranque', trancador: 1 });
  });

  it('con robo NO hay tranque mientras quede pozo', () => {
    let e = mano1v1(
      [
        [ficha(6, 6), ficha(1, 1)],
        [ficha(6, 5), ficha(2, 2)],
      ],
      [ficha(0, 0)],
      true,
    );
    e = aplicarAccion(e, 0, jugarDer(ficha(6, 6)));
    e = aplicarAccion(e, 1, jugarDer(ficha(6, 5)));
    expect(e.resultado).toBeNull();
    e = aplicarAccion(e, 0, ROBAR); // roba el 0-0, el pozo se acaba y nadie lleva
    // Trancó J1: fue el último en poner ficha.
    expect(e.resultado).toEqual({ tipo: 'tranque', trancador: 1 });
  });
});

describe('simulación: miles de jugadas al azar sin romper las reglas', () => {
  /**
   * Un "bot" tonto: si lleva, juega una jugada al azar; si no, roba; si no, pasa.
   * Jugamos muchas manos completas y comprobamos que siempre se cumplen
   * las reglas básicas ("invariantes"). Este tipo de test encuentra bugs
   * que a mano nunca se te ocurriría probar.
   */
  const casos: { modo: ModoJuego; conRobo: boolean }[] = [
    { modo: '2v2', conRobo: false },
    { modo: '1v1', conRobo: false },
    { modo: '1v1', conRobo: true },
    { modo: 'pintintin', conRobo: false },
    { modo: 'pintintin', conRobo: true },
  ];

  it.each(casos)('$modo con robo = $conRobo', ({ modo, conRobo }) => {
    const aleatorio = aleatorioConSemilla(2026);
    for (let partida = 0; partida < 200; partida++) {
      let e = iniciarMano(crearConfig(modo, { conRobo }), repartir(modo, aleatorio), {
        tipo: 'primera-mano',
      });

      for (let paso = 0; paso < 200 && !e.resultado; paso++) {
        const jugadas = jugadasDelTurno(e);
        const accion =
          jugadas.length > 0
            ? ({ tipo: 'jugar', jugada: jugadas[aleatorio(jugadas.length)]! } as const)
            : puedeRobar(e)
              ? ROBAR
              : PASAR;
        e = aplicarAccion(e, e.turno, accion);

        // Invariante: nunca se crean ni se pierden fichas.
        const total = e.manos.flat().length + e.pozo.length + e.mesa.fichas.length;
        expect(total).toBe(28);
      }

      // Invariante: toda mano termina, con dominada o con tranque.
      expect(e.resultado).not.toBeNull();
      if (e.resultado?.tipo === 'dominada') {
        expect(e.manos[e.resultado.ganador]).toHaveLength(0);
      }
    }
  });
});
