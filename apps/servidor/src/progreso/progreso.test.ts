import { describe, it, expect } from 'vitest';
import { ColasEmparejamiento } from './emparejamiento.js';
import { nivelDesdeXp, progresoDesdeXp, xpParaNivel } from './niveles.js';

describe('niveles', () => {
  it('cada nivel cuesta un poco más que el anterior', () => {
    expect([1, 2, 3, 8, 20].map(xpParaNivel)).toEqual([0, 25, 75, 700, 4750]);
  });

  it('el nivel sale de la experiencia', () => {
    expect(nivelDesdeXp(0)).toBe(1);
    expect(nivelDesdeXp(24)).toBe(1);
    expect(nivelDesdeXp(25)).toBe(2);
    expect(nivelDesdeXp(700)).toBe(8);
    expect(nivelDesdeXp(4749)).toBe(19);
    expect(nivelDesdeXp(4750)).toBe(20);
  });

  it('da lo necesario para dibujar la barra de progreso', () => {
    expect(progresoDesdeXp(100)).toEqual({ nivel: 3, xp: 100, xpNivelActual: 75, xpSiguienteNivel: 150 });
  });
});

describe('ColasEmparejamiento', () => {
  const j = (id: string) => ({ id, nombre: id.toUpperCase() });

  it('1v1: el segundo que llega completa la mesa', () => {
    const colas = new ColasEmparejamiento();
    expect(colas.entrar(j('a'), 'santiago', '1v1')).toBeNull();
    expect(colas.esperando('santiago', '1v1')).toHaveLength(1);
    expect(colas.entrar(j('b'), 'santiago', '1v1')).toEqual([j('a'), j('b')]);
    expect(colas.esperando('santiago', '1v1')).toHaveLength(0);
    expect(colas.dondeEsta('a')).toBeNull(); // ya salieron de la cola
  });

  it('cada ciudad y cada modo tienen su propia cola', () => {
    const colas = new ColasEmparejamiento();
    colas.entrar(j('a'), 'santiago', '1v1');
    expect(colas.entrar(j('b'), 'santo-domingo', '1v1')).toBeNull();
    expect(colas.entrar(j('c'), 'santiago', '2v2')).toBeNull();
  });

  it('2v2: hacen falta 4, y salen los primeros en llegar', () => {
    const colas = new ColasEmparejamiento();
    for (const id of ['a', 'b', 'c']) expect(colas.entrar(j(id), 'santiago', '2v2')).toBeNull();
    expect(colas.entrar(j('d'), 'santiago', '2v2')?.map((x) => x.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('no se puede estar en dos colas; salir libera el lugar', () => {
    const colas = new ColasEmparejamiento();
    colas.entrar(j('a'), 'santiago', '1v1');
    expect(() => colas.entrar(j('a'), 'santiago', '2v2')).toThrow('Ya estás buscando mesa');
    expect(colas.salir('a')).toEqual({ ciudad: 'santiago', modo: '1v1' });
    expect(colas.salir('a')).toBeNull();
    // Ahora el que llega queda esperando solo (a ya no está).
    expect(colas.entrar(j('b'), 'santiago', '1v1')).toBeNull();
  });
});
