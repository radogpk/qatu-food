import 'dart:async';
import 'dart:math' as math;
import 'package:flutter/services.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:material_ui/material_ui.dart';
import 'api_local.dart';
import 'compra.dart';
import 'marca.dart';
import 'modalidad.dart';
import 'tema.dart';

export 'tema.dart' show marfil, tinta, arcilla, hoja, ocre, pardo;

part 'vistas_inicio.dart';
part 'vistas_local.dart';
part 'vistas_cuenta.dart';
part 'vistas_envios.dart';
part 'mapa_real.dart';


void main() {
  final binding = WidgetsFlutterBinding.ensureInitialized();
  final ruta = binding.platformDispatcher.defaultRouteName;
  // 027 · QATU_* es el nombre oficial; AYP_* se acepta como alias temporal.
  const entrada = String.fromEnvironment('QATU_RUTA_INICIAL', defaultValue: String.fromEnvironment('AYP_RUTA_INICIAL', defaultValue: '/'));
  final api = ApiLocal(Uri.parse(const String.fromEnvironment('QATU_API', defaultValue: String.fromEnvironment('AYP_API', defaultValue: 'http://127.0.0.1:3000'))));
  runApp(AypApp(compra: Compra(api,MemoriaLocal()), ruta: Uri.parse(ruta == '/' ? entrada : ruta)));
}

class AypApp extends StatefulWidget {
  const AypApp({super.key,required this.compra,required this.ruta});
  final Compra compra;
  final Uri ruta;
  @override
  State<AypApp> createState() => _AypAppState();
}

class _AypAppState extends State<AypApp> with WidgetsBindingObserver {
  final pantalla = GlobalKey<_TiendaState>();
  @override
  void initState() { super.initState(); WidgetsBinding.instance.addObserver(this); }
  @override
  void dispose() { WidgetsBinding.instance.removeObserver(this); super.dispose(); }
  @override
  Future<bool> didPushRouteInformation(RouteInformation info) async {
    if (info.uri.pathSegments.length != 2 || !{'r','vitrina'}.contains(info.uri.pathSegments.first)) return false;
    pantalla.currentState?.recibirEnlace(info.uri);
    return true;
  }
  @override
  Widget build(BuildContext context) => MaterialApp(
    title: marcaNombre,
    debugShowCheckedModeBanner: false,
    theme: temaAyp(),
    initialRoute: '/',
    home: _Tienda(key:pantalla,compra:widget.compra,ruta:widget.ruta),
  );
}

class _Tienda extends StatefulWidget {
  const _Tienda({super.key,required this.compra,required this.ruta});
  final Compra compra;
  final Uri ruta;
  @override
  State<_Tienda> createState() => _TiendaState();
}

/// Flor del retablo como marcador: decorativa, sin semántica propia.
class Flor extends StatelessWidget {
  const Flor({super.key, this.color = arcilla, this.tamano = 24});
  final Color color;
  final double tamano;
  @override
  Widget build(BuildContext context) => ExcludeSemantics(child: CustomPaint(size: Size.square(tamano), painter: _PintorFlor(color)));
}

class _PintorFlor extends CustomPainter {
  _PintorFlor(this.color);
  final Color color;
  @override
  void paint(Canvas canvas, Size size) {
    final c = size.center(Offset.zero);
    final r = size.width / 2;
    final petalo = Paint()..color = color;
    for (var i = 0; i < 6; i++) {
      final a = i * math.pi / 3;
      canvas.save();
      canvas.translate(c.dx, c.dy);
      canvas.rotate(a);
      canvas.drawOval(Rect.fromCenter(center: Offset(0, -r * .5), width: r * .52, height: r * .95), petalo);
      canvas.restore();
    }
    canvas.drawCircle(c, r * .24, Paint()..color = color == ocre ? arcilla : ocre);
  }
  @override
  bool shouldRepaint(_PintorFlor old) => old.color != color;
}

/// Barrios de Huamanga con un punto de referencia para estimar distancias y tiempos.
const barrios = <String, (double, double)>{
  'Centro': (-13.1588, -74.2239), 'Santa Ana': (-13.1668, -74.2265), 'Belén': (-13.1636, -74.2300),
  'Magdalena': (-13.1530, -74.2265), 'Carmen Alto': (-13.1760, -74.2262), 'San Juan Bautista': (-13.1712, -74.2150),
  'Jesús Nazareno': (-13.1475, -74.2195), 'Andrés A. Cáceres': (-13.1555, -74.2085),
};

