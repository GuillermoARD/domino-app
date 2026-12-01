/**
 * Una ficha de dominó dibujada con Views (sin imágenes).
 * Cada mitad es una cuadrícula de 3×3; los puntos se encienden según el número.
 */
import { StyleSheet, View } from 'react-native';
import { colores } from '../tema';

/** Qué casillas de la cuadrícula 3×3 llevan punto (0 = arriba a la izquierda, 8 = abajo a la derecha). */
const PUNTOS: readonly (readonly number[])[] = [
  [],
  [4],
  [0, 8],
  [0, 4, 8],
  [0, 2, 6, 8],
  [0, 2, 4, 6, 8],
  [0, 2, 3, 5, 6, 8],
];

interface Props {
  a: number;
  b: number;
  /** Lado de cada mitad en píxeles. */
  tamano?: number;
  /** 'vertical' = un número arriba y otro abajo (como en la mano). */
  orientacion?: 'horizontal' | 'vertical';
  /** Borde dorado (puntas de la mesa, fichas que pegan...). */
  resaltada?: boolean;
}

export function Ficha({ a, b, tamano = 22, orientacion = 'horizontal', resaltada = false }: Props) {
  const vertical = orientacion === 'vertical';
  return (
    <View
      style={[
        estilos.ficha,
        { flexDirection: vertical ? 'column' : 'row', borderRadius: tamano * 0.22 },
        resaltada && estilos.resaltada,
      ]}
    >
      <Mitad valor={a} tamano={tamano} />
      <View style={vertical ? { height: Math.max(1, tamano / 18), backgroundColor: '#9AA59F' } : { width: 1, backgroundColor: '#9AA59F' }} />
      <Mitad valor={b} tamano={tamano} />
    </View>
  );
}

function Mitad({ valor, tamano }: { valor: number; tamano: number }) {
  const encendidos = new Set(PUNTOS[valor] ?? []);
  const relleno = tamano * 0.14;
  const punto = (tamano - relleno * 2) / 3 * 0.62;
  return (
    <View style={{ width: tamano, height: tamano, padding: relleno, flexDirection: 'row', flexWrap: 'wrap' }}>
      {Array.from({ length: 9 }, (_, i) => (
        <View key={i} style={estilos.casilla}>
          {encendidos.has(i) && <View style={{ width: punto, height: punto, borderRadius: punto / 2, backgroundColor: colores.punto }} />}
        </View>
      ))}
    </View>
  );
}

const estilos = StyleSheet.create({
  ficha: {
    backgroundColor: colores.marfil,
    // Sombra "sólida" debajo, como en el diseño (funciona igual en Android, iOS y web).
    borderBottomWidth: 2,
    borderBottomColor: colores.sombraFicha,
  },
  resaltada: {
    outlineColor: colores.oro,
    outlineWidth: 2,
    outlineStyle: 'solid',
    outlineOffset: 2,
  },
  casilla: { width: '33.333%', height: '33.333%', alignItems: 'center', justifyContent: 'center' },
});
