part of 'main.dart';

// 026 · Buscar, Pedidos y Cuenta.

extension _Cuenta on _TiendaState {
  // ---------- Buscar ----------
  void alEscribir(String texto) {
    demora?.cancel();
    final q = texto.trim();
    if (q.length < 2) { refrescar(() { resultados = null; buscando = false; }); return; }
    refrescar(() => buscando = true);
    demora = Timer(const Duration(milliseconds: 350), () => lanzarBusqueda(q, recordar: false));
  }

  Future<void> lanzarBusqueda(String q, {bool recordar = true}) async {
    if (q.trim().length < 2) return;
    if (consulta.text != q) consulta.text = q;
    refrescar(() => buscando = true);
    try {
      final r = await c.buscar(q);
      if (consulta.text.trim() != q.trim()) return;
      if (recordar) await c.recordarBusqueda(q);
      refrescar(() { resultados = r; buscando = false; aviso = null; });
    } on ErrorCompra catch (e) {
      refrescar(() { buscando = false; aviso = e.mensaje; });
    } catch (_) {
      refrescar(() { buscando = false; aviso = 'No se pudo buscar ahora. Revisa tu conexión.'; });
    }
  }

  Future<void> abrirResultado(String slug, String? sede) async {
    final m = c.comercios.where((x) => x['slug'] == slug && (sede == null || x['branchId'] == sede)).firstOrNull;
    if (m == null) return;
    if (consulta.text.trim().length >= 2) await c.recordarBusqueda(consulta.text.trim());
    await elegir(m);
  }

