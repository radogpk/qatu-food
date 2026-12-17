part of 'main.dart';

// 027 · Envíos punto a punto: recojo y entrega en un croquis de Huamanga, tamaño, prohibidos, pago al repartidor,
// precio por distancia (tarifa provisional) y seguimiento con el repartidor en vivo.

// Barrios de Huamanga (los mismos de la web): alternativa accesible al mapa.
const _barrios = <(String, double, double)>[('Centro (Plaza de Armas)', -13.1604, -74.2257), ('Carmen Alto', -13.1755, -74.2265),
  ('San Juan Bautista', -13.1720, -74.2135), ('Jesús Nazareno', -13.1470, -74.2195), ('Andrés A. Cáceres', -13.1555, -74.2080),
  ('Belén', -13.1640, -74.2310), ('Magdalena', -13.1528, -74.2275), ('Santa Ana', -13.1672, -74.2262)];

class _Punto {
  const _Punto(this.lat, this.lng);
  final double lat, lng;
  Json json() => {'lat': lat, 'lng': lng};
}

class PantallaEnvios extends StatefulWidget {
  const PantallaEnvios({super.key, required this.compra, this.seguimientoInicial});
  final Compra compra;
  final String? seguimientoInicial;
  @override
  State<PantallaEnvios> createState() => _PantallaEnviosState();
}

class _PantallaEnviosState extends State<PantallaEnvios> {
  Compra get c => widget.compra;
  Json? condiciones, cotizacion, seguimiento;
  String? error, token;
  bool marcandoOrigen = true, ocupado = false, declara = false;
  _Punto? origen, destino;
  String tamano = 'pequeno', medio = 'efectivo';
  String? intento;
  Timer? reloj;
  final campos = {for (final k in ['direccionOrigen', 'direccionDestino', 'descripcion', 'remitente', 'contactoRemitente', 'destinatario', 'contactoDestinatario']) k: TextEditingController()};

  @override
  void initState() {
    super.initState();
    token = widget.seguimientoInicial;
    if (token != null) { seguir(); } else { cargar(); }
  }
  @override
  void dispose() {
    reloj?.cancel();
    for (final t in campos.values) { t.dispose(); }
    super.dispose();
  }
  Future<void> cargar() async {
    try { final d = await c.api.get('/api/v1/envios'); if (mounted) setState(() => condiciones = d); }
    catch (e) { if (mounted) setState(() => error = e.toString()); }
  }
  Future<void> cotizar() async {
    if (origen == null || destino == null) return;
    setState(() { cotizacion = null; error = null; });
    try {
      final d = await c.api.post('/api/v1/envios/cotizacion', {'origen': origen!.json(), 'destino': destino!.json(), 'tamano': tamano});
      if (mounted) setState(() => cotizacion = d);
    } catch (e) { if (mounted) setState(() => error = e.toString()); }
  }
  Future<void> seguir() async {
    reloj?.cancel();
    try {
      final d = await c.api.get('/api/v1/envios/seguimiento/${Uri.encodeComponent(token!)}');
      if (!mounted) return;
      setState(() { seguimiento = d; error = null; });
      if (['solicitado', 'aceptado', 'recogido'].contains(d['estado'])) reloj = Timer(const Duration(seconds: 10), seguir);
    } catch (e) { if (mounted) setState(() => error = e.toString()); }
  }
  Future<void> solicitar() async {
    if (cotizacion == null) return;
    final faltan = campos.entries.where((e) => e.value.text.trim().isEmpty).map((e) => e.key);
    if (faltan.isNotEmpty || !declara) { setState(() => error = !declara ? 'Confirma que el paquete no contiene artículos prohibidos.' : 'Completa direcciones, descripción y contactos.'); return; }
    final azar = math.Random.secure();
    intento ??= List.generate(16, (_) => azar.nextInt(16).toRadixString(16)).join() + DateTime.now().microsecondsSinceEpoch.toRadixString(16);
    setState(() { ocupado = true; error = null; });
    try {
      final d = await c.api.post('/api/v1/envios', {
        'intento': intento, for (final e in campos.entries) e.key: e.value.text.trim(),
        'origen': origen!.json(), 'destino': destino!.json(), 'tamano': tamano, 'medioPago': medio, 'declaraPermitido': true,
        'totalCentimos': cotizacion!['totalCentimos'],
      });
      c.envios = [{'referencia': d['referencia'], 'token': d['seguimiento']}, ...c.envios].take(10).toList();
      await c.guardar();
      token = d['seguimiento'] as String;
      await seguir();
    } on ErrorCompra catch (e) {
      if (e.codigo != 'INTENTO_USADO') intento = null;
      if (e.codigo == 'TARIFA_CAMBIO') await cotizar();
      if (mounted) setState(() => error = e.mensaje);
    } catch (e) { if (mounted) setState(() => error = e.toString()); }
    finally { if (mounted) setState(() => ocupado = false); }
  }

