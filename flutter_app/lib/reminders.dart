import 'package:material_ui/material_ui.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:timezone/timezone.dart' as tz;

/// Phone notifications: the daily revision reminder and the focus timer's alarm.
///
/// Both are scheduled on the phone, so they work without the internet. The daily reminder's
/// text uses the number of due cards from the last time the app loaded Today.
class Reminders {
  Reminders._();
  static final instance = Reminders._();

  final _plugin = FlutterLocalNotificationsPlugin();
  bool _ready = false;

  static const _dailyId = 1;
  static const _focusId = 2;
  static const _enabledKey = 'reminder_enabled';
  static const _hourKey = 'reminder_hour';
  static const _minuteKey = 'reminder_minute';
  static const _dueKey = 'reminder_due';

  static const _dailyDetails = NotificationDetails(
    android: AndroidNotificationDetails(
      'daily_revision',
      'Daily revision reminder',
      channelDescription: 'A daily nudge to revise the problems that are due.',
      icon: 'ic_stat_codeatlas',
      color: Color(0xFF6440D6),
    ),
  );

  static const _focusDetails = NotificationDetails(
    android: AndroidNotificationDetails(
      'focus_timer',
      'Focus timer',
      channelDescription: 'Tells you when a focus session ends.',
      icon: 'ic_stat_codeatlas',
      color: Color(0xFF6440D6),
      importance: Importance.high,
      priority: Priority.high,
    ),
  );

  Future<void> init() async {
    if (_ready) return;
    await _plugin.initialize(settings: const InitializationSettings(android: AndroidInitializationSettings('ic_stat_codeatlas')));
    _ready = true;
  }

  /// Asks for notification permission (Android 13+). Returns false if the user said no.
  Future<bool> requestPermission() async {
    await init();
    final android = _plugin.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
    return await android?.requestNotificationsPermission() ?? true;
  }

  // ---- Daily reminder ----

  bool enabled(SharedPreferences prefs) => prefs.getBool(_enabledKey) ?? false;
  TimeOfDay time(SharedPreferences prefs) => TimeOfDay(hour: prefs.getInt(_hourKey) ?? 20, minute: prefs.getInt(_minuteKey) ?? 0);

  Future<void> setDaily(SharedPreferences prefs, {required bool enabled, TimeOfDay? at}) async {
    await prefs.setBool(_enabledKey, enabled);
    if (at != null) {
      await prefs.setInt(_hourKey, at.hour);
      await prefs.setInt(_minuteKey, at.minute);
    }
    await reschedule(prefs);
  }

  /// Called after Today loads, so the reminder mentions how many cards are due.
  Future<void> updateDueCount(SharedPreferences prefs, int due) async {
    if (prefs.getInt(_dueKey) == due) return;
    await prefs.setInt(_dueKey, due);
    if (enabled(prefs)) await reschedule(prefs);
  }

  Future<void> reschedule(SharedPreferences prefs) async {
    await init();
    await _plugin.cancel(id: _dailyId);
    if (!enabled(prefs)) return;
    final at = time(prefs);
    final now = DateTime.now();
    var next = DateTime(now.year, now.month, now.day, at.hour, at.minute);
    if (!next.isAfter(now)) next = next.add(const Duration(days: 1));
    final due = prefs.getInt(_dueKey) ?? 0;
    await _plugin.zonedSchedule(
      id: _dailyId,
      title: due > 0 ? 'Time to revise' : 'Keep your streak going',
      body: due > 0
          ? '$due problem${due == 1 ? ' is' : 's are'} due. A few minutes of flashcards keeps them fresh.'
          : 'Solve or revise one problem today.',
      // Scheduled in UTC and repeated daily at that time (no time-zone database needed).
      scheduledDate: tz.TZDateTime.from(next, tz.UTC),
      notificationDetails: _dailyDetails,
      androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
      matchDateTimeComponents: DateTimeComponents.time,
    );
  }

  // ---- Focus timer ----

  Future<void> scheduleFocusEnd(DateTime end, String label) async {
    await init();
    await _plugin.cancel(id: _focusId);
    await _plugin.zonedSchedule(
      id: _focusId,
      title: 'Focus session done',
      body: '$label is over. Take a short break, then log what you solved.',
      scheduledDate: tz.TZDateTime.from(end, tz.UTC),
      notificationDetails: _focusDetails,
      // On time if Android lets us use exact alarms ("Alarms & reminders"); otherwise within a few minutes.
      androidScheduleMode: await _canBeExact() ? AndroidScheduleMode.exactAllowWhileIdle : AndroidScheduleMode.inexactAllowWhileIdle,
    );
  }

  Future<bool> _canBeExact() async {
    final android = _plugin.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
    try {
      return await android?.canScheduleExactNotifications() ?? false;
    } catch (_) {
      return false;
    }
  }

  Future<void> cancelFocus() async {
    await init();
    await _plugin.cancel(id: _focusId);
  }
}
