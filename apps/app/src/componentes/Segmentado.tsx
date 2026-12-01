import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colores, fuentes } from '../tema';

interface Props<T extends string | number> {
  opciones: readonly { valor: T; texto: string }[];
  valor: T;
  onCambio: (valor: T) => void;
}

/** Control para elegir una opción entre pocas (modo de juego, puntos...). */
export function Segmentado<T extends string | number>({ opciones, valor, onCambio }: Props<T>) {
  return (
    <View style={estilos.grupo} accessibilityRole="radiogroup">
      {opciones.map((o) => {
        const activo = o.valor === valor;
        return (
          <Pressable
            key={String(o.valor)}
            accessibilityRole="radio"
            accessibilityState={{ selected: activo }}
            onPress={() => onCambio(o.valor)}
            style={[estilos.opcion, activo && estilos.activa]}
          >
            <Text style={[estilos.texto, activo && { color: colores.texto }]}>{o.texto}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const estilos = StyleSheet.create({
  grupo: { flexDirection: 'row', backgroundColor: colores.fondo, borderRadius: 12, padding: 3, borderWidth: 1, borderColor: colores.borde },
  opcion: { flex: 1, minHeight: 40, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  activa: { backgroundColor: colores.pano },
  texto: { fontFamily: fuentes.media, fontSize: 14, color: colores.texto2 },
});
