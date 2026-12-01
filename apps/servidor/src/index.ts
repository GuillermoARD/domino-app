/**
 * Punto de entrada: arranca el servidor.
 *   npm run dev:servidor     (desde la raíz; se reinicia solo al guardar)
 *
 * Variables de entorno:
 *   PORT          Puerto (3000 por defecto).
 *   DATABASE_URL  postgres://usuario:clave@host:5432/base. Sin ella, en desarrollo se usa
 *                 PGlite (Postgres dentro de Node) guardando los datos en .datos-dev/.
 *   JWT_SECRETO   Secreto para firmar las sesiones (obligatorio en producción).
 */
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { crearBaseDatos } from './bd/conexion.js';
import { migrar } from './bd/migraciones.js';
import { crearFirmador, secretoDesdeEntorno } from './cuentas/tokens.js';
import { Banco } from './monedas/banco.js';
import { iniciarServidor } from './servidor.js';

const CARPETA_DEV = '.datos-dev';
const enProduccion = process.env['NODE_ENV'] === 'production';
const url = process.env['DATABASE_URL'];

if (!url && enProduccion) throw new Error('En producción hace falta DATABASE_URL.');
if (!url) mkdirSync(CARPETA_DEV, { recursive: true });

const bd = await crearBaseDatos({ url, carpeta: `${CARPETA_DEV}/pglite` });
const aplicadas = await migrar(bd);
if (aplicadas.length) console.log(`Migraciones aplicadas: ${aplicadas.join(', ')}`);

const reembolsadas = await new Banco(bd).reembolsarPartidasColgadas();
if (reembolsadas) console.log(`Se devolvieron las entradas de ${reembolsadas} partida(s) que quedaron a medias.`);

const servidor = await iniciarServidor({
  bd,
  firmador: crearFirmador(secretoDev() ?? secretoDesdeEntorno()),
  puerto: Number(process.env['PORT'] ?? 3000),
});
console.log(`🁫 Servidor de dominó escuchando en http://localhost:${servidor.puerto} (${url ? 'PostgreSQL' : 'PGlite en ' + CARPETA_DEV})`);

// Al cerrar (Ctrl+C en tu PC, o SIGTERM cuando Render publica una versión nueva),
// cerramos las conexiones con calma antes de salir.
for (const senal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(senal, () => {
    console.log(`\n${senal}: cerrando servidor...`);
    void servidor
      .cerrar()
      .then(() => bd.cerrar())
      .then(() => process.exit(0));
  });
}

/** En desarrollo, un secreto guardado en .datos-dev para no cerrar las sesiones en cada reinicio. */
function secretoDev(): string | null {
  if (enProduccion || process.env['JWT_SECRETO']) return null;
  const archivo = `${CARPETA_DEV}/secreto-jwt.txt`;
  if (!existsSync(archivo)) {
    mkdirSync(CARPETA_DEV, { recursive: true });
    writeFileSync(archivo, randomBytes(32).toString('hex'));
  }
  return readFileSync(archivo, 'utf8').trim();
}
