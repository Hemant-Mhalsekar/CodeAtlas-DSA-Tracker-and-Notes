import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

/// Where the CodeAtlas API lives. Override with `--dart-define=API_BASE=...`.
const String apiBase = String.fromEnvironment(
  'API_BASE',
  defaultValue: 'https://codeatlas-dsa-tracker-and-notes.vercel.app/api',
);

/// Set by the release build from pubspec.yaml (`--dart-define=APP_VERSION=1.0.0`).
const String appVersion = String.fromEnvironment('APP_VERSION', defaultValue: 'dev');

/// The CI run number the APK was built in (`--dart-define=APP_BUILD=57`), or 0.
const int appBuild = int.fromEnvironment('APP_BUILD');

const String repoUrl = 'https://github.com/Hemant-Mhalsekar/CodeAtlas-DSA-Tracker-and-Notes';

/// The newest published `app-v*` release with an APK, from GitHub's releases list.
Json? latestAppRelease(List<dynamic> releases) {
  Json? best;
  for (final r in releases.whereType<Map>()) {
    final m = RegExp(r'^app-v(\d+(?:\.\d+){0,3})$').firstMatch('${r['tag_name']}');
    if (m == null || r['draft'] == true || r['prerelease'] == true) continue;
    final apk = ((r['assets'] as List?) ?? const []).whereType<Map>().where((a) => a['name'] == 'codeatlas.apk').firstOrNull;
    if (apk == null) continue;
    final version = m.group(1)!;
    if (best != null && !isNewerVersion(version, best['version'] as String)) continue;
    best = {'version': version, 'downloadUrl': apk['browser_download_url'], 'notesUrl': r['html_url']};
  }
  return best;
}

/// True when version [a] (like 1.2.0) is newer than [b].
bool isNewerVersion(String a, String b) {
  final x = a.split('.').map((p) => int.tryParse(p) ?? 0).toList();
  final y = b.split('.').map((p) => int.tryParse(p) ?? 0).toList();
  for (var i = 0; i < (x.length > y.length ? x.length : y.length); i++) {
    final d = (i < x.length ? x[i] : 0) - (i < y.length ? y[i] : 0);
    if (d != 0) return d > 0;
  }
  return false;
}

const String websiteUrl = 'https://codeatlas-dsa-tracker-and-notes.vercel.app';

typedef Json = Map<String, dynamic>;

class ApiException implements Exception {
  ApiException(this.message, {this.status, this.offline = false});
  final String message;
  final int? status;
  final bool offline;

  bool get unauthorized => status == 401;

  @override
  String toString() => message;
}

/// A response, and whether it came from the copy saved on the phone (offline).
class ApiResult<T> {
  ApiResult(this.data, {this.fromCache = false});
  final T data;
  final bool fromCache;
}

/// Talks to the CodeAtlas API with the app's bearer token. GET responses can be saved on the
/// phone so the app keeps working offline; revision ratings made offline are queued and sent later.
class ApiClient {
  ApiClient(this._prefs);

  final SharedPreferences _prefs;
  final http.Client _http = http.Client();
  String? token;

