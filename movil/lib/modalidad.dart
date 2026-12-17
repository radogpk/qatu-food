import 'package:material_ui/material_ui.dart';
import 'api_local.dart';
import 'compra.dart';

class Modalidad extends StatefulWidget {
  const Modalidad({super.key, required this.compra, required this.ocupado, required this.ejecutar});
  final Compra compra;
  final bool ocupado;
  final Future<void> Function(Future<void> Function()) ejecutar;

  @override
  State<Modalidad> createState() => _ModalidadState();
}

class _ModalidadState extends State<Modalidad> {
  final direccion = TextEditingController();
  final pagaCon = TextEditingController();
  bool delivery = false;
  Json? seleccion;
  late String medio;

  List<String> get _habilitados {
    final raw = widget.compra.tienda?['paymentMethods'];
    if (raw is List && raw.isNotEmpty) return raw.cast<String>();
    return const ['efectivo', 'yape', 'plin'];
  }

  @override
  void initState() {
    super.initState();
    final lista = _habilitados;
    final previo = widget.compra.medioPago;
    medio = (previo != null && lista.contains(previo))
        ? previo
        : (lista.contains('efectivo') ? 'efectivo' : lista.first);
    final efectivo = widget.compra.pagaConCentimos;
    if (medio == 'efectivo' && efectivo != null) {
      pagaCon.text = (efectivo / 100).toStringAsFixed(2);
    }
  }

  @override
  void dispose() {
    direccion.dispose();
    pagaCon.dispose();
    super.dispose();
  }

  int? _centimosEfectivo() {
    if (medio != 'efectivo') return null;
    final limpio = pagaCon.text.trim().replaceAll(',', '.');
    if (limpio.isEmpty) return null;
    final match = RegExp(r'^(\d+)(?:\.(\d{1,2}))?$').firstMatch(limpio);
    if (match == null) {
      throw ErrorCompra('EFECTIVO', 'Ingresa un monto en soles válido (por ejemplo 50 o 50.00).');
    }
    final enteros = int.parse(match.group(1)!);
    final dec = (match.group(2) ?? '').padRight(2, '0');
    return enteros * 100 + int.parse(dec);
  }

  Future<void> consultar() async {
    await widget.compra.cargarOpcionesEntrega();
    if (mounted) setState(() => seleccion = null);
  }

  Future<void> revisar() async {
    final efectivo = _centimosEfectivo();
    if (!delivery) {
      return widget.compra.revisar(medioPago: medio, pagaConCentimos: efectivo);
    }
    final opcion = seleccion;
    if (opcion == null || direccion.text.trim().isEmpty) {
      throw ErrorCompra('DESTINO', 'Elige una franja disponible y escribe la dirección de entrega.');
    }
    await widget.compra.revisar(
      entrega: {
        'zona': opcion['zona'], 'franja': opcion['franja'], 'fecha': opcion['fecha'],
        'direccion': direccion.text.trim(),
      },
      medioPago: medio,
      pagaConCentimos: efectivo,
    );
  }

