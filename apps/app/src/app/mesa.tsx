/**
 * Pantalla de Mesa.
 * - Mientras faltan jugadores: sala de espera con el código para compartir.
 * - Jugando: marcador, tablero, tu mano y los botones de robar/pasar.
 * - Al terminar cada mano: el resultado (ResultadoMano).
 *
 * La pantalla NUNCA decide si una jugada es válida: usa `vista.misJugadas`, que
 * calcula el servidor, para saber qué fichas resaltar. El servidor vuelve a
 * validar todo cuando le llega la jugada.
 */
import { Redirect } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Ficha as TipoFicha, Jugada } from '@domino/juego';
import type { EstadoParaJugador, InfoMesa } from '@domino/servidor/protocolo';
import { Boton } from '../componentes/Boton';
import { Ficha } from '../componentes/Ficha';
import { Monedas } from '../componentes/Monedas';
import { ResultadoMano } from '../componentes/ResultadoMano';
import { Tablero } from '../componentes/Tablero';
import { useConexion } from '../conexion/ConexionProvider';
import { mismaFicha, nombreEquipo, nombreJugador, puntas, useSegundosRestantes } from '../juego-ui';
import { colores, fuentes } from '../tema';

const NOMBRE_MODO = { '2v2': '2 vs 2', '1v1': '1 vs 1', pintintin: 'Pintintín' } as const;

export default function PantallaMesa() {
  const { mesa, partida, salir, error, estadoConexion } = useConexion();
  if (!mesa) return <Redirect href="/" />;

  return (
    <SafeAreaView style={estilos.pantalla}>
      {estadoConexion !== 'conectado' && <Text style={estilos.aviso}>Reconectando… (el bot juega por ti mientras tanto)</Text>}
      {error && <Text style={[estilos.aviso, { backgroundColor: '#3A1D17', color: '#FFD9CF' }]}>{error}</Text>}
      {partida && mesa.estado !== 'esperando' ? (
        <Partida estado={partida} onSalir={() => void salir()} />
      ) : (
        <SalaDeEspera mesa={mesa} onSalir={() => void salir()} />
      )}
    </SafeAreaView>
  );
}

function SalaDeEspera({ mesa, onSalir }: { mesa: InfoMesa; onSalir: () => void }) {
  const faltan = mesa.asientos.filter((a) => a === null).length;
  return (
    <ScrollView contentContainerStyle={estilos.contenido}>
      <Text style={estilos.titulo}>Mesa {NOMBRE_MODO[mesa.config.modo]}</Text>
      <Text style={estilos.ayuda}>
        A {mesa.config.puntosParaGanar} puntos{mesa.config.conRobo ? ' · con robo' : ''}
        {mesa.apuesta > 0 ? ` · entrada ${mesa.apuesta} (se cobra al empezar)` : ' · sin apuesta'}. Comparte este código:
      </Text>
      <Pressable
        onPress={() => void Share.share({ message: `Juega dominó conmigo. Código de la mesa: ${mesa.codigo}` })}
        style={estilos.codigoCaja}
        accessibilityRole="button"
        accessibilityLabel={`Código ${mesa.codigo}. Toca para compartir`}
      >
        <Text style={estilos.codigo}>{mesa.codigo}</Text>
        <Text style={estilos.ayuda}>Toca para compartir</Text>
      </Pressable>
      <View style={estilos.tarjeta}>
        {mesa.asientos.map((a, i) => (
          <View key={i} style={estilos.asiento}>
            <Text style={estilos.asientoNum}>{i + 1}</Text>
            <Text style={[estilos.asientoNombre, !a && { color: colores.texto2 }]}>{a ? a.nombre : 'Esperando…'}</Text>
            {mesa.config.modo === '2v2' && <Text style={estilos.ayuda}>{i % 2 === 0 ? 'Pareja A' : 'Pareja B'}</Text>}
          </View>
        ))}
      </View>
      <Text style={estilos.ayuda}>
        {faltan === 1 ? 'Falta 1 jugador.' : `Faltan ${faltan} jugadores.`} La partida empieza sola cuando la mesa se llene.
      </Text>
      <Boton texto="Salir de la mesa" variante="secundario" onPress={onSalir} />
    </ScrollView>
  );
}

