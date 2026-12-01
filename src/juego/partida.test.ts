import { describe, it, expect } from 'vitest';
import { crearConfig, type ModoJuego } from './modos.js';
import { jugadasDelTurno, puedeRobar, type Accion } from './estado-mano.js';
import { accionEnPartida, iniciarPartida, siguienteMano, type EstadoPartida } from './partida.js';
import { aleatorioConSemilla } from '../test-utils/aleatorio-con-semilla.js';
import type { Aleatorio } from './barajar.js';

/** Bot de prueba: juega algo al azar si lleva; si no, roba; si no, pasa. */
function accionDelBot(p: EstadoPartida, aleatorio: Aleatorio): Accion {
  const jugadas = jugadasDelTurno(p.mano);
  if (jugadas.length > 0) return { tipo: 'jugar', jugada: jugadas[aleatorio(jugadas.length)]! };
  return puedeRobar(p.mano) ? { tipo: 'robar' } : { tipo: 'pasar' };
}

describe('iniciarPartida', () => {
  it('empieza con 0 puntos por equipo', () => {
    expect(iniciarPartida(crearConfig('2v2')).puntos).toEqual([0, 0]);
    expect(iniciarPartida(crearConfig('1v1')).puntos).toEqual([0, 0]);
    expect(iniciarPartida(crearConfig('pintintin')).puntos).toEqual([0, 0, 0]);
  });

  it('la primera mano sale con el doble más alto', () => {
    const p = iniciarPartida(crearConfig('2v2'), aleatorioConSemilla(1));
    expect(p.mano.fichaObligada).not.toBeNull();
  });

  it('no deja repartir otra mano si la actual no ha terminado', () => {
    const p = iniciarPartida(crearConfig('2v2'), aleatorioConSemilla(1));
    expect(() => siguienteMano(p)).toThrow('no ha terminado');
  });
});

describe('simulación de partidas completas', () => {
  const casos: { modo: ModoJuego; conRobo: boolean }[] = [
    { modo: '2v2', conRobo: false },
    { modo: '1v1', conRobo: false },
    { modo: '1v1', conRobo: true },
    { modo: 'pintintin', conRobo: false },
    { modo: 'pintintin', conRobo: true },
  ];

  it.each(casos)('$modo con robo = $conRobo: se juega hasta 200', ({ modo, conRobo }) => {
    const aleatorio = aleatorioConSemilla(99);

    for (let n = 0; n < 30; n++) {
      let p = iniciarPartida(crearConfig(modo, { conRobo }), aleatorio);

      for (let pasos = 0; p.ganador === null; pasos++) {
        if (pasos > 10_000) throw new Error('La partida no termina: hay un bug.');

        if (p.mano.resultado) {
          const ganadorMano = p.manosTerminadas.at(-1)!.ganador;
          p = siguienteMano(p, aleatorio);
          // Sale quien ganó la mano anterior, sin ficha obligada.
          expect(p.mano.turno).toBe(ganadorMano);
          expect(p.mano.fichaObligada).toBeNull();
        } else {
          p = accionEnPartida(p, p.mano.turno, accionDelBot(p, aleatorio));
        }
      }

      // Los puntos acumulados son exactamente la suma de cada mano.
      const suma = p.puntos.map((_, eq) =>
        p.manosTerminadas.reduce((s, m) => s + (m.puntosPorEquipo[eq] ?? 0), 0),
      );
      expect(p.puntos).toEqual(suma);

      // El ganador llegó a 200 y tiene la mayor puntuación.
      expect(p.puntos[p.ganador!]).toBeGreaterThanOrEqual(200);
      expect(p.puntos[p.ganador!]).toBe(Math.max(...p.puntos));

      // Terminada la partida, no se puede seguir jugando.
      expect(() => accionEnPartida(p, 0, { tipo: 'pasar' })).toThrow('ya terminó');
    }
  });

  it('respeta los puntos para ganar configurados', () => {
    const aleatorio = aleatorioConSemilla(3);
    let p = iniciarPartida(crearConfig('1v1', { puntosParaGanar: 50 }), aleatorio);
    while (p.ganador === null) {
      p = p.mano.resultado
        ? siguienteMano(p, aleatorio)
        : accionEnPartida(p, p.mano.turno, accionDelBot(p, aleatorio));
    }
    expect(p.puntos[p.ganador]).toBeGreaterThanOrEqual(50);
  });
});
