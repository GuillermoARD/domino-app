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
- [x] Modo contra la IA (usa el mismo bot). Pendiente: niveles de dificultad.

### Progreso del paso 2 (servidor)
- [x] Protocolo tipado (`apps/servidor/src/protocolo.ts`), validación con Zod (`esquemas.ts`), `GestorMesas` en memoria (`mesas.ts`), capa Socket.IO (`servidor.ts`).
- [x] Mesas privadas con código de 6 caracteres; la partida empieza al llenarse; cada jugador recibe solo su vista; siguiente mano tras una pausa.
- [x] Reconexión: la identidad es el usuario del JWT; al reconectar recupera su asiento. Desconectarse ≠ salir: antes de empezar libera el asiento; jugando lo guarda.
- [x] Reloj por mesa en `servidor.ts` (`huboCambio` → `programarReloj`): 20 s por turno (`turnoVence` en el estado), 1.5 s si está desconectado, 4 s entre manos. Si todos se van a mitad de partida, los bots la terminan y la mesa se borra.
- [x] Bot en `@domino/juego` (`bot.ts`, `elegirAccion(vista)`): decide solo con la vista del jugador (no hace trampa). Sirve también para el modo contra la IA.
- **Cliente (lección aprendida):** el servidor puede mandar varios estados seguidos con "es mi turno". La app debe enviar UNA acción a la vez y actuar con el estado de `version` más alta (ver `jugarSolo` en `apps/servidor/src/pruebas/clientes.ts`).
- [x] Cuentas + PostgreSQL + monedas (ver sección "Cuentas y monedas").
- [ ] Matchmaking (ranked, amistosas, mesas por ciudad).

### Progreso del paso 3 (app) – `apps/app/src/`
- [x] `conexion/ConexionProvider.tsx`: sesión (JWT en AsyncStorage, `/api/yo` al abrir) y un socket para toda la app (Context + `useConexion()`); `conexion/api.ts` para la API HTTP; solo acepta estados con `version` más nueva, una jugada a la vez, corrige la diferencia de reloj con `horaServidor`.
- [x] Pantallas (Expo Router, `src/app/`): `index.tsx` (entrar / crear cuenta → lobby con monedas, bonos, crear mesa con apuesta / unirse con código) y `mesa.tsx` (sala de espera con código, partida, confirmación para abandonar).
- [x] Componentes: `Ficha` (puntos con Views), `Tablero`, `ResultadoMano`, `Boton`, `Segmentado`. Colores y fuentes en `tema.ts`.
- [ ] Frases rápidas, sonidos y animaciones de fichas.
- [ ] Pantallas de Ranking y perfil (diseño en `disenos/`).
- La app solo importa TIPOS de `@domino/juego` y `@domino/servidor/protocolo` (`import type`): toda la lógica vive en el servidor.
- URL del servidor (`conexion/url.ts`): `EXPO_PUBLIC_SERVIDOR_URL` o, en desarrollo, la IP de la PC que corre Expo (puerto 3000).
- Expo: AGENTS.md de `apps/app` pide consultar la documentación de la versión del SDK. El servicio de versiones de Expo está bloqueado en la sesión en la nube; las versiones compatibles salen de `expo/bundledNativeModules.json`.

### Cuentas y monedas – `apps/servidor/src/`
- `bd/conexion.ts`: interfaz `BaseDatos` (consultar / transaccion / ejecutarScript). Con `DATABASE_URL` → `pg`; sin ella → PGlite (`.datos-dev/` en desarrollo, memoria en tests). `bd/migraciones.ts`: migraciones en orden, nunca editar una ya aplicada (agregar una nueva).
- Tablas: `usuarios` (CHECK monedas >= 0, nombre único sin mayúsculas), `partidas`, `partida_jugadores`, `movimientos` (libro contable; la suma = saldo).
- `cuentas/`: scrypt (`contrasenas.ts`), JWT HS256 con jose, 30 días (`tokens.ts`; `JWT_SECRETO` obligatorio en producción, en dev se guarda en `.datos-dev/secreto-jwt.txt`), SQL de usuarios (`usuarios.ts`).
- `monedas/banco.ts`: `cobrarEntradas` (una transacción para todos), `pagarPremio` (candado `estado = 'jugando'`, no paga doble), `reembolsarPartidasColgadas` (al arrancar), `cobrarBonoDiario`, `cobrarRescate`. Reglas en `monedas/reglas.ts`: regalo 1000, bono diario 100 (día de RD), rescate 300 si < 100 (cada 24 h), comisión 10 %, apuesta máx. 10 000.
- `http.ts` (Express 5): `POST /api/registro`, `POST /api/login`, `GET /api/yo`, `POST /api/bonos/diario`, `POST /api/bonos/rescate`, `GET /api/movimientos`, `GET /salud`. Errores: `{ error }` con 400/401/404/409/500. `ErrorParaUsuario` (errores.ts) = mensaje que se muestra tal cual.
- Flujo de una mesa con apuesta: al unirse se revisa el saldo → al llenarse `unirse` devuelve `llena` y la mesa queda `empezando` → `banco.cobrarEntradas` → `gestor.empezar(codigo, partidaId)`. Al terminar, `huboCambio` → `pagarSiTermino` (una sola vez con `marcarPagada`) → `cuenta:monedas` a los ganadores.
- Tests: `pruebas/bd.ts` (PGlite o `BD_PRUEBAS_URL` con un esquema nuevo por test), `pruebas/clientes.ts` (`servidorDePrueba`, `api`, `crearClientes` que registra cuentas). Postgres 16 está instalado en la sesión en la nube: `pg_ctlcluster 16 main start`.
- **Pendiente:** límite de intentos de login (rate limiting), recuperar contraseña, comprar monedas (Google Play Billing, validación en el servidor), ranked (rango propio, parejas fijas contra parejas fijas).

