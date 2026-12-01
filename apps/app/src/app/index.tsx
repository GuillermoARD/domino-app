/**
 * Pantalla de Inicio.
 * - Sin sesión: entrar o crear cuenta.
 * - Con sesión: tus monedas, bonos, crear una mesa privada o unirse con un código.
 * - En cuanto el servidor nos sienta en una mesa, vamos a /mesa.
 */
import { Redirect } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ModoJuego } from '@domino/juego';
import type { UsuarioPublico } from '@domino/servidor/protocolo';
import { Boton } from '../componentes/Boton';
import { Ficha } from '../componentes/Ficha';
import { Monedas } from '../componentes/Monedas';
import { Segmentado } from '../componentes/Segmentado';
import { useConexion, type EstadoConexion } from '../conexion/ConexionProvider';
import { colores, fuentes } from '../tema';

const MODOS = [
  { valor: '2v2', texto: '2 vs 2' },
  { valor: '1v1', texto: '1 vs 1' },
  { valor: 'pintintin', texto: 'Pintintín' },
] as const;

const NOMBRE_MODO = { '2v2': '2 vs 2', '1v1': '1 vs 1', pintintin: 'Pintintín' } as const;

const PUNTOS = [
  { valor: 100, texto: 'A 100' },
  { valor: 200, texto: 'A 200' },
] as const;

const APUESTAS = [
  { valor: 0, texto: 'Gratis' },
  { valor: 100, texto: '100' },
  { valor: 500, texto: '500' },
  { valor: 1500, texto: '1,500' },
] as const;

export default function Inicio() {
  const { usuario, mesa } = useConexion();

  if (usuario === undefined) {
    return (
      <View style={estilos.centro}>
        <ActivityIndicator color={colores.oro} />
      </View>
    );
  }
  if (mesa) return <Redirect href="/mesa" />;
  if (!usuario) return <Acceso />;
  return <Lobby />;
}

