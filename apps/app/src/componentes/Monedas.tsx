import { StyleSheet, Text, View } from 'react-native';
import { colores, fuentes } from '../tema';

/** Una moneda dorada con la cantidad al lado. */
export function Monedas({ cantidad, grande = false }: { cantidad: number; grande?: boolean }) {
  const tam = grande ? 22 : 16;
  return (
    <View style={estilos.fila} accessibilityLabel={`${cantidad} monedas`}>
      <View style={[estilos.moneda, { width: tam, height: tam, borderRadius: tam / 2 }]}>
        <View style={[estilos.brillo, { width: tam * 0.45, height: tam * 0.45, borderRadius: tam }]} />
      </View>
      <Text style={[estilos.numero, grande && { fontSize: 24 }]}>{cantidad.toLocaleString('es-DO')}</Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  fila: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  moneda: { backgroundColor: colores.oro, borderWidth: 2, borderColor: '#C98E1F', alignItems: 'center', justifyContent: 'center' },
  brillo: { backgroundColor: '#FFE29A' },
  numero: { fontFamily: fuentes.titulo, fontSize: 17, color: colores.texto },
});
