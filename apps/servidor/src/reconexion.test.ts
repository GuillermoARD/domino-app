/**
 * Reconexión, reloj de turno y bot, por la red.
 * Usamos tiempos muy cortos para que los tests vayan rápido.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { armarMesa, jugarSolo, crearClientes, esperarEstado, servidorDePrueba } from './pruebas/clientes.js';

let servidor: Awaited<ReturnType<typeof servidorDePrueba>>;
const { conectar, conectarConToken, cerrarTodos } = crearClientes(() => servidor.url);

beforeAll(async () => {
  servidor = await servidorDePrueba({
    msEntreManos: 0,
    msPorTurno: 300, // en producción son 20 s
    msBotDesconectado: 10,
  });
});
afterAll(() => servidor.cerrar());
afterEach(cerrarTodos);

describe('reconexión', () => {
  it('si se cae la conexión y vuelve con su token, recupera su asiento y su mano', async () => {
    const ana = await conectar('Ana');
    const beto = await conectar('Beto');
    const inicioAna = esperarEstado(ana);
    const codigo = await armarMesa([ana, beto], { modo: '1v1' });
    const antes = await inicioAna;

    // Se le cae el internet a Ana...
    const avisoBeto = esperarEstado(beto, (e) => e.mesa.asientos[0]?.conectado === false);
    ana.disconnect();
    // ...y Beto ve que Ana está desconectada.
    expect((await avisoBeto).mesa.asientos[0]).toMatchObject({ nombre: ana.sesion.usuario.nombre, conectado: false });

    // Ana vuelve con el mismo token (una conexión NUEVA, con otro socket.id).
    const ana2 = await conectarConToken(ana.token);
    expect(ana2.sesion).toMatchObject({ reconectado: true, jugadorId: ana.sesion.jugadorId });

    const despues = await esperarEstado(ana2);
    expect(despues.mesa.codigo).toBe(codigo);
    expect(despues.vista.yo).toBe(0);
    expect(despues.mesa.asientos[0]?.conectado).toBe(true);
    // Si en el ratito que estuvo fuera el bot jugó por ella, tendrá una ficha menos;
    // lo que no cambia es que sigue siendo SU mano: todas sus fichas estaban en la de antes.
    for (const f of despues.vista.miMano) expect(antes.vista.miMano).toContainEqual(f);
  });

  it('desconectarse ANTES de empezar libera el asiento', async () => {
    const ana = await conectar('Ana');
    const beto = await conectar('Beto');
    const creada = await ana.emitWithAck('mesa:crear', { modo: 'pintintin' });
    if (!creada.ok) throw new Error(creada.error);
    await beto.emitWithAck('mesa:unirse', { codigo: creada.codigo });

    const aviso = new Promise((ok) => ana.once('mesa:actualizada', ok));
    beto.disconnect();
    expect(await aviso).toMatchObject({ asientos: [{ nombre: ana.sesion.usuario.nombre }, null, null] });
  });
});

describe('reloj de turno y bot', () => {
  it('si nadie juega, el bot juega por todos al acabarse el tiempo y la partida termina', async () => {
    const ana = await conectar('Ana');
    const beto = await conectar('Beto');
    // Ninguno de los dos hace nada: solo miran.
    const final = esperarEstado(ana, (e) => e.ganador !== null);
    await armarMesa([ana, beto], { modo: '1v1', puntosParaGanar: 50 });
    const r = await final;
    expect(r.mesa.estado).toBe('terminada');
    expect(Math.max(...r.puntos)).toBeGreaterThanOrEqual(50);
  }, 20_000);

  it('si un jugador se va, el bot juega por él y los demás pueden terminar', async () => {
    const jugadores = await Promise.all(['Ana', 'Beto', 'Carla'].map((n) => conectar(n)));
    const [ana, beto, carla] = jugadores;

    // Ana y Beto juegan normalmente; Carla abandona la mesa al empezar.
    const errores: string[] = [];
    for (const c of [ana!, beto!]) jugarSolo(c, errores);
    const final = esperarEstado(ana!, (e) => e.ganador !== null);
    const inicioCarla = esperarEstado(carla!);
    await armarMesa(jugadores, { modo: 'pintintin', puntosParaGanar: 50 });
    await inicioCarla;
    expect(await carla!.emitWithAck('mesa:salir')).toEqual({ ok: true });

    const r = await final;
    expect(errores).toEqual([]);
    expect(r.mesa.asientos[2]).toMatchObject({ nombre: carla!.sesion.usuario.nombre, conectado: false });
    expect(r.mesa.estado).toBe('terminada');
  }, 20_000);

  it('cuando todos se van a mitad de partida, los bots la terminan y la mesa se borra', async () => {
    const ana = await conectar('Ana');
    const beto = await conectar('Beto');
    const inicio = esperarEstado(ana);
    const codigo = await armarMesa([ana, beto], { modo: '1v1', puntosParaGanar: 50 });
    await inicio;
    ana.disconnect();
    beto.disconnect();

    // Esperamos a que los bots terminen (cada jugada tarda ~10 ms).
    await expect.poll(() => servidor.gestor.buscar(codigo), { timeout: 10_000 }).toBeNull();
  }, 20_000);
});
