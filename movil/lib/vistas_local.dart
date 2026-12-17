part of 'main.dart';

// 026 · Ficha del local: portada, datos de servicio, pasillos fijos, buscador interno, destacados y carrito.

const _verticalesTienda = {'mercado', 'bodegas', 'licoreria', 'farmacia', 'mascotas'};

class _CabeceraFija extends SliverPersistentHeaderDelegate {
  _CabeceraFija(this.hijo);
  final Widget hijo;
  @override
  double get minExtent => 60;
  @override
  double get maxExtent => 60;
  @override
  Widget build(BuildContext context, double shrinkOffset, bool overlapsContent) => Material(
    color: marfil, elevation: overlapsContent || shrinkOffset > 0 ? 2 : 0, child: hijo);
  @override
  bool shouldRebuild(_CabeceraFija old) => true;
}

extension _Local on _TiendaState {
  bool get esTienda => _verticalesTienda.contains(datosComercio(c.tienda!)['vertical']);

  String pasillo(Json p) => (p['aisle'] as String?)?.trim().isNotEmpty == true ? p['aisle'] as String : 'La carta';

  bool coincide(Json p) {
    if (textoLocal.length < 2) return true;
    String sin(String s) => s.toLowerCase().replaceAll(RegExp('[áà]'), 'a').replaceAll(RegExp('[éè]'), 'e').replaceAll(RegExp('[íì]'), 'i')
      .replaceAll(RegExp('[óò]'), 'o').replaceAll(RegExp('[úùü]'), 'u').replaceAll('ñ', 'n');
    return sin('${p['name']} ${p['description'] ?? ''}').contains(sin(textoLocal));
  }

  Widget paso(Json p, {bool compacto = false}) {
    final grupos = (p['optionGroups'] as List?)?.cast<Json>() ?? const [];
    final conOpciones = grupos.isNotEmpty;
    final cantidad = conOpciones
      ? c.lineasOpciones.where((l) => l['productId'] == p['id']).fold<int>(0, (s, l) => s + ((l['quantity'] as num?)?.toInt() ?? 0))
      : (c.cantidades[p['id']] ?? 0);
    final agotado = p['available'] != true || grupos.any((g) {
      final min = (g['min'] as num?)?.toInt() ?? 0;
      final disp = ((g['opciones'] as List?) ?? const []).where((o) => (o as Map)['disponible'] == true).length;
      return min > 0 && disp < min;
    });
    final quitar = IconButton(tooltip: 'Quitar una unidad de ${p['name']}', icon: const Icon(Icons.remove), visualDensity: compacto ? VisualDensity.compact : null,
      onPressed: ocupado || cantidad == 0 || c.pendiente != null ? null : () => hacer(() async {
        if (!conOpciones) { await c.cantidad(p['id'] as String, cantidad - 1); return; }
        final ultima = c.lineasOpciones.where((l) => l['productId'] == p['id']).lastOrNull;
        if (ultima != null) {
          await c.seleccionarVariante(p['id'] as String, ((ultima['quantity'] as num?)?.toInt() ?? 1) - 1,
            options: ((ultima['options'] as List?) ?? const []).cast<Json>(), nombre: ultima['name'] as String?);
        }
      }));
    final agregar = IconButton(tooltip: conOpciones ? 'Elegir opciones para ${p['name']}' : 'Agregar una unidad de ${p['name']}', icon: const Icon(Icons.add), color: cantidad == 0 ? marfil : arcilla,
      style: cantidad == 0 ? IconButton.styleFrom(backgroundColor: agotado ? control : arcilla) : null, visualDensity: compacto ? VisualDensity.compact : null,
      onPressed: ocupado || agotado || c.pendiente != null ? null : () => conOpciones ? hojaVariantes(p) : hacer(() => c.cantidad(p['id'] as String, cantidad + 1)));
    return AnimatedSize(duration: const Duration(milliseconds: 180), curve: Curves.easeOut, child: Container(
      decoration: BoxDecoration(color: cantidad == 0 ? Colors.transparent : hundido, borderRadius: BorderRadius.circular(99)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        if (cantidad > 0) quitar,
        if (cantidad > 0) Text('$cantidad', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
        agregar,
      ])));
  }

