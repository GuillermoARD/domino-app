import { describe, it, expect } from 'vitest';
import { barajar } from './barajar.js';
import { aleatorioConSemilla } from '../test-utils/aleatorio-con-semilla.js';

describe('barajar', () => {
  const numeros = Array.from({ length: 28 }, (_, i) => i);

  it('mantiene los mismos elementos (solo cambia el orden)', () => {
    const resultado = barajar(numeros, aleatorioConSemilla(1));
    expect([...resultado].sort((x, y) => x - y)).toEqual(numeros);
  });

  it('no modifica el arreglo original', () => {
    const original = [...numeros];
    barajar(numeros, aleatorioConSemilla(1));
    expect(numeros).toEqual(original);
  });

  it('con la misma semilla da el mismo orden', () => {
    expect(barajar(numeros, aleatorioConSemilla(42))).toEqual(
      barajar(numeros, aleatorioConSemilla(42)),
    );
  });

  it('con semillas distintas da órdenes distintos', () => {
    expect(barajar(numeros, aleatorioConSemilla(1))).not.toEqual(
      barajar(numeros, aleatorioConSemilla(2)),
    );
  });

  it('funciona con el aleatorio seguro por defecto', () => {
    expect(barajar(numeros)).toHaveLength(28);
  });

  it('reparte de forma pareja: cada posición recibe cada elemento ~igual de veces', () => {
    // Barajamos [0,1,2] muchas veces y contamos qué número cae en la posición 0.
    const veces = [0, 0, 0];
    const aleatorio = aleatorioConSemilla(7);
    const rondas = 30_000;
    for (let i = 0; i < rondas; i++) {
      const primero = barajar([0, 1, 2], aleatorio)[0] as number;
      veces[primero]!++;
    }
    for (const v of veces) {
      // Esperamos ~10,000 cada uno; damos un margen de ±5%.
      expect(v / rondas).toBeGreaterThan(0.95 / 3);
      expect(v / rondas).toBeLessThan(1.05 / 3);
    }
  });
});
