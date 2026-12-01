/**
 * Colores y fuentes de la app, sacados de disenos/README.md.
 * Tenerlos en un solo lugar evita "colores mágicos" repetidos por todo el código.
 */
export const colores = {
  fondo: '#0E1714',
  superficie: '#18261F',
  borde: '#2A3B33',
  pano: '#1F5E46',
  madera: '#3A2A1C',
  oro: '#F2B544',
  texto: '#EEF3EF',
  texto2: '#A9B8B0',
  marfil: '#F7F3E8',
  sombraFicha: '#B9B2A0',
  punto: '#1B1B1B',
  peligro: '#E5735C',
} as const;

export const fuentes = {
  titulo: 'SpaceGrotesk_700Bold',
  texto: 'Inter_400Regular',
  media: 'Inter_600SemiBold',
  negrita: 'Inter_700Bold',
} as const;
