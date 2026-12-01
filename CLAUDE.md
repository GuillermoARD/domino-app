# Dominó RD – contexto del proyecto

App móvil de dominó online, estilo dominicano, con monedas tipo 8 Ball Pool. Se publicará en la Play Store.

## Sobre el dueño del proyecto
- Está aprendiendo a programar (JavaScript, Node.js, TypeScript, bases de datos) y quiere este proyecto para aprender y para su portafolio (busca su primer trabajo).
- **Explica siempre qué haces y por qué**, en español, paso a paso. Nada de magia sin explicar.
- Está aprendiendo inglés: añade de vez en cuando un "English tip" corto.

## Modos de juego
- **2v2 (parejas):** 4 jugadores, 7 fichas cada uno, sin pozo. Parejas: asientos 0+2 contra 1+3.
- **1v1:** 2 jugadores, 7 fichas cada uno, 14 en el pozo.
- **Pintintín (1v1v1):** 3 jugadores, 7 fichas cada uno, 7 en el pozo.
- En 1v1 y pintintín: opción **con robo** (si no llevas, robas del pozo hasta poder jugar; si se acaba, pasas) o **sin robo** (si no llevas, pasas).
- Partidas a 200 puntos (configurable). Reglas dominicanas: pase, tranque y bono por capicúa.

## Reglas de puntos (confirmadas por el dueño) – `src/juego/puntuacion.ts`
- **Dominada:** el ganador (o su pareja) se lleva la suma de TODAS las fichas que quedan en las manos.
- **Capicúa:** +30 si la última ficha pega en las dos puntas. Por defecto no cuenta si las puntas eran iguales (`capicuaConPuntasIguales`, sin confirmar).
- **Pase:** +30 para quien juega una ficha y nadie más va (todos los demás pasan seguido). En 1v1 basta con que el rival pase.
- **Tranque 2v2:** el que tranca se compara con el jugador de su derecha (el siguiente en turno). Gana el de menos puntos; empate → gana el que trancó. Se suman las 4 manos.
- **Tranque 1v1 y pintintín:** gana el de menos puntos y se lleva lo de los demás. Empate con el que trancó → gana el que trancó. (Supuesto sin confirmar: si empatan dos que no trancaron, gana el primero en turno después del que trancó.)
- **Salida:** primera mano, el doble más alto (si no hay dobles, la ficha más alta), obligado. Manos siguientes: el ganador de la mano anterior, libre.
- Los puntos se suman al final de cada mano (incluidos los de pase). Si varios pasan de 200 en la misma mano, gana el que tenga más; empate → el que ganó la mano.

## Tipos de partida
- **Ranked:** solo o con compañero. El matchmaking intenta parejas fijas contra parejas fijas, y solos contra solos. Rango individual. Entrada según rango: Bronce 200, Plata 500, Oro 1,500, Diamante 5,000.
- **Amistosas:** cualquier combinación, entrada baja, sin puntos de rango. Mesas privadas con código; el creador elige la apuesta (puede ser 0).
- **Contra la IA:** gratis, sin apuestas, para practicar.

## Monedas
- Cada jugador paga la entrada; el bote va al ganador o a la pareja ganadora; la casa se queda ~10%.
- Mesas por ciudad: Santiago (100), Santo Domingo (500), Punta Cana (2,500, se desbloquea en nivel 20).
- Bono diario, bono de rescate si te quedas en 0 y misiones.
- Más adelante se podrán comprar monedas con dinero real, pero **NUNCA retirarlas**.
- **Todo lo de monedas y jugadas se valida en el servidor** (anti-trampas). El cliente nunca decide.

## Stack
- App: React Native + Expo + TypeScript.
- Servidor: Node.js + Socket.IO.
- Base de datos: PostgreSQL.

## Diseño
`disenos/` tiene las primeras pantallas (Inicio, Partida 2v2, Ranking) en HTML y un README con colores y fuentes. Úsalas como referencia visual cuando lleguemos a la app.
Colores: fondo #0E1714, superficie #18261F, borde #2A3B33, verde mesa #1F5E46, dorado #F2B544, texto #EEF3EF, texto secundario #A9B8B0. Fuentes: Space Grotesk (títulos) e Inter (texto).

## Orden de trabajo
1. **Lógica del juego en TypeScript puro, con tests** (sin app ni servidor). ✅
2. **Servidor con Node + Socket.IO.** ✅ (lo básico; faltan cuentas, BD y matchmaking)
3. **App con React Native + Expo.** ← estamos aquí

## Estructura (monorepo con npm workspaces)
```
packages/juego/   @domino/juego     Lógica pura del juego (sin red, sin BD)
apps/servidor/    @domino/servidor  Node + Socket.IO; usa @domino/juego
apps/app/         @domino/app       React Native + Expo (SDK 58) + Expo Router
disenos/                            Pantallas de referencia en HTML
tsconfig.base.json                  Config de TypeScript compartida
```
- Las dependencias de desarrollo comunes (typescript, vitest, @types/node) van en la raíz.
- `@domino/juego` exporta con la condición `"source"` → en desarrollo/tests se usa su `src/` directamente (tsx `--conditions=source`, `customConditions` en tsconfig, alias en `vitest.config.ts` del servidor). Al compilar se usa `dist/`.