class _TiendaState extends State<_Tienda> {
  Compra get c => widget.compra;
  final nombre = TextEditingController();
  final contacto = TextEditingController();
  final desplazamiento = ScrollController();
  final consulta = TextEditingController();
  final enLocal = TextEditingController();
  final fotos = <String,Future<Uint8List?>>{};
  bool ocupado = false;
  bool aceptaTerminos = true;
  bool verComercios = false;
  String? aviso;
  Uri? enlacePendiente;
  // 026 · Navegación inferior y estado de la portada.
  int seccion = 0;
  String? vertical;
  String? cocina;
  String orden = 'recomendados';
  final filtros = <String>{};
  bool modoDelivery = true;
  Json? resultados;
  bool buscando = false;
  Timer? demora;
  String filtroBusqueda = 'todo';
  bool compararPrecios = false;
  String textoLocal = '';
  final secciones = <String, GlobalKey>{};

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => hacer(() async {
      await c.iniciar();
      if (widget.ruta.path != '/') await abrirEnlace(widget.ruta);
      if (c.pedido != null && c.carrito == null) seccion = 2;
    }));
  }
  @override
  void dispose() {
    nombre.dispose(); contacto.dispose(); desplazamiento.dispose(); consulta.dispose(); enLocal.dispose(); demora?.cancel();
    super.dispose();
  }

  /// Envoltorio de setState para las vistas definidas en las otras partes de la biblioteca.
  void refrescar(VoidCallback cambio) { if (mounted) setState(cambio); }

  Future<void> hacer(Future<void> Function() operacion) async {
    if (ocupado || !mounted) return;
    setState(() { ocupado = true; aviso = null; });
    try { await operacion(); }
    on ErrorCompra catch (e) { aviso = e.mensaje; }
    catch (_) { aviso = 'No se pudo recuperar la operación local. Vuelve a intentarlo.'; }
    finally {
      if (mounted) setState(() => ocupado=false);
    }
    final enlace = enlacePendiente;
    if (enlace != null && mounted) { enlacePendiente = null; recibirEnlace(enlace); }
  }

  void recibirEnlace(Uri enlace) {
    if (ocupado) { enlacePendiente = enlace; return; }
    hacer(() => abrirEnlace(enlace));
  }

  Future<bool> sustituir() async {
    if (c.pendiente != null) throw ErrorCompra('PENDIENTE','Recupera primero el pedido pendiente.');
    if (c.cantidades.isEmpty && c.lineasOpciones.isEmpty) return true;
    return await showDialog<bool>(context: context,builder: (ctx) => AlertDialog(
      title: const Text('¿Empezar otro carrito?'),
      content: const Text('Puedes conservar tu selección actual o comenzar un pedido nuevo.'),
      actions: [
        TextButton(onPressed:()=>Navigator.pop(ctx,false),child:const Text('Conservar carrito')),
        TextButton(onPressed:()=>Navigator.pop(ctx,true),child:const Text('Empezar otro')),
      ],
    )) ?? false;
  }

  Future<void> abrirEnlace(Uri enlace) async {
    final partes = enlace.pathSegments;
    if (partes.length != 2 || !{'r','vitrina'}.contains(partes[0])) throw ErrorCompra('ENLACE','Este enlace de comercio no es válido.');
    final token = Uri.splitQueryString(enlace.fragment)['carrito'];
    if ((token == null || token != c.carrito?['cartToken']) && !await sustituir()) return;
    await c.abrir(partes[1],desdeQr:partes[0]=='r',sede:enlace.queryParameters['sede'],continuacion:token);
    verComercios = false;
    seccion = 0;
  }

  Future<void> elegir(Json comercio) async {
    if (c.pendiente != null) throw ErrorCompra('PENDIENTE','Recupera primero el pedido pendiente.');
    seccion = 0;
    if (c.carrito != null && c.carrito!['branchId']==comercio['branchId']) {
      verComercios = false;
      return;
    }
    if (await sustituir()) {
      await c.abrir(comercio['slug'] as String,sede:comercio['branchId'] as String);
      verComercios = false;
      textoLocal = '';
      enLocal.clear();
      secciones.clear();
      if (mounted && c.tienda != null) await avisoDeVertical();
    } else if (c.carrito != null) { verComercios = false; }
  }

  /// Licorería pide confirmar la mayoría de edad antes de mostrar productos.
  Future<void> avisoDeVertical() async {
    final datos = datosComercio(c.tienda!);
    if (datos['vertical'] != 'licoreria' || c.mayorDeEdad) return;
    final si = await showDialog<bool>(context: context, barrierDismissible: false, builder: (ctx) => AlertDialog(
      title: const Text('¿Eres mayor de edad?'),
      content: const Text('Para comprar en una licorería debes tener 18 años o más. Al recibir tu pedido se te puede pedir tu DNI. '
        'Prohibida la venta de bebidas alcohólicas a menores de edad (Ley 28681).'),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('No, volver')),
        FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Sí, tengo 18 o más')),
      ],
    ));
    if (si == true) { await c.confirmarMayorDeEdad(); } else { verComercios = true; }
  }

  /// Datos de tarjeta del comercio abierto: la carta trae lo básico; la portada, el resto.
  Json datosComercio(Json local) {
    for (final m in c.comercios) {
      if (m['branchId'] == local['branchId']) return {...m, ...local};
    }
    return local;
  }

  Widget boton(String etiqueta, Future<void> Function() accion) => SizedBox(width: double.infinity,
      child: FilledButton(onPressed: ocupado ? null : () => hacer(accion), child:Text(etiqueta)));

  Widget titulo(String texto, {double arriba = 20, Widget? accion}) => Padding(padding: EdgeInsets.only(top:arriba,bottom:10),
    child: Row(children: [
      Expanded(child: Semantics(header:true,child:Text(texto,style:Theme.of(context).textTheme.headlineMedium))),
      if (accion != null) accion,
    ]));

  Widget foto(dynamic ruta, {double? alto, double? ancho, double radio = 0}) {
    final api = c.api;
    final vacio = Container(height: alto, width: ancho,
      decoration: BoxDecoration(color: hundido, borderRadius: BorderRadius.circular(radio)),
      child: const Center(child: Flor(color: ocre, tamano: 36)));
    if (ruta is! String || api is! ApiLocal) return vacio;
    return FutureBuilder<Uint8List?>(future:fotos.putIfAbsent(ruta,()=>api.foto(ruta)),builder:(_,snapshot) {
      final bytes = snapshot.data;
      if (bytes==null) return snapshot.connectionState == ConnectionState.done ? vacio : Esqueleto(alto: alto, ancho: ancho, radio: radio);
      return ClipRRect(borderRadius:BorderRadius.circular(radio),
        child:Image.memory(bytes,width:ancho ?? double.infinity,height:alto,fit:BoxFit.cover,excludeFromSemantics:true,gaplessPlayback:true));
    });
  }

  Widget chip(String texto, {Color fondo = hundido, Color color = tinta, IconData? icono}) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
    decoration: BoxDecoration(color: fondo, borderRadius: BorderRadius.circular(99)),
    child: Row(mainAxisSize: MainAxisSize.min, children: [
      if (icono != null) ...[Icon(icono, size: 15, color: color), const SizedBox(width: 4)],
      Flexible(child: Text(texto, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13, color: color))),
    ]));

  int get totalCarrito => c.productos.fold(0, (t, p) => t + (c.cantidades[p['id']] ?? 0) * (p['priceCents'] as int));
  int get unidades => c.cantidades.values.fold(0, (t, n) => t + n) + c.lineasOpciones.fold<int>(0, (t, l) => t + (l['quantity'] as int));

  void irAlCarrito() {
    setState(() { seccion = 0; verComercios = false; });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (desplazamiento.hasClients) {
        desplazamiento.animateTo(desplazamiento.position.maxScrollExtent, duration: const Duration(milliseconds: 500), curve: Curves.easeOutCubic);
      }
    });
  }

  Widget barraCarrito() => SafeArea(top: false, child: Padding(padding: const EdgeInsets.fromLTRB(12, 0, 12, 8), child: Material(
    color: arcilla, shape: const StadiumBorder(), elevation: 6,
    child: InkWell(customBorder: const StadiumBorder(), onTap: irAlCarrito,
      child: Semantics(button: true, label: 'Ir al carrito, $unidades ${unidades == 1 ? 'producto' : 'productos'}, ${soles(totalCarrito)}', child: ExcludeSemantics(child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 8, 8), child: Row(children: [
          AnimatedSwitcher(duration: const Duration(milliseconds: 250), transitionBuilder: (h, a) => ScaleTransition(scale: a, child: h),
            child: CircleAvatar(key: ValueKey(unidades), radius: 15, backgroundColor: papel, child: Text('$unidades', style: const TextStyle(color: arcillaOscura, fontWeight: FontWeight.w800)))),
          const SizedBox(width: 12),
          Text(soles(totalCarrito), style: const TextStyle(color: marfil, fontWeight: FontWeight.w800, fontSize: 17)),
          const Spacer(),
          Container(padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12), decoration: const ShapeDecoration(color: arcillaOscura, shape: StadiumBorder()),
            child: const Row(children: [Text('Ver carrito', style: TextStyle(color: marfil, fontWeight: FontWeight.w800)), SizedBox(width: 6), Icon(Icons.arrow_forward, color: marfil, size: 18)])),
        ]))))),
  )));

  @override
  Widget build(BuildContext context) {
    final enCarta = c.pendiente == null && c.tienda != null && !verComercios && seccion == 0 && !(c.pedido != null && c.carrito == null);
    final barra = enCarta && c.revision == null && unidades > 0;
    final carritoFlotante = !enCarta && c.carrito != null && unidades > 0 && c.pendiente == null;
    final cuerpo = c.pendiente != null ? [
        titulo('Confirmación pendiente'),const Text('Reintenta con los mismos datos para recuperar tu referencia.'),
        const SizedBox(height: 12),
        boton('Recuperar mi pedido',()=>c.confirmar('','')),
      ] : switch (seccion) {
        1 => vistaBuscar(),
        2 => vistaPedidos(),
        3 => vistaCuenta(),
        _ => enCarta ? carta() : vitrina(),
      };
    return Scaffold(
      appBar: enCarta ? null : AppBar(toolbarHeight: 52,
        title: const Row(mainAxisSize: MainAxisSize.min, children: [Flor(color: arcilla, tamano: 26), SizedBox(width: 8), Text(marcaNombre)])),
      floatingActionButton: carritoFlotante ? FloatingActionButton.extended(
        onPressed: irAlCarrito, backgroundColor: arcilla, foregroundColor: marfil,
        icon: Badge(label: Text('$unidades'), backgroundColor: ocre, textColor: tinta, child: const Icon(Icons.shopping_bag_outlined)),
        label: Text('Carrito · ${soles(totalCarrito)}', style: const TextStyle(fontWeight: FontWeight.w800))) : null,
      bottomNavigationBar: Column(mainAxisSize: MainAxisSize.min, children: [
        if (barra) barraCarrito(),
        NavigationBar(
          selectedIndex: seccion, height: 64, backgroundColor: papel, indicatorColor: arcillaTenue,
          onDestinationSelected: (i) => setState(() {
            if (i == 0 && seccion == 0) { verComercios = true; vertical = null; cocina = null; }
            seccion = i;
          }),
          destinations: [
            const NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home, color: arcilla), label: 'Inicio'),
            const NavigationDestination(icon: Icon(Icons.search), selectedIcon: Icon(Icons.search, color: arcilla), label: 'Buscar'),
            NavigationDestination(icon: Badge(isLabelVisible: c.pedido != null, backgroundColor: ocre, child: const Icon(Icons.receipt_long_outlined)),
              selectedIcon: const Icon(Icons.receipt_long, color: arcilla), label: 'Pedidos'),
            const NavigationDestination(icon: Icon(Icons.person_outline), selectedIcon: Icon(Icons.person, color: arcilla), label: 'Cuenta'),
          ]),
      ]),
      body: SafeArea(child: Column(children: [
        if (c.portada?['ensayoPublico'] == true) Container(
          width: double.infinity,
          color: const Color(0xFFFFD166),
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          child: const Text('Sitio en ensayo: los comercios son ficticios y los pedidos no se entregan',
            textAlign: TextAlign.center,
            style: TextStyle(color: Color(0xFF2D1A00), fontWeight: FontWeight.w700, fontSize: 12)),
        ),
        Expanded(child: enCarta && c.pendiente == null
          ? CustomScrollView(controller: desplazamiento, slivers: [
              if (ocupado) const SliverToBoxAdapter(child: LinearProgressIndicator()),
              if (aviso != null) SliverToBoxAdapter(child: avisoVisible()),
              ...cuerpo,
            ])
          : ListView(controller: desplazamiento, padding: const EdgeInsets.fromLTRB(16, 0, 16, 96), children: [
              if (ocupado) const Padding(padding: EdgeInsets.only(top: 8), child: LinearProgressIndicator()),
              if (aviso != null) avisoVisible(),
              ...cuerpo,
            ])),
      ])),
    );
  }

  Widget avisoVisible() => Padding(padding: const EdgeInsets.fromLTRB(0, 12, 0, 0), child: Semantics(liveRegion:true,child:Container(
    margin: const EdgeInsets.symmetric(horizontal: 4),
    padding: const EdgeInsets.all(12), decoration: BoxDecoration(color: ocreTenue, borderRadius: BorderRadius.circular(14)), child: Text(aviso!))));
}

/// Bloque gris que late mientras carga una imagen o una sección.
class Esqueleto extends StatefulWidget {
  const Esqueleto({super.key, this.alto, this.ancho, this.radio = 12});
  final double? alto, ancho;
  final double radio;
  @override
  State<Esqueleto> createState() => _EsqueletoState();
}

class _EsqueletoState extends State<Esqueleto> with SingleTickerProviderStateMixin {
  late final AnimationController latido = AnimationController(vsync: this, duration: const Duration(milliseconds: 900))..repeat(reverse: true);
  @override
  void dispose() { latido.dispose(); super.dispose(); }
  @override
  Widget build(BuildContext context) => FadeTransition(opacity: Tween(begin: .45, end: 1.0).animate(latido),
    child: Container(height: widget.alto, width: widget.ancho, decoration: BoxDecoration(color: hundido, borderRadius: BorderRadius.circular(widget.radio))));
}
