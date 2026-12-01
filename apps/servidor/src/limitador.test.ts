import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import type { ErrorApi } from './protocolo.js';
import { api, servidorDePrueba } from './pruebas/clientes.js';

let servidor: Awaited<ReturnType<typeof servidorDePrueba>>;
beforeAll(async () => {
  servidor = await servidorDePrueba({ limiteAcceso: { maximo: 3, ventanaMs: 60_000 } });
});
afterAll(() => servidor.cerrar());

describe('límite de intentos de login', () => {
  it('después de 3 intentos desde la misma IP responde 429 con un mensaje claro', async () => {
    const intento = () =>
      api<ErrorApi>(servidor.url, '/api/login', { metodo: 'POST', cuerpo: { nombre: 'Nadie', contrasena: 'contrasena-mala' } });

    for (let i = 0; i < 3; i++) expect((await intento()).estado).toBe(401);
    const bloqueado = await intento();
    expect(bloqueado.estado).toBe(429);
    expect(bloqueado.datos.error).toContain('Demasiados intentos');

    // El registro comparte el mismo límite (si no, se podría usar para probar nombres).
    const registro = await api(servidor.url, '/api/registro', { metodo: 'POST', cuerpo: { nombre: 'Nuevo', contrasena: 'contrasena-larga' } });
    expect(registro.estado).toBe(429);

    // Lo demás de la API sigue funcionando.
    expect((await api(servidor.url, '/salud')).estado).toBe(200);
  });
});
