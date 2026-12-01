# Imagen del SERVIDOR (la app móvil no va aquí).
# Dos etapas: en la primera compilamos TypeScript; en la segunda solo copiamos
# el JavaScript compilado y las dependencias de producción (imagen más chica y segura).

# ---------- 1. Construir ----------
FROM node:22-slim AS construir
WORKDIR /app

# Primero solo los package.json: si no cambian, Docker reutiliza la capa del
# `npm ci` y las siguientes construcciones son mucho más rápidas.
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/juego/package.json packages/juego/
COPY apps/servidor/package.json apps/servidor/
COPY apps/app/package.json apps/app/
# Solo las dependencias del juego y del servidor (nada de Expo/React Native).
RUN npm ci -w @domino/juego -w @domino/servidor --include-workspace-root

COPY packages/juego packages/juego
COPY apps/servidor apps/servidor
RUN npm run build

# ---------- 2. Producción ----------
FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/juego/package.json packages/juego/
COPY apps/servidor/package.json apps/servidor/
COPY apps/app/package.json apps/app/
RUN npm ci -w @domino/juego -w @domino/servidor --omit=dev && npm cache clean --force

COPY --from=construir /app/packages/juego/dist packages/juego/dist
COPY --from=construir /app/apps/servidor/dist apps/servidor/dist

# No correr como root: si alguien encontrara una falla, tendría menos permisos.
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://localhost:'+(process.env.PORT||3000)+'/salud').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/servidor/dist/index.js"]
