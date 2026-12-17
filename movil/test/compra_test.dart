import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:qatu_food/api_local.dart';
import 'package:qatu_food/compra.dart';
import 'package:qatu_food/main.dart';

class MemoriaPrueba implements MemoriaCompra {
  String? datos;
  @override
  Future<Json?> leer() async => datos == null ? null : jsonDecode(datos!) as Json;
  @override
  Future<void> guardar(Json estado) async { datos=jsonEncode(estado); }
}

class ApiPrueba implements ApiCompra {
  final local = <String,dynamic>{'slug':'polleria','branchId':'A1','address':'Calle Prueba 100','name':'Pollería Prueba'};
  final p = <String,dynamic>{'id':'A-P01','name':'Combo familiar','available':true,'priceCents':4000};
  final linea = <String,dynamic>{'productId':'A-P01','name':'Combo familiar','quantity':1,'unitCents':4000};
  final peticiones = <Json>[];
  final rutas = <String>[];
  bool perder = false;
  Json? entrega;
  final dispositivos = <Json>[];
  @override
  Future<Json> get(String ruta) async {
    rutas.add(ruta);
    switch(Uri.parse(ruta).path) {
      case '/api/v1/comercios': return {'comercios':[local]};
      case '/api/v1/comercios/polleria': return {'comercio':local,'productos':[p]};
      case '/api/v1/comercios/polleria/entrada': return {'entryToken':'de-vitrina','branchId':'A1'};
      case '/api/v1/despacho/opciones': return {'opciones': [
        {'zona': 'Centro', 'franja': 'Almuerzo', 'fecha':'2026-11-20', 'envioCentimos':900,'disponibles':2},
        {'zona': 'Centro', 'franja': 'Noche', 'fecha':'2026-11-20', 'envioCentimos':950,'disponibles':0},
      ]};
      case '/r/polleria': return {'entryToken':'de-qr','branchId':'A1'};
      case '/api/v1/carritos/privado':
        return {'cartToken':'privado','origin':'directo','branchId':'A1','items':[linea]};
      case '/api/v1/seguimiento/secreto':
        return {'reference':'AYP-1','address':'Calle Prueba 100','status':'listo',
          'totalCents': entrega == null ? 4000 : 4900,
          'entrega': entrega == null ? null : {...entrega!, 'estado':'solicitado'}};
      default: throw StateError(ruta);
    }
  }
  @override
  Future<Json> post(String ruta, Json cuerpo) async {
    switch(ruta) {
      case '/api/v1/carritos': return {'cartToken':'privado','branchId':'A1','origin':cuerpo['entryToken']=='de-qr'?'directo':'marketplace'};
      case '/api/v1/carritos/revisar':
        entrega = cuerpo['entrega'] as Json?;
        return {'revision':'primera','address':'Calle Prueba 100','productosCentimos':4000,
          'envioCentimos':entrega == null ? 0 : 900, 'totalCents':entrega == null ? 4000 : 4900,
          'modo':entrega == null ? 'recojo' : 'delivery', 'entrega':entrega, 'items':[linea]};
      case '/api/v1/seguimiento/secreto/push':
        dispositivos.add(Map.of(cuerpo));
        return {'registrado': true};
      case '/api/v1/pedidos':
        peticiones.add(Map.of(cuerpo));
        if (perder) { perder=false; throw ErrorCompra('CONEXION','Respuesta perdida'); }
        return {'reference':'AYP-1','status':'recibido','trackingToken':'secreto',
          'modo':entrega == null ? 'recojo' : 'delivery','totalCents':entrega == null ? 4000 : 4900};
      default: throw StateError(ruta);
    }
  }
}

class SinAvisos extends ApiPrueba {
  @override
  Future<Json> post(String ruta, Json cuerpo) async {
    if (ruta.endsWith('/push')) throw ErrorCompra('CONEXION', 'Sin red');
    return super.post(ruta, cuerpo);
  }
}

class CartaCambiante extends ApiPrueba {
  bool comboPublicado = true;
  final papas = <String,dynamic>{'id':'A-P02','name':'Papas','available':true,'priceCents':800};
  Json? ultimaRevision;

