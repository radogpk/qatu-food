import 'package:material_ui/material_ui.dart';

// AYP Huamanga · tema Material 3 con los mismos tokens de la web (src/app/base.css y DESIGN.md). Paleta v2: grana, naranja, verde de retablo, cal y noche.
const marfil = Color(0xFFF7F5F2);
const tinta = Color(0xFF1D1B2F);
const arcilla = Color(0xFFD6084C);
const arcillaOscura = Color(0xFFA8063C);
const hoja = Color(0xFF26704F);
const ocre = Color(0xFFF28C1B);
const pardo = Color(0xFF5E5A66);
const papel = Color(0xFFFFFFFF);
const hundido = Color(0xFFEFEDEA);
const borde = Color(0xFFE3E0DB);
const control = Color(0xFF8A8592);
const arcillaTenue = Color(0xFFFCE4EC);
const ocreTenue = Color(0xFFFEEBD3);
const hojaTenue = Color(0xFFE3F2EA);

const titular = 'Barlow Condensed';
const texto = 'Barlow';

ThemeData temaAyp() {
  const esquema = ColorScheme(
    brightness: Brightness.light,
    primary: arcilla, onPrimary: marfil, primaryContainer: arcillaTenue, onPrimaryContainer: arcillaOscura,
    secondary: ocre, onSecondary: tinta, secondaryContainer: ocreTenue, onSecondaryContainer: tinta,
    tertiary: hoja, onTertiary: marfil, tertiaryContainer: hojaTenue, onTertiaryContainer: Color(0xFF1D4F3C),
    error: arcillaOscura, onError: marfil, errorContainer: arcillaTenue, onErrorContainer: arcillaOscura,
    surface: marfil, onSurface: tinta, onSurfaceVariant: pardo,
    surfaceContainerLowest: Colors.white, surfaceContainerLow: papel, surfaceContainer: papel,
    surfaceContainerHigh: hundido, surfaceContainerHighest: hundido,
    outline: control, outlineVariant: borde, inverseSurface: tinta, onInverseSurface: marfil, inversePrimary: ocre,
    shadow: tinta, scrim: tinta, surfaceTint: Colors.transparent,
  );
  final base = ThemeData(useMaterial3: true, colorScheme: esquema, fontFamily: texto);
  TextStyle? condensada(TextStyle? s) => s?.copyWith(fontFamily: titular, fontWeight: FontWeight.w700, color: tinta, height: 1.0);
  final tipos = base.textTheme.copyWith(
    displaySmall: condensada(base.textTheme.displaySmall),
    headlineLarge: condensada(base.textTheme.headlineLarge),
    headlineMedium: condensada(base.textTheme.headlineMedium),
    headlineSmall: condensada(base.textTheme.headlineSmall),
    titleLarge: base.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700, fontSize: 21, letterSpacing: -.3, color: tinta),
    titleMedium: base.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
    labelLarge: base.textTheme.labelLarge?.copyWith(fontWeight: FontWeight.w700, fontSize: 16),
  );
  const pildora = StadiumBorder();
  return base.copyWith(
    scaffoldBackgroundColor: marfil,
    textTheme: tipos,
    appBarTheme: const AppBarTheme(backgroundColor: papel, foregroundColor: tinta, elevation: 0, scrolledUnderElevation: 0,
      titleTextStyle: TextStyle(fontFamily: titular, fontWeight: FontWeight.w700, fontSize: 26, color: arcilla)),
    filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(minimumSize: const Size(48, 52), shape: pildora,
      textStyle: const TextStyle(fontFamily: texto, fontWeight: FontWeight.w700, fontSize: 16), padding: const EdgeInsets.symmetric(horizontal: 22))),
    outlinedButtonTheme: OutlinedButtonThemeData(style: OutlinedButton.styleFrom(minimumSize: const Size(48, 48), shape: pildora,
      side: const BorderSide(color: control, width: 1.5), foregroundColor: tinta)),
    textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(minimumSize: const Size(48, 48), foregroundColor: arcilla,
      textStyle: const TextStyle(fontFamily: texto, fontWeight: FontWeight.w700, fontSize: 15))),
    iconButtonTheme: IconButtonThemeData(style: IconButton.styleFrom(minimumSize: const Size(48, 48))),
    cardTheme: CardThemeData(color: papel, elevation: 1.5, shadowColor: tinta.withValues(alpha: .25), margin: EdgeInsets.zero,
      clipBehavior: Clip.antiAlias, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16))),
    chipTheme: base.chipTheme.copyWith(shape: pildora, side: const BorderSide(color: borde, width: 1.5), backgroundColor: papel,
      selectedColor: arcilla, checkmarkColor: marfil, labelStyle: const TextStyle(fontFamily: texto, fontWeight: FontWeight.w700, color: tinta),
      secondaryLabelStyle: const TextStyle(fontFamily: texto, fontWeight: FontWeight.w700, color: marfil)),
    inputDecorationTheme: InputDecorationTheme(filled: true, fillColor: Colors.white,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: control, width: 1.5)),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: control, width: 1.5)),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: arcilla, width: 2))),
    progressIndicatorTheme: const ProgressIndicatorThemeData(color: arcilla, linearTrackColor: ocreTenue),
    dividerTheme: const DividerThemeData(color: borde, thickness: 1),
    snackBarTheme: const SnackBarThemeData(backgroundColor: tinta, contentTextStyle: TextStyle(color: marfil, fontFamily: texto)),
  );
}
