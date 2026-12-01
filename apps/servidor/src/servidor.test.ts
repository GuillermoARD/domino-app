/**
 * Tests de integración: arrancamos el servidor de verdad en un puerto libre y
 * conectamos clientes Socket.IO reales, igual que hará la app.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import type { ModoJuego } from '@domino/juego';
import { armarMesa, jugarSolo, crearClientes, esperarEstado, servidorDePrueba } from './pruebas/clientes.js';

let servidor: Awaited<ReturnType<typeof servidorDePrueba>>;
const { nuevoCliente, conectar, cerrarTodos } = crearClientes(() => servidor.url);

beforeAll(async () => {
  servidor = await servidorDePrueba({ msEntreManos: 0 });
});
afterAll(() => servidor.cerrar());
afterEach(cerrarTodos);

describe('conexión', () => {
  it('sin iniciar sesión no se puede conectar', async () => {
    const c = nuevoCliente(undefined);
    const error = await new Promise<Error>((ok) => c.once('connect_error', ok));
    expect(error.message).toContain('Inicia sesión');
  });

  it('un token inventado o alterado se rechaza', async () => {
    const c = nuevoCliente('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.firma-falsa');
    const error = await new Promise<Error>((ok) => c.once('connect_error', ok));
    expect(error.message).toContain('Inicia sesión otra vez');
  });

  it('al conectar recibe su sesión con su nombre y sus monedas', async () => {
    const ana = await conectar('Ana');
    expect(ana.sesion).toMatchObject({ usuario: { nombre: expect.stringMatching(/^Ana/), monedas: 1000, nivel: 1 }, reconectado: false });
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
    expect(ea.mesa.asientos.map((a) => a?.nombre)).toEqual([ana.sesion.usuario.nombre, beto.sesion.usuario.nombre]);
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
