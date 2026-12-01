/**
 * Niveles y experiencia (XP).
 *
 * Cada partida en línea da XP (un poco más si ganas). Para pasar del nivel n
 * al n+1 hacen falta 25 × n puntos: cada nivel cuesta un poco más que el anterior.
 *
 *   nivel 2 → 25 XP en total,  nivel 3 → 75,  nivel 8 → 700,  nivel 20 → 4,750
 */
export const REGLAS_XP = {
  porPartida: 20,
  extraPorGanar: 30,
  /** XP que cuesta subir del nivel n al n+1 = paso × n. */
  paso: 25,
} as const;

/** XP total necesaria para LLEGAR al nivel n (el nivel 1 empieza en 0). */
export function xpParaNivel(n: number): number {
  return (REGLAS_XP.paso * (n - 1) * n) / 2;
}

export function nivelDesdeXp(xp: number): number {
  let nivel = 1;
  while (xpParaNivel(nivel + 1) <= xp) nivel++;
  return nivel;
}

export interface Progreso {
  nivel: number;
  xp: number;
  /** XP donde empieza tu nivel actual y donde empieza el siguiente (para la barra de progreso). */
  xpNivelActual: number;
  xpSiguienteNivel: number;
}

export function progresoDesdeXp(xp: number): Progreso {
  const nivel = nivelDesdeXp(xp);
  return { nivel, xp, xpNivelActual: xpParaNivel(nivel), xpSiguienteNivel: xpParaNivel(nivel + 1) };
}
