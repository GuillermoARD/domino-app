/**
 * Lo que se ve al terminar una mano (y al terminar la partida):
 * quién ganó, de dónde salen los puntos y las fichas que le quedaron a cada uno.
 */
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { EstadoParaJugador } from '@domino/servidor/protocolo';
import { useConexion } from '../conexion/ConexionProvider';
import { nombreEquipo, nombreJugador } from '../juego-ui';
import { colores, fuentes } from '../tema';
import { Boton } from './Boton';
import { Ficha } from './Ficha';
import { Monedas } from './Monedas';

export function ResultadoMano({ estado, onSalir }: { estado: EstadoParaJugador; onSalir: () => void }) {
  const { usuario } = useConexion();
  const { vista, ultimoConteo: conteo, ganador } = estado;
  if (!vista.resultado || !conteo) return null;

  const terminoPartida = ganador !== null;
  const ganeYo = conteo.equipoGanador === estado.miEquipo;
  const quien = nombreJugador(estado, conteo.ganador);
  const tituloMano =
    vista.resultado.tipo === 'dominada'
      ? conteo.ganador === vista.yo
        ? '¡Dominaste!'
        : `Dominó ${quien}`
      : `Tranque: gana ${conteo.ganador === vista.yo ? 'tu mano' : quien}`;

  const filas: [string, number][] = [['Puntos que quedaron en las manos', conteo.puntosFichas]];
  if (conteo.bonoCapicua) filas.push(['¡Capicúa!', conteo.bonoCapicua]);
  // Agrupamos los pases por jugador: "Pases tuyos ×2" en vez de dos filas iguales.
  const pases = new Map<number, { veces: number; puntos: number }>();
  for (const b of conteo.bonosPase) {
    const p = pases.get(b.jugador) ?? { veces: 0, puntos: 0 };
    pases.set(b.jugador, { veces: p.veces + 1, puntos: p.puntos + b.puntos });
  }
  for (const [jugador, { veces, puntos }] of pases) {
    const quienPasa = jugador === vista.yo ? (veces > 1 ? 'Pases tuyos' : 'Pase tuyo') : `${veces > 1 ? 'Pases' : 'Pase'} de ${nombreJugador(estado, jugador)}`;
    filas.push([`${quienPasa}${veces > 1 ? ` ×${veces}` : ''} (nadie fue)`, puntos]);
  }

  return (
    <Modal transparent animationType="fade" visible onRequestClose={() => {}}>
      <View style={estilos.fondo}>
        <ScrollView style={estilos.tarjeta} contentContainerStyle={{ gap: 12 }}>
          <Text style={[estilos.titulo, !ganeYo && { color: colores.texto }]}>
            {terminoPartida ? (ganador === estado.miEquipo ? '¡Ganaste la partida!' : `Ganó ${nombreEquipo(estado, ganador)}`) : tituloMano}
          </Text>
          {terminoPartida && <Text style={estilos.sub}>{tituloMano}</Text>}

          <View>
            {filas.map(([texto, n]) => (
              <View key={texto} style={estilos.fila}>
                <Text style={estilos.celda}>{texto}</Text>
                <Text style={[estilos.celda, { fontFamily: fuentes.negrita }]}>+{n}</Text>
              </View>
            ))}
          </View>

          <View style={estilos.totales}>
            {estado.puntos.map((p, eq) => (
              <View key={eq} style={estilos.total}>
                <Text style={estilos.totalNombre}>{nombreEquipo(estado, eq)}</Text>
                <Text style={[estilos.totalPuntos, eq === estado.miEquipo && { color: colores.oro }]}>{p}</Text>
              </View>
            ))}
          </View>

          {vista.manosReveladas?.map((mano, asiento) =>
            asiento === vista.yo || mano.length === 0 ? null : (
              <View key={asiento} style={{ gap: 4 }}>
                <Text style={estilos.sub}>{nombreJugador(estado, asiento)}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
                  {mano.map((f) => (
                    <Ficha key={`${f.a}-${f.b}`} a={f.a} b={f.b} tamano={15} />
                  ))}
                </View>
              </View>
            ),
          )}

          {terminoPartida && !estado.mesa.contraIA && usuario && (
            <View style={estilos.saldo}>
              <Text style={estilos.sub}>
                {estado.mesa.apuesta > 0
                  ? `Bote de ${estado.mesa.apuesta * estado.mesa.asientos.length} (la casa se queda el 10 %). Tu saldo:`
                  : 'Tu saldo:'}
              </Text>
              <Monedas cantidad={usuario.monedas} grande />
              <Text style={estilos.sub}>
                Nivel {usuario.nivel} · {usuario.xp - usuario.xpNivelActual}/{usuario.xpSiguienteNivel - usuario.xpNivelActual} XP
              </Text>
            </View>
          )}

          {terminoPartida ? (
            <Boton texto="Volver al inicio" onPress={onSalir} />
          ) : (
            <Text style={estilos.espera}>La próxima mano empieza en unos segundos…</Text>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const estilos = StyleSheet.create({
  fondo: { flex: 1, backgroundColor: 'rgba(5,8,7,0.8)', justifyContent: 'center', padding: 16 },
  tarjeta: {
    flexGrow: 0,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    backgroundColor: colores.superficie,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colores.borde,
    padding: 20,
  },
  titulo: { fontFamily: fuentes.titulo, fontSize: 28, color: colores.oro, letterSpacing: -0.5 },
  sub: { fontFamily: fuentes.texto, fontSize: 14, color: colores.texto2 },
  fila: { flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: colores.borde, paddingVertical: 8 },
  celda: { fontFamily: fuentes.texto, fontSize: 15, color: colores.texto },
  totales: { flexDirection: 'row', gap: 8 },
  total: { flex: 1, backgroundColor: colores.fondo, borderRadius: 12, padding: 8, alignItems: 'center' },
  totalNombre: { fontFamily: fuentes.texto, fontSize: 12, color: colores.texto2 },
  totalPuntos: { fontFamily: fuentes.titulo, fontSize: 24, color: colores.texto },
  saldo: { backgroundColor: colores.fondo, borderRadius: 12, padding: 12, gap: 6, alignItems: 'flex-start' },
  espera: { fontFamily: fuentes.media, fontSize: 14, color: colores.texto2, textAlign: 'center' },
});
