import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:qatu_food/api_local.dart';
import 'package:qatu_food/compra.dart';
import 'package:qatu_food/main.dart';

// 026 · Portada de verticales, búsqueda agrupada e historial con «Volver a pedir».

class Memoria implements MemoriaCompra {
  String? datos;
  @override
  Future<Json?> leer() async => datos == null ? null : jsonDecode(datos!) as Json;
  @override
  Future<void> guardar(Json estado) async { datos = jsonEncode(estado); }
}

Json local(String n, String nombre, String vertical, List<String> cocinas, {int rating = 45}) => {
  'slug': 'local-$n', 'branchId': 'S$n', 'name': nombre, 'address': 'Jr. Prueba $n', 'vertical': vertical, 'cuisines': cocinas,
  'rating': rating / 10, 'reviews': 10 * rating, 'popularity': rating, 'prepMinutes': 20, 'deliveryFeeCents': 500,
  'minOrderCents': 1000, 'lat': -13.16, 'lng': -74.22, 'createdAt': '2026-12-0${n.length}', 'paymentMethods': ['efectivo', 'yape'],
  'attention': {'abierta': true}, 'promo': n == '1' ? {'code': 'BRASA10', 'kind': 'porcentaje', 'value': 10, 'minCents': 0} : null,
};

class ApiPortada implements ApiCompra {
  final comercios = [
    local('1', 'Brasa Uno', 'restaurantes', ['pollo-a-la-brasa']),
    local('2', 'Pizza Dos', 'restaurantes', ['pizza'], rating: 41),
    local('3', 'Chifa Tres', 'restaurantes', ['chifa'], rating: 39),
    local('4', 'Cava Cuatro', 'licoreria', []),
    local('5', 'Botica Cinco', 'farmacia', []),
    local('6', 'Mercado Seis', 'mercado', []),
  ];
  final rutas = <String>[];
  final producto = {'id': 'P1', 'name': 'Pollo entero', 'available': true, 'priceCents': 6000, 'aisle': 'Pollos'};
  @override
  Future<Json> get(String ruta) async {
    rutas.add(ruta);
    final uri = Uri.parse(ruta);
    switch (uri.path) {
      case '/api/v1/ciudades': return {'ciudades': [{'slug': 'huamanga', 'name': 'Huamanga', 'region': 'Ayacucho'}]};
      case '/api/v1/inicio': return {
        'ciudad': 'huamanga', 'comercios': comercios,
        'verticales': [
          {'slug': 'restaurantes', 'nombre': 'Restaurantes', 'icono': 'restaurante', 'cantidad': 3},
          {'slug': 'licoreria', 'nombre': 'Licorería', 'icono': 'licoreria', 'cantidad': 1, 'aviso': 'Venta solo a mayores de 18 años.'},
          {'slug': 'farmacia', 'nombre': 'Farmacia', 'icono': 'farmacia', 'cantidad': 1},
          {'slug': 'mercado', 'nombre': 'Mercado', 'icono': 'mercado', 'cantidad': 1},
          {'slug': 'envios', 'nombre': 'Envíos', 'icono': 'envios', 'cantidad': 0, 'proximamente': true, 'detalle': 'Pronto.'},
        ],
        'cocinas': [{'slug': 'pollo-a-la-brasa', 'nombre': 'Pollo a la brasa', 'icono': 'pollo', 'cantidad': 1}],
        'promociones': [{'comercio': 'Brasa Uno', 'slug': 'local-1', 'branchId': 'S1', 'titulo': '10% de descuento', 'detalle': 'En Brasa Uno.', 'codigo': 'BRASA10', 'imagen': null}],
        'busquedasPopulares': ['Pollo a la brasa', 'Pizza'],
      };
      case '/api/v1/buscar': return {
        'consulta': uri.queryParameters['q'],
        'locales': [comercios.first],
        'platos': [{'id': 'P1', 'name': 'Pollo entero', 'priceCents': 6000, 'image': null, 'unit': null, 'comercio': 'Brasa Uno', 'slug': 'local-1', 'branchId': 'S1', 'vertical': 'restaurantes'}],
        'productos': [],
      };
      case '/api/v1/comercios/local-1': return {'comercio': comercios.first, 'productos': [producto]};
      case '/api/v1/comercios/local-1/entrada': return {'entryToken': 'e', 'branchId': 'S1'};
      default: throw StateError(ruta);
    }
  }
  @override
  Future<Json> post(String ruta, Json cuerpo) async {
    if (ruta == '/api/v1/carritos') return {'cartToken': 't', 'branchId': 'S1', 'origin': 'marketplace'};
    throw StateError(ruta);
  }
}

void main() {
  testWidgets('La portada muestra verticales, promociones, cocinas y carruseles; una vertical filtra los locales', (tester) async {
    await tester.binding.setSurfaceSize(const Size(412, 1400));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final api = ApiPortada();
    await tester.pumpWidget(AypApp(compra: Compra(api, Memoria()), ruta: Uri.parse('/')));
    await tester.pumpAndSettle();
    expect(api.rutas, contains('/api/v1/inicio'));
    expect(find.text('Entregar en'), findsOneWidget);
    expect(find.bySemanticsLabel('Licorería, 1 locales'), findsOneWidget);
    expect(find.bySemanticsLabel('Envíos, próximamente'), findsOneWidget);
    expect(find.text('10% de descuento'), findsOneWidget);
    expect(find.text('Cerca de ti'), findsOneWidget);
    await tester.tap(find.bySemanticsLabel('Licorería, 1 locales'));
    await tester.pumpAndSettle();
    expect(find.text('Venta solo a mayores de 18 años.'), findsOneWidget);
    expect(find.text('Cava Cuatro'), findsOneWidget);
    expect(find.text('Brasa Uno'), findsNothing);
  });

  testWidgets('Buscar agrupa locales y platos, y recuerda la búsqueda al abrir un resultado', (tester) async {
    await tester.binding.setSurfaceSize(const Size(412, 1400));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final c = Compra(ApiPortada(), Memoria());
    await tester.pumpWidget(AypApp(compra: c, ruta: Uri.parse('/')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Buscar').last);
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'pollo');
    await tester.testTextInput.receiveAction(TextInputAction.search);
    await tester.pumpAndSettle();
    expect(find.text('Locales'), findsOneWidget);
    expect(find.text('Platos'), findsOneWidget);
    expect(find.text('Pollo entero'), findsOneWidget);
    expect(c.busquedas, ['pollo']);
    await tester.tap(find.text('Pollo entero'));
    await tester.pumpAndSettle();
    expect(c.tienda?['name'], 'Brasa Uno');
    expect(find.text('Pollos'), findsOneWidget);
    expect(find.byTooltip('Agregar una unidad de Pollo entero'), findsOneWidget);
  });

  test('Volver a pedir repite los productos disponibles y avisa los que faltan', () async {
    final api = ApiPortada();
    final c = Compra(api, Memoria());
    await c.iniciar();
    final faltan = await c.volverAPedir({'slug': 'local-1', 'branchId': 'S1', 'items': [
      {'productId': 'P1', 'name': 'Pollo entero', 'quantity': 2},
      {'productId': 'P9', 'name': 'Gaseosa', 'quantity': 1},
    ]});
    expect(c.cantidades, {'P1': 2});
    expect(faltan, ['Gaseosa']);
  });
}
