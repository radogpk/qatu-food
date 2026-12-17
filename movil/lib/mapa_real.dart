part of 'main.dart';

/// 031 · Mapa real de Huamanga en Flutter con `flutter_map` y las teselas OSM locales de la plataforma.
class MapaRealFlutter extends StatelessWidget {
  const MapaRealFlutter({
    super.key,
    required this.apiBase,
    this.centro,
    this.origen,
    this.destino,
    this.repartidor,
    this.polilinea = const [],
    this.alTocar,
    this.alto = 220,
  });

  final Uri apiBase;
  final LatLng? centro;
  final LatLng? origen;
  final LatLng? destino;
  final LatLng? repartidor;
  final List<LatLng> polilinea;
  final void Function(LatLng)? alTocar;
  final double alto;

  @override
  Widget build(BuildContext context) {
    final c = centro ?? repartidor ?? destino ?? origen ?? const LatLng(-13.1604, -74.2257);
    final plantilla = apiBase.resolve('/api/v1/mapa/teselas/{z}/{x}/{y}.png').toString();
    final marcadores = <Marker>[
      if (origen != null)
        Marker(
          point: origen!,
          width: 28,
          height: 28,
          child: const CircleAvatar(backgroundColor: hoja, child: Text('L', style: TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w700))),
        ),
      if (destino != null)
        Marker(
          point: destino!,
          width: 28,
          height: 28,
          child: const CircleAvatar(backgroundColor: arcilla, child: Text('E', style: TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w700))),
        ),
      if (repartidor != null)
        Marker(
          point: repartidor!,
          width: 30,
          height: 30,
          child: const CircleAvatar(backgroundColor: ocre, child: Icon(Icons.two_wheeler, size: 16, color: tinta)),
        ),
    ];

    return ClipRRect(
      borderRadius: BorderRadius.circular(14),
      child: DecoratedBox(
        decoration: BoxDecoration(border: Border.all(color: pardo.withValues(alpha: .25)), borderRadius: BorderRadius.circular(14)),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SizedBox(
              height: alto,
              child: FlutterMap(
                options: MapOptions(
                  initialCenter: c,
                  initialZoom: 14.5,
                  minZoom: 13,
                  maxZoom: 17,
                  onTap: alTocar == null ? null : (_, punto) => alTocar!(punto),
                ),
                children: [
                  TileLayer(
                    urlTemplate: plantilla,
                    userAgentPackageName: 'pe.qatu.food',
                  ),
                  if (polilinea.length >= 2)
                    PolylineLayer(
                      polylines: [Polyline(points: polilinea, strokeWidth: 4, color: arcilla)],
                    ),
                  if (marcadores.isNotEmpty) MarkerLayer(markers: marcadores),
                ],
              ),
            ),
            Container(
              color: Colors.white,
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
              child: const Text('© colaboradores de OpenStreetMap', style: TextStyle(fontSize: 11, color: pardo)),
            ),
          ],
        ),
      ),
    );
  }
}

/// 032 A2 · Buscador local de calles, plazas y referencias de Huamanga sin internet.
class BuscadorDireccionFlutter extends StatefulWidget {
  const BuscadorDireccionFlutter({
    super.key,
    required this.api,
    this.etiqueta = 'Buscar calle o referencia',
    required this.alElegir,
  });

  final ApiCompra api;
  final String etiqueta;
  final void Function(String nombre, LatLng punto) alElegir;

  @override
  State<BuscadorDireccionFlutter> createState() => _BuscadorDireccionFlutterState();
}

class _BuscadorDireccionFlutterState extends State<BuscadorDireccionFlutter> {
  final _ctrl = TextEditingController();
  Timer? _reloj;
  List<Json> _lugares = const [];

  @override
  void dispose() {
    _reloj?.cancel();
    _ctrl.dispose();
    super.dispose();
  }

  void _buscar(String valor) {
    _reloj?.cancel();
    final q = valor.trim();
    if (q.length < 2) {
      setState(() => _lugares = const []);
      return;
    }
    _reloj = Timer(const Duration(milliseconds: 180), () async {
      try {
        final d = await widget.api.get('/api/v1/mapa/buscar?q=${Uri.encodeQueryComponent(q)}&limite=6');
        if (!mounted) return;
        setState(() => _lugares = (d['lugares'] as List? ?? const []).cast<Json>());
      } catch (_) {
        if (mounted) setState(() => _lugares = const []);
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        TextField(
          key: const Key('buscador-direccion-flutter'),
          controller: _ctrl,
          decoration: InputDecoration(
            labelText: widget.etiqueta,
            hintText: 'Ej. Plaza de Armas, Mercado Santa Clara…',
            prefixIcon: const Icon(Icons.search),
          ),
          onChanged: _buscar,
        ),
        if (_lugares.isNotEmpty)
          Card(
            margin: const EdgeInsets.only(top: 4),
            child: Column(
              children: [
                for (final l in _lugares)
                  Semantics(
                    button: true,
                    label: '${l['nombre']}, ${l['tipo']}',
                    child: ListTile(
                      dense: true,
                      title: Text('${l['nombre']}'),
                      trailing: Text('${l['tipo']}', style: const TextStyle(color: pardo, fontSize: 12)),
                      onTap: () {
                        final nombre = '${l['nombre']}';
                        final p = LatLng((l['lat'] as num).toDouble(), (l['lng'] as num).toDouble());
                        _ctrl.text = nombre;
                        setState(() => _lugares = const []);
                        widget.alElegir(nombre, p);
                      },
                    ),
                  ),
              ],
            ),
          ),
      ],
    );
  }
}
