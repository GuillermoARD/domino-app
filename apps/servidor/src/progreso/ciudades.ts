/**
 * Mesas por ciudad: el emparejamiento automático.
 * Cada ciudad tiene su entrada y un nivel mínimo para jugar ahí.
 */
import type { CiudadPublica } from '../protocolo.js';

export const CIUDADES: readonly CiudadPublica[] = [
  { id: 'santiago', nombre: 'Santiago', entrada: 100, nivelMinimo: 1, descripcion: 'Para empezar' },
  { id: 'santo-domingo', nombre: 'Santo Domingo', entrada: 500, nivelMinimo: 8, descripcion: 'Intermedio' },
  { id: 'punta-cana', nombre: 'Punta Cana', entrada: 2500, nivelMinimo: 20, descripcion: 'Para los duros' },
];

export function buscarCiudad(id: string): CiudadPublica | undefined {
  return CIUDADES.find((c) => c.id === id);
}
