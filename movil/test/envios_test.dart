import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:qatu_food/api_local.dart';
import 'package:qatu_food/compra.dart';
import 'package:qatu_food/main.dart';

// 027 · Envíos punto a punto en la app: tarifa provisional, croquis, precio por distancia, solicitud y seguimiento.

class Memoria implements MemoriaCompra {
  String? datos;
  @override
  Future<Json?> leer() async => datos == null ? null : jsonDecode(datos!) as Json;
  @override
  Future<void> guardar(Json estado) async { datos = jsonEncode(estado); }
}

class ApiEnvios implements ApiCompra {
  final enviados = <Json>[];
  @override
  Future<Json> get(String ruta) async {
    if (ruta == '/api/v1/envios') {
      return {'activa': true, 'provisional': true, 'baseCentimos': 600, 'incluidosM': 2000, 'porKmCentimos': 150, 'minimoCentimos': 600, 'maxM': 8000,
        'tamanos': [{'clave': 'pequeno', 'nombre': 'Pequeño', 'detalle': 'Hasta 2 kg', 'recargoCentimos': 0},
          {'clave': 'mediano', 'nombre': 'Mediano', 'detalle': 'Hasta 5 kg', 'recargoCentimos': 200}],
        'prohibidos': ['Armas'], 'mediosPago': ['efectivo', 'yape', 'plin']};
    }
    if (ruta.startsWith('/api/v1/envios/seguimiento/')) {
      return {'referencia': 'QF-EABCDEF1234', 'estado': 'recogido', 'descripcion': 'Llaves', 'tamano': 'pequeno', 'direccionOrigen': 'Jr. Uno 1',
        'direccionDestino': 'Av. Dos 2', 'destinatario': 'Ana Ficticia', 'distanciaM': 3100, 'totalCentimos': 900, 'provisional': true, 'medioPago': 'efectivo',
        'enVivo': {'repartidor': {'lat': -13.165, 'lng': -74.22}, 'sede': {'lat': -13.16, 'lng': -74.225}, 'destino': {'lat': -13.175, 'lng': -74.21}, 'faltanM': 1500}};
    }
    if (ruta.startsWith('/api/v1/mapa/buscar')) {
      return {
        'lugares': [
          {'nombre': 'Plaza de Armas de Ayacucho', 'tipo': 'plaza', 'lat': -13.1604, 'lng': -74.2257},
        ],
      };
    }
    throw ErrorCompra('NO', 'Ruta desconocida $ruta');
  }
  @override
  Future<Json> post(String ruta, Json cuerpo) async {
    enviados.add({'ruta': ruta, ...cuerpo});
    if (ruta == '/api/v1/envios/cotizacion') {
      return {'distanciaM': 3100, 'baseCentimos': 600, 'kmAdicionales': 2, 'porKmCentimos': 150, 'recargoTamanoCentimos': 0, 'minimoCentimos': 600,
        'totalCentimos': 900, 'provisional': true};
    }
    if (ruta == '/api/v1/envios') return {'referencia': 'QF-EABCDEF1234', 'seguimiento': 'a' * 64, 'totalCentimos': 900, 'provisional': true};
    if (ruta.startsWith('/api/v1/mapa/buscar')) {
      return {
        'lugares': [
          {'nombre': 'Plaza de Armas de Ayacucho', 'tipo': 'plaza', 'lat': -13.1604, 'lng': -74.2257},
        ],
      };
    }
    throw ErrorCompra('NO', 'Ruta desconocida $ruta');
  }
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  testWidgets('027 · solicita un envío por distancia y lo sigue en vivo', (tester) async {
    tester.view.physicalSize = const Size(900, 4000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final api = ApiEnvios();
    final compra = Compra(api, Memoria());
    await tester.pumpWidget(MaterialApp(home: PantallaEnvios(compra: compra)));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('tarifa-provisional')), findsOneWidget);

    expect(find.text('© colaboradores de OpenStreetMap'), findsOneWidget);
    final croquis = find.bySemanticsLabel(RegExp('Mapa de Huamanga'));
    final caja = tester.getRect(croquis);
    await tester.tapAt(caja.center);
    await tester.pumpAndSettle();
    await tester.tapAt(caja.center + Offset(caja.width * .2, caja.height * .2));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('total-envio')), findsOneWidget);
    expect(find.text('S/ 9.00'), findsOneWidget);

    for (final (etiqueta, valor) in [('Dirección de recojo', 'Jr. Uno 1'), ('Dirección de entrega', 'Av. Dos 2'), ('Descripción', 'Llaves'),
      ('Tu nombre', 'Remitente Ficticio'), ('Tu teléfono', '966000111'), ('Quién recibe', 'Ana Ficticia'), ('Teléfono de quien recibe', '966000222')]) {
      await tester.enterText(find.widgetWithText(TextField, etiqueta), valor);
    }
    await tester.tap(find.text('Declaro que el paquete no contiene artículos prohibidos.'));
    await tester.pump();
    await tester.tap(find.text('Pedir repartidor · S/ 9.00'));
    await tester.pumpAndSettle();

    final solicitud = api.enviados.lastWhere((e) => e['ruta'] == '/api/v1/envios');
    expect(solicitud['declaraPermitido'], true);
    expect(solicitud['totalCentimos'], 900);
    expect((solicitud['origen'] as Map)['lat'], isA<double>());
    expect(find.text('Paquete en camino'), findsOneWidget);
    expect(find.text('A unos 1.5 km de la entrega'), findsOneWidget);
    expect(compra.envios.single['referencia'], 'QF-EABCDEF1234');
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('027 · sin tocar el croquis: elige barrio de recojo y de entrega (alternativa accesible)', (tester) async {
    tester.view.physicalSize = const Size(900, 4000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final api = ApiEnvios();
    await tester.pumpWidget(MaterialApp(home: PantallaEnvios(compra: Compra(api, Memoria()))));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('barrio-recojo')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Belén').last);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('barrio-entrega')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('San Juan Bautista').last);
    await tester.pumpAndSettle();
    final cotizacion = api.enviados.lastWhere((e) => e['ruta'] == '/api/v1/envios/cotizacion');
    expect((cotizacion['origen'] as Map)['lat'], -13.1640);
    expect((cotizacion['destino'] as Map)['lng'], -74.2135);
    expect(find.byKey(const Key('total-envio')), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('032 A2 · autocompletado de direcciones en Flutter elige ubicación sin usar el mapa', (tester) async {
    final api = ApiEnvios();
    final compra = Compra(api, Memoria());
    await tester.pumpWidget(MaterialApp(home: PantallaEnvios(compra: compra)));
    await tester.pumpAndSettle();

    await tester.enterText(find.byKey(const Key('buscador-direccion-flutter')), 'Plaza de Armas');
    await tester.pump(const Duration(milliseconds: 250));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Plaza de Armas de Ayacucho'));
    await tester.pumpAndSettle();
    expect(find.byIcon(Icons.check_circle), findsOneWidget);
  });
}
