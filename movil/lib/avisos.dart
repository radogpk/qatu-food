// 030 · Avisos push en la app, con proveedor intercambiable.
//
// Hoy la app usa [AvisosSinConexion]: no pide token a nadie y el servidor solo anota los avisos en su bandeja simulada.
// Para activar Firebase Cloud Messaging (FCM) cuando el fundador lo autorice:
//   1. Crear el proyecto Firebase de Qatu Food y registrar las apps Android (pe.qatu.food) e iOS.
//   2. Añadir `firebase_core` y `firebase_messaging` a pubspec.yaml y los archivos google-services.json / GoogleService-Info.plist.
//   3. Implementar [ServicioAvisos] con FirebaseMessaging: `token()` → `FirebaseMessaging.instance.getToken()`,
//      `pedirPermiso()` → `requestPermission()`, y `avisos` → `FirebaseMessaging.onMessage`.
//   4. Crear el canal Android «ofertas» (importancia alta, sonido propio) para las ofertas de viaje.
//   5. En el servidor: QATU_PROVEEDOR_PUSH, QATU_FCM_PROYECTO y QATU_FCM_CREDENCIALES (cuenta de servicio), servido por HTTPS.
// El servidor ya arma el mensaje FCM (prioridad alta y canal «ofertas» para las ofertas; ver src/avisos/push-servidor.ts).

import 'api_comun.dart';

/// Un aviso recibido con la app abierta. Sin datos personales: título, texto, ruta y si es urgente (oferta de viaje).
class AvisoRecibido {
  const AvisoRecibido({required this.titulo, required this.cuerpo, required this.url, required this.urgente});
  final String titulo, cuerpo, url;
  final bool urgente;

  factory AvisoRecibido.desdeDatos(Map<String, dynamic> datos) => AvisoRecibido(
        titulo: (datos['titulo'] ?? datos['title'] ?? 'Qatu Food').toString(),
        cuerpo: (datos['cuerpo'] ?? datos['body'] ?? '').toString(),
        url: (datos['url'] is String && (datos['url'] as String).startsWith('/')) ? datos['url'] as String : '/',
        urgente: datos['urgente'] == true || datos['urgente'] == '1',
      );
}

abstract interface class ServicioAvisos {
  /// Nombre del canal que entiende el servidor: `fcm` para Firebase.
  String get canal;
  Future<bool> pedirPermiso();
  /// Token del dispositivo, o null si no hay proveedor configurado.
  Future<String?> token();
  Stream<AvisoRecibido> get avisos;
}

/// Proveedor por defecto: sin servicio externo. La app sigue avisando con la pantalla abierta.
class AvisosSinConexion implements ServicioAvisos {
  const AvisosSinConexion();
  @override
  String get canal => 'fcm';
  @override
  Future<bool> pedirPermiso() async => false;
  @override
  Future<String?> token() async => null;
  @override
  Stream<AvisoRecibido> get avisos => const Stream.empty();
}

/// Registra el token del dispositivo para los avisos de un pedido. Devuelve false si no hay token o si el servidor lo rechaza.
Future<bool> registrarTokenPedido(ApiCompra api, ServicioAvisos avisos, String trackingToken, {String plataforma = 'android'}) async {
  final token = await avisos.token();
  if (token == null) return false;
  try {
    await api.post('/api/v1/seguimiento/${Uri.encodeComponent(trackingToken)}/push',
        {'canal': avisos.canal, 'token': token, 'plataforma': plataforma});
    return true;
  } catch (_) {
    return false;
  }
}