  List<LatLng> _polilineaDe(dynamic raw) {
    if (raw is! List) return const [];
    return [for (final p in raw) if (p is List && p.length >= 2) LatLng((p[0] as num).toDouble(), (p[1] as num).toDouble())];
  }

  Widget croquis({_Punto? repartidor, bool tocable = true, List<LatLng> polilinea = const []}) => Semantics(
    label: tocable ? 'Mapa de Huamanga. Toca para marcar el punto de ${marcandoOrigen ? 'recojo' : 'entrega'}.' : 'Mapa del envío',
    child: MapaRealFlutter(
      apiBase: c.api is ApiLocal ? (c.api as ApiLocal).base : Uri.parse('http://127.0.0.1:3000'),
      centro: repartidor != null ? LatLng(repartidor.lat, repartidor.lng)
        : (destino != null ? LatLng(destino!.lat, destino!.lng) : (origen != null ? LatLng(origen!.lat, origen!.lng) : null)),
      origen: origen != null ? LatLng(origen!.lat, origen!.lng) : null,
      destino: destino != null ? LatLng(destino!.lat, destino!.lng) : null,
      repartidor: repartidor != null ? LatLng(repartidor.lat, repartidor.lng) : null,
      polilinea: polilinea,
      alTocar: !tocable ? null : (punto) {
        final p = _Punto(double.parse(punto.latitude.toStringAsFixed(6)), double.parse(punto.longitude.toStringAsFixed(6)));
        setState(() { if (marcandoOrigen) { origen = p; if (destino == null) marcandoOrigen = false; } else { destino = p; } intento = null; });
        cotizar();
      },
    ),
  );

  Widget barrio(String etiqueta, bool esOrigen) => Padding(padding: const EdgeInsets.only(top: 8), child: DropdownButtonFormField<int>(
    key: Key(esOrigen ? 'barrio-recojo' : 'barrio-entrega'), isExpanded: true, decoration: InputDecoration(labelText: etiqueta),
    items: [for (var i = 0; i < _barrios.length; i++) DropdownMenuItem(value: i, child: Text(_barrios[i].$1, overflow: TextOverflow.ellipsis))],
    onChanged: (i) {
      if (i == null) return;
      final p = _Punto(_barrios[i].$2, _barrios[i].$3);
      setState(() { if (esOrigen) { origen = p; marcandoOrigen = destino != null; } else { destino = p; } intento = null; });
      cotizar();
    }));

  Widget campo(String clave, String etiqueta, {TextInputType? tipo}) => Padding(padding: const EdgeInsets.only(top: 10),
    child: TextField(controller: campos[clave], keyboardType: tipo, decoration: InputDecoration(labelText: etiqueta)));

