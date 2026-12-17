import 'package:flutter_test/flutter_test.dart';
import 'package:qatu_food/api_comun.dart';
import 'package:qatu_food/avisos.dart';

// 030 · La capa de avisos está lista para FCM: sin proveedor no registra nada; con un token, lo envía al seguimiento.

class ApiFalsa implements ApiCompra {
  final enviados = <(String, Json)>[];
  @override
  Future<Json> get(String ruta) async => {};
  @override
  Future<Json> post(String ruta, Json cuerpo) async { enviados.add((ruta, cuerpo)); return {'suscripcion': '1'}; }
}

class AvisosDePrueba implements ServicioAvisos {
  @override
  String get canal => 'fcm';
  @override
  Future<bool> pedirPermiso() async => true;
  @override
  Future<String?> token() async => 'token-de-prueba-fcm-0123456789abcdef';
  @override
  Stream<AvisoRecibido> get avisos => Stream.value(const AvisoRecibido(titulo: 'Nuevo viaje', cuerpo: 'Ganas S/ 5.00', url: '/aliado', urgente: true));
}

void main() {
  test('sin proveedor no se registra ningún token', () async {
    final api = ApiFalsa();
    expect(await registrarTokenPedido(api, const AvisosSinConexion(), 'abc'), isFalse);
    expect(api.enviados, isEmpty);
  });

  test('con FCM envía el token al seguimiento del pedido', () async {
    final api = ApiFalsa();
    expect(await registrarTokenPedido(api, AvisosDePrueba(), 'seg/123'), isTrue);
    expect(api.enviados.single.$1, '/api/v1/seguimiento/seg%2F123/push');
    expect(api.enviados.single.$2, {'canal': 'fcm', 'token': 'token-de-prueba-fcm-0123456789abcdef', 'plataforma': 'android'});
  });

  test('un aviso recibido no acepta rutas externas y reconoce la oferta urgente', () {
    final a = AvisoRecibido.desdeDatos({'title': 'Nuevo viaje', 'body': 'Ganas S/ 5.00', 'url': 'https://otro.sitio', 'urgente': '1'});
    expect(a.url, '/');
    expect(a.urgente, isTrue);
    expect(a.titulo, 'Nuevo viaje');
  });
}