  static String _etiqueta(String clave) => switch (clave) {
    'yape' => 'Yape',
    'plin' => 'Plin',
    _ => 'Efectivo',
  };

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text('¿Cómo recibirás el pedido?', style: Theme.of(context).textTheme.titleMedium),
      const SizedBox(height: 6),
      Wrap(spacing: 8, children: [
        ChoiceChip(label: const Text('Recojo en local'), selected: !delivery,
          onSelected: widget.ocupado ? null : (_) => setState(() => delivery = false)),
        ChoiceChip(label: const Text('Delivery de prueba'), selected: delivery,
          onSelected: widget.ocupado ? null : (_) {
            setState(() => delivery = true);
            widget.ejecutar(consultar);
          }),
      ]),
      const SizedBox(height: 16),
      Text('¿Cómo pagarás?', style: Theme.of(context).textTheme.titleMedium),
      const SizedBox(height: 6),
      Wrap(spacing: 8, children: [
        for (final opcion in _habilitados)
          ChoiceChip(
            label: Text(_etiqueta(opcion)),
            selected: medio == opcion,
            onSelected: widget.ocupado ? null : (_) => setState(() {
              medio = opcion;
              if (opcion != 'efectivo') pagaCon.clear();
            }),
          ),
      ]),
      if (medio == 'efectivo')
        TextField(
          controller: pagaCon,
          enabled: !widget.ocupado,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          decoration: const InputDecoration(labelText: '¿Con cuánto pagarás? (opcional, S/)'),
        ),
      if (delivery) ...[
        if (!widget.ocupado && widget.compra.opcionesEntrega.isEmpty)
          const Text('Sin franjas disponibles. Puedes volver al recojo.'),
        for (final opcion in widget.compra.opcionesEntrega)
          ChoiceChip(
            label: Text("${opcion['zona']} · ${opcion['franja']} · ${opcion['fecha']} · ${soles(opcion['envioCentimos'] as int)}"),
            selected: identical(seleccion, opcion),
            onSelected: widget.ocupado ? null : (_) => setState(() => seleccion = opcion),
          ),
        TextButton(onPressed: widget.ocupado ? null : () => widget.ejecutar(consultar),
          child: const Text('Actualizar franjas')),
        TextField(controller: direccion, enabled: !widget.ocupado, maxLength: 200,
          decoration: const InputDecoration(labelText: 'Dirección de entrega de prueba')),
      ],
      if (widget.compra.tienda?['etaRango'] != null || widget.compra.tienda?['altaDemanda'] == true)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Wrap(spacing: 8, children: [
            if (widget.compra.tienda?['etaRango'] != null)
              Chip(label: Text('Estimado ${widget.compra.tienda!['etaRango']}')),
            if (widget.compra.tienda?['altaDemanda'] == true)
              const Chip(label: Text('Alta demanda')),
          ]),
        ),
      Wrap(spacing: 8, children: [
        ChoiceChip(
          label: const Text('Lo antes posible'),
          selected: widget.compra.programadoPara == null,
          onSelected: widget.ocupado ? null : (_) => setState(() => widget.compra.programadoPara = null),
        ),
        ChoiceChip(
          label: const Text('Programar'),
          selected: widget.compra.programadoPara != null,
          onSelected: widget.ocupado ? null : (_) => setState(() {
            final disp = widget.compra.franjasProgramadas.where((f) => f['disponible'] == true).firstOrNull;
            widget.compra.programadoPara = disp?['inicioIso'] as String? ?? '';
          }),
        ),
      ]),
      if (widget.compra.programadoPara != null) ...[
        const SizedBox(height: 8),
        if (widget.compra.franjasProgramadas.isEmpty)
          const Text('Sin franjas programadas disponibles.')
        else
          Wrap(spacing: 8, runSpacing: 6, children: [
            for (final f in widget.compra.franjasProgramadas.take(6))
              ChoiceChip(
                label: Text('${f['etiquetaDia']} ${f['hora']}'),
                selected: widget.compra.programadoPara == f['inicioIso'],
                onSelected: widget.ocupado || f['disponible'] != true
                    ? null
                    : (_) => setState(() => widget.compra.programadoPara = f['inicioIso'] as String?),
              ),
          ]),
      ],
      if (widget.compra.saldoQatuCentimos > 0)
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: Text('Usar saldo Qatu (${soles(widget.compra.saldoQatuCentimos)})'),
          value: widget.compra.usarSaldo,
          onChanged: widget.ocupado ? null : (v) => setState(() => widget.compra.usarSaldo = v),
        ),
      const SizedBox(height: 16),
      SizedBox(width: double.infinity, child: FilledButton(onPressed: widget.ocupado ? null : () => widget.ejecutar(revisar),
        child: const Text('Revisar carrito'))),
    ],
  );
}
