# Dominó RD

Dominó dominicano online para Android: **2 vs 2**, **1 vs 1** y **pintintín**, con las reglas de RD (pase, tranque y capicúa) y partidas a 200 puntos.

Monorepo en TypeScript con tres partes que comparten tipos:

| Paquete | Qué es | Tecnologías |
|---|---|---|
| [`packages/juego`](packages/juego) | Lógica pura del juego: fichas, reparto, turnos, robo, tranque, conteo de puntos y un bot | TypeScript, Vitest |
| [`apps/servidor`](apps/servidor) | API de cuentas y monedas + servidor en tiempo real: mesas privadas con código, validación anti-trampas, reconexión y reloj de turno | Node.js, Express, Socket.IO, PostgreSQL, Zod, JWT |
| [`apps/app`](apps/app) | App móvil | React Native, Expo, Expo Router |

## Decisiones de diseño

- **El servidor manda.** La app nunca decide si una jugada es válida: todo se valida en el servidor con la misma lógica de `@domino/juego`. Lo que llega del cliente se valida con Zod antes de tocar el juego.
- **Cada jugador ve solo lo suyo.** El servidor envía a cada uno una *vista* sin las fichas de los demás ni del pozo (hay un test que lo comprueba).
- **Lógica pura e inmutable.** El estado de la mano avanza con un reducer, `aplicarAccion(estado, jugador, accion)`, sin efectos secundarios. Es fácil de testear y de reutilizar.
- **Aleatoriedad segura e inyectable.** El barajado usa Web Crypto en producción y un generador con semilla en los tests.
- **El dinero, en transacciones.** Cobrar la entrada a los 4 jugadores es una sola transacción de PostgreSQL: o pagan todos o no paga nadie. Cada movimiento queda en un libro contable (`movimientos`), la base de datos impide saldos negativos (`CHECK`) y las condiciones van dentro del `UPDATE`, así dos peticiones simultáneas no pueden cobrar un bono dos veces ni pagar un premio doble (hay tests de concurrencia contra Postgres real).
- **Contraseñas con scrypt y sesiones con JWT.** Nunca se guarda una contraseña tal cual. El SQL siempre usa parámetros, así que no hay inyección SQL.
- **Emparejamiento por colas.** Cada ciudad y modo tiene su cola: cuando hay suficientes jugadores, el servidor arma la mesa, cobra la entrada y reparte. Para jugar contra la IA, los asientos vacíos se llenan con el mismo bot que juega por los desconectados.
- **Pensado para el celular.** Hay reconexión con token de sesión, y si un jugador se desconecta o se le acaba el tiempo, un bot juega por él usando solo lo que ese jugador podría ver.

## Tests

```bash
npm test          # 174 tests: reglas, simulación de miles de manos, banco, API y servidor con clientes Socket.IO reales
# Por defecto la base de datos de los tests es PGlite (Postgres dentro de Node). Para usar un Postgres real:
BD_PRUEBAS_URL=postgres://usuario:clave@localhost:5432/pruebas npm test -w @domino/servidor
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

- **Base de datos:** si no configuras nada, el servidor usa PGlite y guarda los datos en `apps/servidor/.datos-dev/`. Para usar tu PostgreSQL: `DATABASE_URL=postgres://usuario:clave@localhost:5432/domino npm run dev:servidor`. Las tablas se crean solas (migraciones).
- **En el celular:** escanea el código QR que sale en la terminal 2 con Expo Go.
- **En el navegador:** en la terminal 2, presiona `w`.
- Para jugar contra alguien, una persona crea la mesa y la otra se une con el código. Para probar solo, abre la app en el celular y en el navegador a la vez.

Si el celular no conecta con el servidor, revisa que el firewall de Windows permita Node.js en redes privadas (puerto 3000).

## Publicar el servidor en internet (gratis)

El servidor se publica con Docker en **Render** y la base de datos va en **Neon** (PostgreSQL). Los dos tienen plan gratis y se entra con la cuenta de GitHub.

1. **Base de datos (Neon):** entra a [neon.tech](https://neon.tech) con GitHub → *New project* → nombre `domino`, región **AWS US East (N. Virginia)** → copia la *connection string* (empieza con `postgres://` y termina con `?sslmode=require`).
2. **Servidor (Render):** entra a [render.com](https://render.com) con GitHub → *New +* → **Blueprint** → elige este repositorio. Render lee [`render.yaml`](render.yaml) y te pide `DATABASE_URL`: pega la de Neon. El `JWT_SECRETO` lo inventa Render solo.
3. Espera a que termine el primer *deploy* (unos 5 minutos). Tu servidor queda en una URL como `https://domino-servidor.onrender.com`. Para probarlo, abre `https://…onrender.com/salud`: tiene que responder `{"ok":true}`.
4. **La app:** en `apps/app/`, copia `.env.example` como `.env` y pon tu URL. Reinicia `npm run dev:app`. Ahora puedes jugar desde cualquier lugar, no solo en tu WiFi.

Las tablas se crean solas al arrancar (migraciones). Cada `git push` a `main` publica una versión nueva.

> **Plan gratis de Render:** si nadie usa el servidor por 15 minutos, se "duerme", y la primera conexión tarda ~1 minuto en despertarlo. Para una app de verdad se usa el plan pagado (7 USD/mes).

## Integración continua

En cada push, [GitHub Actions](.github/workflows/ci.yml) revisa los tipos, corre todos los tests (también contra un PostgreSQL 16 real) y construye la imagen Docker.

## Estado

- [x] Lógica completa del juego y bot
- [x] Servidor: mesas privadas, reconexión y reloj de turno
- [x] App: inicio, sala de espera y mesa jugable en línea
- [x] Cuentas de usuario, monedas (entrada, bote, comisión del 10 %, bono diario y de rescate) con PostgreSQL
- [x] Mesas por ciudad con emparejamiento automático y niveles (Santiago, Santo Domingo y Punta Cana), práctica contra la IA
- [x] Listo para producción: Docker, Render + Neon, límite de intentos de login, CI con GitHub Actions
- [ ] Ranked (rango propio, parejas fijas), comprar monedas
- [ ] Publicación en Play Store