function Acceso() {
  const { registrarse, iniciarSesion, error } = useConexion();
  const [modo, setModo] = useState<'entrar' | 'crear'>('entrar');
  const [nombre, setNombre] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const valido = nombre.trim().length >= 3 && contrasena.length >= 8;

  async function enviar() {
    if (!valido || ocupado) return;
    setOcupado(true);
    try {
      await (modo === 'crear' ? registrarse : iniciarSesion)(nombre.trim(), contrasena);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <SafeAreaView style={estilos.pantalla}>
      <ScrollView contentContainerStyle={[estilos.contenido, { flexGrow: 1, justifyContent: 'center' }]} keyboardShouldPersistTaps="handled">
        <View style={estilos.logo}>
          <Ficha a={6} b={6} tamano={34} orientacion="vertical" />
          <Ficha a={3} b={5} tamano={34} orientacion="vertical" />
        </View>
        <Text style={estilos.titulo}>Dominó RD</Text>
        <Text style={estilos.subtitulo}>
          {modo === 'crear' ? 'Crea tu cuenta y llévate 1,000 monedas de regalo.' : 'Entra con tu cuenta.'}
        </Text>

        <Segmentado
          opciones={[
            { valor: 'entrar', texto: 'Entrar' },
            { valor: 'crear', texto: 'Crear cuenta' },
          ]}
          valor={modo}
          onCambio={setModo}
        />

        {error && <Text style={estilos.error}>{error}</Text>}

        <TextInput
          value={nombre}
          onChangeText={setNombre}
          placeholder="Usuario"
          placeholderTextColor={colores.texto2}
          maxLength={20}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="username"
          style={estilos.input}
          accessibilityLabel="Usuario"
        />
        <TextInput
          value={contrasena}
          onChangeText={setContrasena}
          placeholder="Contraseña (mínimo 8)"
          placeholderTextColor={colores.texto2}
          secureTextEntry
          autoComplete={modo === 'crear' ? 'new-password' : 'current-password'}
          style={estilos.input}
          onSubmitEditing={() => void enviar()}
          accessibilityLabel="Contraseña"
        />
        <Boton texto={modo === 'crear' ? 'Crear cuenta' : 'Entrar'} disabled={!valido || ocupado} onPress={() => void enviar()} />
        {modo === 'crear' && <Text style={estilos.nota}>Usuario de 3 a 20 letras, números o _ (sin espacios).</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

function Lobby() {
  const {
    usuario,
    bonos,
    cobrarBono,
    cerrarSesion,
    estadoConexion,
    ciudades,
    cola,
    entrarCola,
    salirCola,
    jugarContraIA,
    crearMesa,
    unirse,
    error,
  } = useConexion();
  const [modo, setModo] = useState<ModoJuego>('2v2');
  const [conRobo, setConRobo] = useState(false);
  const [puntos, setPuntos] = useState<100 | 200>(200);
  const [apuesta, setApuesta] = useState<number>(100);
  const [codigo, setCodigo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  if (!usuario) return null;
  const conectado = estadoConexion === 'conectado';
  const libre = conectado && !ocupado && !cola; // mientras buscas mesa, no se puede hacer otra cosa
  const alcanza = usuario.monedas >= apuesta;
  const jugadores = { '2v2': 4, '1v1': 2, pintintin: 3 }[modo];

  async function conCarga(fn: () => Promise<unknown>) {
    setOcupado(true);
    try {
      await fn();
    } finally {
      setOcupado(false);
    }
  }

  return (
    <SafeAreaView style={estilos.pantalla}>
      <ScrollView contentContainerStyle={estilos.contenido} keyboardShouldPersistTaps="handled">
        <View style={estilos.cabecera}>
          <View style={{ flex: 1 }}>
            <Text style={estilos.saludo} numberOfLines={1}>
              Hola, {usuario.nombre}
            </Text>
            <EstadoServidor estado={estadoConexion} />
          </View>
          <View style={estilos.saldo}>
            <Monedas cantidad={usuario.monedas} grande />
          </View>
        </View>
        <BarraNivel usuario={usuario} />

        {error && <Text style={estilos.error}>{error}</Text>}

        {(bonos.bonoDiario || bonos.rescate) && (
          <View style={[estilos.tarjeta, estilos.tarjetaDorada]}>
            <Text style={estilos.tituloTarjeta}>{bonos.rescate ? '¿Te quedaste sin monedas?' : 'Bono diario'}</Text>
            <Text style={estilos.ayuda}>
              {bonos.rescate ? 'Te regalamos 300 para que sigas jugando.' : 'Pasa cada día a buscar tus 100 monedas.'}
            </Text>
            <View style={estilos.filaBotones}>
              {bonos.bonoDiario && <Boton texto="Cobrar 100" flexible onPress={() => void cobrarBono('diario')} />}
              {bonos.rescate && <Boton texto="Cobrar 300" flexible onPress={() => void cobrarBono('rescate')} />}
            </View>
          </View>
        )}

        {cola && (
          <View style={[estilos.tarjeta, estilos.tarjetaDorada]} accessibilityLiveRegion="polite">
            <View style={estilos.fila}>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={estilos.tituloTarjeta}>
                  Buscando mesa en {ciudades.find((c) => c.id === cola.ciudad)?.nombre ?? cola.ciudad}…
                </Text>
                <Text style={estilos.ayuda}>
                  {NOMBRE_MODO[cola.modo]} · {cola.esperando} de {cola.necesarios} jugadores
                </Text>
              </View>
              <ActivityIndicator color={colores.oro} />
            </View>
            <Boton texto="Cancelar" variante="secundario" onPress={() => void salirCola()} />
          </View>
        )}

        <View style={{ gap: 10 }}>
          <Text style={estilos.seccion}>¿Cómo quieres jugar?</Text>
          <Segmentado
            opciones={MODOS}
            valor={modo}
            onCambio={(m) => {
              setModo(m);
              if (m === '2v2') setConRobo(false);
            }}
          />
        </View>

        <Text style={estilos.seccion}>Mesas por ciudad</Text>
        {ciudades.map((c) => {
          const bloqueada = usuario.nivel < c.nivelMinimo;
          const bote = c.entrada * jugadores;
          const premio = bote - Math.floor(bote * 0.1);
          return (
            <View key={c.id} style={[estilos.tarjeta, estilos.ciudad, bloqueada && { opacity: 0.55 }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={estilos.tituloTarjeta}>{c.nombre}</Text>
                <Text style={estilos.ayuda}>{bloqueada ? `Se desbloquea en el nivel ${c.nivelMinimo}` : c.descripcion}</Text>
                <View style={[estilos.fila, { justifyContent: 'flex-start', gap: 14, marginTop: 6 }]}>
                  <View>
                    <Text style={estilos.mini}>Entrada</Text>
                    <Monedas cantidad={c.entrada} />
                  </View>
                  <View>
                    <Text style={estilos.mini}>Premio{modo === '2v2' ? ' (pareja)' : ''}</Text>
                    <Monedas cantidad={premio} />
                  </View>
                </View>
              </View>
              <Boton
                texto={bloqueada ? `Nivel ${c.nivelMinimo}` : 'Buscar'}
                disabled={bloqueada || !libre || usuario.monedas < c.entrada}
                onPress={() => void conCarga(() => entrarCola(c.id, modo))}
              />
            </View>
          );
        })}

        <View style={estilosIA.ia}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={estilos.tituloTarjeta}>Practicar contra la IA</Text>
            <Text style={estilos.ayuda}>Gratis, sin apuestas. Partida a 100.</Text>
          </View>
          <Boton
            texto="Jugar"
            variante="claro"
            disabled={!libre}
            onPress={() => void conCarga(() => jugarContraIA({ modo, conRobo, puntosParaGanar: 100 }))}
          />
        </View>

        <View style={estilos.tarjeta}>
          <Text style={estilos.tituloTarjeta}>Mesa privada ({NOMBRE_MODO[modo]})</Text>
          <Text style={estilos.ayuda}>Te damos un código para que tus panas se unan.</Text>
          <View style={estilos.fila}>
            <Text style={[estilos.etiqueta, modo === '2v2' && { opacity: 0.4 }]}>
              Con robo {modo === '2v2' ? '(no aplica en 2 vs 2)' : ''}
            </Text>
            <Switch
              value={conRobo}
              onValueChange={setConRobo}
              disabled={modo === '2v2'}
              trackColor={{ true: colores.pano, false: colores.borde }}
              thumbColor={conRobo ? colores.oro : colores.texto2}
              accessibilityLabel="Con robo"
            />
          </View>
          <Segmentado opciones={PUNTOS} valor={puntos} onCambio={setPuntos} />
          <Text style={estilos.etiqueta}>Entrada por jugador</Text>
          <Segmentado opciones={APUESTAS} valor={apuesta} onCambio={setApuesta} />
          {apuesta > 0 && (
            <Text style={estilos.ayuda}>
              El ganador se lleva el bote menos el 10 % de la casa.{!alcanza ? ' No te alcanzan las monedas.' : ''}
            </Text>
          )}
          <Boton
            texto="Crear mesa"
            disabled={!libre || !alcanza}
            onPress={() => void conCarga(() => crearMesa({ modo, conRobo, puntosParaGanar: puntos, apuesta }))}
          />
          <View style={estilos.separador} />
          <Text style={estilos.etiqueta}>¿Te pasaron un código?</Text>
          <TextInput
            value={codigo}
            onChangeText={(t) => setCodigo(t.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
            placeholder="ABC234"
            placeholderTextColor={colores.texto2}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={6}
            style={[estilos.input, estilos.inputCodigo]}
            accessibilityLabel="Código de la mesa"
          />
          <Boton
            texto="Unirme"
            variante="secundario"
            disabled={!libre || codigo.length !== 6}
            onPress={() => void conCarga(() => unirse(codigo))}
          />
        </View>

        <Pressable onPress={() => void cerrarSesion()} accessibilityRole="button" style={{ alignSelf: 'center', padding: 12 }}>
          <Text style={[estilos.ayuda, { textDecorationLine: 'underline' }]}>Cerrar sesión</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

/** Nivel y barra de experiencia hasta el siguiente. */
function BarraNivel({ usuario }: { usuario: UsuarioPublico }) {
  const total = usuario.xpSiguienteNivel - usuario.xpNivelActual;
  const hecho = usuario.xp - usuario.xpNivelActual;
  const porcentaje = total > 0 ? Math.min(100, (hecho / total) * 100) : 0;
  return (
    <View style={estilos.nivel} accessibilityLabel={`Nivel ${usuario.nivel}, ${hecho} de ${total} XP para el siguiente`}>
      <Text style={estilos.nivelNumero}>Nivel {usuario.nivel}</Text>
      <View style={estilos.barra}>
        <View style={[estilos.barraRelleno, { width: `${porcentaje}%` }]} />
      </View>
      <Text style={estilos.mini}>
        {hecho}/{total} XP
      </Text>
    </View>
  );
}

function EstadoServidor({ estado }: { estado: EstadoConexion }) {
  const texto = { conectado: 'Conectado', conectando: 'Conectando…', 'sin-conexion': 'Sin conexión con el servidor' }[estado];
  const color = { conectado: '#5BD08A', conectando: colores.oro, 'sin-conexion': colores.peligro }[estado];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
      <Text style={estilos.ayuda}>{texto}</Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  centro: { flex: 1, backgroundColor: colores.fondo, alignItems: 'center', justifyContent: 'center' },
  contenido: { padding: 16, gap: 16, width: '100%', maxWidth: 480, alignSelf: 'center' },
  logo: { flexDirection: 'row', gap: 8, alignSelf: 'flex-start' },
  titulo: { fontFamily: fuentes.titulo, fontSize: 40, color: colores.texto, letterSpacing: -0.8 },
  subtitulo: { fontFamily: fuentes.texto, fontSize: 16, color: colores.texto2, marginTop: -8 },
  cabecera: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  saludo: { fontFamily: fuentes.titulo, fontSize: 28, color: colores.texto, letterSpacing: -0.6 },
  saldo: { backgroundColor: colores.superficie, borderWidth: 1, borderColor: colores.borde, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  tarjeta: { backgroundColor: colores.superficie, borderRadius: 18, borderWidth: 1, borderColor: colores.borde, padding: 16, gap: 12 },
  tarjetaDorada: { borderColor: colores.oro },
  ciudad: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  seccion: { fontFamily: fuentes.titulo, fontSize: 20, color: colores.texto, letterSpacing: -0.3, marginTop: 4 },
  mini: { fontFamily: fuentes.texto, fontSize: 12, color: colores.texto2 },
  separador: { height: 1, backgroundColor: colores.borde, marginVertical: 4 },
  nivel: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: -6 },
  nivelNumero: { fontFamily: fuentes.negrita, fontSize: 14, color: colores.oro },
  barra: { flex: 1, height: 8, borderRadius: 4, backgroundColor: colores.superficie, overflow: 'hidden' },
  barraRelleno: { height: '100%', backgroundColor: colores.oro, borderRadius: 4 },
  tituloTarjeta: { fontFamily: fuentes.negrita, fontSize: 18, color: colores.texto },
  ayuda: { fontFamily: fuentes.texto, fontSize: 14, color: colores.texto2 },
  etiqueta: { fontFamily: fuentes.media, fontSize: 15, color: colores.texto },
  fila: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  filaBotones: { flexDirection: 'row', gap: 8 },
  input: {
    backgroundColor: colores.fondo,
    borderWidth: 1,
    borderColor: colores.borde,
    borderRadius: 12,
    minHeight: 48,
    paddingHorizontal: 14,
    color: colores.texto,
    fontFamily: fuentes.media,
    fontSize: 16,
  },
  inputCodigo: { fontFamily: fuentes.titulo, fontSize: 22, letterSpacing: 6, textAlign: 'center' },
  error: {
    backgroundColor: '#3A1D17',
    color: '#FFD9CF',
    borderRadius: 12,
    padding: 12,
    fontFamily: fuentes.media,
    fontSize: 14,
  },
  nota: { fontFamily: fuentes.texto, fontSize: 13, color: colores.texto2, textAlign: 'center' },
});

const estilosIA = StyleSheet.create({
  ia: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colores.pano,
    borderRadius: 18,
    borderWidth: 4,
    borderColor: colores.madera,
    padding: 16,
  },
});
