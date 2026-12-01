/**
 * API de cuentas y monedas, de punta a punta: HTTP + Socket.IO + base de datos.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import type { ErrorApi, RespuestaAuth, RespuestaBono, RespuestaYo } from './protocolo.js';
import { api, armarMesa, crearClientes, esperarEstado, jugarSolo, servidorDePrueba } from './pruebas/clientes.js';

let servidor: Awaited<ReturnType<typeof servidorDePrueba>>;
const { conectar, conectarConToken, crearCuenta, cerrarTodos } = crearClientes(() => servidor.url);

beforeAll(async () => {
  servidor = await servidorDePrueba({ msEntreManos: 0, msPorTurno: 300, msBotDesconectado: 5 });
});
afterAll(() => servidor.cerrar());
afterEach(cerrarTodos);

describe('API de cuentas', () => {
  it('registro → login → /api/yo', async () => {
    const reg = await api<RespuestaAuth>(servidor.url, '/api/registro', {
      metodo: 'POST',
      cuerpo: { nombre: 'Guillermo', contrasena: 'mi-clave-larga' },
    });
    expect(reg.estado).toBe(201);
    expect(reg.datos.usuario).toMatchObject({ nombre: 'Guillermo', monedas: 1000 });

    const login = await api<RespuestaAuth>(servidor.url, '/api/login', {
      metodo: 'POST',
      cuerpo: { nombre: 'guillermo', contrasena: 'mi-clave-larga' },
    });
    expect(login.estado).toBe(200);

    const yo = await api<RespuestaYo>(servidor.url, '/api/yo', { token: login.datos.token });
    expect(yo.datos).toEqual({
      usuario: { id: reg.datos.usuario.id, nombre: 'Guillermo', monedas: 1000, nivel: 1, xp: 0, xpNivelActual: 0, xpSiguienteNivel: 25 },
      bonos: { bonoDiario: true, rescate: false },
    });
  });

  it('errores con mensajes claros y el código HTTP correcto', async () => {
    const corta = await api<ErrorApi>(servidor.url, '/api/registro', { metodo: 'POST', cuerpo: { nombre: 'Ana', contrasena: '123' } });
    expect(corta).toMatchObject({ estado: 400, datos: { error: expect.stringContaining('8 caracteres') } });

    const espacios = await api<ErrorApi>(servidor.url, '/api/registro', { metodo: 'POST', cuerpo: { nombre: 'Ana Pérez', contrasena: '12345678' } });
    expect(espacios.estado).toBe(400);

    await crearCuenta('Repetido');
    const repetido = await api<ErrorApi>(servidor.url, '/api/registro', {
      metodo: 'POST',
      cuerpo: { nombre: 'repetido1', contrasena: 'contrasena-de-prueba' },
    });
    expect(repetido).toEqual({ estado: 409, datos: { error: 'Ese nombre ya está en uso.' } });

    const mala = await api<ErrorApi>(servidor.url, '/api/login', { metodo: 'POST', cuerpo: { nombre: 'Repetido1', contrasena: 'equivocada' } });
    expect(mala.estado).toBe(401);

    expect((await api(servidor.url, '/api/yo')).estado).toBe(401);
    expect((await api(servidor.url, '/api/yo', { token: 'basura' })).estado).toBe(401);
    expect((await api(servidor.url, '/api/no-existe')).estado).toBe(404);
  });

  it('bono diario: se cobra una vez y avisa por el socket', async () => {
    const ana = await conectar('Ana');
    const aviso = new Promise<number>((ok) => ana.once('cuenta:actualizada', (u) => ok(u.monedas)));
    const r = await api<RespuestaBono>(servidor.url, '/api/bonos/diario', { metodo: 'POST', token: ana.token });
    expect(r).toEqual({ estado: 200, datos: { monedas: 1100 } });
    expect(await aviso).toBe(1100);

    const otra = await api<ErrorApi>(servidor.url, '/api/bonos/diario', { metodo: 'POST', token: ana.token });
    expect(otra.estado).toBe(409);
  });
});

describe('monedas en las partidas', () => {
  it('no puedes crear ni entrar a una mesa si no te alcanza', async () => {
    const ana = await conectar('Ana');
    const r = await ana.emitWithAck('mesa:crear', { modo: '1v1', apuesta: 5000 });
    expect(r).toEqual({ ok: false, error: 'Necesitas 5000 monedas para entrar a esta mesa.' });
  });

  it('partida 1v1 de 100: se cobra al empezar y el ganador recibe 180 (la casa 20)', async () => {
    const ana = await conectar('Ana');
    const beto = await conectar('Beto');
    const errores: string[] = [];
    for (const c of [ana, beto]) jugarSolo(c, errores);

    // Al llenarse la mesa, a los dos se les cobra la entrada.
    const cobroAna = new Promise<number>((ok) => ana.once('cuenta:actualizada', (u) => ok(u.monedas)));
    const finAna = esperarEstado(ana, (e) => e.ganador !== null);
    await armarMesa([ana, beto], { modo: '1v1', apuesta: 100, puntosParaGanar: 50 });
    expect(await cobroAna).toBe(900);

    const fin = await finAna;
    expect(fin.mesa.apuesta).toBe(100);
    expect(errores).toEqual([]);

    // El premio se paga un instante después del final.
    const saldoDe = async (t: string) => (await api<RespuestaYo>(servidor.url, '/api/yo', { token: t })).datos.usuario.monedas;
    await expect.poll(async () => [await saldoDe(ana.token), await saldoDe(beto.token)].sort()).toEqual([1080, 900].sort());

    // El libro contable cuadra: entradas, un premio y la comisión de la casa.
    const [p] = await servidor.bd.consultar<{ bote: number; comision: number; estado: string }>(
      'SELECT bote, comision, estado FROM partidas ORDER BY id DESC LIMIT 1',
    );
    expect(p).toEqual({ bote: 200, comision: 20, estado: 'terminada' });
  }, 20_000);

  it('si te desconectas y vuelves, recibes tu saldo actualizado', async () => {
    const { token } = await crearCuenta('Carla');
    const carla = await conectarConToken(token);
    expect(carla.sesion.usuario.monedas).toBe(1000);
    carla.disconnect();
    await api(servidor.url, '/api/bonos/diario', { metodo: 'POST', token });
    const otraVez = await conectarConToken(token);
    expect(otraVez.sesion.usuario.monedas).toBe(1100);
  });
});
