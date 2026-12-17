// Tipos comunes del cliente: los usan la versión nativa (dart:io) y la del navegador.

typedef Json = Map<String, dynamic>;

abstract interface class ApiCompra {
  Future<Json> get(String ruta);
  Future<Json> post(String ruta, Json cuerpo);
}

class ErrorCompra implements Exception {
  ErrorCompra(this.codigo, this.mensaje, {this.estado = 0});
  final String codigo;
  final String mensaje;
  final int estado;
  @override
  String toString() => mensaje;
}

abstract interface class MemoriaCompra {
  Future<Json?> leer();
  Future<void> guardar(Json estado);
}

/// Envía un error de cliente al servidor sin propagar fallos de red.
Future<void> reportarErrorCliente(
  ApiCompra api,
  String ruta,
  String mensaje, {
  int? estado,
}) async {
  try {
    await api.post('/api/v1/errores', {
      'origen': 'flutter',
      'ruta': ruta,
      'mensaje': mensaje,
      if (estado != null) 'estadoHttp': estado,
    });
  } catch (_) {
    // Nunca interrumpir el flujo del usuario al reportar un error.
  }
}

