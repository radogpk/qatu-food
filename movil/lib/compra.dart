import 'dart:math';
import 'api_local.dart';
import 'avisos.dart';

String soles(int centimos) =>
    'S/ ${centimos ~/ 100}.${(centimos % 100).toString().padLeft(2, '0')}';
List<Json> filas(dynamic value) => (value as List).cast<Json>();

String claveLineaVariante(String productId, List<Json> options) {
  final grupos = options
      .where((g) => (g['opcionIds'] as List?)?.isNotEmpty == true)
      .map((g) {
        final ids = List<String>.from(g['opcionIds'] as List)..sort();
        return {'grupoId': g['grupoId'] as String, 'opcionIds': ids};
      })
      .toList()
    ..sort((a, b) => (a['grupoId'] as String).compareTo(b['grupoId'] as String));
  if (grupos.isEmpty) return productId;
  final firma = grupos
      .map((g) =>
          '${Uri.encodeComponent(g['grupoId'] as String)}=${(g['opcionIds'] as List<String>).map(Uri.encodeComponent).join(',')}')
      .join(';');
  return '$productId::$firma';
}

class Compra {
  Compra(this.api, this.memoria, {this.avisos = const AvisosSinConexion()});
  final ApiCompra api;
  /// 030 · Proveedor de avisos push (FCM cuando exista el proyecto Firebase).
  final ServicioAvisos avisos;
  final MemoriaCompra memoria;
  List<Json> comercios = [];
  // 023 · Ciudades activas y la elegida; con una sola ciudad no se muestra selector.
  List<Json> ciudades = [];
  String? ciudad;
  Json? tienda, carrito, revision, pendiente, pedido, seguimiento;
  int saldoQatuCentimos = 0;
  bool usarSaldo = false;
  List<Json> movimientosSaldo = const [];
  String? programadoPara;
  List<Json> franjasProgramadas = const [];
  String? codigoReferido;
  List<Json> bannersMarketing = const [];
  List<Json> coleccionesMarketing = const [];
  Json? marketingCuenta;
  /// 024 · Identificador de dispositivo para avisos push. Simulado: el servidor solo los anota en su bandeja.
  String? dispositivo;
  bool avisosRegistrados = false;
  /// 026 · Portada (verticales, cocinas, promociones), historial de pedidos, búsquedas, direcciones y edad confirmada.
  Json? portada;
  List<Json> historial = [];
  List<String> busquedas = [];
  List<Json> direcciones = [];
  int direccionActual = 0;
  bool mayorDeEdad = false;
  /// 027 · Envíos punto a punto solicitados desde este dispositivo (referencia y token de seguimiento).
  List<Json> envios = [];
  List<Json> productos = [];
  List<Json> opcionesEntrega = [];
  Map<String, int> cantidades = {};
  Map<String, String> nombresSeleccionados = {};
  List<Json> lineasOpciones = [];
  String? slug;
  String? medioPago;
  int? pagaConCentimos;
  bool directa = false;
  final Random _azar = Random.secure();

  Future<void> guardar() => memoria.guardar({
    'slug': slug, 'directa': directa, 'carrito': carrito, 'cantidades': cantidades,
    'lineasOpciones': lineasOpciones,
    'revision': revision, 'pendiente': pendiente, 'pedido': pedido, 'nombresSeleccionados': nombresSeleccionados,
    'medioPago': medioPago, 'pagaConCentimos': pagaConCentimos, 'ciudad': ciudad, 'dispositivo': dispositivo,
    'historial': historial, 'busquedas': busquedas, 'direcciones': direcciones, 'direccionActual': direccionActual,
    'mayorDeEdad': mayorDeEdad, 'envios': envios,
  });

  Future<void> cargarComercios() async {
    // 026 · La portada trae todo en una respuesta; un servidor anterior solo ofrece la lista de comercios.
    try {
      final respuesta = await api.get(Uri(path: '/api/v1/inicio', queryParameters: ciudad == null ? null : {'ciudad': ciudad}).toString());
      portada = respuesta;
      comercios = filas(respuesta['comercios']);
      if (respuesta['ciudad'] is String) ciudad = respuesta['ciudad'] as String;
      return;
    } on ErrorCompra catch (e) {
      if (e.codigo == 'CONEXION') rethrow;
    } catch (_) {}
    portada = null;
    final ruta = ciudad == null ? '/api/v1/comercios' : Uri(path: '/api/v1/comercios', queryParameters: {'ciudad': ciudad}).toString();
    final respuesta = await api.get(ruta);
    comercios = filas(respuesta['comercios']);
    if (respuesta['ciudad'] is String) ciudad = respuesta['ciudad'] as String;
  }