  static const _cachePrefix = 'cache:';
  static const _pendingKey = 'pending_reviews';
  static const _timeout = Duration(seconds: 45); // the free server can take a while to wake up
  static const _postTimeout = Duration(seconds: 75); // AI answers can take up to a minute

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        if (token != null) 'Authorization': 'Bearer $token',
        // Lets the server's admin page see which app versions are in use.
        'X-CodeAtlas-Client': 'android/$appVersion${appBuild > 0 ? '+$appBuild' : ''}',
      };

  Uri _uri(String path, [Map<String, String>? query]) {
    final uri = Uri.parse('$apiBase$path');
    return query == null || query.isEmpty ? uri : uri.replace(queryParameters: query);
  }

  static bool _isNetworkError(Object e) =>
      e is SocketException || e is TimeoutException || e is http.ClientException || e is HandshakeException;

  dynamic _decode(http.Response res) {
    dynamic body;
    try {
      body = res.bodyBytes.isEmpty ? null : jsonDecode(utf8.decode(res.bodyBytes));
    } on FormatException {
      body = null; // e.g. an HTML error page while the server restarts
    }
    if (res.statusCode >= 200 && res.statusCode < 300) return body;
    final message = body is Map && body['error'] is String ? body['error'] as String : 'Something went wrong (${res.statusCode}).';
    throw ApiException(message, status: res.statusCode);
  }

  /// The copy of a GET saved on the phone, if any. Screens show it straight away and then refresh,
  /// so the app opens instantly even while the free server is waking up.
  dynamic peek(String path, {Map<String, String>? query}) {
    final saved = _prefs.getString('$_cachePrefix${_uri(path, query)}');
    if (saved == null) return null;
    try {
      return jsonDecode(saved);
    } catch (_) {
      return null;
    }
  }

  /// Starts waking the server (it sleeps when idle) without waiting for it.
  void warmUp() {
    _http.get(_uri('/health')).timeout(_timeout).then((_) {}, onError: (_) {});
  }

  /// GET, saving the result for offline use when [cache] is true.
  Future<ApiResult<dynamic>> get(String path, {Map<String, String>? query, bool cache = true}) async {
    final uri = _uri(path, query);
    final key = '$_cachePrefix$uri';
    try {
      final res = await _http.get(uri, headers: _headers).timeout(_timeout);
      final data = _decode(res);
      if (cache) await _prefs.setString(key, jsonEncode(data));
      return ApiResult(data);
    } catch (e) {
      if (!_isNetworkError(e)) rethrow;
      final saved = cache ? _prefs.getString(key) : null;
      if (saved != null) return ApiResult(jsonDecode(saved), fromCache: true);
      throw ApiException("You're offline and this hasn't been saved on the phone yet.", offline: true);
    }
  }

  Future<dynamic> send(String method, String path, [Object? body]) async {
    final uri = _uri(path);
    final encoded = body == null ? null : jsonEncode(body);
    try {
      final http.Response res;
      switch (method) {
        case 'POST':
          res = await _http.post(uri, headers: _headers, body: encoded).timeout(_postTimeout);
        case 'PATCH':
          res = await _http.patch(uri, headers: _headers, body: encoded).timeout(_timeout);
        case 'DELETE':
          res = await _http.delete(uri, headers: _headers).timeout(_timeout);
        default:
          throw ArgumentError(method);
      }
      return _decode(res);
    } catch (e) {
      if (_isNetworkError(e)) throw ApiException("Couldn't reach CodeAtlas. Check your connection.", offline: true);
      rethrow;
    }
  }

  /// POSTs raw bytes (a voice note) and returns the decoded JSON reply.
  Future<dynamic> upload(String path, Map<String, String> query, List<int> bytes, String contentType) async {
    try {
      final res = await _http
          .post(_uri(path, query), headers: {..._headers, 'Content-Type': contentType}, body: bytes)
          .timeout(const Duration(seconds: 90));
      return _decode(res);
    } catch (e) {
      if (_isNetworkError(e)) throw ApiException("Couldn't reach CodeAtlas. Check your connection.", offline: true);
      rethrow;
    }
  }

  /// GETs raw bytes (a voice note's audio).
  Future<List<int>> download(String path) async {
    try {
      final res = await _http.get(_uri(path), headers: {if (token != null) 'Authorization': 'Bearer $token'}).timeout(const Duration(seconds: 90));
      if (res.statusCode >= 200 && res.statusCode < 300) return res.bodyBytes;
      _decode(res);
      throw ApiException('Something went wrong (${res.statusCode}).', status: res.statusCode);
    } catch (e) {
      if (_isNetworkError(e)) throw ApiException("Couldn't reach CodeAtlas. Check your connection.", offline: true);
      rethrow;
    }
  }

  Future<dynamic> post(String path, [Object? body]) => send('POST', path, body ?? const {});
  Future<dynamic> patch(String path, Object body) => send('PATCH', path, body);
  Future<dynamic> delete(String path) => send('DELETE', path);

  /// Removes everything saved on the phone (on sign-out).
  Future<void> clearCache() async {
    for (final k in _prefs.getKeys().where((k) => k.startsWith(_cachePrefix)).toList()) {
      await _prefs.remove(k);
    }
    await _prefs.remove(_pendingKey);
  }

  // ---- Revision ratings, with an offline queue ----

  List<Json> _pending() {
    final raw = _prefs.getString(_pendingKey);
    if (raw == null) return [];
    try {
      return (jsonDecode(raw) as List).cast<Json>();
    } catch (_) {
      return [];
    }
  }

  int get pendingReviews => _pending().length;

  /// Sends a rating, or keeps it on the phone if offline. Returns true if it was sent now.
  Future<bool> review(String id, String rating) async {
    try {
      await post('/revision/$id/review', {'rating': rating});
      return true;
    } on ApiException catch (e) {
      if (!e.offline && (e.status ?? 500) < 500) rethrow;
      final list = _pending()..removeWhere((p) => p['id'] == id);
      list.add({'id': id, 'rating': rating, 'at': DateTime.now().millisecondsSinceEpoch});
      await _prefs.setString(_pendingKey, jsonEncode(list));
      return false;
    }
  }

  /// Sends ratings saved while offline. Returns how many went through.
  Future<int> flushPendingReviews() async {
    var sent = 0;
    for (final p in _pending()) {
      try {
        await post('/revision/${p['id']}/review', {'rating': p['rating']});
        sent++;
      } on ApiException catch (e) {
        if (e.offline || (e.status ?? 500) >= 500 || e.unauthorized) break; // try again later
        // Any other error (e.g. the problem was deleted): drop it.
      }
      final rest = _pending()..removeWhere((x) => x['id'] == p['id'] && x['at'] == p['at']);
      await _prefs.setString(_pendingKey, jsonEncode(rest));
    }
    return sent;
  }
}
