/**
 * Sesiones: quién es quién, aunque cambie la conexión.
 *
 * Cada vez que el celular pierde internet y vuelve, Socket.IO crea una conexión
 * NUEVA con un `socket.id` distinto. Por eso no podemos usar el socket.id como
 * identidad del jugador.
 *
 * Solución: al conectarse por primera vez, el servidor le da al jugador un TOKEN
 * secreto. La app lo guarda y lo manda en cada reconexión. Con el token sabemos
 * que es la misma persona y le devolvemos su asiento.
 *
 * El token es un UUID aleatorio (crypto.randomUUID): imposible de adivinar.
 * Cuando haya cuentas de usuario, esto se cambiará por un JWT ligado a la cuenta.
 */
import { randomUUID } from 'node:crypto';

export interface Sesion {
  readonly jugadorId: string;
  readonly token: string;
  nombre: string;
}

export class Sesiones {
  private readonly porToken = new Map<string, Sesion>();

  /** Recupera la sesión del token, o crea una nueva si no hay token o no es válido. */
  abrir(nombre: string, token?: string): { sesion: Sesion; reconectado: boolean } {
    const existente = token ? this.porToken.get(token) : undefined;
    if (existente) {
      existente.nombre = nombre; // puede haber cambiado su nombre
      return { sesion: existente, reconectado: true };
    }
    const sesion: Sesion = { jugadorId: randomUUID(), token: randomUUID(), nombre };
    this.porToken.set(sesion.token, sesion);
    return { sesion, reconectado: false };
  }
}
