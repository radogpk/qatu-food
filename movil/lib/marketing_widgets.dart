import 'package:material_ui/material_ui.dart';
import 'compra.dart';

/// 034 · Carrusel accesible de banners de portada.
class CarruselMarketing extends StatefulWidget {
  const CarruselMarketing({super.key, required this.banners, this.alTocar});
  final List<Map<String, dynamic>> banners;
  final void Function(Map<String, dynamic> banner)? alTocar;

  @override
  State<CarruselMarketing> createState() => _CarruselMarketingState();
}

class _CarruselMarketingState extends State<CarruselMarketing> {
  int idx = 0;
  bool pausado = false;

  @override
  Widget build(BuildContext context) {
    if (widget.banners.isEmpty) return const SizedBox.shrink();
    final b = widget.banners[idx % widget.banners.length];
    final titulo = (b['titulo'] ?? '') as String;
    final subtitulo = (b['subtitulo'] ?? '') as String;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(titulo, style: Theme.of(context).textTheme.titleMedium),
            if (subtitulo.isNotEmpty) ...[
              const SizedBox(height: 4),
              Text(subtitulo),
            ],
            const SizedBox(height: 8),
            Row(
              children: [
                TextButton(
                  onPressed: () => widget.alTocar?.call(b),
                  child: const Text('Ver promoción'),
                ),
                const Spacer(),
                IconButton(
                  tooltip: pausado ? 'Reanudar carrusel' : 'Pausar carrusel',
                  icon: Icon(pausado ? Icons.play_arrow : Icons.pause),
                  onPressed: () => setState(() => pausado = !pausado),
                ),
                if (widget.banners.length > 1)
                  IconButton(
                    tooltip: 'Siguiente banner',
                    icon: const Icon(Icons.chevron_right),
                    onPressed: () => setState(() => idx = (idx + 1) % widget.banners.length),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// 034 · Tarjeta "Invita y gana", sellos y consentimiento de novedades.
class InvitaYGanaCard extends StatelessWidget {
  const InvitaYGanaCard({
    super.key,
    required this.codigo,
    required this.premiados,
    required this.consentimientoAceptado,
    required this.alCambiarConsentimiento,
  });

  final String codigo;
  final int premiados;
  final bool consentimientoAceptado;
  final ValueChanged<bool> alCambiarConsentimiento;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Invita y gana', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 4),
            Text('Tu código: $codigo · Referidos premiados: $premiados'),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Recibir novedades promocionales (Ley 29733)'),
              value: consentimientoAceptado,
              onChanged: alCambiarConsentimiento,
            ),
          ],
        ),
      ),
    );
  }
}

/// 034 · Promociones del restaurante en modo local.
class PanelMarketingLocal extends StatefulWidget {
  const PanelMarketingLocal({super.key, required this.compra});
  final Compra compra;

  @override
  State<PanelMarketingLocal> createState() => _PanelMarketingLocalState();
}

class _PanelMarketingLocalState extends State<PanelMarketingLocal> {
  final _nombre = TextEditingController();
  String _tipo = 'dos_por_uno';
  String? _mensaje;

  @override
  void dispose() {
    _nombre.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text('Promociones del local', style: Theme.of(context).textTheme.titleMedium),
        const SizedBox(height: 6),
        TextField(
          controller: _nombre,
          decoration: const InputDecoration(labelText: 'Nombre de la promoción'),
        ),
        const SizedBox(height: 8),
        DropdownButton<String>(
          value: _tipo,
          items: const [
            DropdownMenuItem(value: 'dos_por_uno', child: Text('2x1 en plato')),
            DropdownMenuItem(value: 'porcentaje', child: Text('Porcentaje (15%)')),
            DropdownMenuItem(value: 'envio_gratis', child: Text('Envío gratis')),
          ],
          onChanged: (v) {
            if (v != null) setState(() => _tipo = v);
          },
        ),
        const SizedBox(height: 8),
        FilledButton(
          onPressed: () async {
            final nombre = _nombre.text.trim().isEmpty ? 'Promo 2x1' : _nombre.text.trim();
            final ahora = DateTime.now().toUtc();
            await widget.compra.crearPromoLocal({
              'nombre': nombre,
              'tipo': _tipo,
              'descuentoPct': _tipo == 'porcentaje' ? 15 : 0,
              'minimoCentimos': 2000,
              'iniciaEn': ahora.toIso8601String(),
              'terminaEn': ahora.add(const Duration(days: 14)).toIso8601String(),
              'activo': true,
            });
            if (mounted) setState(() => _mensaje = 'Promoción creada: $nombre');
          },
          child: const Text('Crear promoción'),
        ),
        if (_mensaje != null) ...[
          const SizedBox(height: 6),
          Text(_mensaje!),
        ],
      ],
    );
  }
}