  @override
  Future<Json> get(String ruta) async {
    if (Uri.parse(ruta).path == '/api/v1/comercios/polleria') {
      return {'comercio':local, 'productos':[if (comboPublicado) p, papas]};
    }
    return super.get(ruta);
  }

  @override
  Future<Json> post(String ruta, Json cuerpo) async {
    if (ruta == '/api/v1/carritos/revisar') {
      final items = filas(cuerpo['items']);
      if (!comboPublicado && items.any((i) => i['productId'] == 'A-P01')) {
        throw ErrorCompra('AGOTADO', 'Se retiró el combo de la carta.', estado: 409);
      }
      final lineas = items.map((i) {
        final producto = i['productId'] == 'A-P02' ? papas : p;
        return {...i, 'name':producto['name'], 'unitCents':producto['priceCents']};
      }).toList();
      final total = lineas.fold<int>(0, (suma, l) => suma + (l['quantity'] as int) * (l['unitCents'] as int));
      final revision = <String,dynamic>{'revision':'vigente','address':local['address'],
        'totalCents':total,'modo':'recojo','items':lineas};
      ultimaRevision = revision;
      return revision;
    }
    if (ruta == '/api/v1/pedidos' && !comboPublicado &&
        filas(ultimaRevision!['items']).any((i) => i['productId'] == 'A-P01')) {
      throw ErrorCompra('AGOTADO', 'Se retiró el combo de la carta.', estado:409);
    }
    return super.post(ruta, cuerpo);
  }
}

