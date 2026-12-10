import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'reminders.dart';
import 'screens/login_screen.dart';
import 'screens/shell.dart';
import 'state.dart';
import 'ui.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Draw behind the status and navigation bars so they take the app's colours instead of Android's default.
  SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
  final prefs = await SharedPreferences.getInstance();
  // Re-arm the daily reminder (and pick up a changed time zone); never block start-up on it.
  Reminders.instance.reschedule(prefs).catchError((_) {});
  final state = AppState(prefs);
  state.api.warmUp();
  runApp(CodeAtlasApp(state: state));
}

/// Transparent system bars with icons that suit the theme.
SystemUiOverlayStyle systemBars(Brightness brightness) {
  final dark = brightness == Brightness.dark;
  final icons = dark ? Brightness.light : Brightness.dark;
  return SystemUiOverlayStyle(
    statusBarColor: Colors.transparent,
    statusBarIconBrightness: icons,
    statusBarBrightness: brightness,
    systemNavigationBarColor: Colors.transparent,
    systemNavigationBarDividerColor: Colors.transparent,
    systemNavigationBarIconBrightness: icons,
    systemNavigationBarContrastEnforced: false,
  );
}

ThemeData buildTheme(Brightness brightness) {
  final t = buildAppTheme(brightness);
  return t.copyWith(appBarTheme: t.appBarTheme.copyWith(systemOverlayStyle: systemBars(brightness)));
}

// Built once: a new ThemeData on every rebuild would make the whole app redraw.
final _lightTheme = buildTheme(Brightness.light);
final _darkTheme = buildTheme(Brightness.dark);

class CodeAtlasApp extends StatelessWidget {
  const CodeAtlasApp({super.key, required this.state});
  final AppState state;

  @override
  Widget build(BuildContext context) {
    return AppScope(
      state: state,
      child: ListenableBuilder(
        listenable: state,
        builder: (context, _) => MaterialApp(
          title: 'CodeAtlas',
          debugShowCheckedModeBanner: false,
          theme: _lightTheme,
          darkTheme: _darkTheme,
          themeMode: state.themeMode,
          builder: (context, child) => AnnotatedRegion<SystemUiOverlayStyle>(
            value: systemBars(Theme.of(context).brightness),
            child: child ?? const SizedBox.shrink(),
          ),
          home: state.signedIn ? const HomeShell() : const LoginScreen(),
        ),
      ),
    );
  }
}