  Future<void> hojaVariantes(Json p) async {
    final grupos = (p['optionGroups'] as List).cast<Json>();
    final seleccion = <String, List<String>>{for (final g in grupos) g['id'] as String: []};
    String? errorLocal;
    await showModalBottomSheet<void>(context: context, isScrollControlled: true, showDragHandle: true, builder: (ctx) => StatefulBuilder(builder: (ctx, actualizar) {
      var recargo = 0;
      final resumen = <String>[];
      for (final g in grupos) {
        final elegidas = seleccion[g['id']] ?? const [];
        for (final o in (g['opciones'] as List).cast<Json>()) {
          if (elegidas.contains(o['id'])) {
            recargo += (o['recargoCentimos'] as num?)?.toInt() ?? 0;
            resumen.add(o['nombre'] as String);
          }
        }
      }
      final precioFinal = (p['priceCents'] as int) + recargo;
      return Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 20), child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(p['name'] as String, style: Theme.of(ctx).textTheme.titleLarge),
        Text(soles(precioFinal), style: const TextStyle(color: arcillaOscura, fontWeight: FontWeight.w800, fontSize: 16)),
        const SizedBox(height: 10),
        ConstrainedBox(constraints: const BoxConstraints(maxHeight: 380), child: ListView(shrinkWrap: true, children: [
          for (final g in grupos) ...[
            const SizedBox(height: 8),
            Row(children: [
              Expanded(child: Text(g['nombre'] as String, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15))),
              Text(((g['min'] as num?)?.toInt() ?? 0) > 0 ? 'Obligatorio · máx ${g['max']}' : 'Opcional · máx ${g['max']}',
                style: const TextStyle(color: pardo, fontSize: 12.5, fontWeight: FontWeight.w600)),
            ]),
            for (final o in (g['opciones'] as List).cast<Json>()) Builder(builder: (_) {
              final gid = g['id'] as String;
              final oid = o['id'] as String;
              final max = (g['max'] as num?)?.toInt() ?? 1;
              final elegida = seleccion[gid]!.contains(oid);
              final disp = o['disponible'] == true;
              final extra = (o['recargoCentimos'] as num?)?.toInt() ?? 0;
              return CheckboxListTile(
                dense: true, contentPadding: EdgeInsets.zero, activeColor: arcilla,
                value: elegida,
                title: Text(o['nombre'] as String, style: TextStyle(color: disp ? tinta : pardo, decoration: disp ? null : TextDecoration.lineThrough)),
                subtitle: extra > 0 ? Text('+ ${soles(extra)}') : (!disp ? const Text('Agotado') : null),
                onChanged: !disp ? null : (v) => actualizar(() {
                  errorLocal = null;
                  final lista = seleccion[gid]!;
                  if (max == 1) {
                    if (elegida && ((g['min'] as num?)?.toInt() ?? 0) == 0) { lista.clear(); }
                    else { lista..clear()..add(oid); }
                  } else if (v == true) {
                    if (lista.length < max) lista.add(oid);
                  } else {
                    lista.remove(oid);
                  }
                }),
              );
            }),
          ],
        ])),
        if (errorLocal != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(errorLocal!, style: const TextStyle(color: arcillaOscura, fontWeight: FontWeight.w700))),
        const SizedBox(height: 10),
        SizedBox(width: double.infinity, child: FilledButton(
          onPressed: () {
            for (final g in grupos) {
              final min = (g['min'] as num?)?.toInt() ?? 0;
              final max = (g['max'] as num?)?.toInt() ?? 1;
              final n = seleccion[g['id']]!.length;
              if (n < min || n > max) {
                actualizar(() => errorLocal = 'Elige entre $min y $max opciones en «${g['nombre']}».');
                return;
              }
            }
            final options = [for (final g in grupos) if (seleccion[g['id']]!.isNotEmpty) {'grupoId': g['id'], 'opcionIds': List<String>.from(seleccion[g['id']]!)}];
            final etiqueta = resumen.isEmpty ? p['name'] as String : '${p['name']} (${resumen.join(', ')})';
            Navigator.pop(ctx);
            hacer(() => c.seleccionarVariante(p['id'] as String, 1, options: options, nombre: etiqueta));
          },
          child: Text('Agregar por ${soles(precioFinal)}'),
        )),
      ]));
    }));
  }

  /// Fila de restaurante: nombre, descripción y precio a la izquierda, foto a la derecha.
  Widget producto(Json p) {
    final agotado = p['available'] != true;
    final vendidos = (p['sold'] as num?)?.toInt() ?? 0;
    return Padding(padding: const EdgeInsets.only(bottom: 12), child: Card(child: Padding(padding: const EdgeInsets.all(12), child: Row(
      crossAxisAlignment: CrossAxisAlignment.start, children: [
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(p['name'] as String, style: Theme.of(context).textTheme.titleMedium),
          if (p['description'] case final String d when d.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 2),
            child: Text(d, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(color: pardo, fontSize: 13.5))),
          const SizedBox(height: 4),
          Row(children: [
            Text(soles(p['priceCents'] as int), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
            if (p['featured'] == true) ...[const SizedBox(width: 8), chip('Recomendado', fondo: ocreTenue, icono: Icons.star_rounded)]
            else if (vendidos >= 5) ...[const SizedBox(width: 8), chip('Popular', fondo: arcillaTenue, color: arcillaOscura)],
          ]),
          if (agotado) Padding(padding: const EdgeInsets.only(top: 6), child: chip('Agotado', fondo: arcillaTenue, color: arcillaOscura)),
          const SizedBox(height: 6),
          paso(p),
        ])),
        const SizedBox(width: 12),
        foto(p['image'], alto: 104, ancho: 104, radio: 16),
      ]))));
  }

  /// Mosaico de tienda: foto, precio por unidad, presentación y existencias de referencia.
  Widget articulo(Json p) {
    final agotado = p['available'] != true;
    final stock = (p['stock'] as num?)?.toInt();
    return Card(child: Padding(padding: const EdgeInsets.all(10), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Stack(children: [
        AspectRatio(aspectRatio: 1.25, child: foto(p['image'], radio: 12)),
        Positioned(right: 0, bottom: 0, child: Container(decoration: BoxDecoration(color: papel, borderRadius: BorderRadius.circular(99),
          boxShadow: const [BoxShadow(color: Color(0x22000000), blurRadius: 6)]), child: paso(p, compacto: true))),
      ]),
      const SizedBox(height: 6),
      Text(soles(p['priceCents'] as int), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
      Text(p['name'] as String, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600, height: 1.15)),
      if (p['unit'] case final String u when u.isNotEmpty) Text(u, style: const TextStyle(color: pardo, fontSize: 12.5)),
      const Spacer(),
      if (agotado) chip('Agotado', fondo: arcillaTenue, color: arcillaOscura)
      else if (stock != null && stock <= 5) Text('Quedan $stock', style: const TextStyle(color: arcillaOscura, fontSize: 12.5, fontWeight: FontWeight.w700)),
    ])));
  }

  Widget miniatura(Json p) => SizedBox(width: 150, child: Card(child: Padding(padding: const EdgeInsets.all(8), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
    Stack(children: [
      foto(p['image'], alto: 104, ancho: 134, radio: 12),
      Positioned(right: 0, bottom: 0, child: Container(decoration: BoxDecoration(color: papel, borderRadius: BorderRadius.circular(99)), child: paso(p, compacto: true))),
    ]),
    const SizedBox(height: 6),
    Text(p['name'] as String, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, height: 1.15)),
    const Spacer(),
    Text(soles(p['priceCents'] as int), style: const TextStyle(fontWeight: FontWeight.w800)),
  ]))));

  Widget fila(String etiqueta, String valor, {bool fuerte = false}) => Padding(padding: const EdgeInsets.symmetric(vertical: 3),
    child: Row(children: [Expanded(child: Text(etiqueta, style: TextStyle(color: fuerte ? tinta : pardo, fontWeight: fuerte ? FontWeight.w800 : FontWeight.w400, fontSize: fuerte ? 19 : 16))),
      Text(valor, style: TextStyle(fontWeight: fuerte ? FontWeight.w800 : FontWeight.w600, fontSize: fuerte ? 19 : 16))]));

  void irAPasillo(String nombre) {
    final contexto = secciones[nombre]?.currentContext;
    if (contexto != null) Scrollable.ensureVisible(contexto, duration: const Duration(milliseconds: 400), curve: Curves.easeOutCubic, alignmentPolicy: ScrollPositionAlignmentPolicy.explicit, alignment: .02);
  }

  Widget encabezadoLocal(Json m) {
    final cerrado = !abierto(m);
    final horario = (m['attention'] as Map?)?['horarioHoy'] as Map?;
    final km = distanciaKm(m);
    final datos = m['vertical'] != null;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (m['coverImage'] != null) Stack(clipBehavior: Clip.none, children: [
        SizedBox(height: 150, width: double.infinity, child: foto(m['coverImage'], alto: 150)),
        Positioned(left: 8, top: 8, child: IconButton.filled(tooltip: 'Volver a los locales', style: IconButton.styleFrom(backgroundColor: papel, foregroundColor: tinta),
          onPressed: () => refrescar(() => verComercios = true), icon: const Icon(Icons.arrow_back))),
        if (m['logo'] != null) Positioned(left: 16, bottom: -30, child: Container(
          decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: papel, width: 3), boxShadow: const [BoxShadow(color: Color(0x33000000), blurRadius: 8)]),
          child: foto(m['logo'], alto: 64, ancho: 64, radio: 32))),
      ]) else Padding(padding: const EdgeInsets.only(left: 8, top: 4), child: IconButton(tooltip: 'Volver a los locales',
          onPressed: () => refrescar(() => verComercios = true), icon: const Icon(Icons.arrow_back))),
      Padding(padding: EdgeInsets.fromLTRB(16, m['logo'] != null && m['coverImage'] != null ? 36 : 4, 16, 0), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Semantics(header: true, child: Text(m['name'] as String, style: Theme.of(context).textTheme.headlineLarge)),
        if (m['tagline'] case final String t) Text(t, style: const TextStyle(color: pardo)),
        if (datos) Padding(padding: const EdgeInsets.only(top: 8), child: Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
          estrellas(m, tamano: 15),
          chip(tiempo(m), icono: Icons.schedule),
          chip(envio(m), icono: modoDelivery ? Icons.delivery_dining : Icons.storefront),
          if (((m['minOrderCents'] as num?) ?? 0) > 0) chip('Mínimo ${soles(m['minOrderCents'] as int)}', icono: Icons.shopping_basket_outlined),
          if (km != null) chip('${km.toStringAsFixed(1).replaceAll('.', ',')} km', icono: Icons.near_me_outlined),
        ])),
        if (datos) Padding(padding: const EdgeInsets.only(top: 8), child: Row(children: [
          Icon(Icons.circle, size: 10, color: cerrado ? arcilla : hoja), const SizedBox(width: 6),
          Expanded(child: Text(cerrado ? ((m['attention'] as Map?)?['mensaje'] as String? ?? 'Cerrado ahora')
            : horario != null && horario['apertura'] != null ? 'Abierto hoy de ${horario['apertura']} a ${horario['cierre']}' : 'Abierto ahora',
            style: TextStyle(fontWeight: FontWeight.w700, color: cerrado ? arcillaOscura : hoja))),
        ])),
        if (m['promo'] case final Map p) Padding(padding: const EdgeInsets.only(top: 10), child: Container(padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(color: arcillaTenue, borderRadius: BorderRadius.circular(14)),
          child: Row(children: [const Icon(Icons.local_offer, color: arcilla), const SizedBox(width: 8),
            Expanded(child: Text('${promoCorta(p)} con el código ${p['code']}${((p['minCents'] as num?) ?? 0) > 0 ? ' desde ${soles(p['minCents'] as int)}' : ''}',
              style: const TextStyle(fontWeight: FontWeight.w700)))]))),
        ListTile(contentPadding: EdgeInsets.zero, leading: const Icon(Icons.location_on_outlined, color: arcilla),
          title: const Text('Punto de recojo', style: TextStyle(fontWeight: FontWeight.w700)), subtitle: Text(c.tienda!['address'] as String)),
      ])),
    ]);
  }

  List<Widget> carta() {
    final m = datosComercio(c.tienda!);
    final aviso = filas(portada?['verticales'] ?? []).where((v) => v['slug'] == m['vertical']).firstOrNull?['aviso'] as String?;
    final visibles = c.productos.where(coincide).toList();
    final pasillos = <String, List<Json>>{};
    for (final p in visibles) { pasillos.putIfAbsent(pasillo(p), () => []).add(p); }
    for (final n in pasillos.keys) { secciones.putIfAbsent(n, GlobalKey.new); }
    final muchos = c.productos.length >= 6 && textoLocal.length < 2;
    final destacados = muchos ? c.productos.where((p) => p['featured'] == true && p['available'] == true).take(8).toList() : <Json>[];
    final masPedidos = muchos ? ([...c.productos.where((p) => ((p['sold'] as num?) ?? 0) > 0 && p['available'] == true)]
      ..sort((a, b) => ((b['sold'] as num?) ?? 0).compareTo((a['sold'] as num?) ?? 0))).take(8).toList() : <Json>[];
    Widget relleno(Widget w) => Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: w);
    SliverToBoxAdapter caja(Widget w) => SliverToBoxAdapter(child: relleno(w));
    Widget carruselProductos(String nombre, List<Json> lista) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      titulo(nombre, arriba: 12),
      SizedBox(height: 206, child: ListView.separated(scrollDirection: Axis.horizontal, itemCount: lista.length,
        separatorBuilder: (_, __) => const SizedBox(width: 8), itemBuilder: (_, i) => miniatura(lista[i]))),
    ]);
    return [
      SliverToBoxAdapter(child: encabezadoLocal(m)),
      if (aviso != null) caja(Container(margin: const EdgeInsets.only(top: 4), padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: ocreTenue, borderRadius: BorderRadius.circular(14)),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [const Icon(Icons.info_outline, color: tinta), const SizedBox(width: 8), Expanded(child: Text(aviso))]))),
      if (c.pendiente == null) caja(Align(alignment: Alignment.centerLeft, child: TextButton.icon(onPressed: ocupado ? null : () => hacer(c.actualizarCarta),
        icon: const Icon(Icons.refresh, size: 18), label: const Text('Actualizar carta')))),
      for (final id in c.retirados) caja(Card(color: arcillaTenue, child: ListTile(title: Text(c.nombresSeleccionados[id] ?? id),
        subtitle: Text('Retirado de la carta · ${c.cantidades[id]} en tu carrito'),
        trailing: IconButton(tooltip: 'Quitar del carrito: ${c.nombresSeleccionados[id] ?? id}',
          icon: const Icon(Icons.remove_shopping_cart_outlined),
          onPressed: ocupado ? null : () => hacer(() => c.cantidad(id, 0)))))),
      if (c.productos.length >= 6) caja(Padding(padding: const EdgeInsets.only(top: 4), child: TextField(controller: enLocal,
        onChanged: (v) => refrescar(() => textoLocal = v.trim()),
        decoration: InputDecoration(hintText: esTienda ? 'Buscar en ${m['name']}' : 'Buscar en la carta', prefixIcon: const Icon(Icons.search),
          suffixIcon: textoLocal.isEmpty ? null : IconButton(tooltip: 'Borrar búsqueda', icon: const Icon(Icons.close), onPressed: () { enLocal.clear(); refrescar(() => textoLocal = ''); }))))),
      if (pasillos.length > 1) SliverPersistentHeader(pinned: true, delegate: _CabeceraFija(ListView(scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8), children: [
          for (final n in pasillos.keys) Padding(padding: const EdgeInsets.only(right: 8), child: ActionChip(label: Text(n), onPressed: () => irAPasillo(n))),
        ]))),
      if (destacados.length >= 2) caja(carruselProductos('Destacados', destacados)),
      if (masPedidos.length >= 2) caja(carruselProductos('Más pedidos', masPedidos)),
      if (visibles.isEmpty && textoLocal.isNotEmpty) caja(vacio('No encontramos «$textoLocal» aquí.', 'Ver todo', () { enLocal.clear(); refrescar(() => textoLocal = ''); })),
      for (final e in pasillos.entries) ...[
        SliverToBoxAdapter(child: KeyedSubtree(key: secciones[e.key], child: relleno(titulo(e.key, arriba: 12)))),
        if (esTienda) SliverPadding(padding: const EdgeInsets.symmetric(horizontal: 16), sliver: SliverGrid.count(crossAxisCount: 2, mainAxisSpacing: 6, crossAxisSpacing: 6,
            childAspectRatio: .62, children: [for (final p in e.value) articulo(p)]))
        else caja(Column(children: [for (final p in e.value) producto(p)])),
      ],
      if (c.pendiente == null && c.cantidades.isNotEmpty && c.retirados.isEmpty && c.revision == null)
        caja(Card(child: Padding(padding: const EdgeInsets.all(16),
          child: Modalidad(key: ValueKey(c.carrito?['cartToken']), compra: c, ocupado: ocupado, ejecutar: hacer)))),
      if (c.revision != null) caja(Card(child: Padding(padding: const EdgeInsets.all(16), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(c.revision!['modo'] == 'delivery' ? 'Pedido con delivery' : 'Pedido para recojo', style: Theme.of(context).textTheme.headlineSmall),
        const SizedBox(height: 8),
        for (final l in filas(c.revision!['items'])) Padding(padding: const EdgeInsets.symmetric(vertical: 2),
          child: Text("${l['quantity']} × ${l['name']} · ${soles(l['unitCents'] as int)} c/u")),
        const Divider(height: 20),
        Container(padding: const EdgeInsets.all(12), decoration: BoxDecoration(color: marfil, borderRadius: BorderRadius.circular(14)), child: Row(children: [
          const Icon(Icons.location_on_outlined, color: arcilla), const SizedBox(width: 8),
          Expanded(child: c.revision!['entrega'] is Map
            ? Text("Entrega en ${(c.revision!['entrega'] as Map)['direccion']} · ${(c.revision!['entrega'] as Map)['zona']}\n${(c.revision!['entrega'] as Map)['fecha']} · ${(c.revision!['entrega'] as Map)['franja']}")
            : Text('Punto de recojo: ${c.revision!['address']}')),
        ])),
        const SizedBox(height: 8),
        fila('Productos', soles((c.revision!['productosCentimos'] ?? c.revision!['totalCents']) as int)),
        if (c.revision!['descuentoCentimos'] case final int d when d > 0) fila('Descuento', '− ${soles(d)}'),
        fila('Envío', c.revision!['envioPromocion'] is Map && c.revision!['envioCentimos'] == 0 ? 'Gratis' : soles((c.revision!['envioCentimos'] ?? 0) as int)),
        // 027 · Envío gratis: lo paga la plataforma, no el comercio ni el repartidor.
        if (c.revision!['envioPromocion'] case final Map promo)
          Padding(padding: const EdgeInsets.only(bottom: 4), child: Text('$marcaNombre paga ${soles(promo['centimos'] as int)} de tu envío · ${promo['nombre']}',
            key: const Key('promocion-envio'), style: const TextStyle(color: hoja, fontWeight: FontWeight.w700))),
        const Divider(color: tinta, thickness: 2, height: 16),
        fila('Total', soles(c.revision!['totalCents'] as int), fuerte: true),
        Text(c.revision!['modo'] == 'delivery' ? 'Pago contra entrega' : 'Pago al recojo', style: const TextStyle(color: pardo)),
        if (c.revision!['medioPago'] case final String medio)
          Text('Medio: ${medio == 'yape' ? 'Yape' : medio == 'plin' ? 'Plin' : 'Efectivo'}'
            '${c.revision!['vueltoCentimos'] is int ? ' · Vuelto ${soles(c.revision!['vueltoCentimos'] as int)}' : ''}', style: const TextStyle(color: pardo)),
        if (c.pendiente == null) ...[
          const SizedBox(height: 14),
          TextField(controller: nombre, decoration: const InputDecoration(labelText: 'Nombre'), textInputAction: TextInputAction.next),
          const SizedBox(height: 12),
          TextField(controller: contacto, decoration: const InputDecoration(labelText: 'Contacto')),
          CheckboxListTile(
            key: const Key('acepta-terminos'),
            contentPadding: EdgeInsets.zero,
            controlAffinity: ListTileControlAffinity.leading,
            value: aceptaTerminos,
            onChanged: ocupado ? null : (v) => refrescar(() => aceptaTerminos = v ?? false),
            title: const Text('Acepto los Términos y Política de privacidad vigentes'),
          ),
          const SizedBox(height: 12),
          boton('Confirmar pedido', () async {
            try {
              await c.confirmar(nombre.text, contacto.text, aceptaTerminos: aceptaTerminos);
              seccion = 2;
            } on ErrorCompra catch (e) {
              if (e.codigo == 'ACEPTAR_TERMINOS') {
                aceptaTerminos = false;
              }
              rethrow;
            }
          }),
          TextButton(onPressed: ocupado ? null : () => hacer(c.volverAEditar), child: const Text('Cambiar modalidad o dirección')),
        ],
      ])))),
      if (c.pendiente == null) caja(TextButton(onPressed: ocupado ? null : () => refrescar(() => verComercios = true), child: const Text('Ver otros comercios'))),
      const SliverToBoxAdapter(child: SizedBox(height: 24)),
    ];
  }
}
