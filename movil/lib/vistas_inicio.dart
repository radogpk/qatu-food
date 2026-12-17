part of 'main.dart';

// 026 · Portada del comprador: entrega, buscador, verticales, promociones, cocinas, carruseles y lista de locales.

const _iconosVertical = <String, IconData>{
  'restaurante': Icons.restaurant, 'mercado': Icons.local_grocery_store, 'bodega': Icons.storefront,
  'licoreria': Icons.liquor, 'farmacia': Icons.local_pharmacy, 'pasteleria': Icons.bakery_dining,
  'mascotas': Icons.pets, 'envios': Icons.local_shipping,
};
const _iconosCocina = <String, IconData>{
  'pollo': Icons.outdoor_grill, 'pizza': Icons.local_pizza, 'hamburguesa': Icons.lunch_dining, 'chifa': Icons.ramen_dining,
  'olla': Icons.soup_kitchen, 'pescado': Icons.set_meal, 'parrilla': Icons.kebab_dining, 'postre': Icons.cake,
  'saludable': Icons.eco, 'cafe': Icons.local_cafe,
};
const _ordenes = {'recomendados': 'Recomendados', 'cerca': 'Más cerca', 'rapido': 'Más rápido', 'calificados': 'Mejor calificados'};
const _filtros = {'abierto': 'Abierto ahora', 'promo': 'Con promoción', 'billetera': 'Yape o Plin', 'estrellas': '4+ estrellas', 'minimo': 'Pedido mínimo bajo'};

extension _Inicio on _TiendaState {
  Json? get portada => c.portada;

  (double, double) get origen => barrios[c.direccion?['barrio']] ?? barrios['Centro']!;

  double? distanciaKm(Json m) {
    final lat = (m['lat'] as num?)?.toDouble(), lng = (m['lng'] as num?)?.toDouble();
    if (lat == null || lng == null) return null;
    final (olat, olng) = origen;
    const r = 6371.0;
    final dLat = (lat - olat) * math.pi / 180, dLng = (lng - olng) * math.pi / 180;
    final a = math.pow(math.sin(dLat / 2), 2) + math.cos(olat * math.pi / 180) * math.cos(lat * math.pi / 180) * math.pow(math.sin(dLng / 2), 2);
    return 2 * r * math.asin(math.sqrt(a));
  }

  /// Minutos estimados: preparación del local más el trayecto en moto (unos 4 min por km en Huamanga).
  int minutos(Json m) {
    final prep = (m['prepMinutes'] as num?)?.toInt() ?? 25;
    if (!modoDelivery) return prep;
    return prep + ((distanciaKm(m) ?? 1.5) * 4).round() + 5;
  }

  String tiempo(Json m) { final t = minutos(m); return '$t–${t + 10} min'; }

  bool abierto(Json m) => (m['attention'] as Map?)?['abierta'] != false;

  String envio(Json m) {
    if (!modoDelivery) return 'Recojo en local';
    final fee = m['deliveryFeeCents'];
    if (fee == null) return 'Solo recojo';
    return fee == 0 ? 'Envío gratis' : 'Envío ${soles(fee as int)}';
  }

  String promoCorta(Map p) => p['kind'] == 'porcentaje' ? '${p['value']}% dscto.' : '${soles(p['value'] as int)} dscto.';

  double puntaje(Json m) {
    final rating = (m['rating'] as num?)?.toDouble() ?? 4.0;
    final pop = (m['popularity'] as num?)?.toDouble() ?? 0;
    return (abierto(m) ? 100 : 0) + rating * 10 + math.log(1 + pop) * 3 - (distanciaKm(m) ?? 1) * 2 + (m['promo'] != null ? 4 : 0);
  }

