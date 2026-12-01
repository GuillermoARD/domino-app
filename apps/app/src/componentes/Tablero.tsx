/**
 * La mesa de juego: el paño verde con los rivales alrededor y la línea de fichas.
 */
import { StyleSheet, Text, View } from 'react-native';
import type { EstadoParaJugador } from '@domino/servidor/protocolo';
import { iniciales, nombreJugador, puntas, sitioDe, type Sitio } from '../juego-ui';
import { colores, fuentes } from '../tema';
import { Ficha } from './Ficha';

export function Tablero({ estado }: { estado: EstadoParaJugador }) {
  const { vista, mesa } = estado;
  const modo = mesa.config.modo;
  const p = puntas(vista.mesa);

  const rivales = vista.fichasPorJugador
    .map((cantidad, asiento) => ({ cantidad, asiento, sitio: sitioDe(modo, asiento, vista.yo) }))
    .filter((r) => r.asiento !== vista.yo);
  const en = (sitio: Sitio) => rivales.find((r) => r.sitio === sitio);

  return (
    <View style={estilos.pano}>
      <View style={estilos.filaRivales}>
        {(['izq', 'arriba', 'der'] as const).map((sitio) => {
          const r = en(sitio);
          return (
            <View key={sitio} style={[estilos.hueco, sitio === 'izq' && { alignItems: 'flex-start' }, sitio === 'der' && { alignItems: 'flex-end' }]}>
              {r && <Rival estado={estado} asiento={r.asiento} cantidad={r.cantidad} esCompanero={modo === '2v2' && sitio === 'arriba'} />}
            </View>
          );
        })}
      </View>

      <View style={estilos.centro}>
        {vista.mesa.fichas.length === 0 ? (
          <Text style={estilos.vacia}>Sale {nombreJugador(estado, vista.turno)}</Text>
        ) : (
          <View style={estilos.linea}>
            {vista.mesa.fichas.map((f, i, todas) => (
              <Ficha
                key={`${f.ficha.a}-${f.ficha.b}`}
                a={f.izq}
                b={f.der}
                tamano={20}
                orientacion={f.izq === f.der ? 'vertical' : 'horizontal'}
                resaltada={i === 0 || i === todas.length - 1}
              />
            ))}
          </View>
        )}
        <Text style={estilos.info}>
          {p ? `Punta izquierda: ${p.izquierda} · Punta derecha: ${p.derecha}` : ' '}
          {mesa.config.conRobo ? `   Pozo: ${vista.fichasEnPozo}` : ''}
        </Text>
      </View>
    </View>
  );
}

function Rival({ estado, asiento, cantidad, esCompanero }: { estado: EstadoParaJugador; asiento: number; cantidad: number; esCompanero: boolean }) {
  const enTurno = estado.vista.turno === asiento && !estado.vista.resultado;
  const conectado = estado.mesa.asientos[asiento]?.conectado ?? false;
  const esBot = estado.mesa.asientos[asiento]?.esBot ?? false;
  const nombre = nombreJugador(estado, asiento);
  return (
    <View style={estilos.rival} accessibilityLabel={`${nombre}, ${cantidad} fichas${enTurno ? ', le toca' : ''}`}>
      <View style={[estilos.avatar, esCompanero && { backgroundColor: '#2E7A5C' }, enTurno && estilos.avatarTurno]}>
        <Text style={estilos.iniciales}>{iniciales(nombre)}</Text>
      </View>
      <Text style={estilos.nombre} numberOfLines={1}>
        {nombre}
        {esCompanero ? ' (pareja)' : ''}
      </Text>
      {esBot ? <Text style={estilos.bot}>IA</Text> : !conectado && <Text style={estilos.bot}>Juega el bot</Text>}
      <View style={estilos.dorsos}>
        {Array.from({ length: cantidad }, (_, i) => (
          <View key={i} style={estilos.dorso} />
        ))}
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  pano: {
    backgroundColor: colores.pano,
    borderWidth: 7,
    borderColor: colores.madera,
    borderRadius: 26,
    padding: 10,
    gap: 8,
    minHeight: 320,
  },
  filaRivales: { flexDirection: 'row', alignItems: 'flex-start' },
  hueco: { flex: 1, alignItems: 'center' },
  rival: { alignItems: 'center', gap: 3, maxWidth: 110 },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#5A3A2A',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  avatarTurno: { borderColor: colores.oro },
  iniciales: { fontFamily: fuentes.negrita, fontSize: 13, color: colores.texto },
  nombre: { fontFamily: fuentes.media, fontSize: 12, color: colores.texto },
  bot: { fontFamily: fuentes.texto, fontSize: 11, color: colores.oro },
  dorsos: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 2, maxWidth: 64 },
  dorso: { width: 7, height: 12, borderRadius: 2, backgroundColor: colores.marfil, opacity: 0.85 },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  linea: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', columnGap: 2, rowGap: 6 },
  vacia: { fontFamily: fuentes.media, fontSize: 14, color: '#CFE3D8' },
  info: { fontFamily: fuentes.media, fontSize: 13, color: '#CFE3D8' },
});
