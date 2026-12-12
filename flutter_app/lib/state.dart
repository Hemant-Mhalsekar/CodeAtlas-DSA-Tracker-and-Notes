import 'dart:convert';

import 'package:material_ui/material_ui.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';
import 'home_widget_sync.dart';

/// App-wide state: the signed-in user, their token and the theme.
class AppState extends ChangeNotifier {
  AppState(this.prefs) : api = ApiClient(prefs) {
    api.token = prefs.getString(_tokenKey);
    final saved = prefs.getString(_userKey);
    if (saved != null) user = Map<String, dynamic>.from(jsonDecode(saved) as Map);
    themeMode = switch (prefs.getString(_themeKey)) {
      'light' => ThemeMode.light,
      'dark' => ThemeMode.dark,
      _ => ThemeMode.system,
    };
  }

  final SharedPreferences prefs;
  final ApiClient api;
  Json? user;
  ThemeMode themeMode = ThemeMode.system;

  static const _tokenKey = 'token';
  static const _userKey = 'user';
  static const _themeKey = 'theme';

  bool get signedIn => api.token != null;
  String get firstName {
    final name = (user?['displayName'] as String?)?.trim();
    return (name == null || name.isEmpty ? (user?['username'] as String? ?? '') : name).split(' ').first;
  }

  Future<void> signIn(String token, Json user) async {
    api.token = token;
    this.user = user;
    await prefs.setString(_tokenKey, token);
    await prefs.setString(_userKey, jsonEncode(user));
    notifyListeners();
  }

  /// Refreshes the user (and notices if the session was ended, e.g. "Log out everywhere").
  Future<void> refreshUser() async {
    try {
      final res = await api.get('/auth/me');
      user = Map<String, dynamic>.from(res.data['user'] as Map);
      await prefs.setString(_userKey, jsonEncode(user));
      notifyListeners();
    } on ApiException catch (e) {
      if (e.unauthorized) await signOut();
    }
  }

  Future<void> signOut() async {
    api.token = null;
    user = null;
    await prefs.remove(_tokenKey);
    await prefs.remove(_userKey);
    await api.clearCache();
    await clearHomeWidget();
    notifyListeners();
  }

  /// Bumped whenever the user changes data (logs a solve, edits a note) so open screens reload.
  int dataVersion = 0;

  void dataChanged() {
    dataVersion++;
    notifyListeners();
  }

  /// A newer release than this build, if there is one: {version, downloadUrl}.
  Json? update;
  UpdateStatus updateStatus = UpdateStatus.idle;
  DateTime? updateCheckedAt;

  /// Looks for a newer release: asks the CodeAtlas server, and GitHub directly if that fails.
  /// Automatic checks are quiet; [manual] ones also report "up to date" and failures.
  Future<void> checkForUpdate({bool manual = false}) async {
    if (appVersion == 'dev' || updateStatus == UpdateStatus.checking) return;
    updateStatus = UpdateStatus.checking;
    notifyListeners();
    Json? latest;
    try {
      final res = await api.get('/downloads/app/latest', cache: false);
      final l = (res.data as Map)['latest'];
      if (l is Map) latest = Map<String, dynamic>.from(l);
    } catch (_) {}
    if (latest == null) {
      try {
        final res = await http
            .get(Uri.parse('https://api.github.com/repos/Hemant-Mhalsekar/CodeAtlas-DSA-Tracker-and-Notes/releases?per_page=50'),
                headers: {'Accept': 'application/vnd.github+json'})
            .timeout(const Duration(seconds: 20));
        if (res.statusCode == 200) latest = latestAppRelease(jsonDecode(res.body) as List);
      } catch (_) {}
    }
    updateCheckedAt = DateTime.now();
    if (latest == null) {
      updateStatus = UpdateStatus.failed;
    } else if (isNewerVersion('${latest['version']}', appVersion)) {
      update = latest;
      updateStatus = UpdateStatus.available;
    } else {
      update = null;
      updateStatus = UpdateStatus.upToDate;
    }
    notifyListeners();
  }

  Future<void> setTheme(ThemeMode mode) async {
    themeMode = mode;
    await prefs.setString(_themeKey, mode.name);
    notifyListeners();
  }
}

enum UpdateStatus { idle, checking, upToDate, available, failed }

/// Gives every screen access to [AppState].
class AppScope extends InheritedNotifier<AppState> {
  const AppScope({super.key, required AppState state, required super.child}) : super(notifier: state);

  static AppState of(BuildContext context) => context.dependOnInheritedWidgetOfExactType<AppScope>()!.notifier!;
  static AppState read(BuildContext context) => context.getInheritedWidgetOfExactType<AppScope>()!.notifier!;
}
