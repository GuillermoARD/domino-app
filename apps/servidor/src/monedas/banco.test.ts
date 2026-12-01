import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { BaseDatos } from '../bd/conexion.js';
import { migrar } from '../bd/migraciones.js';
import { iniciarSesion, registrar, type Usuario } from '../cuentas/usuarios.js';
import { crearBdPrueba } from '../pruebas/bd.js';
import { Banco, type JugadorPartida } from './banco.js';
import { REGLAS_MONEDAS, repartirBote } from './reglas.js';

let bd: BaseDatos;
let banco: Banco;
beforeEach(async () => {
  bd = await crearBdPrueba();
  banco = new Banco(bd);
});
afterEach(() => bd.cerrar());

/** La suma del libro contable de un usuario tiene que ser igual a su saldo. */
async function libroCuadra(u: Usuario): Promise<boolean> {
  const [f] = await bd.consultar<{ suma: number }>('SELECT COALESCE(SUM(cantidad), 0)::int AS suma FROM movimientos WHERE usuario_id = $1', [u.id]);
  return f!.suma === (await banco.saldo(u.id));
}

const enMesa = (usuarios: Usuario[], equipos: number[]): JugadorPartida[] =>
  usuarios.map((u, i) => ({ usuarioId: u.id, nombre: u.nombre, asiento: i, equipo: equipos[i]! }));

describe('repartirBote', () => {
  it('la casa se queda el 10 % y lo que sobra al dividir', () => {
    expect(repartirBote(2000, 1)).toEqual({ premioPorJugador: 1800, comision: 200 });
    expect(repartirBote(2000, 2)).toEqual({ premioPorJugador: 900, comision: 200 });
    // 3 × 333 = 999 → 1050 - 105 = 945... con 2 ganadores: 472 cada uno y 106 a la casa.
    expect(repartirBote(1050, 2)).toEqual({ premioPorJugador: 472, comision: 106 });
    expect(repartirBote(0, 2)).toEqual({ premioPorJugador: 0, comision: 0 });
  });
});

describe('migraciones', () => {
  it('correrlas otra vez no hace nada', async () => {
    expect(await migrar(bd)).toEqual([]);
  });
});

describe('cuentas', () => {
  it('registrar da el regalo de bienvenida y lo anota en el libro', async () => {
    const ana = await registrar(bd, 'Ana', 'contrasena-segura');
    expect(ana).toMatchObject({ nombre: 'Ana', monedas: REGLAS_MONEDAS.regaloBienvenida });
    expect(await libroCuadra(ana)).toBe(true);
  });

  it('la contraseña se guarda como hash, nunca tal cual', async () => {
    await registrar(bd, 'Ana', 'contrasena-segura');
    const [f] = await bd.consultar<{ hash_contrasena: string }>('SELECT hash_contrasena FROM usuarios');
    expect(f!.hash_contrasena).toMatch(/^scrypt\$/);
    expect(f!.hash_contrasena).not.toContain('contrasena-segura');
  });

  it('no deja dos usuarios con el mismo nombre (sin importar mayúsculas)', async () => {
    await registrar(bd, 'Ana', 'contrasena-segura');
    await expect(registrar(bd, 'ANA', 'otra-contrasena')).rejects.toThrow('ya está en uso');
  });

  it('iniciar sesión: bien con la contraseña correcta, mismo error si el usuario no existe', async () => {
    await registrar(bd, 'Ana', 'contrasena-segura');
    expect(await iniciarSesion(bd, 'ana', 'contrasena-segura')).toMatchObject({ nombre: 'Ana' });
    await expect(iniciarSesion(bd, 'Ana', 'mala')).rejects.toThrow('Usuario o contraseña incorrectos');
    await expect(iniciarSesion(bd, 'Nadie', 'mala')).rejects.toThrow('Usuario o contraseña incorrectos');
  });
});

