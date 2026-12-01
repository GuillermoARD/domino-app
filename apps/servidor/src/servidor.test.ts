/**
 * Tests de integración: arrancamos el servidor de verdad en un puerto libre y
 * conectamos clientes Socket.IO reales, igual que hará la app.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import type { ModoJuego } from '@domino/juego';
import { iniciarServidor, type ServidorEnMarcha } from './servidor.js';
import { armarMesa, jugarSolo, crearClientes, esperarEstado } from './pruebas/clientes.js';

let servidor: ServidorEnMarcha;
const { nuevoCliente, conectar, cerrarTodos } = crearClientes(() => servidor.puerto);

beforeAll(async () => {
  servidor = await iniciarServidor({ puerto: 0, msEntreManos: 0 });
});
afterAll(() => servidor.cerrar());
afterEach(cerrarTodos);

describe('conexión', () => {
  it('rechaza conectarse sin un nombre válido', async () => {
    const c = nuevoCliente('A'); // muy corto
    const error = await new Promise<Error>((ok) => c.once('connect_error', ok));
    expect(error.message).toContain('al menos 2 letras');
  });

  it('al conectar recibe su sesión con un token', async () => {
    const ana = await conectar('Ana');
    expect(ana.sesion).toMatchObject({ nombre: 'Ana', reconectado: false });
    expect(ana.sesion.token).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('un token inventado no da error: simplemente crea una sesión nueva', async () => {
    const ana = await conectar('Ana', 'token-inventado');
    expect(ana.sesion.reconectado).toBe(false);
    expect(ana.sesion.token).not.toBe('token-inventado');
  });
});

describe('mesas', () => {
  it('crear y unirse con código; al llenarse, cada uno recibe su estado', async () => {
    const ana = await conectar('Ana');
    const beto = await conectar('Beto');

    const creada = await ana.emitWithAck('mesa:crear', { modo: '1v1' });
    expect(creada.ok).toBe(true);
    if (!creada.ok) return;

    const estadoAna = esperarEstado(ana);
    const estadoBeto = esperarEstado(beto);
    // El código se puede escribir en minúsculas: el servidor lo normaliza.
    const unida = await beto.emitWithAck('mesa:unirse', { codigo: creada.codigo.toLowerCase() });
    expect(unida).toEqual({ ok: true, codigo: creada.codigo, asiento: 1 });

    const [ea, eb] = await Promise.all([estadoAna, estadoBeto]);
    expect(ea.vista.miMano).toHaveLength(7);
    expect(eb.vista.miMano).toHaveLength(7);
    expect(ea.vista.miMano).not.toEqual(eb.vista.miMano);
    expect(ea.mesa.asientos.map((a) => a?.nombre)).toEqual(['Ana', 'Beto']);
    // El reloj de turno está corriendo (unos 20 s en el futuro).
    expect(ea.turnoVence).toBeGreaterThan(Date.now());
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
    const primerEstado = esperarEstado(ana);
    await armarMesa([ana, beto], { modo: '1v1' });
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
    const jugadores = await Promise.all(nombres.map((n) => conectar(n)));

    const errores: string[] = [];
    for (const c of jugadores) jugarSolo(c, errores);

    const finales = jugadores.map((c) => esperarEstado(c, (e) => e.ganador !== null));
    await armarMesa(jugadores, { modo, conRobo, puntosParaGanar: 50 });
    const resultados = await Promise.all(finales);

    expect(errores).toEqual([]); // el servidor nunca rechazó una jugada legal
    const ganador = resultados[0]!.ganador!;
    for (const r of resultados) {
      expect(r.ganador).toBe(ganador); // todos ven el mismo final
      expect(r.mesa.estado).toBe('terminada');
    }
    expect(resultados[0]!.puntos[ganador]).toBeGreaterThanOrEqual(50);
  }, 20_000);
});
