// Elige el cliente según la plataforma: dart:io en Android y escritorio, fetch y localStorage en el navegador.
export 'api_comun.dart';
export 'api_io.dart' if (dart.library.js_interop) 'api_web.dart';
