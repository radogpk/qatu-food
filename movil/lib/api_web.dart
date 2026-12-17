// Cliente del navegador (vista rápida en VS Code con Edge o Chrome): fetch y localStorage, sin paquetes externos.
// Mismas reglas que la versión nativa: solo HTTP en loopback, rutas internas y sin seguir redirecciones.
import 'dart:async';
import 'dart:convert';
import 'dart:js_interop';
import 'dart:math';
import 'dart:typed_data';
import 'api_comun.dart';

@JS('fetch')
external JSPromise<_Respuesta> _fetch(JSString url, JSAny opciones);

extension type _Respuesta._(JSObject _) implements JSObject {
  external int get status;
  external _Cabeceras get headers;
  external JSPromise<JSString> text();
  external JSPromise<JSArrayBuffer> arrayBuffer();
}

extension type _Cabeceras._(JSObject _) implements JSObject {
  external JSString? get(JSString nombre);
}

@JS('localStorage')
external _Almacen get _almacen;

extension type _Almacen._(JSObject _) implements JSObject {
  external JSString? getItem(JSString clave);
  external void setItem(JSString clave, JSString valor);
}

class ApiLocal implements ApiCompra {
  ApiLocal(this.base) {
    if (base.scheme != 'http' || !{'127.0.0.1', 'localhost', '::1'}.contains(base.host) ||
        base.userInfo.isNotEmpty || base.path.isNotEmpty && base.path != '/') {
      throw ArgumentError('La API de ensayo debe usar HTTP en loopback.');
    }
  }
  final Uri base;

  @override
  Future<Json> get(String ruta) => _enviar('GET', ruta, null);
  @override
  Future<Json> post(String ruta, Json cuerpo) => _enviar('POST', ruta, cuerpo);

  Uri _destino(String ruta) {
    final relativa = Uri.parse(ruta);
    if (!ruta.startsWith('/') || relativa.hasAuthority || relativa.hasScheme) {
      throw ArgumentError('Se esperaba una ruta interna.');
    }
    return base.resolveUri(relativa);
  }

  String _obtenerIdDispositivo() {
    const clave = 'ayp_device_id_v1';
    final existente = _almacen.getItem(clave.toJS)?.toDart;
    if (existente != null && RegExp(r'^[a-f0-9]{24,64}$').hasMatch(existente)) {
      return existente;
    }
    final rnd = Random.secure();
    final nuevo = List.generate(16, (_) => rnd.nextInt(256).toRadixString(16).padLeft(2, '0')).join();
    _almacen.setItem(clave.toJS, nuevo.toJS);
    return nuevo;
  }

  Future<_Respuesta> _pedir(String metodo, Uri destino, Json? cuerpo) {
    final opciones = <String, Object?>{
      'method': metodo,
      'redirect': 'error',
      'credentials': 'omit',
      'headers': {
        'Accept': 'application/json',
        'x-qf-device': _obtenerIdDispositivo(),
        if (cuerpo != null) 'Content-Type': 'application/json',
      },
      if (cuerpo != null) 'body': jsonEncode(cuerpo),
    };
    return _fetch(destino.toString().toJS, opciones.jsify()!).toDart.timeout(const Duration(seconds: 12));
  }

  Future<Json> _enviar(String metodo, String ruta, Json? cuerpo) async {
    final destino = _destino(ruta);
    try {
      final respuesta = await _pedir(metodo, destino, cuerpo);
      final raw = (await respuesta.text().toDart.timeout(const Duration(seconds: 12))).toDart;
      final data = jsonDecode(raw) as Json;
      if (respuesta.status < 200 || respuesta.status >= 300) {
        throw ErrorCompra(data['code'] as String? ?? 'RESPUESTA',
          data['error'] as String? ?? 'Vuelve a intentar.', estado: respuesta.status);
      }
      return data;
    } on ErrorCompra {
      rethrow;
    } on TimeoutException {
      throw ErrorCompra('CONEXION', 'La plataforma tardó en responder. Puedes reintentar.');
    } on FormatException {
      throw ErrorCompra('RESPUESTA', 'La plataforma devolvió una respuesta inesperada.');
    } catch (_) {
      // fetch rechaza sin detalle ante red caída o CORS no habilitado.
      throw ErrorCompra('CONEXION', 'No se pudo contactar con la plataforma local. ¿Está abierta en http://127.0.0.1:3000 con QATU_CORS_LOCAL=1?');
    }
  }

  Future<Uint8List?> foto(String ruta) async {
    final relativa = Uri.tryParse(ruta);
    if (relativa == null || !ruta.startsWith('/') || relativa.hasAuthority || relativa.hasScheme) return null;
    try {
      final respuesta = await _pedir('GET', base.resolveUri(relativa), null);
      final tipo = respuesta.headers.get('content-type'.toJS)?.toDart ?? '';
      if (respuesta.status != 200 || !tipo.startsWith('image/')) return null;
      return (await respuesta.arrayBuffer().toDart.timeout(const Duration(seconds: 12))).toDart.asUint8List();
    } catch (_) {
      return null;
    }
  }

  void cerrar() {}
}

/// Estado de la compra en el almacenamiento del navegador (solo esta vista de desarrollo).
class MemoriaLocal implements MemoriaCompra {
  static const _clave = 'ayp-compra-local-v1';
  @override
  Future<Json?> leer() async {
    final valor = _almacen.getItem(_clave.toJS)?.toDart;
    return valor == null ? null : jsonDecode(valor) as Json;
  }
  @override
  Future<void> guardar(Json estado) async => _almacen.setItem(_clave.toJS, jsonEncode(estado).toJS);
}
