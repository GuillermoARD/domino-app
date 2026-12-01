# Dominó RD

Dominó dominicano online para Android: **2 vs 2**, **1 vs 1** y **pintintín**, con las reglas de RD (pase, tranque y capicúa) y partidas a 200 puntos.

Monorepo en TypeScript con tres partes que comparten tipos:

| Paquete | Qué es | Tecnologías |
|---|---|---|
| [`packages/juego`](packages/juego) | Lógica pura del juego: fichas, reparto, turnos, robo, tranque, conteo de puntos y un bot | TypeScript, Vitest |
| [`apps/servidor`](apps/servidor) | Servidor en tiempo real: mesas privadas con código, validación anti-trampas, reconexión y reloj de turno | Node.js, Socket.IO, Zod |
| [`apps/app`](apps/app) | App móvil | React Native, Expo, Expo Router |

## Decisiones de diseño

- **El servidor manda.** La app nunca decide si una jugada es válida: todo se valida en el servidor con la misma lógica de `@domino/juego`. Lo que llega del cliente se valida con Zod antes de tocar el juego.
- **Cada jugador ve solo lo suyo.** El servidor envía a cada uno una *vista* sin las fichas de los demás ni del pozo (hay un test que lo comprueba).
- **Lógica pura e inmutable.** El estado de la mano avanza con un reducer, `aplicarAccion(estado, jugador, accion)`, sin efectos secundarios. Es fácil de testear y de reutilizar.
- **Aleatoriedad segura e inyectable.** El barajado usa Web Crypto en producción y un generador con semilla en los tests.
- **Pensado para el celular.** Hay reconexión con token de sesión, y si un jugador se desconecta o se le acaba el tiempo, un bot juega por él usando solo lo que ese jugador podría ver.

## Tests

```bash
npm test          # 137 tests: reglas, simulación de miles de manos, servidor con clientes Socket.IO reales
npm run typecheck # tipos de los tres paquetes
```

## Correrlo en tu PC

Necesitas **Node.js 22 o más nuevo**. Para el celular, la app **Expo Go** (Play Store), con el teléfono **en el mismo WiFi** que la PC.

```bash
npm install

# Terminal 1: el servidor (puerto 3000)
npm run dev:servidor

# Terminal 2: la app
npm run dev:app
```

- **En el celular:** escanea el código QR que sale en la terminal 2 con Expo Go.
- **En el navegador:** en la terminal 2, presiona `w`.
- Para jugar contra alguien, una persona crea la mesa y la otra se une con el código. Para probar solo, abre la app en el celular y en el navegador a la vez.

Si el celular no conecta con el servidor, revisa que el firewall de Windows permita Node.js en redes privadas (puerto 3000).

## Estado

- [x] Lógica completa del juego y bot
- [x] Servidor: mesas privadas, reconexión y reloj de turno
- [x] App: inicio, sala de espera y mesa jugable en línea
- [ ] Cuentas de usuario y PostgreSQL (monedas, entrada, bote y comisión)
- [ ] Ranked y matchmaking, mesas por ciudad, modo contra la IA
- [ ] Publicación en Play Store
