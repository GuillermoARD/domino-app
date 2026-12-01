/**
 * Tests de integración: arrancamos el servidor de verdad en un puerto libre y
 * conectamos clientes Socket.IO reales, igual que hará la app.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { io as conectarCliente, type Socket } from 'socket.io-client';
import type { Accion, ModoJuego } from '@domino/juego';
import { iniciarServidor, type ServidorEnMarcha } from './servidor.js';
import type { EstadoParaJugador, EventosCliente, EventosServidor } from './protocolo.js';

type Cliente = Socket<EventosServidor, EventosCliente>;

let servidor: ServidorEnMarcha;
const clientes: Cliente[] = [];

beforeAll(async () => {
  servidor = await iniciarServidor({ puerto: 0, msEntreManos: 0 });
});

afterAll(async () => {
  await servidor.cerrar();
});

afterEach(() => {
  for (const c of clientes.splice(0)) c.disconnect();
});

function nuevoCliente(nombre: string): Cliente {
  const c: Cliente = conectarCliente(`http://localhost:${servidor.puerto}`, {
    auth: { nombre },
    transports: ['websocket'],
    forceNew: true,
  });
  clientes.push(c);
  return c;
}

/** Conecta y espera a que la conexión esté lista. */
async function conectar(nombre: string): Promise<Cliente> {
  const c = nuevoCliente(nombre);
  await new Promise<void>((ok, fallo) => {
    c.once('connect', ok);
    c.once('connect_error', fallo);
  });
  return c;
}

/** Espera el próximo mensaje de un tipo que cumpla una condición. */
function esperar(c: Cliente, condicion: (e: EstadoParaJugador) => boolean): Promise<EstadoParaJugador> {
  return new Promise((ok) => {
    const escuchar = (e: EstadoParaJugador) => {
      if (!condicion(e)) return;
      c.off('partida:estado', escuchar);
      ok(e);
    };
    c.on('partida:estado', escuchar);
  });
}

describe('conexión', () => {
  it('rechaza conectarse sin un nombre válido', async () => {
    const c = nuevoCliente('A'); // muy corto
    const error = await new Promise<Error>((ok) => c.once('connect_error', ok));
    expect(error.message).toContain('al menos 2 letras');
  });
});

describe('mesas', () => {
  it('crear y unirse con código; al llenarse, cada uno recibe su estado', async () => {
    const ana = await conectar('Ana');
    const beto = await conectar('Beto');

    const creada = await ana.emitWithAck('mesa:crear', { modo: '1v1' });
    expect(creada.ok).toBe(true);
    if (!creada.ok) return;

    const estadoAna = esperar(ana, () => true);
    const estadoBeto = esperar(beto, () => true);
    // El código se puede escribir en minúsculas: el servidor lo normaliza.
    const unida = await beto.emitWithAck('mesa:unirse', { codigo: creada.codigo.toLowerCase() });
    expect(unida).toEqual({ ok: true, codigo: creada.codigo, asiento: 1 });

    const [ea, eb] = await Promise.all([estadoAna, estadoBeto]);
    expect(ea.vista.miMano).toHaveLength(7);
    expect(eb.vista.miMano).toHaveLength(7);
    expect(ea.vista.miMano).not.toEqual(eb.vista.miMano);
    expect(ea.mesa.asientos.map((a) => a?.nombre)).toEqual(['Ana', 'Beto']);
  });

  it('código inexistente da un error legible', async () => {
    const ana = await conectar('Ana');
    expect(await ana.emitWithAck('mesa:unirse', { codigo: 'ZZZZZZ' })).toEqual({
      ok: false,
      error: 'No existe una mesa con ese código.',
    });
  });

  it('datos basura se rechazan con Zod antes de tocar el juego', async () => {
    const ana = await conectar('Ana');
    const r = await ana.emitWithAck('mesa:crear', { modo: 'ajedrez' } as never);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('modo');
  });
});

describe('jugar', () => {
  it('una jugada ilegal se rechaza y una ficha imposible (a: 99) ni llega al juego', async () => {
    const ana = await conectar('Ana');
    const beto = await conectar('Beto');
    const creada = await ana.emitWithAck('mesa:crear', { modo: '1v1' });
    if (!creada.ok) throw new Error(creada.error);
    const primerEstado = esperar(ana, () => true);
    await beto.emitWithAck('mesa:unirse', { codigo: creada.codigo });
    const estado = await primerEstado;

    // El que NO tiene el turno intenta pasar.
    const fueraDeTurno = estado.vista.esMiTurno ? beto : ana;
    expect(await fueraDeTurno.emitWithAck('juego:accion', { tipo: 'pasar' })).toEqual({
      ok: false,
      error: 'No es tu turno.',
    });

    const trampa = { tipo: 'jugar', jugada: { ficha: { a: 99, b: 0 }, lado: 'derecha' } } as never;
    const r = await ana.emitWithAck('juego:accion', trampa);
    expect(r.ok).toBe(false);
  });

  /**
   * Partidas completas por la red: cada cliente juega como un bot simple
   * usando SOLO lo que el servidor le manda (su vista).
   */
  it.each<{ modo: ModoJuego; conRobo: boolean; nombres: string[] }>([
    { modo: '1v1', conRobo: true, nombres: ['Ana', 'Beto'] },
    { modo: 'pintintin', conRobo: false, nombres: ['Ana', 'Beto', 'Carla'] },
    { modo: '2v2', conRobo: false, nombres: ['Ana', 'Beto', 'Carla', 'Dani'] },
  ])('partida completa $modo por Socket.IO', async ({ modo, conRobo, nombres }) => {
    const jugadores = await Promise.all(nombres.map(conectar));
    const [creador, ...resto] = jugadores;

    // Cada jugador, cuando le toca, decide con su vista y manda la acción.
    const errores: string[] = [];
    let mayorVersion = 0;
    for (const c of jugadores) {
      c.on('partida:estado', (e) => {
        mayorVersion = Math.max(mayorVersion, e.version);
        if (!e.vista.esMiTurno) return;
        const accion: Accion =
          e.vista.misJugadas.length > 0
            ? { tipo: 'jugar', jugada: e.vista.misJugadas[0]! }
            : e.vista.puedoRobar
              ? { tipo: 'robar' }
              : { tipo: 'pasar' };
        void c.emitWithAck('juego:accion', accion).then((r) => {
          if (!r.ok) errores.push(r.error);
        });
      });
    }

    const finales = jugadores.map((c) => esperar(c, (e) => e.ganador !== null));

    const creada = await creador!.emitWithAck('mesa:crear', { modo, conRobo, puntosParaGanar: 50 });
    if (!creada.ok) throw new Error(creada.error);
    for (const c of resto) await c.emitWithAck('mesa:unirse', { codigo: creada.codigo });

    const resultados = await Promise.all(finales);

    expect(errores).toEqual([]); // el servidor nunca rechazó una jugada del bot
    const ganador = resultados[0]!.ganador!;
    // Todos ven el mismo resultado final.
    for (const r of resultados) {
      expect(r.ganador).toBe(ganador);
      expect(r.mesa.estado).toBe('terminada');
    }
    expect(resultados[0]!.puntos[ganador]).toBeGreaterThanOrEqual(50);
    expect(mayorVersion).toBeGreaterThan(1);
  }, 20_000);
});
