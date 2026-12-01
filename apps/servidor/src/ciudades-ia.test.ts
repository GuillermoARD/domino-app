/**
 * Mesas por ciudad (emparejamiento automático) y mesas contra la IA, de punta a punta.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import type { EstadoCola, RespuestaCiudades, RespuestaYo, UsuarioPublico } from './protocolo.js';
import { api, crearClientes, esperarEstado, jugarSolo, servidorDePrueba } from './pruebas/clientes.js';

let servidor: Awaited<ReturnType<typeof servidorDePrueba>>;
const { conectar, cerrarTodos } = crearClientes(() => servidor.url);

beforeAll(async () => {
  servidor = await servidorDePrueba({ msEntreManos: 0, msPorTurno: 300, msBotDesconectado: 5, msBot: 5 });
});
afterAll(() => servidor.cerrar());
afterEach(cerrarTodos);

const yo = async (token: string) => (await api<RespuestaYo>(servidor.url, '/api/yo', { token })).datos.usuario;

describe('ciudades', () => {
  it('GET /api/ciudades lista las tres con su entrada y nivel', async () => {
    const { datos } = await api<RespuestaCiudades>(servidor.url, '/api/ciudades');
    expect(datos.ciudades.map((c) => [c.nombre, c.entrada, c.nivelMinimo])).toEqual([
      ['Santiago', 100, 1],
      ['Santo Domingo', 500, 8],
      ['Punta Cana', 2500, 20],
    ]);
  });

  it('Santo Domingo y Punta Cana están bloqueadas para el nivel 1', async () => {
    const ana = await conectar('Ana');
    expect(await ana.emitWithAck('cola:entrar', { ciudad: 'santo-domingo', modo: '1v1' })).toEqual({
      ok: false,
      error: 'Santo Domingo se desbloquea en el nivel 8.',
    });
    expect(await ana.emitWithAck('cola:entrar', { ciudad: 'atlantis', modo: '1v1' })).toMatchObject({ ok: false });
  });

  it('esperar en la cola: te dice cuántos faltan, y puedes salirte', async () => {
    const ana = await conectar('Ana');
    const estado = new Promise<EstadoCola | null>((ok) => ana.once('cola:estado', ok));
    expect(await ana.emitWithAck('cola:entrar', { ciudad: 'santiago', modo: 'pintintin' })).toEqual({ ok: true });
    expect(await estado).toEqual({ ciudad: 'santiago', modo: 'pintintin', esperando: 1, necesarios: 3 });

    const fuera = new Promise<EstadoCola | null>((ok) => ana.once('cola:estado', ok));
    await ana.emitWithAck('cola:salir');
    expect(await fuera).toBeNull();
  });

  it('dos jugadores en la cola de Santiago 1v1: mesa automática, entrada cobrada, y al final XP y premio', async () => {
    const ana = await conectar('Ana');
    const beto = await conectar('Beto');
    const errores: string[] = [];
    for (const c of [ana, beto]) jugarSolo(c, errores);

    const inicioAna = esperarEstado(ana);
    const finAna = esperarEstado(ana, (e) => e.ganador !== null);
    await ana.emitWithAck('cola:entrar', { ciudad: 'santiago', modo: '1v1' });
    await beto.emitWithAck('cola:entrar', { ciudad: 'santiago', modo: '1v1' });

    const inicio = await inicioAna;
    expect(inicio.mesa).toMatchObject({ ciudad: 'Santiago', apuesta: 100, contraIA: false });
    expect(inicio.mesa.config.puntosParaGanar).toBe(200);

    const fin = await finAna;
    expect(errores).toEqual([]);
    const ganoAna = fin.ganador === fin.miEquipo;

    // El premio y la XP llegan justo después del final.
    await expect.poll(async () => (await yo(ana.token)).monedas).toBe(ganoAna ? 1080 : 900);
    const a: UsuarioPublico = await yo(ana.token);
    const b: UsuarioPublico = await yo(beto.token);
    expect(a.xp).toBe(ganoAna ? 50 : 20);
    expect(b.xp).toBe(ganoAna ? 20 : 50);
    expect(Math.max(a.nivel, b.nivel)).toBe(2); // 50 XP = nivel 2
  }, 60_000);

  it('si te desconectas mientras esperas, sales de la cola (no te arman mesa)', async () => {
    const ana = await conectar('Ana');
    await ana.emitWithAck('cola:entrar', { ciudad: 'santiago', modo: '2v2' });
    ana.disconnect();
    const beto = await conectar('Beto');
    const estado = new Promise<EstadoCola | null>((ok) => beto.once('cola:estado', ok));
    await beto.emitWithAck('cola:entrar', { ciudad: 'santiago', modo: '2v2' });
    expect((await estado)?.esperando).toBe(1);
  });
});

describe('contra la IA', () => {
  it('2v2 contra la IA: gratis, con 3 bots, y la partida se juega completa', async () => {
    const ana = await conectar('Ana');
    const errores: string[] = [];
    jugarSolo(ana, errores);
    const inicio = esperarEstado(ana);
    const fin = esperarEstado(ana, (e) => e.ganador !== null);

    const r = await ana.emitWithAck('mesa:contraIA', { modo: '2v2', puntosParaGanar: 100 });
    expect(r.ok).toBe(true);

    const e = await inicio;
    expect(e.mesa).toMatchObject({ contraIA: true, apuesta: 0, ciudad: null, estado: 'jugando' });
    expect(e.mesa.asientos.map((s) => s?.esBot)).toEqual([false, true, true, true]);

    await fin;
    expect(errores).toEqual([]);
    // Es de práctica: no cuesta, no paga, no da XP, y no se guarda en la base de datos.
    const u = await yo(ana.token);
    expect([u.monedas, u.xp]).toEqual([1000, 0]);
    expect(await servidor.bd.consultar('SELECT partida_id FROM partida_jugadores WHERE usuario_id = $1', [u.id])).toEqual([]);
  }, 30_000);

  it('salir de una mesa contra la IA la borra', async () => {
    const ana = await conectar('Ana');
    const r = await ana.emitWithAck('mesa:contraIA', { modo: '1v1' });
    if (!r.ok) throw new Error(r.error);
    await ana.emitWithAck('mesa:salir');
    expect(servidor.gestor.buscar(r.codigo)).toBeNull();
  });
});