### Niveles, mesas por ciudad y contra la IA – `apps/servidor/src/progreso/`
- `niveles.ts`: XP por partida en línea 20 (+30 si ganas). Subir del nivel n al n+1 cuesta 25×n (nivel 8 = 700 XP, nivel 20 = 4,750). El nivel NO se guarda: sale de `usuarios.xp` (migración 002). La XP se da en `banco.pagarPremio` (UPDATE ... FROM partida_jugadores).
- `ciudades.ts`: Santiago (100, nivel 1), Santo Domingo (500, nivel 8), Punta Cana (2,500, nivel 20). Reglas fijas de las mesas de ciudad: `CONFIG_CIUDAD` en servidor.ts (sin robo, a 200) para que las colas no se dividan. **PREGUNTAR al dueño** si 1v1/pintintín de ciudad deben ser con robo.
- `emparejamiento.ts`: `ColasEmparejamiento`, una cola por ciudad+modo, el primero que llega es el primero que juega; un jugador solo puede estar en una cola. Desconectarse o crear/unirse a otra mesa te saca de la cola.
- Contra la IA: `gestor.crearMesaLlena([yo], modo, opciones, { contraIA: true })` llena los demás asientos con bots (`esBot`, nombres José, María, Kelvin...). Sin cobro, sin XP, sin fila en la BD. La IA "piensa" `msBot` (900 ms). Salir de una mesa contra la IA la borra.
- Eventos nuevos: `cola:entrar`, `cola:salir`, `mesa:contraIA` (app → servidor); `cola:estado`, `cuenta:actualizada` (servidor → app, reemplaza a `cuenta:monedas`). `GET /api/ciudades`. `UsuarioPublico` trae nivel, xp, xpNivelActual y xpSiguienteNivel.

### Producción
- `Dockerfile` (raíz): dos etapas; instala SOLO `@domino/juego` y `@domino/servidor` (nada de Expo); corre como usuario `node`; `HEALTHCHECK` a `/salud`. `.dockerignore` deja fuera la app (menos su package.json, que `npm ci` necesita).
- `render.yaml`: Blueprint de Render (Docker, plan free, región virginia, `JWT_SECRETO` generado, `DATABASE_URL` se pide al crear → Neon, región us-east-1).
- En producción (`NODE_ENV=production`) son obligatorios `DATABASE_URL` y `JWT_SECRETO`. `SIGTERM` cierra con calma. `trust proxy` = 1 (IP real detrás del proxy de Render).
- `limitador.ts`: 10 intentos de login/registro por IP cada 15 min → 429.
- App: `apps/app/.env` con `EXPO_PUBLIC_SERVIDOR_URL` (ver `.env.example`).
- CI: `.github/workflows/ci.yml` (typecheck + tests con PGlite + tests del servidor contra Postgres 16 + docker build).
- **En la sesión en la nube**, Docker necesita `--network host`, el builder clásico (`DOCKER_BUILDKIT=0`) si Docker Hub da 429, y el certificado del proxy (copiar `/root/.ccr/ca-bundle.crt` al contexto y `NODE_EXTRA_CA_CERTS` en una copia del Dockerfile). Nada de eso va en el Dockerfile del repo.

### Protocolo Socket.IO (resumen)
- Conexión: `io(url, { auth: { token } })` con el JWT de la API. El servidor responde con `sesion:iniciada` ({ jugadorId, nombre, monedas, reconectado }) y avisa cambios de saldo con `cuenta:monedas`.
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
