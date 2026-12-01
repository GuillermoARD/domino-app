import { describe, it, expect, beforeEach } from 'vitest';
import { GestorMesas, ErrorMesa } from './mesas.js';

const ana = { id: 'a', nombre: 'Ana' };
const beto = { id: 'b', nombre: 'Beto' };
const carla = { id: 'c', nombre: 'Carla' };

describe('GestorMesas', () => {
  let gestor: GestorMesas;
  beforeEach(() => {
    gestor = new GestorMesas();
  });

  it('crea una mesa con un código de 6 caracteres y sienta al creador en el asiento 0', () => {
    const { codigo, asiento } = gestor.crearMesa(ana, '1v1', {});
    expect(codigo).toMatch(/^[A-Z0-9]{6}$/);
    expect(asiento).toBe(0);
    expect(gestor.infoMesa(gestor.mesaDe('a')!).estado).toBe('esperando');
  });

  it('rechaza una configuración imposible (2v2 con robo)', () => {
    expect(() => gestor.crearMesa(ana, '2v2', { conRobo: true })).toThrow(ErrorMesa);
  });

  it('no deja estar en dos mesas a la vez', () => {
    gestor.crearMesa(ana, '1v1', {});
    expect(() => gestor.crearMesa(ana, '1v1', {})).toThrow('Ya estás en una mesa');
  });

  it('al llenarse avisa (llena: true); la partida empieza cuando el servidor cobra y llama a empezar', () => {
    const { codigo } = gestor.crearMesa(ana, '1v1', {}, 100);
    const r = gestor.unirse(beto, codigo);
    expect(r).toEqual({ asiento: 1, llena: true });
    // Mientras se cobra, nadie más entra y nadie libera su asiento.
    expect(() => gestor.unirse(carla, codigo)).toThrow('ya empezó');
    gestor.desconectar('b');
    expect(gestor.infoMesa(gestor.mesaDe('a')!).asientos[1]).toMatchObject({ conectado: false });

    gestor.empezar(codigo, 42);
    const mesa = gestor.mesaDe('a')!;
    expect(gestor.infoMesa(mesa)).toMatchObject({ estado: 'jugando', apuesta: 100 });
    expect(mesa.partidaId).toBe(42);
  });

  it('el premio se marca como pagado una sola vez', () => {
    const { codigo } = gestor.crearMesa(ana, '1v1', {});
    gestor.unirse(beto, codigo);
    gestor.empezar(codigo);
    expect(gestor.marcarPagada(codigo)).toBe(false); // todavía no hay ganador
    while (gestor.buscar(codigo)!.partida!.ganador === null) {
      if (!gestor.jugarAutomatico(codigo)) gestor.siguienteMano(codigo);
    }
    expect(gestor.marcarPagada(codigo)).toBe(true);
    expect(gestor.marcarPagada(codigo)).toBe(false);
  });

  it('código inexistente y mesa llena dan error', () => {
    expect(() => gestor.unirse(beto, 'ZZZZZZ')).toThrow('No existe');
    const { codigo } = gestor.crearMesa(ana, '1v1', {});
    gestor.unirse(beto, codigo);
    gestor.empezar(codigo);
    expect(() => gestor.unirse(carla, codigo)).toThrow('ya empezó');
  });

  it('cada jugador recibe solo su mano', () => {
    const { codigo } = gestor.crearMesa(ana, '1v1', {});
    gestor.unirse(beto, codigo);
    gestor.empezar(codigo);
    const mesa = gestor.mesaDe('a')!;
    const paraAna = gestor.estadoParaJugador(mesa, 0);
    const paraBeto = gestor.estadoParaJugador(mesa, 1);
    expect(paraAna.vista.miMano).toEqual(mesa.partida!.mano.manos[0]);
    expect(paraBeto.vista.miMano).toEqual(mesa.partida!.mano.manos[1]);
    expect(paraAna.vista.manosReveladas).toBeNull();
  });

  it('no deja jugar fuera de turno', () => {
    const { codigo } = gestor.crearMesa(ana, '1v1', {});
    gestor.unirse(beto, codigo);
    gestor.empezar(codigo);
    const turno = gestor.mesaDe('a')!.partida!.mano.turno;
    const otro = turno === 0 ? 'b' : 'a';
    expect(() => gestor.accion(otro, { tipo: 'pasar' })).toThrow('No es tu turno');
  });

  it('salir antes de empezar libera el asiento; si no queda nadie, la mesa se borra', () => {
    const { codigo } = gestor.crearMesa(ana, 'pintintin', {});
    gestor.unirse(beto, codigo);
    gestor.salir('b');
    expect(gestor.infoMesa(gestor.mesaDe('a')!).asientos[1]).toBeNull();
    gestor.salir('a');
    expect(gestor.cantidadMesas).toBe(0);
  });

  it('desconectarse durante la partida guarda el asiento y reconectar lo recupera', () => {
    const { codigo } = gestor.crearMesa(ana, '1v1', {});
    gestor.unirse(beto, codigo);
    gestor.empezar(codigo);
    gestor.desconectar('b');
    expect(gestor.infoMesa(gestor.mesaDe('a')!).asientos[1]?.conectado).toBe(false);
    expect(gestor.mesaDe('b')?.codigo).toBe(codigo); // sigue siendo su mesa

    expect(gestor.reconectar('b')?.codigo).toBe(codigo);
    expect(gestor.infoMesa(gestor.mesaDe('a')!).asientos[1]?.conectado).toBe(true);
  });

  it('el que abandona (salir) no puede volver', () => {
    const { codigo } = gestor.crearMesa(ana, '1v1', {});
    gestor.unirse(beto, codigo);
    gestor.empezar(codigo);
    gestor.salir('b');
    expect(gestor.reconectar('b')).toBeNull();
  });

  it('jugarAutomatico hace avanzar el turno con una jugada legal', () => {
    const { codigo } = gestor.crearMesa(ana, '2v2', {});
    gestor.unirse(beto, codigo);
    gestor.unirse(carla, codigo);
    gestor.unirse({ id: 'd', nombre: 'Dani' }, codigo);
    gestor.empezar(codigo);
    const antes = gestor.turno(codigo)!.asiento;
    expect(gestor.jugarAutomatico(codigo)).toBe(true);
    // En la primera mano el bot sale con el 6-6 obligado.
    const mesa = gestor.buscar(codigo)!;
    expect(mesa.partida!.mano.mesa.fichas[0]?.ficha).toEqual({ a: 6, b: 6 });
    expect(gestor.turno(codigo)!.asiento).toBe((antes + 1) % 4);
  });

  it('si todos se desconectan a mitad de partida, la mesa NO se borra (los bots la terminan)', () => {
    const { codigo } = gestor.crearMesa(ana, '1v1', {});
    gestor.unirse(beto, codigo);
    gestor.empezar(codigo);
    gestor.desconectar('a');
    gestor.desconectar('b');
    expect(gestor.buscar(codigo)).not.toBeNull();
  });

  it('salir durante la partida deja al jugador como desconectado', () => {
    const { codigo } = gestor.crearMesa(ana, '1v1', {});
    gestor.unirse(beto, codigo);
    gestor.empezar(codigo);
    gestor.salir('b');
    const info = gestor.infoMesa(gestor.mesaDe('a')!);
    expect(info.asientos[1]).toEqual({ nombre: 'Beto', asiento: 1, conectado: false, esBot: false });
  });
});
