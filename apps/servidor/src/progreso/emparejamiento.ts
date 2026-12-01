/**
 * Colas de emparejamiento: una por cada ciudad y modo (ej. "santiago:2v2").
 *
 * Funciona como la fila del colmado: el primero que llega es el primero que
 * juega. Cuando en una cola hay suficientes jugadores para una mesa, salen
 * juntos los primeros y el servidor les arma la mesa.
 *
 * Esta clase no sabe nada de red ni de monedas: eso lo revisa el servidor ANTES
 * de meter a alguien en la cola.
 */
import { REGLAS_MODO, type ModoJuego } from '@domino/juego';
import { ErrorParaUsuario } from '../errores.js';

export interface EnCola {
  readonly id: string;
  readonly nombre: string;
}

export const claveCola = (ciudad: string, modo: ModoJuego) => `${ciudad}:${modo}`;

export class ColasEmparejamiento {
  private readonly colas = new Map<string, EnCola[]>();
  /** En qué cola está cada jugador (solo puede estar en una). */
  private readonly colaDe = new Map<string, { ciudad: string; modo: ModoJuego }>();

  /**
   * Mete al jugador en la cola. Si con él ya hay suficientes, los saca a todos
   * de la cola y devuelve el grupo para armar la mesa. Si no, devuelve null.
   */
  entrar(jugador: EnCola, ciudad: string, modo: ModoJuego): EnCola[] | null {
    if (this.colaDe.has(jugador.id)) throw new ErrorParaUsuario('Ya estás buscando mesa.', 409);
    const clave = claveCola(ciudad, modo);
    const cola = this.colas.get(clave) ?? [];
    cola.push(jugador);
    this.colas.set(clave, cola);
    this.colaDe.set(jugador.id, { ciudad, modo });

    const necesarios = REGLAS_MODO[modo].jugadores;
    if (cola.length < necesarios) return null;

    const grupo = cola.splice(0, necesarios);
    for (const j of grupo) this.colaDe.delete(j.id);
    return grupo;
  }

  /** Saca al jugador de su cola. Devuelve en qué cola estaba (para avisar a los demás) o null. */
  salir(jugadorId: string): { ciudad: string; modo: ModoJuego } | null {
    const donde = this.colaDe.get(jugadorId);
    if (!donde) return null;
    this.colaDe.delete(jugadorId);
    const cola = this.colas.get(claveCola(donde.ciudad, donde.modo)) ?? [];
    const i = cola.findIndex((j) => j.id === jugadorId);
    if (i !== -1) cola.splice(i, 1);
    return donde;
  }

  dondeEsta(jugadorId: string): { ciudad: string; modo: ModoJuego } | null {
    return this.colaDe.get(jugadorId) ?? null;
  }

  /** Quiénes esperan en una cola, en orden de llegada. */
  esperando(ciudad: string, modo: ModoJuego): readonly EnCola[] {
    return this.colas.get(claveCola(ciudad, modo)) ?? [];
  }
}