### Progreso del paso 1
- [x] Fichas (28), barajar (Fisher–Yates con `crypto.randomInt`), repartir por modo, `ModoJuego` y `ConfigPartida`.
- [x] Mesa: colocar fichas en las puntas (inmutable), validar jugadas, jugadas posibles, salida de la primera mano (`mano.ts`, `mesa.ts`, `salida.ts`).
- [x] Turnos, pase, robo del pozo, dominada y tranque (`estado-mano.ts`, patrón reducer: `aplicarAccion(estado, jugador, accion)`). Tranque se detecta en cuanto nadie puede jugar ni robar.
- [x] Vista por jugador (`vista.ts`): el servidor solo envía a cada cliente lo que puede ver.
- [x] Conteo de puntos (`puntuacion.ts`) y partida completa hasta 200 (`partida.ts`).
- [ ] Bot/IA más listo para el modo "contra la IA".

### Progreso del paso 2 (servidor)
- [x] Protocolo tipado (`apps/servidor/src/protocolo.ts`), validación con Zod (`esquemas.ts`), `GestorMesas` en memoria (`mesas.ts`), capa Socket.IO (`servidor.ts`).
- [x] Mesas privadas con código de 6 caracteres; la partida empieza al llenarse; cada jugador recibe solo su vista; siguiente mano tras una pausa.
- [x] Reconexión con token de sesión (`sesiones.ts`): el servidor da un token en `sesion:iniciada`; la app lo manda en `auth` al reconectar y recupera su asiento. Desconectarse ≠ salir: antes de empezar libera el asiento; jugando lo guarda.
- [x] Reloj por mesa en `servidor.ts` (`huboCambio` → `programarReloj`): 20 s por turno (`turnoVence` en el estado), 1.5 s si está desconectado, 4 s entre manos. Si todos se van a mitad de partida, los bots la terminan y la mesa se borra.
- [x] Bot en `@domino/juego` (`bot.ts`, `elegirAccion(vista)`): decide solo con la vista del jugador (no hace trampa). Sirve también para el modo contra la IA.
- **Cliente (lección aprendida):** el servidor puede mandar varios estados seguidos con "es mi turno". La app debe enviar UNA acción a la vez y actuar con el estado de `version` más alta (ver `jugarSolo` en `apps/servidor/src/pruebas/clientes.ts`).
- [ ] Cuentas de usuario + PostgreSQL (monedas, entradas, bote, comisión 10%).
- [ ] Matchmaking (ranked, amistosas, mesas por ciudad).

### Progreso del paso 3 (app) – `apps/app/src/`
- [x] `conexion/ConexionProvider.tsx`: un socket para toda la app (Context + `useConexion()`), nombre y token en AsyncStorage, solo acepta estados con `version` más nueva, una jugada a la vez, corrige la diferencia de reloj con `horaServidor`.
- [x] Pantallas (Expo Router, `src/app/`): `index.tsx` (nombre → crear mesa / unirse con código) y `mesa.tsx` (sala de espera con código, partida, confirmación para abandonar).
- [x] Componentes: `Ficha` (puntos con Views), `Tablero`, `ResultadoMano`, `Boton`, `Segmentado`. Colores y fuentes en `tema.ts`.
- [ ] Frases rápidas, sonidos y animaciones de fichas.
- [ ] Pantallas de Ranking y perfil (diseño en `disenos/`).
- La app solo importa TIPOS de `@domino/juego` y `@domino/servidor/protocolo` (`import type`): toda la lógica vive en el servidor.
- URL del servidor (`conexion/url.ts`): `EXPO_PUBLIC_SERVIDOR_URL` o, en desarrollo, la IP de la PC que corre Expo (puerto 3000).
- Expo: AGENTS.md de `apps/app` pide consultar la documentación de la versión del SDK. El servicio de versiones de Expo está bloqueado en la sesión en la nube; las versiones compatibles salen de `expo/bundledNativeModules.json`.

### Protocolo Socket.IO (resumen)
- Conexión: `io(url, { auth: (cb) => cb({ nombre, token }) })`. El servidor responde con `sesion:iniciada` ({ jugadorId, token, nombre, reconectado }).
- App → servidor (con respuesta `{ ok: true, ... } | { ok: false, error }`): `mesa:crear`, `mesa:unirse`, `mesa:salir`, `juego:accion`.
- Servidor → app: `mesa:actualizada` (InfoMesa), `partida:estado` (EstadoParaJugador, con `version`).

## Comandos (desde la raíz)
- `npm test` – tests de todos los paquetes (Vitest).
- `npm run typecheck` – revisa los tipos de todos los paquetes.
- `npm run build` – compila juego y servidor a `dist/`.
- `npm run dev:servidor` – arranca el servidor en el puerto 3000 y se reinicia al guardar.
- `npm run dev:app` – arranca Expo (QR para Expo Go; `w` para abrir en el navegador).
- Un solo paquete: `npm test -w @domino/juego`, `npm run test:watch -w @domino/servidor`.

## Convenciones de código
- Nombres en español para el dominio (ficha, mano, pozo, mesa, tranque).
- Lógica pura: funciones sin efectos secundarios, que no mutan sus entradas. Así se puede testear y el servidor puede reutilizarla.
- Toda aleatoriedad entra como parámetro (`Aleatorio`): en producción `crypto`, en tests un generador con semilla. Nunca `Math.random()` en la lógica del juego.
- Los tests van al lado del código: `algo.ts` → `algo.test.ts`.
- Servidor: TODO lo que llega del cliente se valida con Zod; la lógica vive en `@domino/juego` / `GestorMesas`, y `servidor.ts` solo conecta red ↔ lógica.
- TypeScript estricto (`strict`, `noUncheckedIndexedAccess`). Imports con extensión `.js` (requisito de `nodenext`).