function Partida({ estado, onSalir }: { estado: EstadoParaJugador; onSalir: () => void }) {
  const { jugar, enviando } = useConexion();
  const { vista } = estado;
  const [elegida, setElegida] = useState<TipoFicha | null>(null);
  const [confirmarSalida, setConfirmarSalida] = useState(false);
  const segundos = useSegundosRestantes(estado.turnoVence);
  const p = puntas(vista.mesa);

  // Si ya no es mi turno, olvido la ficha elegida.
  const fichaElegida = vista.esMiTurno ? elegida : null;

  function tocarFicha(f: TipoFicha) {
    if (!vista.esMiTurno || enviando) return;
    const opciones = vista.misJugadas.filter((j) => mismaFicha(j.ficha, f));
    if (opciones.length === 0) return;
    if (opciones.length === 1) {
      setElegida(null);
      void jugar({ tipo: 'jugar', jugada: opciones[0]! });
    } else {
      // Pega por los dos lados: el jugador elige.
      setElegida(fichaElegida && mismaFicha(fichaElegida, f) ? null : f);
    }
  }

  function ponerEn(lado: Jugada['lado']) {
    if (!fichaElegida) return;
    setElegida(null);
    void jugar({ tipo: 'jugar', jugada: { ficha: fichaElegida, lado } });
  }

  const reloj = segundos !== null ? ` · 0:${String(segundos).padStart(2, '0')}` : '';
  const textoEstado = vista.resultado
    ? 'Mano terminada'
    : vista.esMiTurno
      ? vista.misJugadas.length > 0
        ? `Tu turno${reloj}`
        : vista.puedoRobar
          ? `No llevas: roba${reloj}`
          : `No llevas: pasa${reloj}`
      : `Juega ${nombreJugador(estado, vista.turno)}${reloj}`;

  const tipoMesa = estado.mesa.ciudad ?? (estado.mesa.contraIA ? 'Práctica contra la IA' : 'Mesa privada');

  return (
    <ScrollView contentContainerStyle={estilos.contenido}>
      <Text style={[estilos.ayuda, { textAlign: 'center' }]}>
        {tipoMesa} · {NOMBRE_MODO[estado.mesa.config.modo]}
      </Text>
      <View style={estilos.cabecera}>
        <Pressable
          onPress={() => (estado.ganador === null ? setConfirmarSalida(true) : onSalir())}
          style={estilos.salir}
          accessibilityRole="button"
          accessibilityLabel="Abandonar la mesa"
        >
          <Text style={estilos.salirTexto}>‹</Text>
        </Pressable>
        <View style={estilos.marcador}>
          {estado.puntos.map((puntos, eq) => (
            <View key={eq} style={{ alignItems: 'center', flex: 1 }}>
              <Text style={estilos.marcadorNombre} numberOfLines={1}>
                {nombreEquipo(estado, eq)}
              </Text>
              <Text style={[estilos.marcadorPuntos, eq === estado.miEquipo && { color: colores.oro }]}>{puntos}</Text>
            </View>
          ))}
          <View style={{ alignItems: 'flex-end', gap: 2 }}>
            <Text style={estilos.ayuda}>a {estado.mesa.config.puntosParaGanar}</Text>
            {estado.mesa.apuesta > 0 && <Monedas cantidad={estado.mesa.apuesta * estado.mesa.asientos.length} />}
          </View>
        </View>
      </View>

      {confirmarSalida && (
        <View style={estilos.confirmar}>
          <Text style={estilos.confirmarTexto}>
            {estado.mesa.contraIA
              ? '¿Salir de la práctica?'
              : '¿Abandonar la partida? El bot jugará por ti hasta el final y no podrás volver.'}
          </Text>
          <View style={estilos.filaBotones}>
            <Boton texto="Seguir jugando" flexible onPress={() => setConfirmarSalida(false)} />
            <Boton texto="Abandonar" variante="secundario" flexible onPress={onSalir} />
          </View>
        </View>
      )}

      <Tablero estado={estado} />

      <Text style={[estilos.estado, vista.esMiTurno && estilos.estadoMio]}>{textoEstado}</Text>

      {fichaElegida && p && (
        <View style={estilos.filaBotones}>
          <Boton texto={`← Izquierda (${p.izquierda})`} variante="claro" flexible onPress={() => ponerEn('izquierda')} />
          <Boton texto={`Derecha (${p.derecha}) →`} variante="claro" flexible onPress={() => ponerEn('derecha')} />
        </View>
      )}
      {(vista.puedoRobar || vista.puedoPasar) && (
        <View style={estilos.filaBotones}>
          {vista.puedoRobar && <Boton texto="Robar del pozo" disabled={enviando} onPress={() => void jugar({ tipo: 'robar' })} />}
          {vista.puedoPasar && <Boton texto="Pasar" disabled={enviando} onPress={() => void jugar({ tipo: 'pasar' })} />}
        </View>
      )}

      <View style={estilos.manoCabecera}>
        <Text style={estilos.ayuda}>Tus fichas ({vista.miMano.length})</Text>
        <Text style={estilos.ayuda}>Las de borde dorado pegan</Text>
      </View>
      <View style={estilos.mano}>
        {vista.miMano.map((f) => {
          const pega = vista.esMiTurno && vista.misJugadas.some((j) => mismaFicha(j.ficha, f));
          const seleccionada = fichaElegida !== null && mismaFicha(fichaElegida, f);
          return (
            <Pressable
              key={`${f.a}-${f.b}`}
              onPress={() => tocarFicha(f)}
              disabled={!pega}
              accessibilityRole="button"
              accessibilityLabel={`Ficha ${f.a} ${f.b}${pega ? ', se puede jugar' : ''}`}
              style={[
                estilos.fichaMano,
                pega && estilos.fichaPega,
                seleccionada && estilos.fichaElegida,
                vista.esMiTurno && !pega && { opacity: 0.45 },
              ]}
            >
              <Ficha a={f.a} b={f.b} tamano={34} orientacion="vertical" />
            </Pressable>
          );
        })}
      </View>

      <ResultadoMano estado={estado} onSalir={onSalir} />
    </ScrollView>
  );
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  contenido: { padding: 14, gap: 12, width: '100%', maxWidth: 480, alignSelf: 'center' },
  aviso: { backgroundColor: colores.superficie, color: colores.oro, textAlign: 'center', padding: 8, fontFamily: fuentes.media, fontSize: 13 },
  titulo: { fontFamily: fuentes.titulo, fontSize: 32, color: colores.texto, letterSpacing: -0.6 },
  ayuda: { fontFamily: fuentes.texto, fontSize: 13, color: colores.texto2 },
  codigoCaja: { backgroundColor: colores.superficie, borderRadius: 18, borderWidth: 1, borderColor: colores.oro, alignItems: 'center', paddingVertical: 18, gap: 4 },
  codigo: { fontFamily: fuentes.titulo, fontSize: 44, color: colores.oro, letterSpacing: 8 },
  tarjeta: { backgroundColor: colores.superficie, borderRadius: 18, borderWidth: 1, borderColor: colores.borde, padding: 6 },
  asiento: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10 },
  asientoNum: { fontFamily: fuentes.titulo, fontSize: 16, color: colores.texto2, width: 18 },
  asientoNombre: { flex: 1, fontFamily: fuentes.media, fontSize: 16, color: colores.texto },
  cabecera: { flexDirection: 'row', gap: 10, alignItems: 'stretch' },
  salir: { width: 48, borderRadius: 14, backgroundColor: colores.superficie, borderWidth: 1, borderColor: colores.borde, alignItems: 'center', justifyContent: 'center' },
  salirTexto: { fontSize: 28, color: colores.texto, marginTop: -4 },
  marcador: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colores.superficie, borderWidth: 1, borderColor: colores.borde, borderRadius: 14, paddingVertical: 6, paddingHorizontal: 10 },
  marcadorNombre: { fontFamily: fuentes.texto, fontSize: 12, color: colores.texto2 },
  marcadorPuntos: { fontFamily: fuentes.titulo, fontSize: 22, color: colores.texto },
  estado: {
    textAlign: 'center',
    backgroundColor: colores.superficie,
    borderWidth: 1,
    borderColor: colores.borde,
    borderRadius: 999,
    paddingVertical: 9,
    paddingHorizontal: 14,
    overflow: 'hidden',
    fontFamily: fuentes.media,
    fontSize: 14,
    color: colores.texto2,
  },
  estadoMio: { color: colores.oro, borderColor: 'rgba(242,181,68,0.45)' },
  confirmar: { backgroundColor: '#3A1D17', borderRadius: 16, padding: 14, gap: 10 },
  confirmarTexto: { fontFamily: fuentes.media, fontSize: 15, color: '#FFD9CF' },
  filaBotones: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  manoCabecera: { flexDirection: 'row', justifyContent: 'space-between' },
  mano: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', minHeight: 96, paddingTop: 8 },
  fichaMano: { borderRadius: 10, borderWidth: 2, borderColor: 'transparent' },
  fichaPega: { borderColor: colores.oro, transform: [{ translateY: -6 }] },
  fichaElegida: { borderColor: '#FFFFFF', transform: [{ translateY: -12 }] },
});
