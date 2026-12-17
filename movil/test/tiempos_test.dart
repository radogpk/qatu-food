import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:qatu_food/api_local.dart';
import 'package:qatu_food/compra.dart';
import 'package:qatu_food/modalidad.dart';
import 'package:qatu_food/tiempos_local.dart';

class _MemoriaTiempos implements MemoriaCompra {
  String? datos;
  @override
  Future<Json?> leer() async => datos == null ? null : jsonDecode(datos!) as Json;
  @override
  Future<void> guardar(Json estado) async { datos = jsonEncode(estado); }
}

class _ApiTiemposMock implements ApiCompra {
  final posts = <Map<String, dynamic>>[];

  @override
  Future<Json> get(String ruta) async {
    if (ruta.contains('/franjas')) {
      return {
        'etaRango': '25–35 min',
        'altaDemanda': true,
        'franjas': [
          {'inicioIso': '2026-12-15T13:00:00-05:00', 'etiquetaDia': 'Mañana', 'hora': '13:00', 'disponible': true, 'ocupados': 1, 'capacidad': 4},
          {'inicioIso': '2026-12-15T13:15:00-05:00', 'etiquetaDia': 'Mañana', 'hora': '13:15', 'disponible': false, 'ocupados': 4, 'capacidad': 4},
        ],
      };
    }
    return {};
  }

  @override
  Future<Json> post(String ruta, Json cuerpo) async {
    posts.add({'ruta': ruta, 'cuerpo': cuerpo});
    return {'ok': true};
  }
}

void main() {
  testWidgets('033 AC-12 · selector de programado y etiqueta Alta demanda en Modalidad', (tester) async {
    final api = _ApiTiemposMock();
    final compra = Compra(api, _MemoriaTiempos());
    compra.tienda = {
      'branchId': 'A1',
      'paymentMethods': ['efectivo', 'yape'],
      'deliveryEnabled': false,
      'etaRango': '25–35 min',
      'altaDemanda': true,
    };
    await compra.cargarFranjasProgramadas('polleria', 'A1');
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: SingleChildScrollView(
          child: Modalidad(compra: compra, ocupado: false, ejecutar: (fn) => fn()),
        ),
      ),
    ));

    expect(find.text('Estimado 25–35 min'), findsOneWidget);
    expect(find.text('Alta demanda'), findsOneWidget);
    await tester.tap(find.text('Programar'));
    await tester.pumpAndSettle();
    expect(find.text('Mañana 13:00'), findsOneWidget);
    expect(compra.programadoPara, '2026-12-15T13:00:00-05:00');
  });

  testWidgets('033 AC-12 · modo restaurante en Flutter (ocupado, pausa y +min)', (tester) async {
    final api = _ApiTiemposMock();
    final compra = Compra(api, _MemoriaTiempos());
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(body: PanelTiemposLocal(compra: compra, referenciaPendiente: 'QF-TEST-1')),
    ));

    await tester.tap(find.text('+20 min'));
    await tester.pump();
    expect(api.posts.last['ruta'], '/api/v1/gestion/tiempos/ocupado');
    expect(api.posts.last['cuerpo']['extraMin'], 20);

    await tester.tap(find.text('Pausar 30 min'));
    await tester.pump();
    expect(api.posts.last['ruta'], '/api/v1/gestion/tiempos/pausa');
    expect(api.posts.last['cuerpo']['duracionMin'], 30);

    await tester.tap(find.text('Aceptar pedido'));
    await tester.pump();
    expect(api.posts.last['ruta'], '/api/v1/gestion/pedidos/QF-TEST-1/estado');
  });
}
