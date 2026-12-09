import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';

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

  /// Asks the server for the newest app release. Quietly does nothing offline or on dev builds.
  Future<void> checkForUpdate() async {
    if (appVersion == 'dev') return;
    try {
      final res = await api.get('/downloads/app/latest', cache: false);
      final latest = (res.data as Map)['latest'];
      if (latest is Map && isNewerVersion('${latest['version']}', appVersion)) {
        update = Map<String, dynamic>.from(latest);
        notifyListeners();
      }
    } catch (_) {}
  }

  Future<void> setTheme(ThemeMode mode) async {
    themeMode = mode;
    await prefs.setString(_themeKey, mode.name);
    notifyListeners();
  }
}

/// Gives every screen access to [AppState].
class AppScope extends InheritedNotifier<AppState> {
  const AppScope({super.key, required AppState state, required super.child}) : super(notifier: state);

  static AppState of(BuildContext context) => context.dependOnInheritedWidgetOfExactType<AppScope>()!.notifier!;
  static AppState read(BuildContext context) => context.getInheritedWidgetOfExactType<AppScope>()!.notifier!;
}
