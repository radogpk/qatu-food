import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:qatu_food/api_local.dart';
import 'package:qatu_food/compra.dart';
import 'package:qatu_food/marketing_widgets.dart';

class _MemoriaMkt implements MemoriaCompra {
  String? datos;
  @override
  Future<Json?> leer() async => datos == null ? null : jsonDecode(datos!) as Json;
  @override
  Future<void> guardar(Json estado) async { datos = jsonEncode(estado); }
}

class _ApiMktMock implements ApiCompra {
  final posts = <Map<String, dynamic>>[];

  @override
  Future<Json> get(String ruta) async {
    if (ruta.startsWith('/api/v1/marketing/portada')) {
      return {
        'banners': [
          {'id': 'b1', 'titulo': 'Almuerzos 2x1', 'subtitulo': 'Solo hoy en Huamanga'},
          {'id': 'b2', 'titulo': 'Envío gratis', 'subtitulo': 'Pedidos desde S/ 20'},
        ],
        'colecciones': [
          {'id': 'c1', 'titulo': 'Menos de S/ 15'},
        ],
      };
    }
    if (ruta == '/api/v1/cuenta/marketing') {
      return {
        'referidos': {'codigo': 'QATU1234', 'premiados': 2},
        'consentimiento': {'aceptado': false},
      };
    }
    return {};
  }

  @override
  Future<Json> post(String ruta, Json cuerpo) async {
    posts.add({'ruta': ruta, 'cuerpo': cuerpo});
    return {'ok': true, 'id': 'p1'};
  }
}

void main() {
  testWidgets('034 AC-12 · Carrusel, Invita y gana y promociones del restaurante en Flutter', (tester) async {
    final api = _ApiMktMock();
    final compra = Compra(api, _MemoriaMkt());

    await compra.cargarMarketingPortada();
    expect(compra.bannersMarketing.length, 2);
    expect(compra.coleccionesMarketing.length, 1);

    await compra.cargarMarketingCuenta();
    expect(compra.marketingCuenta?['referidos']['codigo'], 'QATU1234');

    bool consent = false;
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: SingleChildScrollView(
          child: Column(
            children: [
              CarruselMarketing(banners: compra.bannersMarketing),
              InvitaYGanaCard(
                codigo: 'QATU1234',
                premiados: 2,
                consentimientoAceptado: consent,
                alCambiarConsentimiento: (v) async {
                  consent = v;
                  await compra.guardarConsentimientoMarketing(v);
                },
              ),
              PanelMarketingLocal(compra: compra),
            ],
          ),
        ),
      ),
    ));

    expect(find.text('Almuerzos 2x1'), findsOneWidget);
    await tester.tap(find.byTooltip('Siguiente banner'));
    await tester.pump();
    expect(find.text('Envío gratis'), findsOneWidget);

    await tester.tap(find.byType(Switch));
    await tester.pump();
    expect(api.posts.any((p) => p['ruta'] == '/api/v1/cuenta/marketing/consentimiento' && p['cuerpo']['aceptado'] == true), isTrue);

    await tester.enterText(find.byType(TextField), 'Pollo 2x1');
    await tester.tap(find.text('Crear promoción'));
    await tester.pump();
    expect(api.posts.any((p) => p['ruta'] == '/api/v1/gestion/marketing/promos' && p['cuerpo']['nombre'] == 'Pollo 2x1'), isTrue);
  });
}
