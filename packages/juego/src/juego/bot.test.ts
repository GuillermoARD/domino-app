import { describe, it, expect } from 'vitest';
import { ficha, type Ficha } from './fichas.js';
import { crearConfig, type ModoJuego } from './modos.js';
import { aplicarAccion, iniciarMano } from './estado-mano.js';
import { vistaJugador } from './vista.js';
import { elegirAccion } from './bot.js';
import { accionEnPartida, iniciarPartida, siguienteMano } from './partida.js';
import { aleatorioConSemilla } from '../test-utils/aleatorio-con-semilla.js';

/** Prepara una mano 1v1 donde J0 ya jugó el 6-6 y le toca a J1. */
function turnoDeJ1(manoJ1: Ficha[], conRobo = false, pozo: Ficha[] = []) {
  let e = iniciarMano(
    crearConfig('1v1', { conRobo }),
    { manos: [[ficha(6, 6), ficha(0, 0)], manoJ1], pozo },
    { tipo: 'libre', jugador: 0 },
  );
  e = aplicarAccion(e, 0, { tipo: 'jugar', jugada: { ficha: ficha(6, 6), lado: 'derecha' } });
  return vistaJugador(e, 1);
}

describe('elegirAccion', () => {
  it('con la mesa en 6|6, juega la ficha de más puntos', () => {
    const accion = elegirAccion(turnoDeJ1([ficha(6, 1), ficha(6, 5), ficha(2, 3)]));
    expect(accion.tipo === 'jugar' && accion.jugada.ficha).toEqual(ficha(6, 5));
  });

  it('prefiere soltar un doble aunque tenga menos puntos', () => {
    // J0 sale con el 6-1 → puntas 6 | 1. J1 puede jugar el 1-1 (2 puntos) o el 6-4 (10 puntos).
    let e = iniciarMano(
      crearConfig('1v1'),
      { manos: [[ficha(6, 1), ficha(0, 0)], [ficha(1, 1), ficha(6, 4)]], pozo: [] },
      { tipo: 'libre', jugador: 0 },
    );
    e = aplicarAccion(e, 0, { tipo: 'jugar', jugada: { ficha: ficha(6, 1), lado: 'derecha' } });
    const accion = elegirAccion(vistaJugador(e, 1));
    expect(accion.tipo === 'jugar' && accion.jugada.ficha).toEqual(ficha(1, 1));
  });

  it('entre dos fichas, juega la que deja un número que le queda en la mano', () => {
    // Puede jugar 6-1 (deja un 1) o 6-2 (deja un 2). Tiene dos fichas con 1 → prefiere el 6-1,
    // aunque el 6-2 tenga más puntos.
    const accion = elegirAccion(turnoDeJ1([ficha(6, 1), ficha(6, 2), ficha(1, 3), ficha(1, 4)]));
    expect(accion.tipo === 'jugar' && accion.jugada.ficha).toEqual(ficha(6, 1));
  });

  it('si no lleva y hay pozo con robo, roba', () => {
    expect(elegirAccion(turnoDeJ1([ficha(1, 2)], true, [ficha(3, 3)]))).toEqual({ tipo: 'robar' });
  });

  it('si no lleva y no puede robar, pasa', () => {
    // J0 tiene el 0-0 y J1 el 1-2: nadie lleva 6... sería tranque. Le damos a J0 un 6 para que siga.
    let e = iniciarMano(
      crearConfig('1v1'),
      { manos: [[ficha(6, 6), ficha(6, 0)], [ficha(1, 2)]], pozo: [] },
      { tipo: 'libre', jugador: 0 },
    );
    e = aplicarAccion(e, 0, { tipo: 'jugar', jugada: { ficha: ficha(6, 6), lado: 'derecha' } });
    expect(elegirAccion(vistaJugador(e, 1))).toEqual({ tipo: 'pasar' });
  });
});

describe('el bot nunca hace una jugada ilegal', () => {
  it.each<{ modo: ModoJuego; conRobo: boolean }>([
    { modo: '2v2', conRobo: false },
    { modo: '1v1', conRobo: true },
    { modo: 'pintintin', conRobo: true },
  ])('$modo: 20 partidas completas solo con bots', ({ modo, conRobo }) => {
    const aleatorio = aleatorioConSemilla(11);
    for (let n = 0; n < 20; n++) {
      let p = iniciarPartida(crearConfig(modo, { conRobo }), aleatorio);
      while (p.ganador === null) {
        if (p.mano.resultado) {
          p = siguienteMano(p, aleatorio);
          continue;
        }
        const turno = p.mano.turno;
        // Si el bot eligiera algo ilegal, accionEnPartida lanzaría JugadaInvalida.
        p = accionEnPartida(p, turno, elegirAccion(vistaJugador(p.mano, turno)));
      }
      expect(p.puntos[p.ganador]).toBeGreaterThanOrEqual(200);
    }
  });
});
