/**
 * Punto de entrada: arranca el servidor.
 *   npm run dev:servidor     (desde la raíz; se reinicia solo al guardar)
 */
import { iniciarServidor } from './servidor.js';

const puerto = Number(process.env['PORT'] ?? 3000);
const servidor = await iniciarServidor({ puerto });
console.log(`🁫 Servidor de dominó escuchando en http://localhost:${servidor.puerto}`);

// Al cerrar con Ctrl+C, cerramos las conexiones con calma.
process.on('SIGINT', () => {
  console.log('\nCerrando servidor...');
  void servidor.cerrar().then(() => process.exit(0));
});
