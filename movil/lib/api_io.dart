// Cliente nativo (Android, Windows y pruebas): HttpClient de dart:io y archivo de estado local.
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'dart:typed_data';
import 'api_comun.dart';

class ApiLocal implements ApiCompra {
  ApiLocal(this.base) {
    if (base.scheme != 'http' || !{'127.0.0.1', 'localhost', '::1'}.contains(base.host) ||
        base.userInfo.isNotEmpty || base.path.isNotEmpty && base.path != '/') {
      throw ArgumentError('La API de ensayo debe usar HTTP en loopback.');
    }
  }
  final Uri base;
  final HttpClient _cliente = HttpClient()
    ..connectionTimeout = const Duration(seconds: 5)
    ..findProxy = (_) => 'DIRECT';
  String? _idDispositivo;

  Future<String> obtenerIdDispositivo() async {
    if (_idDispositivo != null) return _idDispositivo!;
    final archivo = File('${Directory.systemTemp.path}/ayp-device-id-v1.txt');
    if (await archivo.exists()) {
      final leido = (await archivo.readAsString()).trim();
      if (RegExp(r'^[a-f0-9]{24,64}$').hasMatch(leido)) {
        _idDispositivo = leido;
        return leido;
      }
    }
    final rnd = Random.secure();
    final nuevo = List.generate(16, (_) => rnd.nextInt(256).toRadixString(16).padLeft(2, '0')).join();
    await archivo.writeAsString(nuevo, flush: true);
    _idDispositivo = nuevo;
    return nuevo;
  }

  @override
  Future<Json> get(String ruta) => _enviar('GET', ruta, null);
  @override
  Future<Json> post(String ruta, Json cuerpo) => _enviar('POST', ruta, cuerpo);

  Future<Json> _enviar(String metodo, String ruta, Json? cuerpo) async {
    final relativa = Uri.parse(ruta);
    if (!ruta.startsWith('/') || relativa.hasAuthority || relativa.hasScheme) {
      throw ArgumentError('Se esperaba una ruta interna.');
    }
    try {
      final idDispositivo = await obtenerIdDispositivo();
      final request = await _cliente.openUrl(metodo, base.resolveUri(relativa));
      request.followRedirects = false;
      request.headers.set(HttpHeaders.acceptHeader, ContentType.json.mimeType);
      request.headers.set('x-qf-device', idDispositivo);
      if (cuerpo != null) {
        request.headers.contentType = ContentType.json;
        request.add(utf8.encode(jsonEncode(cuerpo)));
      }
      final response = await request.close().timeout(const Duration(seconds: 12));
      final raw = await utf8.decoder.bind(response).join().timeout(const Duration(seconds: 12));
      final data = jsonDecode(raw) as Json;
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw ErrorCompra(data['code'] as String? ?? 'RESPUESTA',
          data['error'] as String? ?? 'Vuelve a intentar.', estado: response.statusCode);
      }
      return data;
    } on ErrorCompra {
      rethrow;
    } on IOException {
      throw ErrorCompra('CONEXION', 'No se pudo contactar con la plataforma local.');
    } on TimeoutException {
      throw ErrorCompra('CONEXION', 'La plataforma tardó en responder. Puedes reintentar.');
    } on FormatException {
      throw ErrorCompra('RESPUESTA', 'La plataforma devolvió una respuesta inesperada.');
    }
  }

  Future<Uint8List?> foto(String ruta) async {
    final relativa = Uri.tryParse(ruta);
    if (relativa == null || !ruta.startsWith('/') || relativa.hasAuthority || relativa.hasScheme) return null;
    final request = await _cliente.getUrl(base.resolveUri(relativa));
    request.followRedirects = false;
    final respuesta = await request.close().timeout(const Duration(seconds:12));
    if (respuesta.statusCode != 200 || respuesta.headers.contentType?.primaryType != 'image') {
      await respuesta.drain<void>();
      return null;
    }
    final bytes = BytesBuilder(copy:false);
    await for (final bloque in respuesta.timeout(const Duration(seconds:12))) { bytes.add(bloque); }
    return bytes.takeBytes();
  }

  void cerrar() => _cliente.close(force: true);
}

/// Directorio de caché privado de la aplicación en Android e iOS.
class MemoriaLocal implements MemoriaCompra {
  final archivo = File('${Directory.systemTemp.path}/ayp-compra-local-v1.json');
  @override
  Future<Json?> leer() async {
    if (!await archivo.exists()) return null;
    return jsonDecode(await archivo.readAsString()) as Json;
  }
  @override
  Future<void> guardar(Json estado) async {
    final temporal = File('${archivo.path}.tmp');
    await temporal.writeAsString(jsonEncode(estado), flush: true);
    await temporal.rename(archivo.path);
  }
}
