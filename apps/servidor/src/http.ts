/**
 * API HTTP (REST) con Express: cuentas y monedas.
 *
 * ¿Por qué HTTP y no Socket.IO para esto? Registrarse o cobrar un bono es
 * "pedir algo y recibir una respuesta", y para eso HTTP es lo estándar:
 * se prueba fácil (curl, Postman), y cualquier app o web lo entiende.
 * Socket.IO lo dejamos para lo que necesita tiempo real: la partida.
 */
import express, { type NextFunction, type Request, type Response } from 'express';
import { ZodError } from 'zod';
import type { BaseDatos } from './bd/conexion.js';
import type { Firmador } from './cuentas/tokens.js';
import { buscarUsuario, iniciarSesion, registrar, usuarioPublico } from './cuentas/usuarios.js';
import { ErrorParaUsuario } from './errores.js';
import { esquemaCredenciales, mensajeDeError } from './esquemas.js';
import { crearLimitador, type OpcionesLimitador } from './limitador.js';
import type { Banco } from './monedas/banco.js';
import { CIUDADES } from './progreso/ciudades.js';
import type { ErrorApi, RespuestaAuth, RespuestaBono, RespuestaCiudades, RespuestaYo } from './protocolo.js';

export interface DependenciasHttp {
  bd: BaseDatos;
  banco: Banco;
  firmador: Firmador;
  /** Para avisar por Socket.IO cuando cambia la cuenta (ej. al cobrar un bono). */
  avisarCuenta: (usuarioId: number) => void;
  /** ¿Está sentado en una mesa ahora mismo? */
  estaEnMesa: (usuarioId: number) => boolean;
  /** Límite de intentos de login/registro por IP (por defecto 10 cada 15 minutos). */
  limiteAcceso?: OpcionesLimitador;
}

/** Lo que el middleware de autenticación deja en `res.locals`. */
interface ConSesion {
  usuarioId: number;
}

export function crearApiHttp(dep: DependenciasHttp): express.Express {
  const app = express();
  app.disable('x-powered-by'); // no decirle a nadie qué servidor usamos
  // En Render (y casi cualquier hosting) hay un proxy delante: la IP real del
  // jugador viene en la cabecera X-Forwarded-For. Confiamos en UN proxy.
  app.set('trust proxy', 1);
  const limitarAcceso = crearLimitador(dep.limiteAcceso ?? { maximo: 10, ventanaMs: 15 * 60_000 });
  app.use(express.json({ limit: '10kb' })); // nadie necesita mandar más que eso

  // CORS: permite que la versión web de la app (otro puerto) llame a la API.
  // Es seguro con "*" porque la sesión va en una cabecera, no en cookies.
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    if (req.method === 'OPTIONS') return void res.sendStatus(204);
    next();
  });

  /** Middleware: exige "Authorization: Bearer <token>" válido. */
  async function conSesion(req: Request, res: Response<unknown, ConSesion>, next: NextFunction) {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    const usuarioId = token ? await dep.firmador.verificar(token) : null;
    if (!usuarioId) return void res.status(401).json({ error: 'Inicia sesión otra vez.' } satisfies ErrorApi);
    res.locals.usuarioId = usuarioId;
    next();
  }

  app.get('/salud', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/registro', limitarAcceso, async (req, res) => {
    const { nombre, contrasena } = esquemaCredenciales.parse(req.body);
    const usuario = await registrar(dep.bd, nombre, contrasena);
    res.status(201).json({ token: await dep.firmador.firmar(usuario.id), usuario: usuarioPublico(usuario) } satisfies RespuestaAuth);
  });

  app.post('/api/login', limitarAcceso, async (req, res) => {
    const { nombre, contrasena } = esquemaCredenciales.parse(req.body);
    const usuario = await iniciarSesion(dep.bd, nombre, contrasena);
    res.json({ token: await dep.firmador.firmar(usuario.id), usuario: usuarioPublico(usuario) } satisfies RespuestaAuth);
  });

  app.get('/api/yo', conSesion, async (_req, res: Response<RespuestaYo | ErrorApi, ConSesion>) => {
    const usuario = await buscarUsuario(dep.bd, res.locals.usuarioId);
    if (!usuario) throw new ErrorParaUsuario('Esa cuenta ya no existe.', 401);
    res.json({ usuario: usuarioPublico(usuario), bonos: await dep.banco.bonosDisponibles(usuario.id) });
  });

  app.post('/api/bonos/diario', conSesion, async (_req, res: Response<RespuestaBono, ConSesion>) => {
    const monedas = await dep.banco.cobrarBonoDiario(res.locals.usuarioId);
    dep.avisarCuenta(res.locals.usuarioId);
    res.json({ monedas });
  });

  app.post('/api/bonos/rescate', conSesion, async (_req, res: Response<RespuestaBono, ConSesion>) => {
    if (dep.estaEnMesa(res.locals.usuarioId)) throw new ErrorParaUsuario('Termina tu partida antes de pedir el rescate.', 409);
    const monedas = await dep.banco.cobrarRescate(res.locals.usuarioId);
    dep.avisarCuenta(res.locals.usuarioId);
    res.json({ monedas });
  });

  app.get('/api/ciudades', (_req, res) => {
    res.json({ ciudades: [...CIUDADES] } satisfies RespuestaCiudades);
  });

  app.get('/api/movimientos', conSesion, async (_req, res: Response<unknown, ConSesion>) => {
    const movimientos = await dep.bd.consultar(
      `SELECT cantidad, motivo, saldo_despues AS "saldoDespues", creado_en AS "fecha"
       FROM movimientos WHERE usuario_id = $1 ORDER BY id DESC LIMIT 30`,
      [res.locals.usuarioId],
    );
    res.json({ movimientos });
  });

  app.use((_req, res) => {
    res.status(404).json({ error: 'Esa ruta no existe.' } satisfies ErrorApi);
  });

  // Manejo de errores (Express 5 atrapa solo los errores de las funciones async).
  app.use((e: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (e instanceof ZodError) return void res.status(400).json({ error: mensajeDeError(e) } satisfies ErrorApi);
    if (e instanceof ErrorParaUsuario) return void res.status(e.estadoHttp).json({ error: e.message } satisfies ErrorApi);
    if (e instanceof SyntaxError) return void res.status(400).json({ error: 'JSON inválido.' } satisfies ErrorApi);
    console.error('Error inesperado en la API:', e);
    res.status(500).json({ error: 'Error interno del servidor.' } satisfies ErrorApi);
  });

  return app;
}
