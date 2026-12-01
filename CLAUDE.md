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
- **PENDIENTE (preguntar al dueño):** cómo se cuentan los puntos en pintintín al tranque y a la dominada. Está configurable en `PuntajePintintin` (`src/juego/modos.ts`) con un valor provisional.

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
1. **Lógica del juego en TypeScript puro, con tests** (sin app ni servidor). ← estamos aquí
2. Servidor con Node + Socket.IO.
3. App con React Native + Expo.

### Progreso del paso 1
- [x] Fichas (28), barajar (Fisher–Yates con `crypto.randomInt`), repartir por modo, `ModoJuego` y `ConfigPartida`.
- [x] Mesa: colocar fichas en las puntas (inmutable), validar jugadas, jugadas posibles, salida de la primera mano (`mano.ts`, `mesa.ts`, `salida.ts`).
  - **PENDIENTE (preguntar):** en 1v1/pintintín, si nadie tiene el doble seis, ahora sale el doble más alto y, si no hay dobles, la ficha con más puntos. Confirmar.
- [x] Turnos, pase, robo del pozo, dominada y tranque (`estado-mano.ts`, patrón reducer: `aplicarAccion(estado, jugador, accion)`). Tranque se detecta en cuanto nadie puede jugar ni robar.
- [x] Vista por jugador (`vista.ts`): el servidor solo envía a cada cliente lo que puede ver.
  - **PENDIENTE (preguntar):** ¿el "pase" da puntos (ej. pase corrido en 2v2)? ¿Al robar, se roba de una en una (así está ahora)?
- [ ] Fin de mano: dominada y tranque; conteo de puntos y capicúa.
- [ ] Partida completa hasta 200 puntos.

## Comandos
- `npm test` – corre los tests una vez (Vitest).
- `npm run test:watch` – tests en modo watch.
- `npm run typecheck` – revisa los tipos (incluye los tests).
- `npm run build` – compila a `dist/` (sin tests).

## Convenciones de código
- Nombres en español para el dominio (ficha, mano, pozo, mesa, tranque).
- Lógica pura: funciones sin efectos secundarios, que no mutan sus entradas. Así se puede testear y el servidor puede reutilizarla.
- Toda aleatoriedad entra como parámetro (`Aleatorio`): en producción `crypto`, en tests un generador con semilla. Nunca `Math.random()` en la lógica del juego.
- Los tests van al lado del código: `algo.ts` → `algo.test.ts`.
- TypeScript estricto (`strict`, `noUncheckedIndexedAccess`). Imports con extensión `.js` (requisito de `nodenext`).