describe('entradas y premios', () => {
  it('1v1: cada uno paga 100, el ganador se lleva 180 y la casa 20', async () => {
    const ana = await registrar(bd, 'Ana', 'contrasena-segura');
    const beto = await registrar(bd, 'Beto', 'contrasena-segura');
    const { partidaId, saldos } = await banco.cobrarEntradas('ABC234', '1v1', 100, enMesa([ana, beto], [0, 1]));
    expect(saldos.map((s) => s.monedas)).toEqual([900, 900]);

    expect(await banco.pagarPremio(partidaId, 0)).toEqual([{ usuarioId: ana.id, monedas: 1080 }]);
    expect(await banco.saldo(beto.id)).toBe(900);
    const [p] = await bd.consultar<{ estado: string; comision: number }>('SELECT estado, comision FROM partidas WHERE id = $1', [partidaId]);
    expect(p).toEqual({ estado: 'terminada', comision: 20 });
    expect((await libroCuadra(ana)) && (await libroCuadra(beto))).toBe(true);
  });

  it('2v2: el premio se reparte entre la pareja ganadora', async () => {
    const us = await Promise.all(['Ana', 'Beto', 'Carla', 'Dani'].map((n) => registrar(bd, n, 'contrasena-segura')));
    const { partidaId } = await banco.cobrarEntradas('ABC234', '2v2', 500, enMesa(us, [0, 1, 0, 1]));
    const pagos = await banco.pagarPremio(partidaId, 1); // ganan Beto y Dani
    // Bote 2000, casa 200, 900 para cada uno.
    expect(pagos).toEqual([
      { usuarioId: us[1]!.id, monedas: 500 + 900 },
      { usuarioId: us[3]!.id, monedas: 500 + 900 },
    ]);
  });

  it('si a uno NO le alcanza, no se le cobra a NADIE (transacción)', async () => {
    const ana = await registrar(bd, 'Ana', 'contrasena-segura');
    const beto = await registrar(bd, 'Beto', 'contrasena-segura');
    await expect(banco.cobrarEntradas('ABC234', '1v1', 5000, enMesa([ana, beto], [0, 1]))).rejects.toThrow('no tiene monedas suficientes');
    expect(await banco.saldo(ana.id)).toBe(1000);
    expect(await banco.saldo(beto.id)).toBe(1000);
    expect(await bd.consultar('SELECT * FROM partidas')).toEqual([]);
  });

  it('pagar dos veces la misma partida solo paga una', async () => {
    const ana = await registrar(bd, 'Ana', 'contrasena-segura');
    const beto = await registrar(bd, 'Beto', 'contrasena-segura');
    const { partidaId } = await banco.cobrarEntradas('ABC234', '1v1', 100, enMesa([ana, beto], [0, 1]));
    const [a, b] = await Promise.all([banco.pagarPremio(partidaId, 0), banco.pagarPremio(partidaId, 0)]);
    expect(a.length + b.length).toBe(1);
    expect(await banco.saldo(ana.id)).toBe(1080);
  });

  it('mesa sin apuesta (0): se registra la partida pero nadie paga ni cobra', async () => {
    const ana = await registrar(bd, 'Ana', 'contrasena-segura');
    const beto = await registrar(bd, 'Beto', 'contrasena-segura');
    const { partidaId } = await banco.cobrarEntradas('ABC234', '1v1', 0, enMesa([ana, beto], [0, 1]));
    expect(await banco.pagarPremio(partidaId, 0)).toEqual([]);
    expect(await banco.saldo(ana.id)).toBe(1000);
  });

  it('al arrancar, devuelve las entradas de partidas que quedaron a medias', async () => {
    const ana = await registrar(bd, 'Ana', 'contrasena-segura');
    const beto = await registrar(bd, 'Beto', 'contrasena-segura');
    await banco.cobrarEntradas('ABC234', '1v1', 100, enMesa([ana, beto], [0, 1]));
    expect(await banco.reembolsarPartidasColgadas()).toBe(1);
    expect(await banco.saldo(ana.id)).toBe(1000);
    expect(await banco.reembolsarPartidasColgadas()).toBe(0); // no se reembolsa dos veces
    expect(await libroCuadra(ana)).toBe(true);
  });
});

describe('bonos', () => {
  it('bono diario: una vez por día', async () => {
    const ana = await registrar(bd, 'Ana', 'contrasena-segura');
    expect(await banco.bonosDisponibles(ana.id)).toEqual({ bonoDiario: true, rescate: false });
    expect(await banco.cobrarBonoDiario(ana.id)).toBe(1100);
    await expect(banco.cobrarBonoDiario(ana.id)).rejects.toThrow('Ya cobraste el bono de hoy');
    expect((await banco.bonosDisponibles(ana.id)).bonoDiario).toBe(false);
  });

  it('bono diario: si llegan dos peticiones a la vez, solo una cobra', async () => {
    const ana = await registrar(bd, 'Ana', 'contrasena-segura');
    const r = await Promise.allSettled([banco.cobrarBonoDiario(ana.id), banco.cobrarBonoDiario(ana.id)]);
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(await banco.saldo(ana.id)).toBe(1100);
  });

  it('rescate: solo con menos de 100 monedas, y una vez cada 24 h', async () => {
    const ana = await registrar(bd, 'Ana', 'contrasena-segura');
    const beto = await registrar(bd, 'Beto', 'contrasena-segura');
    await expect(banco.cobrarRescate(ana.id)).rejects.toThrow('menos de 100');

    // Ana pierde casi todo en una partida.
    const { partidaId } = await banco.cobrarEntradas('ABC234', '1v1', 950, enMesa([ana, beto], [0, 1]));
    await banco.pagarPremio(partidaId, 1);
    expect(await banco.saldo(ana.id)).toBe(50);

    expect((await banco.bonosDisponibles(ana.id)).rescate).toBe(true);
    expect(await banco.cobrarRescate(ana.id)).toBe(350);
    await expect(banco.cobrarRescate(ana.id)).rejects.toThrow();
    expect(await libroCuadra(ana)).toBe(true);
  });
});