  List<Json> filtrados() {
    var lista = c.comercios.where((m) {
      if (vertical != null && m['vertical'] != vertical) return false;
      if (cocina != null && !((m['cuisines'] as List?) ?? const []).contains(cocina)) return false;
      if (filtros.contains('abierto') && !abierto(m)) return false;
      if (filtros.contains('promo') && m['promo'] == null) return false;
      if (filtros.contains('billetera') && !((m['paymentMethods'] as List?) ?? const []).any((x) => x == 'yape' || x == 'plin')) return false;
      if (filtros.contains('estrellas') && ((m['rating'] as num?) ?? 0) < 4) return false;
      if (filtros.contains('minimo') && ((m['minOrderCents'] as num?) ?? 0) > 1500) return false;
      return true;
    }).toList();
    int porNumero(num? a, num? b) => (a ?? 1e9).compareTo(b ?? 1e9);
    switch (orden) {
      case 'cerca': lista.sort((a, b) => porNumero(distanciaKm(a), distanciaKm(b)));
      case 'rapido': lista.sort((a, b) => minutos(a).compareTo(minutos(b)));
      case 'calificados': lista.sort((a, b) => ((b['rating'] as num?) ?? 0).compareTo((a['rating'] as num?) ?? 0));
      default: if (portada != null) lista.sort((a, b) => puntaje(b).compareTo(puntaje(a)));
    }
    return lista;
  }

  String get lugar => c.ciudadActual == null ? 'Huamanga, Ayacucho' : '${c.ciudadActual!['name']}, ${c.ciudadActual!['region']}';