  Widget formulario(Json cond) {
    final tamanos = filas(cond['tamanos']);
    return ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 32), children: [
      Text('Un repartidor recoge tu paquete y lo lleva a otra dirección de Huamanga. Pagas por distancia.', style: Theme.of(context).textTheme.bodyLarge),
      if (cond['provisional'] == true) Container(key: const Key('tarifa-provisional'), margin: const EdgeInsets.only(top: 12), padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: ocre.withValues(alpha: .22), borderRadius: BorderRadius.circular(14)),
        child: Text('Tarifa provisional: ${soles(cond['baseCentimos'] as int)} incluye ${((cond['incluidosM'] as int) / 1000).toStringAsFixed(1)} km; '
          'luego ${soles(cond['porKmCentimos'] as int)} por km. Puede cambiar antes del lanzamiento.')),
      const SizedBox(height: 14),
      Text('1. Recojo y entrega', style: Theme.of(context).textTheme.titleMedium),
      const SizedBox(height: 8),
      SegmentedButton<bool>(segments: [
        ButtonSegment(value: true, label: const Text('Recojo'), icon: origen != null ? const Icon(Icons.check_circle, semanticLabel: 'marcado') : null),
        ButtonSegment(value: false, label: const Text('Entrega'), icon: destino != null ? const Icon(Icons.check_circle, semanticLabel: 'marcado') : null),
      ], selected: {marcandoOrigen}, onSelectionChanged: (v) => setState(() => marcandoOrigen = v.first)),
      const SizedBox(height: 8),
      BuscadorDireccionFlutter(
        api: c.api,
        etiqueta: 'Buscar ${marcandoOrigen ? 'punto de recojo' : 'punto de entrega'}',
        alElegir: (_, punto) {
          final p = _Punto(double.parse(punto.latitude.toStringAsFixed(6)), double.parse(punto.longitude.toStringAsFixed(6)));
          setState(() { if (marcandoOrigen) { origen = p; if (destino == null) marcandoOrigen = false; } else { destino = p; } intento = null; });
          cotizar();
        },
      ),
      const SizedBox(height: 8),
      croquis(polilinea: _polilineaDe(cotizacion?['polilinea'])),
      Padding(padding: const EdgeInsets.only(top: 6), child: Text('O elige el barrio:', style: Theme.of(context).textTheme.bodyMedium)),
      Row(children: [
        Expanded(child: barrio('Barrio de recojo', true)),
        const SizedBox(width: 10),
        Expanded(child: barrio('Barrio de entrega', false)),
      ]),
      campo('direccionOrigen', 'Dirección de recojo'),
      campo('direccionDestino', 'Dirección de entrega'),
      const SizedBox(height: 18),
      Text('2. ¿Qué envías?', style: Theme.of(context).textTheme.titleMedium),
      campo('descripcion', 'Descripción'),
      RadioGroup<String>(groupValue: tamano, onChanged: (v) { setState(() => tamano = v!); cotizar(); }, child: Column(children: [
        for (final t in tamanos) RadioListTile<String>(contentPadding: EdgeInsets.zero, value: t['clave'] as String,
          title: Text('${t['nombre']}${(t['recargoCentimos'] as int) > 0 ? ' · +${soles(t['recargoCentimos'] as int)}' : ''}'), subtitle: Text(t['detalle'] as String)),
      ])),
      ExpansionTile(tilePadding: EdgeInsets.zero, title: const Text('No se envían'), children: [
        for (final p in (cond['prohibidos'] as List)) ListTile(dense: true, contentPadding: EdgeInsets.zero, leading: const Icon(Icons.block, size: 18), title: Text(p as String)),
      ]),
      CheckboxListTile(contentPadding: EdgeInsets.zero, value: declara, controlAffinity: ListTileControlAffinity.leading,
        title: const Text('Declaro que el paquete no contiene artículos prohibidos.'), onChanged: (v) => setState(() => declara = v == true)),
      const SizedBox(height: 10),
      Text('3. Contactos', style: Theme.of(context).textTheme.titleMedium),
      campo('remitente', 'Tu nombre'),
      campo('contactoRemitente', 'Tu teléfono', tipo: TextInputType.phone),
      campo('destinatario', 'Quién recibe'),
      campo('contactoDestinatario', 'Teléfono de quien recibe', tipo: TextInputType.phone),
      const SizedBox(height: 18),
      Text('4. Pago al repartidor cuando recoge', style: Theme.of(context).textTheme.titleMedium),
      const SizedBox(height: 8),
      SegmentedButton<String>(segments: const [ButtonSegment(value: 'efectivo', label: Text('Efectivo')), ButtonSegment(value: 'yape', label: Text('Yape')),
        ButtonSegment(value: 'plin', label: Text('Plin'))], selected: {medio}, onSelectionChanged: (v) => setState(() => medio = v.first)),
      const SizedBox(height: 16),
      if (cotizacion != null) ...[
        Text('Ruta por calles ${((cotizacion!['distanciaM'] as int) / 1000).toStringAsFixed(1)} km${cotizacion!['duracionMin'] != null ? ' (~${cotizacion!['duracionMin']} min)' : ''}', style: const TextStyle(color: pardo)),
        Row(children: [
          Expanded(child: Text('Total${cotizacion!['provisional'] == true ? ' (provisional)' : ''}', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 18))),
          Text(soles(cotizacion!['totalCentimos'] as int), key: const Key('total-envio'), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 18)),
        ]),
      ] else const Text('Marca recojo y entrega en el croquis para ver el precio.', style: TextStyle(color: pardo)),
      if (error != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(error!, style: const TextStyle(color: arcilla, fontWeight: FontWeight.w700))),
      const SizedBox(height: 12),
      FilledButton(onPressed: ocupado || cotizacion == null ? null : solicitar,
        child: Text(cotizacion == null ? 'Pedir repartidor' : 'Pedir repartidor · ${soles(cotizacion!['totalCentimos'] as int)}')),
      if (c.envios.isNotEmpty) ...[
        const SizedBox(height: 20),
        Text('Tus envíos', style: Theme.of(context).textTheme.titleMedium),
        for (final e in c.envios) ListTile(contentPadding: EdgeInsets.zero, title: Text(e['referencia'] as String), trailing: const Icon(Icons.chevron_right),
          onTap: () { token = e['token'] as String; seguir(); }),
      ],
    ]);
  }

  static const _estados = {'solicitado': 'Buscando repartidor', 'aceptado': 'Repartidor en camino al recojo', 'recogido': 'Paquete en camino',
    'entregado': 'Entregado', 'rechazado': 'El repartidor no pudo tomarlo', 'cancelado': 'Cancelado', 'incidencia': 'Hubo una incidencia'};

  Widget vistaSeguimiento(Json s) {
    final vivo = s['enVivo'] as Map?;
    final rep = vivo?['repartidor'] as Map?;
    const pasos = ['solicitado', 'aceptado', 'recogido', 'entregado'];
    final i = pasos.indexOf(s['estado'] as String);
    return ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 32), children: [
      Text('Referencia ${s['referencia']}', style: const TextStyle(color: pardo)),
      const SizedBox(height: 6),
      Semantics(liveRegion: true, child: Text(_estados[s['estado']] ?? '${s['estado']}', key: const Key('estado-envio'),
        style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800))),
      const SizedBox(height: 10),
      if (i >= 0) Row(children: [for (var k = 0; k < 4; k++) Expanded(child: Container(height: 5, margin: const EdgeInsets.symmetric(horizontal: 2),
        decoration: BoxDecoration(color: k <= i ? hoja : hundido, borderRadius: BorderRadius.circular(9))))]),
      const SizedBox(height: 14),
      if (rep != null) ...[
        Builder(builder: (_) {
          final o = (vivo!['sede'] as Map), d = (vivo['destino'] as Map);
          origen = _Punto((o['lat'] as num).toDouble(), (o['lng'] as num).toDouble());
          destino = _Punto((d['lat'] as num).toDouble(), (d['lng'] as num).toDouble());
          return croquis(repartidor: _Punto((rep['lat'] as num).toDouble(), (rep['lng'] as num).toDouble()), tocable: false, polilinea: _polilineaDe(vivo['polilinea']));
        }),
        Padding(padding: const EdgeInsets.only(top: 6), child: Text('${vivo!['etaMin'] != null ? 'Llega en ~${vivo['etaMin']} min · ' : ''}A unos ${((vivo['faltanM'] as num) / 1000).toStringAsFixed(1)} km de la entrega', style: const TextStyle(color: pardo))),
      ] else if (s['etaMin'] != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text('Llega en ~${s['etaMin']} min', style: const TextStyle(color: pardo, fontWeight: FontWeight.w700))),
      ListTile(contentPadding: EdgeInsets.zero, leading: const Icon(Icons.store_mall_directory_outlined), title: const Text('Recojo'), subtitle: Text('${s['direccionOrigen']}')),
      ListTile(contentPadding: EdgeInsets.zero, leading: const Icon(Icons.location_on_outlined), title: const Text('Entrega'), subtitle: Text('${s['direccionDestino']} · ${s['destinatario']}')),
      Text('${s['descripcion']}'),
      const Divider(height: 24),
      Row(children: [
        Expanded(child: Text('Total${s['provisional'] == true ? ' (tarifa provisional)' : ''}', style: const TextStyle(fontWeight: FontWeight.w800))),
        Text(soles(s['totalCentimos'] as int), style: const TextStyle(fontWeight: FontWeight.w800)),
      ]),
      Text('Pagas al repartidor cuando recoge (${s['medioPago']}).', style: const TextStyle(color: pardo)),
      if (error != null) Text(error!, style: const TextStyle(color: arcilla)),
      const SizedBox(height: 12),
      Wrap(spacing: 8, runSpacing: 8, children: [
        OutlinedButton.icon(
          onPressed: () async {
            final t = token;
            if (t == null) return;
            try {
              final r = await widget.compra.reportarSoporte('/api/v1/envios/seguimiento/${Uri.encodeComponent(t)}/soporte', {
                'motivo': 'demora_excesiva',
                'formaDevolucion': 'saldo_qatu',
              });
              if (mounted) setState(() => error = 'Caso ${r['referencia']} registrado (${r['estado']}).');
            } catch (e) {
              if (mounted) setState(() => error = '$e');
            }
          },
          icon: const Icon(Icons.support_agent_outlined, size: 18),
          label: const Text('¿Problema con tu envío?'),
        ),
      ]),
      const SizedBox(height: 16),
      OutlinedButton(onPressed: () { reloj?.cancel(); setState(() { seguimiento = null; token = null; origen = null; destino = null; cotizacion = null; intento = null; }); if (condiciones == null) cargar(); },
        child: const Text('Nuevo envío')),
    ]);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Envíos')),
    body: seguimiento != null ? vistaSeguimiento(seguimiento!)
      : condiciones == null ? Center(child: error != null ? Padding(padding: const EdgeInsets.all(24), child: Text(error!)) : const CircularProgressIndicator())
      : condiciones!['activa'] != true ? const Center(child: Padding(padding: EdgeInsets.all(24), child: Text('Envíos está pausado por ahora.')))
      : formulario(condiciones!),
  );
}
