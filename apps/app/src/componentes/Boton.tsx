import { Pressable, StyleSheet, Text, type PressableProps } from 'react-native';
import { colores, fuentes } from '../tema';

interface Props extends Omit<PressableProps, 'children' | 'style'> {
  texto: string;
  variante?: 'principal' | 'secundario' | 'claro';
  /** Ocupa el espacio disponible en una fila. */
  flexible?: boolean;
}

/** Botón con los estilos de la app. Mínimo 48 px de alto: fácil de tocar con el dedo. */
export function Boton({ texto, variante = 'principal', flexible = false, disabled, ...resto }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      style={({ pressed }) => [
        estilos.base,
        estilos[variante],
        flexible && { flex: 1 },
        pressed && { opacity: 0.8, transform: [{ scale: 0.98 }] },
        disabled && { opacity: 0.4 },
      ]}
      {...resto}
    >
      <Text style={[estilos.texto, variante === 'secundario' && { color: colores.texto }]}>{texto}</Text>
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  base: { minHeight: 48, borderRadius: 14, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  principal: { backgroundColor: colores.oro },
  secundario: { backgroundColor: colores.superficie, borderWidth: 1, borderColor: colores.borde },
  claro: { backgroundColor: colores.marfil },
  texto: { fontFamily: fuentes.negrita, fontSize: 15, color: '#1A1405' },
});