  Widget filaResultado(Json r, {bool destacadoMenorPrecio = false}) => ListTile(contentPadding: EdgeInsets.zero,
    leading: foto(r['image'], alto: 56, ancho: 56, radio: 12),
    title: Text(r['name'] as String, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700)),
    subtitle: Text('${r['comercio']}${(r['unit'] as String?)?.isNotEmpty == true ? ' · ${r['unit']}' : ''}', maxLines: 1, overflow: TextOverflow.ellipsis),
    trailing: Text(soles(r['priceCents'] as int), style: TextStyle(fontWeight: FontWeight.w800, color: destacadoMenorPrecio ? hoja : tinta)),
    onTap: ocupado ? null : () => hacer(() => abrirResultado(r['slug'] as String, r['branchId'] as String?)));

  List<Widget> vistaBuscar() {
    final r = resultados;
    final locales = r == null ? <Json>[] : filas(r['locales']);
    final platos = r == null ? <Json>[] : (compararPrecios ? ([...filas(r['platos'])]..sort((a, b) => (a['priceCents'] as int).compareTo(b['priceCents'] as int))) : filas(r['platos']));
    final productos = r == null ? <Json>[] : (compararPrecios ? ([...filas(r['productos'])]..sort((a, b) => (a['priceCents'] as int).compareTo(b['priceCents'] as int))) : filas(r['productos']));
    final total = locales.length + platos.length + productos.length;
    final populares = ((portada?['busquedasPopulares'] as List?) ?? const ['Pollo a la brasa', 'Pizza', 'Puca picante', 'Chaufa', 'Hamburguesa', 'Torta']).cast<String>();
    Widget sugerencia(String s, {IconData icono = Icons.trending_up}) => ActionChip(avatar: Icon(icono, size: 18, color: arcilla), label: Text(s),
      onPressed: () => lanzarBusqueda(s));
    return [
      const SizedBox(height: 12),
      TextField(controller: consulta, autofocus: r == null && c.busquedas.isEmpty, textInputAction: TextInputAction.search,
        onChanged: alEscribir, onSubmitted: (q) => lanzarBusqueda(q),
        decoration: InputDecoration(hintText: 'Locales, platos o productos', prefixIcon: const Icon(Icons.search),
          suffixIcon: consulta.text.isEmpty ? null : IconButton(tooltip: 'Borrar búsqueda', icon: const Icon(Icons.close),
            onPressed: () { consulta.clear(); demora?.cancel(); refrescar(() { resultados = null; buscando = false; }); }))),
      if (buscando) ...[const SizedBox(height: 16), for (var i = 0; i < 4; i++) const Padding(padding: EdgeInsets.only(bottom: 12), child: Row(children: [
        Esqueleto(alto: 56, ancho: 56), SizedBox(width: 12), Expanded(child: Esqueleto(alto: 18))]))]
      else if (r == null) ...[
        if (c.busquedas.isNotEmpty) ...[
          titulo('Búsquedas recientes', accion: TextButton(onPressed: () async { await c.olvidarBusquedas(); refrescar(() {}); }, child: const Text('Borrar'))),
          Wrap(spacing: 8, runSpacing: 8, children: [for (final s in c.busquedas) sugerencia(s, icono: Icons.history)]),
        ],
        titulo('Lo más buscado en ${c.ciudadActual?['name'] ?? 'Huamanga'}'),
        Wrap(spacing: 8, runSpacing: 8, children: [for (final s in populares) sugerencia(s)]),
        if (portada != null) ...[
          titulo('Explora por categoría'),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final v in filas(portada!['verticales']).where((v) => v['proximamente'] != true))
              ActionChip(avatar: Icon(_iconosVertical[v['icono']] ?? Icons.store, size: 18, color: arcilla), label: Text(v['nombre'] as String),
                onPressed: () => refrescar(() { seccion = 0; vertical = v['slug'] as String; cocina = null; verComercios = true; })),
          ]),
        ],
      ] else ...[
        const SizedBox(height: 12),
        Semantics(liveRegion: true, child: Text(total == 0 ? 'Sin resultados para «${r['consulta']}»' : '$total resultados para «${r['consulta']}»',
          style: const TextStyle(color: pardo, fontWeight: FontWeight.w700))),
        if (total > 0) Padding(padding: const EdgeInsets.only(top: 8), child: Wrap(spacing: 8, runSpacing: 6, children: [
          for (final f in {'todo': 'Todo', 'locales': 'Locales (${locales.length})', 'platos': 'Platos (${platos.length})', 'productos': 'Productos (${productos.length})'}.entries)
            if (f.key == 'todo' || (f.key == 'locales' ? locales : f.key == 'platos' ? platos : productos).isNotEmpty)
              FilterChip(label: Text(f.value), selected: filtroBusqueda == f.key, showCheckmark: false, onSelected: (_) => refrescar(() => filtroBusqueda = f.key)),
          if ((platos.length + productos.length) >= 2) FilterChip(
            avatar: Icon(Icons.swap_vert, size: 18, color: compararPrecios ? marfil : arcillaOscura),
            label: const Text('Comparar precios'),
            selected: compararPrecios,
            showCheckmark: false,
            onSelected: (_) => refrescar(() => compararPrecios = !compararPrecios),
          ),
        ])),
        if (total == 0) vacio('Prueba con otra palabra o explora las categorías.', 'Ver lo más buscado', () { consulta.clear(); refrescar(() => resultados = null); }),
        if (locales.isNotEmpty && {'todo', 'locales'}.contains(filtroBusqueda)) ...[titulo('Locales'), for (final m in locales) tarjeta(m)],
        if (platos.isNotEmpty && {'todo', 'platos'}.contains(filtroBusqueda)) ...[
          titulo(compararPrecios ? 'Platos · menor precio primero' : 'Platos'),
          for (var i = 0; i < platos.length; i++) filaResultado(platos[i], destacadoMenorPrecio: compararPrecios && i == 0),
        ],
        if (productos.isNotEmpty && {'todo', 'productos'}.contains(filtroBusqueda)) ...[
          titulo(compararPrecios ? 'Productos · menor precio primero' : 'Productos'),
          for (var i = 0; i < productos.length; i++) filaResultado(productos[i], destacadoMenorPrecio: compararPrecios && i == 0),
        ],
      ],
    ];
  }

  // ---------- Pedidos ----------
  /// Pasos del pedido: los alcanzados florecen en ocre y el actual en arcilla.
  Widget pasos(String estado, bool delivery) {
    final nombres = delivery ? ['Recibido', 'Confirmado', 'Preparando', 'En camino', 'Entregado'] : ['Recibido', 'Confirmado', 'Preparando', 'Listo', 'Recogido'];
    final iconos = delivery
      ? [Icons.receipt_long, Icons.thumb_up_alt_outlined, Icons.soup_kitchen_outlined, Icons.delivery_dining, Icons.home_outlined]
      : [Icons.receipt_long, Icons.thumb_up_alt_outlined, Icons.soup_kitchen_outlined, Icons.shopping_bag_outlined, Icons.check];
    final reparto = (c.seguimiento?['entrega'] as Map?)?['estado'];
    final indice = switch (estado) {
      'recibido' => 0, 'confirmado' => 1, 'en preparación' => 2,
      'listo' => delivery ? (reparto == 'retirado' ? 3 : 2) : 3,
      'recogido' => delivery ? 3 : 4, 'entregado' => 4, _ => 0 };
    return Semantics(label: 'Avance del pedido: ${nombres[indice]}', child: ExcludeSemantics(child: Row(children: [
      for (var i = 0; i < nombres.length; i++) Expanded(child: Column(children: [
        AnimatedContainer(duration: const Duration(milliseconds: 500), curve: Curves.easeOutCubic, width: 40, height: 40,
          decoration: BoxDecoration(shape: BoxShape.circle,
            color: i < indice ? ocreTenue : i == indice ? (i == nombres.length - 1 ? hoja : arcilla) : papel,
            border: Border.all(color: i < indice ? ocre : i == indice ? Colors.transparent : borde, width: 2)),
          child: Icon(iconos[i], size: 22, color: i < indice ? arcilla : i == indice ? marfil : control)),
        const SizedBox(height: 6),
        Padding(padding: const EdgeInsets.symmetric(horizontal: 2), child: FittedBox(fit: BoxFit.scaleDown,
          child: Text(nombres[i], maxLines: 1, softWrap: false, style: TextStyle(fontSize: 12, fontWeight: i == indice ? FontWeight.w800 : FontWeight.w600, color: i <= indice ? tinta : pardo)))),
      ])),
    ])));
  }

  List<Widget> recibo() {
    final estado = (c.seguimiento?['status'] ?? c.pedido!['status'] ?? 'recibido') as String;
    final fallo = estado == 'rechazado' || estado == 'cancelado';
    final terminado = estado == 'listo' || estado == 'recogido' || estado == 'entregado';
    return [
      titulo('Seguimiento de tu pedido'),
      Card(child: Padding(padding: const EdgeInsets.all(18), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const Text('Referencia del pedido', style: TextStyle(color: pardo, fontWeight: FontWeight.w700)),
        SelectableText('${c.pedido!['reference']}', style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 10),
        Container(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
          decoration: BoxDecoration(color: fallo ? arcillaTenue : terminado ? hojaTenue : ocreTenue, borderRadius: BorderRadius.circular(99)),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            Icon(Icons.receipt_long_outlined, color: fallo ? arcillaOscura : terminado ? hoja : tinta, size: 20), const SizedBox(width: 6),
            Text(estado.isEmpty ? estado : estado[0].toUpperCase() + estado.substring(1), style: const TextStyle(fontWeight: FontWeight.w700)),
          ])),
        if (!fallo) ...[const SizedBox(height: 18), pasos(estado, c.pedido!['modo'] == 'delivery')],
        const Divider(height: 28),
        Text('Total: ${soles(c.pedido!['totalCents'] as int)} · ${c.pedido!['modo'] == 'delivery' ? 'Pago contra entrega' : 'Pago en el local'}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 17)),
        if ((c.seguimiento?['medioPago'] ?? c.pedido!['medioPago']) case final String medio)
          Text('Medio de pago: ${medio == 'yape' ? 'Yape' : medio == 'plin' ? 'Plin' : 'Efectivo'}'
            '${(c.seguimiento?['vueltoCentimos'] ?? c.pedido!['vueltoCentimos']) is int ? ' · Vuelto ${soles((c.seguimiento?['vueltoCentimos'] ?? c.pedido!['vueltoCentimos']) as int)}' : ''}', style: const TextStyle(color: pardo)),
        if (c.seguimiento?['entrega'] case final Map entrega) ...[
          Text("Reparto: ${entrega['estado']}"),
          Text("Entrega en ${entrega['direccion']} · ${entrega['fecha']} · ${entrega['franja']}"),
          if (c.seguimiento?['etaMin'] != null) Text("Llega en ~${c.seguimiento!['etaMin']} min", style: const TextStyle(fontWeight: FontWeight.w700, color: hoja)),
        ] else if (c.seguimiento != null && c.pedido!['modo'] != 'delivery') Text('Punto de recojo: ${c.seguimiento!['address']}'),
        const SizedBox(height: 16),
        boton('Actualizar estado', c.actualizarSeguimiento),
        if (c.seguimiento?['puedeCancelar'] == true) ...[
          const SizedBox(height: 8),
          OutlinedButton(
            onPressed: ocupado ? null : () => hacer(() async {
              await c.cancelarPedidoActual();
              aviso = 'Pedido cancelado sin costo.';
            }),
            child: const Text('Cancelar pedido'),
          ),
        ],
        if (c.seguimiento?['puedeReportar'] == true) ...[
          const SizedBox(height: 8),
          OutlinedButton.icon(
            onPressed: ocupado ? null : () => abrirSoportePedido(c.pedido!['trackingToken'] as String),
            icon: const Icon(Icons.support_agent_outlined, size: 18),
            label: const Text('¿Problema con tu pedido?'),
          ),
        ],
        const SizedBox(height: 8),
        Wrap(spacing: 8, children: [
          OutlinedButton.icon(
            onPressed: ocupado ? null : () => abrirChatOperativo('/api/v1/seguimiento/${Uri.encodeComponent(c.pedido!['trackingToken'] as String)}/chat', 'comprador_local', 'Chat con el local'),
            icon: const Icon(Icons.chat_bubble_outline, size: 18),
            label: const Text('Chat con el local'),
          ),
          if (c.pedido!['modo'] == 'delivery')
            OutlinedButton.icon(
              onPressed: ocupado ? null : () => abrirChatOperativo('/api/v1/seguimiento/${Uri.encodeComponent(c.pedido!['trackingToken'] as String)}/chat', 'comprador_repartidor', 'Chat con el repartidor'),
              icon: const Icon(Icons.delivery_dining_outlined, size: 18),
              label: const Text('Chat con repartidor'),
            ),
        ]),
      ]))),
      TextButton(onPressed: ocupado ? null : () => hacer(() async {
        await c.nuevaCompra(); nombre.clear(); contacto.clear(); seccion = 0; verComercios = false;
      }), child: const Text('Iniciar otra compra')),
    ];
  }

  String fechaCorta(String? iso) {
    final f = iso == null ? null : DateTime.tryParse(iso)?.toLocal();
    if (f == null) return '';
    const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];
    return '${f.day} ${meses[f.month - 1]} · ${f.hour.toString().padLeft(2, '0')}:${f.minute.toString().padLeft(2, '0')}';
  }

  List<Widget> vistaPedidos() {
    final enCurso = c.pedido != null && c.carrito == null;
    final anteriores = c.historial.where((h) => !enCurso || h['reference'] != c.pedido!['reference']).toList();
    return [
      if (enCurso) ...recibo(),
      titulo(enCurso ? 'Pedidos anteriores' : 'Tus pedidos'),
      if (anteriores.isEmpty && !enCurso) vacio('Aún no tienes pedidos en este teléfono.', 'Explorar locales', () => refrescar(() => seccion = 0), icono: Icons.receipt_long_outlined)
      else if (anteriores.isEmpty) const Text('Aquí aparecerán tus pedidos anteriores.', style: TextStyle(color: pardo)),
      for (final h in anteriores) Builder(builder: (_) {
        final m = c.comercios.where((x) => x['slug'] == h['slug']).firstOrNull;
        final items = filas(h['items'] ?? []);
        return Card(child: Padding(padding: const EdgeInsets.all(12), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            if (m != null) foto(m['logo'] ?? m['coverImage'], alto: 44, ancho: 44, radio: 22) else const CircleAvatar(backgroundColor: hundido, child: Icon(Icons.storefront, color: arcilla)),
            const SizedBox(width: 10),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${h['comercio'] ?? 'Pedido'}', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
              Text('${fechaCorta(h['fecha'] as String?)} · ${h['reference']}', style: const TextStyle(color: pardo, fontSize: 13)),
            ])),
            Text(soles((h['totalCents'] as num?)?.toInt() ?? 0), style: const TextStyle(fontWeight: FontWeight.w800)),
          ]),
          if (items.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(items.map((l) => '${l['quantity']} × ${l['name']}').join(' · '),
            maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(color: pardo))),
          const SizedBox(height: 6),
          Wrap(spacing: 8, children: [
            OutlinedButton.icon(onPressed: ocupado ? null : () => hacer(() async { await c.verPedido(h); seccion = 2; }),
              icon: const Icon(Icons.location_searching, size: 18), label: const Text('Ver seguimiento')),
            if (m != null && items.isNotEmpty) FilledButton.icon(onPressed: ocupado ? null : () => hacer(() async {
                if (!await sustituir()) return;
                final faltan = await c.volverAPedir(h);
                seccion = 0; verComercios = false;
                if (faltan.isNotEmpty) aviso = 'Ya no están disponibles: ${faltan.join(', ')}.';
              }), icon: const Icon(Icons.replay, size: 18), label: const Text('Volver a pedir')),
          ]),
        ])));
      }),
    ];
  }

  // ---------- Cuenta ----------
  List<Widget> vistaCuenta() {
    final medios = <String>{for (final m in c.comercios) ...((m['paymentMethods'] as List?) ?? const []).cast<String>()};
    final promos = filas(portada?['promociones'] ?? []);
    Widget seccionCuenta(IconData icono, String nombre, List<Widget> hijos) => Card(child: Padding(padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [Icon(icono, color: arcilla), const SizedBox(width: 10), Semantics(header: true, child: Text(nombre, style: Theme.of(context).textTheme.titleMedium))]),
        const SizedBox(height: 6), ...hijos,
      ])));
    return [
      const SizedBox(height: 16),
      Row(children: [
        const CircleAvatar(radius: 30, backgroundColor: arcillaTenue, child: Flor(color: arcilla, tamano: 34)),
        const SizedBox(width: 14),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Semantics(header: true, child: Text('Tu cuenta', style: Theme.of(context).textTheme.headlineMedium)),
          Text('${c.historial.length} ${c.historial.length == 1 ? 'pedido' : 'pedidos'} en este teléfono', style: const TextStyle(color: pardo)),
        ])),
      ]),
      const SizedBox(height: 12),
      seccionCuenta(Icons.location_on_outlined, 'Direcciones', [
        if (c.direcciones.isEmpty) const Text('Aún no guardas direcciones. Te ayudan a ver distancias y tiempos.', style: TextStyle(color: pardo)),
        for (var i = 0; i < c.direcciones.length; i++) Text('${i == c.direccionActual ? '● ' : ''}${c.direcciones[i]['barrio']}'
          '${(c.direcciones[i]['referencia'] as String).isEmpty ? '' : ' · ${c.direcciones[i]['referencia']}'}'),
        Align(alignment: Alignment.centerLeft, child: TextButton(onPressed: hojaDirecciones, child: const Text('Administrar direcciones'))),
      ]),
      seccionCuenta(Icons.account_balance_wallet_outlined, 'Saldo Qatu', [
        Text('Disponible: ${soles(c.saldoQatuCentimos)}', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
        if (c.movimientosSaldo.isEmpty)
          const Text('Aquí verás tus devoluciones y consumos de saldo.', style: TextStyle(color: pardo))
        else
          for (final m in c.movimientosSaldo.take(5))
            Text('${m['tipo'] == 'abono' ? '+' : '-'}${soles((m['montoCentimos'] as num).toInt())} · ${m['motivo']}', style: const TextStyle(color: pardo)),
      ]),
      seccionCuenta(Icons.account_balance_wallet_outlined, 'Medios de pago', [
        const Text('Pagas al recibir o al recoger. Cada local indica qué acepta.', style: TextStyle(color: pardo)),
        const SizedBox(height: 8),
        Wrap(spacing: 8, children: [for (final m in (medios.isEmpty ? {'efectivo'} : medios)) chip(m == 'yape' ? 'Yape' : m == 'plin' ? 'Plin' : m == 'efectivo' ? 'Efectivo' : m, icono: m == 'efectivo' ? Icons.payments_outlined : Icons.qr_code_2)]),
      ]),
      seccionCuenta(Icons.local_offer_outlined, 'Cupones', [
        if (promos.isEmpty) const Text('No hay cupones vigentes ahora.', style: TextStyle(color: pardo)),
        for (final p in promos) ListTile(contentPadding: EdgeInsets.zero, dense: true,
          title: Text('${p['titulo']} · ${p['comercio']}', style: const TextStyle(fontWeight: FontWeight.w700)),
          subtitle: Text(p['detalle'] as String), trailing: chip('${p['codigo']}', fondo: ocreTenue)),
      ]),
      seccionCuenta(Icons.star_outline, 'Mis reseñas', [
        const Text('Al recibir tu pedido puedes calificarlo desde el enlace de seguimiento. Tus reseñas ayudan a otros vecinos a elegir.', style: TextStyle(color: pardo)),
      ]),
      seccionCuenta(Icons.help_outline, 'Ayuda', [
        const Text('¿Un problema con tu pedido? Escribe al local desde el seguimiento o indica tu referencia al soporte de $marcaNombre.', style: TextStyle(color: pardo)),
      ]),
      seccionCuenta(Icons.menu_book_outlined, 'Libro de Reclamaciones', [
        const Text('Puedes registrar un reclamo o queja en el libro virtual, conforme al Código de Protección y Defensa del Consumidor.', style: TextStyle(color: pardo)),
        const SizedBox(height: 6),
        SelectableText('${c.api is ApiLocal ? (c.api as ApiLocal).base.resolve('/libro-de-reclamaciones') : '/libro-de-reclamaciones'}',
          style: const TextStyle(fontWeight: FontWeight.w700, color: arcillaOscura)),
      ]),
      seccionCuenta(Icons.location_city_outlined, 'Ciudad', [Text(lugar)]),
      const SizedBox(height: 8),
      Center(child: Text('$marcaNombre · versión 0.1.0 · datos de demostración', style: TextStyle(color: pardo, fontSize: 12.5))),
    ];
  }

  Future<void> abrirSoportePedido(String token) async {
    var motivo = 'falta_producto';
    var devolucion = 'saldo_qatu';
    final desc = TextEditingController();
    final enviado = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModal) => Padding(
          padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(ctx).viewInsets.bottom + 20),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('¿Problema con tu pedido?', style: Theme.of(ctx).textTheme.titleMedium),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              initialValue: motivo,
              decoration: const InputDecoration(labelText: 'Motivo'),
              items: const [
                DropdownMenuItem(value: 'falta_producto', child: Text('Falta un producto')),
                DropdownMenuItem(value: 'producto_equivocado', child: Text('Producto equivocado')),
                DropdownMenuItem(value: 'danado', child: Text('Llegó dañado')),
                DropdownMenuItem(value: 'no_llego', child: Text('No llegó')),
                DropdownMenuItem(value: 'demora_excesiva', child: Text('Demora excesiva')),
              ],
              onChanged: (v) => setModal(() => motivo = v ?? 'falta_producto'),
            ),
            const SizedBox(height: 8),
            DropdownButtonFormField<String>(
              initialValue: devolucion,
              decoration: const InputDecoration(labelText: 'Compensación preferida'),
              items: const [
                DropdownMenuItem(value: 'saldo_qatu', child: Text('Saldo Qatu inmediato')),
                DropdownMenuItem(value: 'devolucion_yape', child: Text('Devolución por Yape')),
                DropdownMenuItem(value: 'devolucion_plin', child: Text('Devolución por Plin')),
              ],
              onChanged: (v) => setModal(() => devolucion = v ?? 'saldo_qatu'),
            ),
            const SizedBox(height: 8),
            TextField(controller: desc, maxLines: 2, decoration: const InputDecoration(labelText: 'Descripción (opcional)')),
            const SizedBox(height: 14),
            SizedBox(
              width: double.infinity,
              child: FilledButton(
                onPressed: () => Navigator.of(ctx).pop(true),
                child: const Text('Enviar reporte'),
              ),
            ),
          ]),
        ),
      ),
    );
    if (enviado == true) {
      await hacer(() async {
        final r = await c.reportarSoporte('/api/v1/seguimiento/${Uri.encodeComponent(token)}/soporte', {
          'motivo': motivo,
          'formaDevolucion': devolucion,
          if (desc.text.trim().isNotEmpty) 'descripcion': desc.text.trim(),
        });
        await c.actualizarSeguimiento();
        aviso = 'Caso ${r['referencia']} registrado (${r['estado']}).';
      });
    }
    desc.dispose();
  }

  Future<void> abrirChatOperativo(String ruta, String canal, String tituloChat) async {
    final msg = TextEditingController();
    Json? datos;
    try { datos = await c.leerChat(ruta, canal); } catch (_) {}
    if (!mounted) { msg.dispose(); return; }
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModal) {
          final mensajes = filas(datos?['mensajes'] ?? const []);
          final abierto = datos?['abierto'] == true;
          return Padding(
            padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(ctx).viewInsets.bottom + 20),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(tituloChat, style: Theme.of(ctx).textTheme.titleMedium),
              const SizedBox(height: 10),
              if (mensajes.isEmpty) const Text('Aún no hay mensajes.', style: TextStyle(color: pardo))
              else for (final m in mensajes.take(6))
                Padding(padding: const EdgeInsets.only(bottom: 4), child: Text('${m['emisor']}: ${m['mensaje']}')),
              if (abierto) ...[
                const SizedBox(height: 10),
                Row(children: [
                  Expanded(child: TextField(controller: msg, decoration: const InputDecoration(hintText: 'Escribe un mensaje…'))),
                  const SizedBox(width: 8),
                  FilledButton(
                    onPressed: () async {
                      if (msg.text.trim().isEmpty) return;
                      await c.enviarChat(ruta, canal, msg.text.trim());
                      msg.clear();
                      final nuevo = await c.leerChat(ruta, canal);
                      setModal(() => datos = nuevo);
                    },
                    child: const Text('Enviar'),
                  ),
                ]),
              ] else const Padding(padding: EdgeInsets.only(top: 8), child: Text('Chat cerrado.', style: TextStyle(color: pardo))),
            ]),
          );
        },
      ),
    );
    msg.dispose();
  }
}
