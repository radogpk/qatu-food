import 'package:material_ui/material_ui.dart';
import 'compra.dart';

/// 033 · Modo restaurante en Flutter: botón «Estoy ocupado», pausa con duración y +min al aceptar.
class PanelTiemposLocal extends StatefulWidget {
  const PanelTiemposLocal({super.key, required this.compra, this.referenciaPendiente});
  final Compra compra;
  final String? referenciaPendiente;

  @override
  State<PanelTiemposLocal> createState() => _PanelTiemposLocalState();
}

class _PanelTiemposLocalState extends State<PanelTiemposLocal> {
  String? estado;
  int extraAceptar = 0;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text('Modo ocupado', style: Theme.of(context).textTheme.titleMedium),
        const SizedBox(height: 6),
        Wrap(spacing: 8, children: [
          for (final mins in [10, 20, 30])
            FilledButton.tonal(
              onPressed: () async {
                await widget.compra.activarModoOcupado(mins, 30);
                if (mounted) setState(() => estado = 'Ocupado +$mins min');
              },
              child: Text('+$mins min'),
            ),
        ]),
        const SizedBox(height: 12),
        Text('Pausa temporal', style: Theme.of(context).textTheme.titleMedium),
        const SizedBox(height: 6),
        Wrap(spacing: 8, children: [
          FilledButton.tonal(
            onPressed: () async {
              await widget.compra.pausarSede(true, duracionMin: 30, motivo: 'Pausa rápida');
              if (mounted) setState(() => estado = 'Pausado 30 min');
            },
            child: const Text('Pausar 30 min'),
          ),
          OutlinedButton(
            onPressed: () async {
              await widget.compra.pausarSede(false);
              if (mounted) setState(() => estado = 'Reanudado');
            },
            child: const Text('Reanudar'),
          ),
        ]),
        if (widget.referenciaPendiente != null) ...[
          const SizedBox(height: 12),
          DropdownButtonFormField<int>(
            initialValue: extraAceptar,
            decoration: const InputDecoration(labelText: 'Tiempo extra al aceptar'),
            items: const [
              DropdownMenuItem(value: 0, child: Text('Normal')),
              DropdownMenuItem(value: 5, child: Text('+5 min')),
              DropdownMenuItem(value: 10, child: Text('+10 min')),
              DropdownMenuItem(value: 15, child: Text('+15 min')),
            ],
            onChanged: (v) => setState(() => extraAceptar = v ?? 0),
          ),
          const SizedBox(height: 6),
          FilledButton(
            onPressed: () async {
              await widget.compra.aceptarPedidoConExtra(widget.referenciaPendiente!, extraAceptar);
              if (mounted) setState(() => estado = 'Aceptado (+$extraAceptar min)');
            },
            child: const Text('Aceptar pedido'),
          ),
        ],
        if (estado != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(estado!)),
      ],
    );
  }
}
