import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:qatu_food/api_local.dart';
import 'package:qatu_food/compra.dart';
import 'package:qatu_food/modalidad.dart';

class _MemoriaMock implements MemoriaCompra {
  String? datos;
  @override
  Future<Json?> leer() async => datos == null ? null : jsonDecode(datos!) as Json;
  @override
  Future<void> guardar(Json estado) async { datos = jsonEncode(estado); }
}

class _ApiSoporteMock implements ApiCompra {
  int saldo = 1500;
  bool cancelado = false;

  @override
  Future<Json> get(String ruta) async {
    if (ruta == '/api/v1/cuenta/saldo') {
      return {
        'saldoCentimos': saldo,
        'movimientos': [
          {'id': 'm1', 'tipo': 'abono', 'montoCentimos': 1500, 'motivo': 'Caso SUP-1', 'creadoEn': '2026-12-13T15:00:00-05:00'}
        ],
      };
    }
    if (ruta.startsWith('/api/v1/seguimiento/')) {
      return {
        'reference': 'AYP-TEST-032',
        'status': cancelado ? 'cancelado' : 'recibido',
        'totalCents': 2500,
        'puedeCancelar': !cancelado,
        'puedeReportar': false,
        'items': const [],
      };
    }
    return {};
  }

  @override
  Future<Json> post(String ruta, Json cuerpo) async {
    if (ruta.endsWith('/cancelar')) {
      cancelado = true;
      return {'referencia': 'AYP-TEST-032', 'estado': 'cancelado'};
    }
    if (ruta.endsWith('/soporte')) {
      return {'referencia': 'SUP-99', 'estado': 'resuelto', 'autoResuelto': true, 'montoAprobadoCentimos': 1500};
    }
    if (ruta.endsWith('/chat')) {
      return {'id': 'c1', 'emisor': 'comprador', 'mensaje': cuerpo['mensaje']};
    }
    return {};
  }
}

void main() {
  test('032 Compra carga saldo Qatu, cancela pedido y reporta soporte', () async {
    final api = _ApiSoporteMock();
    final compra = Compra(api, _MemoriaMock());
    compra.pedido = {'reference': 'AYP-TEST-032', 'trackingToken': 'tok-1', 'totalCents': 2500, 'status': 'recibido'};
    await compra.actualizarSeguimiento();
    expect(compra.saldoQatuCentimos, 1500);
    expect(compra.seguimiento?['puedeCancelar'], true);

    await compra.cancelarPedidoActual();
    expect(compra.seguimiento?['status'], 'cancelado');

    final res = await compra.reportarSoporte('/api/v1/seguimiento/tok-1/soporte', {'motivo': 'falta_producto'});
    expect(res['referencia'], 'SUP-99');
  });

  testWidgets('032 Switch de saldo Qatu visible en Modalidad cuando hay saldo', (tester) async {
    final api = _ApiSoporteMock();
    final compra = Compra(api, _MemoriaMock());
    compra.saldoQatuCentimos = 1500;
    compra.tienda = {
      'branchId': 'b1',
      'paymentMethods': ['efectivo', 'yape'],
      'deliveryEnabled': false,
    };
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: Modalidad(
          compra: compra,
          ocupado: false,
          ejecutar: (fn) => fn(),
        ),
      ),
    ));
    expect(find.text('Usar saldo Qatu (S/ 15.00)'), findsOneWidget);
  });
}