void main() {
  test('La confirmación refresca la carta si el comercio retiró una selección', () async {
    final api = CartaCambiante();
    final c = Compra(api, MemoriaPrueba());
    await c.iniciar();
    await c.abrir('polleria', desdeQr:true);
    await c.cantidad('A-P01', 1);
    await c.cantidad('A-P02', 1);
    await c.revisar();
    api.comboPublicado = false;
    await expectLater(c.confirmar('Ana','Ensayo'), throwsA(isA<ErrorCompra>()));
    expect(c.retirados, ['A-P01']);
    expect(c.nombresSeleccionados['A-P01'], 'Combo familiar');
    expect(c.pendiente, isNull);
    expect(c.revision, isNull);
    await c.cantidad('A-P01', 0);
    await c.revisar();
    expect(c.revision!['totalCents'], 800);
    expect(c.directa, isTrue);
  });

  testWidgets('Al volver a abrir se puede quitar un plato archivado y conservar los demás', (tester) async {
    final api = CartaCambiante();
    final memoria = MemoriaPrueba();
    final anterior = Compra(api, memoria);
    await anterior.iniciar();
    await anterior.abrir('polleria', desdeQr:true);
    await anterior.cantidad('A-P01', 2);
    await anterior.cantidad('A-P02', 1);
    await anterior.revisar();
    api.comboPublicado = false;
    final actual = Compra(api, memoria);
    await tester.pumpWidget(AypApp(compra:actual, ruta:Uri.parse('/')));
    await tester.pumpAndSettle();
    expect(find.text('Retirado de la carta · 2 en tu carrito'), findsOneWidget);
    expect(find.text('Confirmar pedido'), findsNothing);
    await tester.tap(find.byTooltip('Quitar del carrito: Combo familiar'));
    await tester.pumpAndSettle();
    expect(actual.cantidades, {'A-P02':1});
    expect(actual.retirados, isEmpty);
    expect(find.text('Revisar carrito'), findsOneWidget);
  });
  test('Delivery cotizado conserva total, dirección e intento tras perder la respuesta', () async {
    final api = ApiPrueba();
    final memoria = MemoriaPrueba();
    final c = Compra(api, memoria);
    await c.iniciar();
    await c.abrir('polleria', desdeQr: true);
    await c.cantidad('A-P01', 1);
    await c.cargarOpcionesEntrega();
    expect(c.opcionesEntrega, hasLength(1));
    const destino = {'zona':'Centro', 'franja':'Almuerzo', 'fecha':'2026-11-20', 'direccion':'Calle de prueba 123'};
    await c.revisar(entrega: destino);
    expect(c.revision!['totalCents'], 4900);
    api.perder = true;
    await expectLater(c.confirmar('Ana', 'Ensayo'), throwsA(isA<ErrorCompra>()));
    final vuelta = Compra(api, memoria);
    await vuelta.iniciar();
    await vuelta.confirmar('', '');
    expect(api.peticiones.last, api.peticiones.first);
    expect(vuelta.pedido!['modo'], 'delivery');
    expect(vuelta.seguimiento!['entrega']['direccion'], destino['direccion']);
  });
  test('Al confirmar, la app registra un dispositivo simulado para los avisos del pedido y lo conserva', () async {
    final api = ApiPrueba();
    final memoria = MemoriaPrueba();
    final c = Compra(api, memoria);
    await c.iniciar();
    await c.abrir('polleria', desdeQr: true);
    await c.cantidad('A-P01', 1);
    await c.revisar();
    await c.confirmar('Ana', 'Ensayo');
    expect(c.avisosRegistrados, isTrue);
    expect(api.dispositivos, hasLength(1));
    expect(api.dispositivos.single['plataforma'], 'android');
    expect(api.dispositivos.single['dispositivo'] as String, matches(RegExp(r'^sim-android-[0-9a-f]{32}$')));
    expect((await memoria.leer())!['dispositivo'], api.dispositivos.single['dispositivo']);
    expect(api.dispositivos.single.keys.toSet(), {'dispositivo', 'plataforma'});
  });
  test('Si falla el registro de avisos, el pedido y el seguimiento siguen igual', () async {
    final api = SinAvisos();
    final c = Compra(api, MemoriaPrueba());
    await c.iniciar();
    await c.abrir('polleria', desdeQr: true);
    await c.cantidad('A-P01', 1);
    await c.revisar();
    await c.confirmar('Ana', 'Ensayo');
    expect(c.avisosRegistrados, isFalse);
    expect(c.seguimiento!['status'], 'listo');
  });
  test('Reintento con el mismo cuerpo después de cerrar y abrir la aplicación',() async {
    final api = ApiPrueba();
    final memoria = MemoriaPrueba();
    final primera = Compra(api,memoria);
    await primera.iniciar();
    await primera.abrir('polleria',desdeQr:true);
    expect(primera.directa,isTrue);
    await primera.cantidad('A-P01',1);
    await primera.revisar();
    api.perder=true;
    await expectLater(primera.confirmar('Ana','Ensayo'),throwsA(isA<ErrorCompra>()));
    final vuelta = Compra(api,memoria);
    await vuelta.iniciar();
    await vuelta.confirmar('Otro nombre','Otro contacto');
    expect(api.peticiones.length,2);
    expect(api.peticiones.first,equals(api.peticiones.last));
    expect(vuelta.seguimiento!['status'],'listo');
    expect(vuelta.pendiente,isNull);
    expect((await memoria.leer())!['pendiente'],isNull);
  });
  test('Continuar carrito QR dentro de la vitrina conserva sede, unidades y canal',() async {
    final c=Compra(ApiPrueba(),MemoriaPrueba());
    await c.iniciar();
    await c.abrir('polleria',continuacion:'privado');
    expect(c.directa,isTrue);
    expect(c.cantidades,{'A-P01':1});
    await c.abrir('polleria',sede:'A1');
    expect(c.directa,isFalse);
    expect(c.cantidades,isEmpty);
  });
  test('El cliente HTTP local restringe el destino a loopback',() {
    expect(() => ApiLocal(Uri.parse('https://ajeno.invalid')),throwsArgumentError);
    final cliente = ApiLocal(Uri.parse('http://127.0.0.1:3000'));
    cliente.cerrar();
  });
  testWidgets('Vitrina y carta muestran nombre, sede y precio en soles',(tester) async {
    await tester.pumpWidget(AypApp(compra:Compra(ApiPrueba(),MemoriaPrueba()),ruta:Uri.parse('/')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Pollería Prueba'));
    await tester.pumpAndSettle();
    expect(find.text('Calle Prueba 100'),findsOneWidget);
    expect(find.text('S/ 40.00'),findsOneWidget);
    expect(find.byTooltip('Agregar una unidad de Combo familiar'),findsOneWidget);
  });
  testWidgets('Entrada del QR y continuación por fragmento en arranque',(tester) async {
    final c=Compra(ApiPrueba(),MemoriaPrueba());
    await tester.pumpWidget(AypApp(compra:c,ruta:Uri.parse('/vitrina/polleria#carrito=privado')));
    await tester.pumpAndSettle();
    expect(c.directa,isTrue);
    expect(find.text('Revisar carrito'),findsOneWidget);
  });
  test('Seleccionar Yape o Efectivo con vuelto conserva el medio al revisar',() async {
    final c=Compra(ApiPrueba(),MemoriaPrueba());
    await c.iniciar();
    await c.abrir('polleria',desdeQr:true);
    await c.cantidad('A-P01',1);
    await c.revisar(medioPago:'yape');
    expect(c.medioPago,'yape');
    expect(c.pagaConCentimos,isNull);
    await c.revisar(medioPago:'efectivo',pagaConCentimos:10000);
    expect(c.medioPago,'efectivo');
    expect(c.pagaConCentimos,10000);
  });
  test('Seleccionar variantes y adicionales envía opciones al revisar',() async {
    final c=Compra(ApiPrueba(),MemoriaPrueba());
    await c.iniciar();
    await c.abrir('polleria',desdeQr:true);
    await c.seleccionarVariante('A-P01',1,options:[
      {'grupoId':'tamano','opcionIds':['grande']},
      {'grupoId':'adicionales','opcionIds':['queso']},
    ]);
    expect(c.lineasOpciones.length,1);
    expect(c.lineasOpciones.first['lineKey'],'A-P01::adicionales=queso;tamano=grande');
    await c.revisar();
    expect(c.revision!['revision'],'primera');
  });
  testWidgets('Con una sola ciudad no aparece el selector de ciudad', (tester) async {
    final c = Compra(ApiPrueba(), MemoriaPrueba());
    await tester.pumpWidget(AypApp(compra:c, ruta:Uri.parse('/')));
    await tester.pumpAndSettle();
    expect(find.byType(ChoiceChip), findsNothing);
    expect(find.text('Pollería Prueba'), findsOneWidget);
  });

  testWidgets('Con dos ciudades se elige Huanta y se ven solo sus comercios', (tester) async {
    final api = ApiDosCiudades();
    final memoria = MemoriaPrueba();
    final c = Compra(api, memoria);
    await tester.pumpWidget(AypApp(compra:c, ruta:Uri.parse('/')));
    await tester.pumpAndSettle();
    expect(find.widgetWithText(ChoiceChip, 'Huanta'), findsOneWidget);
    expect(find.text('Huamanga, Ayacucho'), findsOneWidget);
    await tester.tap(find.widgetWithText(ChoiceChip, 'Huanta'));
    await tester.pumpAndSettle();
    expect(api.rutas, contains('/api/v1/comercios?ciudad=huanta'));
    expect(find.text('Huanta, Ayacucho'), findsOneWidget);
    expect(find.text('Caldos de Huanta'), findsOneWidget);
    expect(find.text('Pollería Prueba'), findsNothing);
    // La elección se recuerda al volver a abrir la app.
    final vuelta = Compra(api, memoria);
    await vuelta.iniciar();
    expect(vuelta.ciudad, 'huanta');
    expect(vuelta.comercios.single['name'], 'Caldos de Huanta');
  });

  testWidgets('038 A5 · ACEPTAR_TERMINOS en compra: muestra casilla y reintenta con aceptaTerminos: true', (tester) async {
    tester.view.physicalSize = const Size(800, 1200);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    final api = ApiTerminosCompra();
    await tester.pumpWidget(AypApp(compra: Compra(api, MemoriaPrueba()), ruta: Uri()));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Pollería Prueba'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Agregar una unidad de Combo familiar'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Revisar carrito'));
    await tester.tap(find.text('Revisar carrito'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.widgetWithText(TextField, 'Nombre'));
    await tester.enterText(find.widgetWithText(TextField, 'Nombre'), 'Lucía');
    await tester.ensureVisible(find.widgetWithText(TextField, 'Contacto'));
    await tester.enterText(find.widgetWithText(TextField, 'Contacto'), '987654321');
    // Primer intento: servidor pide aceptar nueva versión (409 ACEPTAR_TERMINOS)
    await tester.ensureVisible(find.text('Confirmar pedido'));
    await tester.tap(find.text('Confirmar pedido'));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('acepta-terminos')), findsOneWidget);
    expect(find.textContaining('Acepta los Términos'), findsOneWidget);
    // Marca la casilla y reintenta -> confirma con aceptaTerminos: true
    await tester.ensureVisible(find.byKey(const Key('acepta-terminos')));
    await tester.tap(find.byKey(const Key('acepta-terminos')));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Confirmar pedido'));
    await tester.tap(find.text('Confirmar pedido'));
    await tester.pumpAndSettle();
    expect(api.peticiones.last['aceptaTerminos'], true);
    expect(find.text('AYP-1'), findsOneWidget);
  });

  test('038 A5 · portal repartidor acepta terminos-repartidores tras 409 ACEPTAR_TERMINOS', () async {
    final api = ApiTerminosRepartidor();
    await expectLater(
      api.get('/api/v1/operador/ofertas'),
      throwsA(isA<ErrorCompra>().having((e) => e.codigo, 'codigo', 'ACEPTAR_TERMINOS')),
    );
    final res = await api.post('/api/v1/legales', {'docSlug': 'terminos-repartidores'});
    expect(res['ok'], true);
    final ofertas = await api.get('/api/v1/operador/ofertas');
    expect(ofertas['ofertas'], isA<List>());
  });
}

class ApiTerminosCompra extends ApiPrueba {
  bool obligarReaceptar = true;
  @override
  Future<Json> post(String ruta, Json cuerpo) async {
    if (ruta == '/api/v1/pedidos') {
      if (obligarReaceptar) {
        obligarReaceptar = false;
        throw ErrorCompra('ACEPTAR_TERMINOS', 'Acepta los Términos vigentes para confirmar.', estado: 409);
      }
      if (cuerpo['aceptaTerminos'] != true) {
        throw ErrorCompra('ACEPTAR_TERMINOS', 'Debes marcar la casilla legal.', estado: 409);
      }
    }
    return super.post(ruta, cuerpo);
  }
}

class ApiTerminosRepartidor extends ApiPrueba {
  bool aceptoRepartidor = false;
  @override
  Future<Json> get(String ruta) async {
    if (ruta == '/api/v1/operador/ofertas') {
      if (!aceptoRepartidor) {
        throw ErrorCompra('ACEPTAR_TERMINOS', 'Acepta los términos para repartidores.', estado: 409);
      }
      return {'ofertas': []};
    }
    return super.get(ruta);
  }

  @override
  Future<Json> post(String ruta, Json cuerpo) async {
    if (ruta == '/api/v1/legales' && cuerpo['docSlug'] == 'terminos-repartidores') {
      aceptoRepartidor = true;
      return {'ok': true, 'version': 'v1.0-2026-12'};
    }
    return super.post(ruta, cuerpo);
  }
}

/// 023 · Servidor con dos ciudades activas: cada una devuelve sus propios comercios.
class ApiDosCiudades extends ApiPrueba {
  final huanta = <String,dynamic>{'slug':'caldos','branchId':'H1','address':'Jr. Ficticio 45','name':'Caldos de Huanta'};
  @override
  Future<Json> get(String ruta) async {
    final uri = Uri.parse(ruta);
    if (uri.path == '/api/v1/ciudades') {
      rutas.add(ruta);
      return {'ciudades':[{'slug':'huamanga','name':'Huamanga','region':'Ayacucho','sedes':1},{'slug':'huanta','name':'Huanta','region':'Ayacucho','sedes':1}]};
    }
    if (uri.path == '/api/v1/comercios') {
      rutas.add(ruta);
      final elegida = uri.queryParameters['ciudad'] ?? 'huamanga';
      return {'ciudad': elegida, 'comercios': [elegida == 'huanta' ? huanta : local]};
    }
    return super.get(ruta);
  }
}

