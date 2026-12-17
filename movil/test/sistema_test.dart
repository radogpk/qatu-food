import 'dart:convert';
import 'dart:io';

import 'package:qatu_food/api_comun.dart';
import 'package:qatu_food/api_io.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('ApiLocal envia x-qf-device y reportarErrorCliente envia /api/v1/errores', () async {
    final peticiones = <Map<String, Object?>>[];
    final servidor = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    servidor.listen((req) async {
      final body = await utf8.decoder.bind(req).join();
      peticiones.add({
        'metodo': req.method,
        'ruta': req.uri.path,
        'dispositivo': req.headers.value('x-qf-device'),
        'cuerpo': body.isEmpty ? null : jsonDecode(body),
      });
      req.response.statusCode = 200;
      req.response.headers.contentType = ContentType.json;
      req.response.write('{"ok":true}');
      await req.response.close();
    });

    final api = ApiLocal(Uri.parse('http://127.0.0.1:${servidor.port}'));
    try {
      final id1 = await api.obtenerIdDispositivo();
      final id2 = await api.obtenerIdDispositivo();
      expect(id1, matches(RegExp(r'^[a-f0-9]{32}$')));
      expect(id2, id1);

      await reportarErrorCliente(api, '/carta', 'Fallo de prueba', estado: 500);
      expect(peticiones.length, 1);
      expect(peticiones.first['ruta'], '/api/v1/errores');
      expect(peticiones.first['dispositivo'], id1);
      final cuerpo = peticiones.first['cuerpo'] as Map<String, dynamic>;
      expect(cuerpo['origen'], 'flutter');
      expect(cuerpo['ruta'], '/carta');
    } finally {
      api.cerrar();
      await servidor.close(force: true);
    }
  });
}