  Future<void> elegirCiudad(String elegida) async {
    ciudad = elegida;
    await cargarComercios();
    await guardar();
  }

  Json? get ciudadActual {
    for (final c in ciudades) {
      if (c['slug'] == ciudad) return c;
    }
    return ciudades.isEmpty ? null : ciudades.first;
  }

  Future<void> iniciar() async {
    final previo = await memoria.leer();
    if (previo != null) {
      slug = previo['slug'] as String?;
      ciudad = previo['ciudad'] as String?;
      dispositivo = previo['dispositivo'] as String?;
      historial = (previo['historial'] as List? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
      busquedas = List<String>.from(previo['busquedas'] as List? ?? []);
      direcciones = (previo['direcciones'] as List? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
      direccionActual = previo['direccionActual'] as int? ?? 0;
      mayorDeEdad = previo['mayorDeEdad'] == true;
      envios = (previo['envios'] as List? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
      medioPago = previo['medioPago'] as String?;
      pagaConCentimos = previo['pagaConCentimos'] as int?;
      directa = previo['directa'] == true;
      carrito = previo['carrito'] as Json?;
      revision = previo['revision'] as Json?;
      pendiente = previo['pendiente'] as Json?;
      pedido = previo['pedido'] as Json?;
      cantidades = Map<String, int>.from(previo['cantidades'] as Map? ?? {});
      nombresSeleccionados = Map<String, String>.from(previo['nombresSeleccionados'] as Map? ?? {});
      final guardadasOpciones = previo['lineasOpciones'];
      lineasOpciones = guardadasOpciones is List
          ? guardadasOpciones.map((e) => Map<String, dynamic>.from(e as Map)).toList()
          : [];
      final lineasPrevias = revision?['items'] ?? carrito?['items'];
      if (lineasPrevias is List) {
        for (final linea in filas(lineasPrevias)) {
          if (cantidades.containsKey(linea['productId']) && linea['name'] is String) {
            nombresSeleccionados.putIfAbsent(linea['productId'] as String, () => linea['name'] as String);
          }
        }
      }
    }
    try {
      ciudades = filas((await api.get('/api/v1/ciudades'))['ciudades']);
    } catch (_) {
      ciudades = []; // Un servidor anterior a 023 no ofrece ciudades: se sigue con la inicial.
    }
    await cargarComercios();
    if (slug != null && carrito != null) {
      await cargarCarta(slug!, carrito!['branchId'] as String);
      if (pendiente == null && _revisionDesactualizada()) {
        revision = null;
        await guardar();
      }
    }
    if (pedido != null) await actualizarSeguimiento();
  }

  Future<void> cargarCarta(String nombreRuta, String? sede) async {
    final res = await api.get(Uri(pathSegments: ['', 'api','v1','comercios',nombreRuta],
      queryParameters: sede == null ? null : {'sede': sede}).toString());
    tienda = res['comercio'] as Json;
    productos = filas(res['productos']);
  }

  Future<void> abrir(String nombreRuta, {String? sede, bool desdeQr = false, String? continuacion}) async {
    if (pendiente != null) throw ErrorCompra('PENDIENTE', 'Recupera el pedido pendiente antes de comenzar otro.');
    Json? revisionCompartida;
    if (continuacion != null) {
      final previa = await api.get('/api/v1/carritos/${Uri.encodeComponent(continuacion)}');
      final locales = comercios.where((c) => c['branchId'] == previa['branchId'] && c['slug'] == nombreRuta);
      if (locales.isEmpty) throw ErrorCompra('SEDE', 'El enlace corresponde a otra sede.');
      await cargarCarta(nombreRuta, previa['branchId'] as String);
      carrito = previa;
      cantidades = {};
      nombresSeleccionados = {};
      lineasOpciones = [];
      for (final p in filas(previa['items'])) {
        final opciones = p['options'];
        if (opciones is List && opciones.isNotEmpty) {
          lineasOpciones.add(Map<String, dynamic>.from(p));
        } else {
          final pid = p['productId'] as String;
          cantidades[pid] = p['quantity'] as int;
          nombresSeleccionados[pid] = p['name'] as String;
        }
      }
      directa = previa['origin'] == 'directo';
      medioPago = previa['medioPago'] as String?;
      pagaConCentimos = previa['pagaConCentimos'] as int?;
      if (previa['revision'] is String && (cantidades.isNotEmpty || lineasOpciones.isNotEmpty)) {
        revisionCompartida = previa;
      }
    } else {
      final ruta = desdeQr ? ['','r',nombreRuta] : ['','api','v1','comercios',nombreRuta,'entrada'];
      final entrada = await api.get(Uri(pathSegments: ruta,queryParameters: sede == null ? null : {'sede':sede}).toString());
      final creado = await api.post('/api/v1/carritos', {'branchId':entrada['branchId'],'entryToken':entrada['entryToken']});
      await cargarCarta(nombreRuta,entrada['branchId'] as String);
      carrito = creado;
      cantidades = {};
      nombresSeleccionados = {};
      lineasOpciones = [];
      medioPago = null;
      pagaConCentimos = null;
      directa = creado['origin'] == 'directo';
    }
    slug = nombreRuta;
    opcionesEntrega = [];
    pedido = null;
    seguimiento = null;
    revision = revisionCompartida;
    if (_revisionDesactualizada()) revision = null;
    await guardar();
  }

  Future<void> cantidad(String id, int valor) async {
    if (pendiente != null) throw ErrorCompra('PENDIENTE','Recupera primero el pedido pendiente.');
    if (valor < 1) {
      cantidades.remove(id);
      nombresSeleccionados.remove(id);
    } else {
      cantidades[id] = valor;
      for (final producto in productos) {
        if (producto['id'] == id) nombresSeleccionados[id] = producto['name'] as String;
      }
    }
    revision = null;
    await guardar();
  }

  Future<void> seleccionarVariante(
    String productId,
    int valor, {
    List<Json> options = const [],
    String? nombre,
  }) async {
    if (pendiente != null) throw ErrorCompra('PENDIENTE', 'Recupera primero el pedido pendiente.');
    final clave = claveLineaVariante(productId, options);
    lineasOpciones.removeWhere((l) => (l['lineKey'] ?? l['productId']) == clave);
    if (valor > 0) {
      lineasOpciones.add({
        'productId': productId,
        'lineKey': clave,
        'quantity': valor,
        if (options.isNotEmpty) 'options': options,
        if (nombre != null) 'name': nombre,
      });
    }
    revision = null;
    await guardar();
  }

  Iterable<String> get retirados {
    final publicados = productos.map((producto) => producto['id']).toSet();
    return cantidades.keys.where((id) => !publicados.contains(id));
  }

  bool _revisionDesactualizada() {
    if (revision == null) return false;
    final actuales = {for (final producto in productos) producto['id']: producto};
    return filas(revision!['items']).any((linea) {
      final publicado = actuales[linea['productId']];
      if (publicado == null || publicado['available'] != true) return true;
      final opciones = linea['options'];
      if (opciones is! List || opciones.isEmpty) {
        return publicado['priceCents'] != linea['unitCents'] || publicado['name'] != linea['name'];
      }
      final grupos = publicado['optionGroups'] as List?;
      if (grupos == null) return true;
      var recargo = 0;
      final seleccion = <String, int>{};
      for (final g in opciones.cast<Json>()) {
        final gid = g['grupoId'] as String;
        final grupo = grupos.cast<Json?>().firstWhere((x) => x?['id'] == gid, orElse: () => null);
        if (grupo == null) return true;
        final ops = grupo['opciones'] as List?;
        if (ops == null) return true;
        final ids = (g['opcionIds'] as List).cast<String>();
        seleccion[gid] = ids.length;
        for (final opId in ids) {
          final op = ops.cast<Json?>().firstWhere((o) => o?['id'] == opId, orElse: () => null);
          if (op == null || op['disponible'] != true) return true;
          recargo += op['deltaCentimos'] as int;
        }
      }
      for (final grupo in grupos.cast<Json>()) {
        final cantidadGrupo = seleccion[grupo['id'] as String] ?? 0;
        if (cantidadGrupo < (grupo['min'] as int) || cantidadGrupo > (grupo['max'] as int)) return true;
      }
      return (publicado['priceCents'] as int) + recargo != linea['unitCents'];
    });
  }

  Future<void> actualizarCarta() async {
    if (pendiente != null) throw ErrorCompra('PENDIENTE', 'Recupera primero el pedido pendiente.');
    await cargarCarta(slug!, carrito!['branchId'] as String);
    revision = null;
    await guardar();
  }

  Future<void> _recargarTrasCambio(ErrorCompra error) async {
    if (!{'AGOTADO', 'PRECIO_CAMBIO', 'OPCIONES_INVALIDAS', 'PRODUCTO_INVALIDO', 'MEDIO_PAGO_NO_DISPONIBLE', 'SEDE_PAUSADA', 'SEDE_CERRADA', 'DELIVERY_PAUSADO'}.contains(error.codigo)) return;
    try {
      await cargarCarta(slug!, carrito!['branchId'] as String);
    } on ErrorCompra {
      // La selección queda disponible para volver a consultar la carta cuando se recupere la conexión.
    }
  }

  Future<void> cargarOpcionesEntrega() async {
    final sede = carrito?['branchId'] as String?;
    if (sede == null) throw ErrorCompra('CARRITO', 'Primero elige una sede.');
    final ruta = Uri(path: '/api/v1/despacho/opciones', queryParameters: {'sede': sede});
    final respuesta = await api.get(ruta.toString());
    opcionesEntrega = filas(respuesta['opciones']).where((opcion) => (opcion['disponibles'] as int) > 0).toList();
  }

  Future<void> volverAEditar() async {
    if (pendiente != null) throw ErrorCompra('PENDIENTE', 'Recupera primero el pedido pendiente.');
    revision = null;
    await guardar();
  }

  Future<void> revisar({Json? entrega, String? medioPago, int? pagaConCentimos}) async {
    if (pendiente != null || carrito == null) throw ErrorCompra('CARRITO','Revisa el estado de tu carrito.');
    final medio = medioPago ?? this.medioPago;
    final efectivo = medio == 'efectivo' ? (pagaConCentimos ?? this.pagaConCentimos) : null;
    try {
      revision = await api.post('/api/v1/carritos/revisar', {
        'cartToken': carrito!['cartToken'],
        'items': [
          for (final p in cantidades.entries) {'productId': p.key, 'quantity': p.value},
          for (final l in lineasOpciones)
            {
              'productId': l['productId'],
              'quantity': l['quantity'],
              if (l['options'] != null) 'options': l['options'],
            },
        ],
        if (entrega != null) 'entrega': entrega,
        if (medio != null) 'medioPago': medio,
        if (medio == 'efectivo' && efectivo != null) 'pagaConCentimos': efectivo,
        if (usarSaldo) 'usarSaldo': true,
        if (codigoReferido != null && codigoReferido!.isNotEmpty) 'codigoReferido': codigoReferido,
        if (programadoPara != null) 'programadoPara': programadoPara,
      });
      this.medioPago = revision?['medioPago'] as String? ?? medio;
      this.pagaConCentimos = revision?['pagaConCentimos'] as int? ?? efectivo;
    } on ErrorCompra catch (e) {
      revision = null;
      await guardar();
      await _recargarTrasCambio(e);
      rethrow;
    }
    await guardar();
  }

  Future<void> confirmar(String nombre, String contacto, {bool aceptaTerminos = true}) async {
    if (pendiente == null) {
      if (revision == null || nombre.trim().isEmpty || contacto.trim().isEmpty) {
        throw ErrorCompra('DATOS', 'Revisa el carrito e indica tu nombre y contacto.');
      }
      final clave = List.generate(24, (_) => _azar.nextInt(256).toRadixString(16).padLeft(2,'0')).join();
      pendiente = {'cartToken':carrito!['cartToken'],'revision':revision!['revision'],'intento':clave,
        'nombre':nombre.trim(),'contacto':contacto.trim(),'aceptaTerminos': aceptaTerminos,
        if (usarSaldo) 'usarSaldo': true,
        if (programadoPara != null) 'programadoPara': programadoPara};
    }
    // Se persiste antes de enviar. Un reintento reutiliza exactamente estos datos.
    await guardar();
    final lineasPedido = revision?['items'] is List ? filas(revision!['items']) : <Json>[];
    final nombreLocal = tienda?['name'];
    final sedePedido = carrito?['branchId'];
    try {
      pedido = await api.post('/api/v1/pedidos',pendiente!);
    } on ErrorCompra catch (e) {
      if (e.codigo == 'ACEPTAR_TERMINOS') {
        pendiente = null;
        await guardar();
      } else if (e.estado >= 400 && e.estado < 500 && e.codigo != 'INTENTO_DISTINTO') {
        pendiente = null;
        revision = null;
        await guardar();
        await _recargarTrasCambio(e);
      }
      rethrow;
    }
    // 026 · El pedido queda en el historial de este teléfono para seguirlo y volver a pedir.
    historial.removeWhere((h) => h['reference'] == pedido!['reference']);
    historial.insert(0, {
      'reference': pedido!['reference'], 'trackingToken': pedido!['trackingToken'], 'modo': pedido!['modo'],
      'totalCents': pedido!['totalCents'], 'slug': slug, 'branchId': sedePedido, 'comercio': nombreLocal,
      'fecha': DateTime.now().toIso8601String(),
      'items': [for (final l in lineasPedido) {'productId': l['productId'], 'name': l['name'], 'quantity': l['quantity'],
        if (l['options'] is List && (l['options'] as List).isNotEmpty) 'options': l['options']}],
    });
    if (historial.length > 20) historial = historial.sublist(0, 20);
    pendiente = null;
    revision = null;
    cantidades = {};
    nombresSeleccionados = {};
    lineasOpciones = [];
    medioPago = null;
    pagaConCentimos = null;
    carrito = null;
    dispositivo ??= 'sim-android-' + List.generate(16, (_) => _azar.nextInt(256).toRadixString(16).padLeft(2,'0')).join();
    await guardar();
    await registrarAvisos();
    await actualizarSeguimiento();
  }

  /// Registra este dispositivo para los avisos del pedido. Si falla, el seguimiento sigue funcionando igual.
  Future<void> registrarAvisos() async {
    avisosRegistrados = false;
    final token = pedido?['trackingToken'];
    if (token is! String || dispositivo == null) return;
    // 030 · Con un proveedor real (FCM) se registra su token; sin él, el dispositivo simulado de 024.
    if (await registrarTokenPedido(api, avisos, token)) { avisosRegistrados = true; return; }
    try {
      await api.post('/api/v1/seguimiento/${Uri.encodeComponent(token)}/push', {'dispositivo': dispositivo, 'plataforma': 'android'});
      avisosRegistrados = true;
    } catch (_) {}
  }

  Future<void> actualizarSeguimiento() async {
    seguimiento = await api.get('/api/v1/seguimiento/${Uri.encodeComponent(pedido!['trackingToken'] as String)}');
    await cargarSaldo();
  }

  /// 032 · Consulta el saldo Qatu disponible si hay sesión de comprador.
  Future<void> cargarSaldo() async {
    try {
      final d = await api.get('/api/v1/cuenta/saldo');
      saldoQatuCentimos = (d['saldoCentimos'] as num?)?.toInt() ?? 0;
      movimientosSaldo = filas(d['movimientos'] ?? const []);
    } catch (_) {}
  }

  /// 032 · Cancela el pedido antes de que el local lo acepte.
  Future<void> cancelarPedidoActual() async {
    final token = pedido?['trackingToken'] as String?;
    if (token == null) return;
    await api.post('/api/v1/seguimiento/${Uri.encodeComponent(token)}/cancelar', {});
    await actualizarSeguimiento();
  }

  /// 032 · Reporta una incidencia de pedido o envío.
  Future<Json> reportarSoporte(String ruta, Json datos) => api.post(ruta, datos);

  /// 032 · Lee y envía mensajes del chat operativo de un pedido o envío.
  Future<Json> leerChat(String ruta, String canal) =>
      api.get('$ruta?canal=${Uri.encodeComponent(canal)}');

  Future<Json> enviarChat(String ruta, String canal, String mensaje) =>
      api.post(ruta, {'canal': canal, 'mensaje': mensaje});

  /// 033 · Carga franjas disponibles de pedidos programados para el local.
  Future<void> cargarFranjasProgramadas(String slug, String branchId) async {
    try {
      final d = await api.get('/api/v1/comercios/${Uri.encodeComponent(slug)}/franjas?sede=${Uri.encodeComponent(branchId)}');
      franjasProgramadas = filas(d['franjas'] ?? const []);
    } catch (_) {}
  }

  /// 033 · Controles de modo restaurante: ocupado, pausa con duración y +min al aceptar.
  Future<Json> activarModoOcupado(int extraMin, int? duracionMin) =>
      api.post('/api/v1/gestion/tiempos/ocupado', {'extraMin': extraMin, 'duracionMin': duracionMin});

  Future<Json> pausarSede(bool pausar, {Object? duracionMin, String? motivo}) =>
      api.post('/api/v1/gestion/tiempos/pausa', {'pausar': pausar, 'duracionMin': duracionMin, 'motivo': motivo});

  Future<Json> aceptarPedidoConExtra(String referencia, int extraPrepMinutes) =>
      api.post('/api/v1/gestion/pedidos/${Uri.encodeComponent(referencia)}/estado', {
        'estado': 'confirmado',
        'extraPrepMinutes': extraPrepMinutes,
      });

  /// 034 · Marketing administrable en Flutter: portada, cuenta (Invita y gana/sellos/novedades) y promos del local.
  Future<void> cargarMarketingPortada({String? vertical, String? zona}) async {
    try {
      final qs = <String, String>{};
      if (vertical != null && vertical.isNotEmpty) qs['vertical'] = vertical;
      if (zona != null && zona.isNotEmpty) qs['zona'] = zona;
      final uri = Uri(path: '/api/v1/marketing/portada', queryParameters: qs.isEmpty ? null : qs);
      final d = await api.get(uri.toString());
      bannersMarketing = filas(d['banners'] ?? const []);
      coleccionesMarketing = filas(d['colecciones'] ?? const []);
    } catch (_) {}
  }

  Future<void> cargarMarketingCuenta() async {
    try {
      marketingCuenta = await api.get('/api/v1/cuenta/marketing');
    } catch (_) {}
  }

  Future<Json> guardarConsentimientoMarketing(bool aceptado) =>
      api.post('/api/v1/cuenta/marketing/consentimiento', {'aceptado': aceptado});

  Future<Json> crearPromoLocal(Json datos) =>
      api.post('/api/v1/gestion/marketing/promos', datos);

  Future<void> nuevaCompra() async {
    if (pendiente != null) throw ErrorCompra('PENDIENTE','Recupera primero el pedido pendiente.');
    tienda = null; carrito = null; revision = null; pedido = null; seguimiento = null; slug = null;
    medioPago = null; pagaConCentimos = null;
    opcionesEntrega = [];
    cantidades = {};
    nombresSeleccionados = {};
    lineasOpciones = [];
    await guardar();
  }

  // ---------- 026 · Búsqueda, historial, direcciones ----------
  Future<Json> buscar(String consulta) => api.get(Uri(path: '/api/v1/buscar',
      queryParameters: {'q': consulta, if (ciudad != null) 'ciudad': ciudad}).toString());

  Future<void> recordarBusqueda(String consulta) async {
    final q = consulta.trim();
    if (q.length < 2) return;
    busquedas.remove(q);
    busquedas.insert(0, q);
    if (busquedas.length > 8) busquedas = busquedas.sublist(0, 8);
    await guardar();
  }

  Future<void> olvidarBusquedas() async { busquedas = []; await guardar(); }

  /// Abre un pedido anterior para ver su seguimiento.
  Future<void> verPedido(Json anterior) async {
    if (pendiente != null) throw ErrorCompra('PENDIENTE', 'Recupera primero el pedido pendiente.');
    pedido = {for (final k in ['reference', 'trackingToken', 'modo', 'totalCents']) k: anterior[k]};
    await actualizarSeguimiento();
    await guardar();
  }

  /// Vuelve a abrir el local del pedido y repite los productos que siguen disponibles (sin opciones).
  Future<List<String>> volverAPedir(Json anterior) async {
    await abrir(anterior['slug'] as String, sede: anterior['branchId'] as String?);
    final faltan = <String>[];
    final publicados = {for (final p in productos) p['id']: p};
    for (final l in filas(anterior['items'])) {
      final p = publicados[l['productId']];
      if (p == null || p['available'] != true || l['options'] != null) {
        faltan.add(l['name'] as String);
        continue;
      }
      cantidades[p['id'] as String] = l['quantity'] as int;
      nombresSeleccionados[p['id'] as String] = p['name'] as String;
    }
    await guardar();
    return faltan;
  }

  Future<void> guardarDireccion(String barrio, String referencia) async {
    direcciones.add({'barrio': barrio, 'referencia': referencia.trim()});
    direccionActual = direcciones.length - 1;
    await guardar();
  }

  Future<void> quitarDireccion(int i) async {
    direcciones.removeAt(i);
    if (direccionActual >= direcciones.length) direccionActual = 0;
    await guardar();
  }

  Future<void> elegirDireccion(int i) async { direccionActual = i; await guardar(); }

  Future<void> confirmarMayorDeEdad() async { mayorDeEdad = true; await guardar(); }

  Json? get direccion => direcciones.isEmpty ? null : direcciones[direccionActual.clamp(0, direcciones.length - 1)];
}