  Widget cabecera() {
    final promos = portada == null ? <Json>[] : filas(portada!['promociones'] ?? []);
    final enviosGratis = portada == null ? <Json>[] : filas(portada!['enviosGratis'] ?? []);
    final totalBeneficios = promos.length + enviosGratis.length;
    return Padding(padding: const EdgeInsets.only(top: 8), child: Row(children: [
      Expanded(child: InkWell(borderRadius: BorderRadius.circular(12), onTap: hojaDirecciones, child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 6), child: Row(children: [
          const Icon(Icons.location_on, color: arcilla, size: 26), const SizedBox(width: 6),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(modoDelivery ? 'Entregar en' : 'Recoger cerca de', style: const TextStyle(color: pardo, fontSize: 13, fontWeight: FontWeight.w600)),
            Row(children: [
              Flexible(child: Text(c.direccion == null ? lugar : '${c.direccion!['barrio']}${(c.direccion!['referencia'] as String).isEmpty ? '' : ' · ${c.direccion!['referencia']}'}',
                maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16))),
              const Icon(Icons.expand_more, size: 20),
            ]),
          ])),
        ])))),
      if (totalBeneficios > 0) ...[
        IconButton.outlined(
          tooltip: 'Beneficios ($totalBeneficios)',
          onPressed: () => hojaBeneficios(promos, enviosGratis),
          style: IconButton.styleFrom(backgroundColor: papel, side: const BorderSide(color: borde, width: 1.5)),
          icon: Badge.count(count: totalBeneficios, backgroundColor: arcilla, child: const Icon(Icons.local_offer_outlined, color: arcilla, size: 20)),
        ),
        const SizedBox(width: 6),
      ],
      SegmentedButton<bool>(
        showSelectedIcon: false,
        style: SegmentedButton.styleFrom(visualDensity: VisualDensity.compact, selectedBackgroundColor: arcilla, selectedForegroundColor: marfil,
          textStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
        segments: const [ButtonSegment(value: true, label: Text('Delivery')), ButtonSegment(value: false, label: Text('Recojo'))],
        selected: {modoDelivery},
        onSelectionChanged: (v) => refrescar(() => modoDelivery = v.first)),
    ]));
  }

  Widget buscador() => Padding(padding: const EdgeInsets.only(top: 10), child: Material(color: papel, elevation: 1.5, shadowColor: tinta.withValues(alpha: .16), shape: const StadiumBorder(),
    child: InkWell(customBorder: const StadiumBorder(), onTap: () => refrescar(() => seccion = 1),
      child: Semantics(button: true, label: 'Buscar locales, platos y productos', child: const ExcludeSemantics(child: Padding(
        padding: EdgeInsets.symmetric(horizontal: 16, vertical: 13),
        child: Row(children: [Icon(Icons.search, color: arcilla), SizedBox(width: 10),
          Expanded(child: Text('Buscar locales, platos y productos', style: TextStyle(color: pardo, fontSize: 15)))])))))));

  Widget mosaicoVerticales() {
    final lista = filas(portada!['verticales']);
    return Padding(padding: const EdgeInsets.only(top: 16), child: GridView(shrinkWrap: true, physics: const NeverScrollableScrollPhysics(),
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: 4, mainAxisSpacing: 10, crossAxisSpacing: 6, mainAxisExtent: 100), children: [
        for (final v in lista) Builder(builder: (_) {
          final pronto = v['proximamente'] == true;
          final envios = v['slug'] == 'envios';
          return Semantics(button: true, label: '${v['nombre']}${pronto ? ', próximamente' : envios ? ', encargos punto a punto' : ', ${v['cantidad']} locales'}', child: ExcludeSemantics(child: InkWell(
            borderRadius: BorderRadius.circular(16),
            onTap: () => pronto ? avisoProximamente(v) : envios
              ? Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => PantallaEnvios(compra: c)))
              : refrescar(() { vertical = v['slug'] as String; cocina = null; }),
            child: Column(children: [
              Stack(clipBehavior: Clip.none, children: [
                Container(width: 60, height: 60, decoration: BoxDecoration(color: papel, shape: BoxShape.circle,
                  boxShadow: [BoxShadow(color: tinta.withValues(alpha: .08), blurRadius: 8, offset: const Offset(0, 2))]),
                  child: Icon(_iconosVertical[v['icono']] ?? Icons.store, color: envios ? tinta : arcilla, size: 28)),
                if (pronto) Positioned(right: -8, top: -6, child: Container(padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                  decoration: BoxDecoration(color: tinta, borderRadius: BorderRadius.circular(99)),
                  child: const Text('Pronto', style: TextStyle(color: marfil, fontSize: 10.5, fontWeight: FontWeight.w800)))),
              ]),
              const SizedBox(height: 6),
              Text(v['nombre'] as String, textAlign: TextAlign.center, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, height: 1.1)),
            ]))));
        }),
      ]));
  }

  Future<void> hojaBeneficios(List<Json> promos, List<Json> enviosGratis) async {
    var tab = 0;
    String? copiado;
    await showModalBottomSheet<void>(context: context, isScrollControlled: true, showDragHandle: true, builder: (ctx) => StatefulBuilder(builder: (ctx, actualizar) =>
      Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 20), child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Beneficios y cupones', style: Theme.of(ctx).textTheme.titleLarge),
        const SizedBox(height: 10),
        SegmentedButton<int>(
          showSelectedIcon: false,
          segments: [ButtonSegment(value: 0, label: Text('Cupones (${promos.length})')), ButtonSegment(value: 1, label: Text('Envíos gratis (${enviosGratis.length})'))],
          selected: {tab},
          onSelectionChanged: (v) => actualizar(() => tab = v.first),
        ),
        const SizedBox(height: 12),
        ConstrainedBox(constraints: const BoxConstraints(maxHeight: 360), child: ListView(shrinkWrap: true, children: tab == 0 ? [
          if (promos.isEmpty) const Padding(padding: EdgeInsets.symmetric(vertical: 16), child: Text('No hay cupones activos en este momento.', style: TextStyle(color: pardo))),
          for (final p in promos) Card(margin: const EdgeInsets.only(bottom: 10), child: Padding(padding: const EdgeInsets.all(14), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(p['comercio'] as String, style: const TextStyle(color: pardo, fontWeight: FontWeight.w600, fontSize: 12.5)),
            Text(p['titulo'] as String, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
            if ((p['detalle'] as String?)?.isNotEmpty == true) Padding(padding: const EdgeInsets.only(top: 2), child: Text(p['detalle'] as String)),
            const SizedBox(height: 8),
            Row(children: [
              chip('Código: ${p['codigo']}', fondo: arcillaTenue, color: arcillaOscura),
              const Spacer(),
              TextButton(onPressed: () {
                Clipboard.setData(ClipboardData(text: p['codigo'] as String));
                actualizar(() => copiado = p['codigo'] as String);
              }, child: Text(copiado == p['codigo'] ? 'Copiado' : 'Copiar')),
              FilledButton(onPressed: () {
                Navigator.pop(ctx);
                final m = c.comercios.where((x) => x['slug'] == p['slug']).firstOrNull;
                if (m != null) hacer(() => elegir(m));
              }, child: const Text('Ir al local')),
            ]),
          ]))),
        ] : [
          if (enviosGratis.isEmpty) const Padding(padding: EdgeInsets.symmetric(vertical: 16), child: Text('No hay campañas de envío gratis activas ahora.', style: TextStyle(color: pardo))),
          for (final g in enviosGratis) Container(margin: const EdgeInsets.only(bottom: 10), padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(color: hojaTenue, borderRadius: BorderRadius.circular(14), border: Border.all(color: hoja)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('$marcaNombre paga tu envío', style: const TextStyle(color: hoja, fontWeight: FontWeight.w700, fontSize: 12.5)),
              Text(g['topeCentimos'] is int ? 'Hasta ${soles(g['topeCentimos'] as int)} de descuento en envío' : 'Envío gratis',
                style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
              const SizedBox(height: 2),
              Text('${g['zona'] ?? 'Todas las zonas'}${((g['minimoCentimos'] as num?) ?? 0) > 0 ? ' · desde ${soles(g['minimoCentimos'] as int)}' : ''} · hasta el ${(g['hasta'] as String).split('-').reversed.join('/')}'),
            ])),
        ])),
      ]))));
  }

  void avisoProximamente(Json v) => showDialog<void>(context: context, builder: (ctx) => AlertDialog(
    icon: const Icon(Icons.local_shipping_outlined, color: arcilla, size: 36),
    title: Text(v['nombre'] as String), content: Text(v['detalle'] as String? ?? 'Pronto en Huamanga.'),
    actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Entendido'))]));

  /// 027 · Envío gratis que paga la plataforma (no el comercio ni el repartidor).
  Widget bannerEnvioGratis(Map<String, dynamic> g) {
    final tope = g['topeCentimos'];
    final minimo = (g['minimoCentimos'] ?? 0) as int;
    return Padding(padding: const EdgeInsets.only(top: 18), child: Container(key: const Key('banner-envio-gratis'),
      padding: const EdgeInsets.fromLTRB(16, 14, 14, 14), decoration: BoxDecoration(color: hoja, borderRadius: BorderRadius.circular(20)),
      child: Row(children: [
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('$marcaNombre paga tu envío', style: const TextStyle(color: marfil, fontWeight: FontWeight.w700, fontSize: 13)),
          Text(tope is int ? 'Hasta ${soles(tope)} de envío' : 'Envío gratis', style: const TextStyle(fontFamily: titular, fontWeight: FontWeight.w700, fontSize: 27, height: 1.05, color: marfil)),
          const SizedBox(height: 4),
          Text('${g['zona'] ?? 'Todas las zonas'}${minimo > 0 ? ' · desde ${soles(minimo)}' : ''} · hasta el ${(g['hasta'] as String).split('-').reversed.join('/')}',
            style: const TextStyle(color: marfil, fontSize: 13)),
        ])),
        const Icon(Icons.delivery_dining, color: marfil, size: 52),
      ])));
  }

  Widget promociones() {
    final lista = filas(portada!['promociones']);
    const tonos = [(arcilla, marfil), (hoja, marfil), (ocre, tinta), (tinta, marfil)];
    return Padding(padding: const EdgeInsets.only(top: 18), child: SizedBox(height: 164, child: PageView.builder(
      controller: PageController(viewportFraction: .9), padEnds: false, itemCount: lista.length,
      itemBuilder: (_, i) {
        final p = lista[i];
        final (fondo, color) = tonos[i % tonos.length];
        return Padding(padding: const EdgeInsets.only(right: 10), child: Material(color: fondo, borderRadius: BorderRadius.circular(20), clipBehavior: Clip.antiAlias,
          child: InkWell(onTap: ocupado ? null : () => hacer(() async {
              final m = c.comercios.where((x) => x['slug'] == p['slug']).firstOrNull;
              if (m != null) await elegir(m);
            }),
            child: Row(children: [
              Expanded(child: Padding(padding: const EdgeInsets.fromLTRB(16, 14, 8, 14), child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.center, children: [
                Text(p['comercio'] as String, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: color, fontWeight: FontWeight.w700, fontSize: 13)),
                Text(p['titulo'] as String, maxLines: 2, style: TextStyle(fontFamily: titular, fontWeight: FontWeight.w700, fontSize: 27, height: 1, color: color)),
                const SizedBox(height: 6),
                Container(padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4), decoration: BoxDecoration(color: color.withValues(alpha: .16), borderRadius: BorderRadius.circular(99)),
                  child: Text('Código ${p['codigo']}', style: TextStyle(color: color, fontWeight: FontWeight.w800, fontSize: 13))),
              ]))),
              Padding(padding: const EdgeInsets.only(right: 12), child: foto(p['imagen'], alto: 112, ancho: 112, radio: 56)),
            ]))));
      })));
  }

  Widget cocinas() {
    final lista = filas(portada!['cocinas']);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      titulo('¿Qué se te antoja?'),
      SizedBox(height: 100, child: ListView.separated(scrollDirection: Axis.horizontal, itemCount: lista.length, separatorBuilder: (_, __) => const SizedBox(width: 12),
        itemBuilder: (_, i) {
          final k = lista[i];
          final elegida = cocina == k['slug'];
          return Semantics(button: true, selected: elegida, label: k['nombre'] as String, child: ExcludeSemantics(child: InkWell(borderRadius: BorderRadius.circular(40),
            onTap: () => refrescar(() => cocina = elegida ? null : k['slug'] as String),
            child: SizedBox(width: 88, child: Column(children: [
              AnimatedContainer(duration: const Duration(milliseconds: 200), width: 62, height: 62,
                decoration: BoxDecoration(shape: BoxShape.circle, color: elegida ? arcilla : papel, border: Border.all(color: elegida ? arcilla : borde, width: 1.5)),
                child: Icon(_iconosCocina[k['icono']] ?? Icons.restaurant, color: elegida ? marfil : arcilla, size: 30)),
              const SizedBox(height: 6),
              Text(k['nombre'] as String, textAlign: TextAlign.center, maxLines: 2, style: TextStyle(fontSize: 12, height: 1.1, fontWeight: elegida ? FontWeight.w800 : FontWeight.w600)),
            ])))));
        })),
    ]);
  }

  Widget estrellas(Json m, {double tamano = 14}) {
    final rating = m['rating'] as num?;
    if (rating == null) {
      return Container(padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
        decoration: BoxDecoration(color: hojaTenue, borderRadius: BorderRadius.circular(99)),
        child: Text('Nuevo', style: TextStyle(color: hoja, fontWeight: FontWeight.w800, fontSize: tamano - 1)));
    }
    final n = (m['reviews'] as num?)?.toInt() ?? 0;
    final cuenta = n >= 1000 ? '${(n / 1000).toStringAsFixed(1).replaceAll('.', ',')} mil' : '$n';
    return Container(padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
      decoration: BoxDecoration(color: ocreTenue, borderRadius: BorderRadius.circular(99)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        Icon(Icons.star_rounded, color: ocre, size: tamano + 2),
        Text(' ${rating.toStringAsFixed(1).replaceAll('.', ',')}', style: TextStyle(color: const Color(0xFF7A4200), fontWeight: FontWeight.w800, fontSize: tamano - 1)),
        Text(' ($cuenta)', style: TextStyle(color: const Color(0xFF7A4200), fontSize: tamano - 2)),
      ]));
  }

  /// Tarjeta del local: foto grande, logo, nombre, valoración, tiempo, envío, distancia, promoción y estado.
  Widget tarjeta(Json m, {double? ancho}) {
    final km = distanciaKm(m);
    final cerrado = !abierto(m);
    final compacta = ancho != null;
    final tieneDatos = m['vertical'] != null;
    final etiqueta = [m['name'], if (tieneDatos) ...[if (m['rating'] != null) '${m['rating']} estrellas', tiempo(m), envio(m)], if (cerrado) 'cerrado'].join(', ');
    return SizedBox(width: ancho, child: Padding(padding: EdgeInsets.only(bottom: compacta ? 0 : 16), child: Card(child: Semantics(button: true, label: etiqueta, child: InkWell(
      onTap: ocupado ? null : () => hacer(() => elegir(m)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Stack(children: [
          SizedBox(height: compacta ? 120 : 160, width: double.infinity, child: foto(m['coverImage'], alto: compacta ? 120 : 160)),
          if (m['promo'] case final Map p) Positioned(left: 10, top: 10, child: chip(promoCorta(p), fondo: arcilla, color: marfil, icono: Icons.local_offer)),
          if (cerrado) Positioned.fill(child: Container(color: tinta.withValues(alpha: .55), alignment: Alignment.center, padding: const EdgeInsets.all(12),
            child: Text(((m['attention'] as Map?)?['mensaje'] as String?)?.isNotEmpty == true ? (m['attention'] as Map)['mensaje'] as String : 'Cerrado ahora',
              textAlign: TextAlign.center, style: const TextStyle(color: marfil, fontWeight: FontWeight.w800, fontSize: 15)))),
          if (!cerrado && !tieneDatos) Positioned(left: 12, top: 12, child: chip('Abierto', fondo: papel, color: hoja)),
        ]),
        Padding(padding: const EdgeInsets.fromLTRB(12, 10, 12, 12), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (m['logo'] != null) ...[
            Container(decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: borde, width: 2)),
              child: foto(m['logo'], alto: 44, ancho: 44, radio: 22)),
            const SizedBox(width: 10),
          ],
          Expanded(child: ExcludeSemantics(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(m['name'] as String, maxLines: 1, overflow: TextOverflow.ellipsis, style: Theme.of(context).textTheme.titleMedium?.copyWith(fontSize: 17)),
            const SizedBox(height: 3),
            if (tieneDatos && compacta) Row(children: [estrellas(m), Flexible(child: Text(' · ${tiempo(m)} · ${envio(m)}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: pardo, fontSize: 13)))])
            else if (tieneDatos) Wrap(spacing: 8, runSpacing: 2, crossAxisAlignment: WrapCrossAlignment.center, children: [
              estrellas(m),
              Text('· ${tiempo(m)}', style: const TextStyle(color: pardo, fontSize: 13)),
              Text('· ${envio(m)}', style: TextStyle(color: m['deliveryFeeCents'] == 0 && modoDelivery ? hoja : pardo, fontSize: 13, fontWeight: m['deliveryFeeCents'] == 0 ? FontWeight.w800 : FontWeight.w400)),
            ]) else Row(children: [const Icon(Icons.location_on_outlined, size: 16, color: pardo), const SizedBox(width: 4),
              Flexible(child: Text(m['address'] as String? ?? '', style: const TextStyle(color: pardo)))]),
            if (!compacta && tieneDatos) Padding(padding: const EdgeInsets.only(top: 3), child: Text(
              [if (m['tagline'] != null) m['tagline'], if (((m['minOrderCents'] as num?) ?? 0) > 0) 'Mín. ${soles(m['minOrderCents'] as int)}', if (km != null) '${km.toStringAsFixed(1).replaceAll('.', ',')} km'].join(' · '),
              maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: pardo, fontSize: 13))),
            if (!tieneDatos) if (m['paymentMethods'] case final List medios when medios.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8),
              child: Wrap(spacing: 6, runSpacing: 6, children: [for (final x in medios) chip(x == 'yape' ? 'Yape' : x == 'plin' ? 'Plin' : 'Efectivo')])),
          ]))),
        ])),
      ]))))));
  }

  Widget carrusel(String nombre, List<Json> lista) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
    titulo(nombre),
    SizedBox(height: 244, child: ListView.separated(scrollDirection: Axis.horizontal, itemCount: lista.length,
      separatorBuilder: (_, __) => const SizedBox(width: 12), itemBuilder: (_, i) => tarjeta(lista[i], ancho: 264))),
  ]);

  Widget filtrosYOrden() => SizedBox(height: 48, child: ListView(scrollDirection: Axis.horizontal, children: [
    PopupMenuButton<String>(tooltip: 'Ordenar locales', initialValue: orden, onSelected: (v) => refrescar(() => orden = v),
      itemBuilder: (_) => [for (final e in _ordenes.entries) PopupMenuItem(value: e.key, child: Text(e.value))],
      child: Container(margin: const EdgeInsets.only(right: 8), padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
        decoration: BoxDecoration(color: tinta, borderRadius: BorderRadius.circular(99)),
        child: Row(mainAxisSize: MainAxisSize.min, children: [const Icon(Icons.swap_vert, color: marfil, size: 18), const SizedBox(width: 4),
          Text(_ordenes[orden]!, style: const TextStyle(color: marfil, fontWeight: FontWeight.w700)), const Icon(Icons.arrow_drop_down, color: marfil)]))),
    for (final f in _filtros.entries) Padding(padding: const EdgeInsets.only(right: 8), child: FilterChip(
      label: Text(f.value), selected: filtros.contains(f.key), showCheckmark: false,
      onSelected: (s) => refrescar(() => s ? filtros.add(f.key) : filtros.remove(f.key)))),
  ]));

  Widget vacio(String texto, String accion, VoidCallback alPulsar, {IconData icono = Icons.search_off}) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 32), child: Column(children: [
      Container(width: 96, height: 96, decoration: const BoxDecoration(color: arcillaTenue, shape: BoxShape.circle),
        child: Stack(alignment: Alignment.center, children: [Icon(icono, size: 44, color: arcilla), const Positioned(right: 14, top: 14, child: Flor(color: ocre, tamano: 22))])),
      const SizedBox(height: 14),
      Text(texto, textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
      const SizedBox(height: 8),
      OutlinedButton(onPressed: alPulsar, child: Text(accion)),
    ]));

  List<Widget> vitrina() {
    final cargando = ocupado && c.comercios.isEmpty;
    final datos = portada != null;
    final lista = filtrados();
    final inicio = vertical == null && cocina == null;
    final carruseles = inicio && datos && filtros.isEmpty && c.comercios.length >= 6;
    final nombreVertical = vertical == null ? null : filas(portada?['verticales'] ?? []).where((v) => v['slug'] == vertical).firstOrNull;
    final repetir = <Json>[];
    for (final h in c.historial) {
      final m = c.comercios.where((x) => x['slug'] == h['slug']).firstOrNull;
      if (m != null && !repetir.contains(m)) repetir.add(m);
    }
    return [
      cabecera(),
      buscador(),
      // 023 · Selector de ciudad solo cuando hay dos o más activas.
      if (c.ciudades.length > 1) Padding(padding: const EdgeInsets.only(top: 12), child: Semantics(label: 'Ciudad', container: true,
        child: Wrap(spacing: 8, runSpacing: 8, children: [
          for (final ciudad in c.ciudades) ChoiceChip(
            label: Text(ciudad['name'] as String),
            selected: ciudad['slug'] == c.ciudadActual?['slug'],
            onSelected: ocupado ? null : (_) => hacer(() => c.elegirCiudad(ciudad['slug'] as String))),
        ]))),
      if (cargando) ...[
        const SizedBox(height: 16), const Esqueleto(alto: 150, radio: 20), const SizedBox(height: 16),
        for (var i = 0; i < 2; i++) ...[const Esqueleto(alto: 160, radio: 16), const SizedBox(height: 10), const Esqueleto(alto: 18, ancho: 200), const SizedBox(height: 18)],
      ],
      if (inicio && datos) mosaicoVerticales(),
      if (inicio && datos) for (final g in filas(portada!['enviosGratis'] ?? [])) bannerEnvioGratis(g),
      if (inicio && datos && filas(portada!['promociones']).isNotEmpty) promociones(),
      if (vertical == null && datos && filas(portada!['cocinas']).isNotEmpty) cocinas(),
      if (nombreVertical != null) Padding(padding: const EdgeInsets.only(top: 12), child: Row(children: [
        IconButton(tooltip: 'Volver al inicio', onPressed: () => refrescar(() { vertical = null; cocina = null; }), icon: const Icon(Icons.arrow_back)),
        Expanded(child: Semantics(header: true, child: Text(nombreVertical['nombre'] as String, style: Theme.of(context).textTheme.headlineLarge))),
      ])),
      if (nombreVertical?['aviso'] case final String texto) Padding(padding: const EdgeInsets.only(top: 8), child: Container(padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: ocreTenue, borderRadius: BorderRadius.circular(14)),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [const Icon(Icons.info_outline, color: tinta), const SizedBox(width: 8), Expanded(child: Text(texto))]))),
      if (carruseles && repetir.isNotEmpty) carrusel('Pide de nuevo', repetir.take(8).toList()),
      if (carruseles) carrusel('Cerca de ti', [...c.comercios.where(abierto)]..sort((a, b) => (distanciaKm(a) ?? 99).compareTo(distanciaKm(b) ?? 99))),
      if (carruseles) carrusel('Los más pedidos en ${c.ciudadActual?['name'] ?? 'Huamanga'}',
        ([...c.comercios]..sort((a, b) => ((b['popularity'] as num?) ?? 0).compareTo((a['popularity'] as num?) ?? 0))).take(8).toList()),
      if (carruseles && c.comercios.any((m) => m['deliveryFeeCents'] == 0)) carrusel('Envío gratis', c.comercios.where((m) => m['deliveryFeeCents'] == 0).toList()),
      if (carruseles) carrusel('Nuevos en $marcaNombre', ([...c.comercios]..sort((a, b) => '${b['createdAt']}'.compareTo('${a['createdAt']}'))).take(8).toList()),
      if (!cargando) titulo(nombreVertical != null ? 'Locales' : cocina != null ? (filas(portada?['cocinas'] ?? []).where((k) => k['slug'] == cocina).firstOrNull?['nombre'] as String? ?? 'Locales')
          : datos ? 'Todos los locales' : 'Restaurantes',
        accion: cocina != null ? TextButton(onPressed: () => refrescar(() => cocina = null), child: const Text('Quitar')) : null),
      if (datos && !cargando) filtrosYOrden(),
      if (datos && !cargando) const SizedBox(height: 10),
      if (!ocupado && c.comercios.isEmpty) vacio('Aún no hay comercios disponibles.', 'Volver a cargar comercios', () => hacer(c.iniciar), icono: Icons.storefront)
      else if (!cargando && lista.isEmpty) vacio('No hay locales con esos filtros.', 'Quitar filtros', () => refrescar(() { filtros.clear(); cocina = null; })),
      for (final comercio in lista) tarjeta(comercio),
      if (c.carrito != null) TextButton(onPressed:ocupado?null:()=>refrescar(()=>verComercios=false),child:const Text('Volver a mi carrito')),
    ];
  }

  Future<void> hojaDirecciones() async {
    final referencia = TextEditingController();
    String barrio = 'Centro';
    await showModalBottomSheet<void>(context: context, isScrollControlled: true, showDragHandle: true, builder: (ctx) => StatefulBuilder(builder: (ctx, actualizar) =>
      Padding(padding: EdgeInsets.fromLTRB(16, 0, 16, 16 + MediaQuery.of(ctx).viewInsets.bottom), child: ListView(shrinkWrap: true, children: [
        Text('¿Dónde recibes tu pedido?', style: Theme.of(ctx).textTheme.headlineSmall),
        const SizedBox(height: 8),
        for (var i = 0; i < c.direcciones.length; i++) ListTile(
          leading: Icon(i == c.direccionActual ? Icons.radio_button_checked : Icons.radio_button_off, color: arcilla),
          title: Text(c.direcciones[i]['barrio'] as String), subtitle: (c.direcciones[i]['referencia'] as String).isEmpty ? null : Text(c.direcciones[i]['referencia'] as String),
          trailing: IconButton(tooltip: 'Quitar dirección', icon: const Icon(Icons.delete_outline), onPressed: () async { await c.quitarDireccion(i); actualizar(() {}); refrescar(() {}); }),
          onTap: () async { await c.elegirDireccion(i); refrescar(() {}); if (ctx.mounted) Navigator.pop(ctx); }),
        const Divider(),
        const Text('Agregar dirección', style: TextStyle(fontWeight: FontWeight.w800)),
        const SizedBox(height: 8),
        DropdownButtonFormField<String>(initialValue: barrio, decoration: const InputDecoration(labelText: 'Barrio'),
          items: [for (final b in barrios.keys) DropdownMenuItem(value: b, child: Text(b))], onChanged: (v) => actualizar(() => barrio = v ?? 'Centro')),
        const SizedBox(height: 10),
        TextField(controller: referencia, decoration: const InputDecoration(labelText: 'Calle y referencia (opcional)'), maxLength: 60),
        FilledButton(onPressed: () async { await c.guardarDireccion(barrio, referencia.text); refrescar(() {}); if (ctx.mounted) Navigator.pop(ctx); },
          child: const Text('Guardar y usar')),
        const SizedBox(height: 4),
        const Text('Usamos el barrio para estimar distancias y tiempos. La dirección exacta se indica al pedir delivery.', style: TextStyle(color: pardo, fontSize: 13)),
      ]))));
    referencia.dispose();
  }
}
