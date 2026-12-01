/**
 * Errores "esperados": cosas que pasan en el uso normal (contraseña incorrecta,
 * mesa llena, sin monedas...). Su mensaje se le muestra al usuario tal cual.
 * Cualquier OTRO error es un bug: se registra y el usuario ve un mensaje genérico.
 */
export class ErrorParaUsuario extends Error {
  override name = 'ErrorParaUsuario';
  /** Código HTTP cuando el error sale por la API (400 = datos malos, 401 = sin sesión, 409 = conflicto...). */
  constructor(
    mensaje: string,
    readonly estadoHttp = 400,
  ) {
    super(mensaje);
  }
}
