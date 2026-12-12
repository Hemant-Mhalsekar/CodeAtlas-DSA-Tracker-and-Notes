import 'package:home_widget/home_widget.dart';

import 'api.dart';

/// The native provider in android_overlay/…/CodeAtlasWidgetProvider.kt.
const _provider = 'dev.codeatlas.codeatlas.CodeAtlasWidgetProvider';

/// Writes today's numbers for the home-screen widget and redraws it. Never throws.
Future<void> updateHomeWidget({required int due, required int streak, required int planDone, required int planTotal, String? next}) async {
  try {
    final now = DateTime.now();
    final hh = now.hour.toString().padLeft(2, '0');
    final mm = now.minute.toString().padLeft(2, '0');
    await HomeWidget.saveWidgetData<String>('due', '$due');
    await HomeWidget.saveWidgetData<String>('streak', '$streak');
    await HomeWidget.saveWidgetData<String>('plan', planTotal == 0 ? '–' : '$planDone/$planTotal');
    await HomeWidget.saveWidgetData<String>('next', next == null ? (planTotal > 0 && planDone == planTotal ? "Today's plan is done" : 'Nothing planned today') : 'Next: $next');
    await HomeWidget.saveWidgetData<String>('updated', '$hh:$mm');
    // For the widget's own background refresh (WidgetRefreshWorker.kt).
    await HomeWidget.saveWidgetData<String>('apiBase', apiBase);
    await HomeWidget.saveWidgetData<String>('client', 'android/$appVersion${appBuild > 0 ? '+$appBuild' : ''}');
    await HomeWidget.updateWidget(qualifiedAndroidName: _provider);
  } catch (_) {
    // Widgets are a nice-to-have; never let them break the app.
  }
}

/// Asks the launcher to add the widget (Android 8+, most launchers). Returns false if it can't.
Future<bool> pinHomeWidget() async {
  try {
    if (await HomeWidget.isRequestPinWidgetSupported() != true) return false;
    await HomeWidget.requestPinWidget(qualifiedAndroidName: _provider);
    return true;
  } catch (_) {
    return false;
  }
}

/// After signing out: the widget stops showing the old account's numbers.
Future<void> clearHomeWidget() async {
  try {
    for (final key in ['due', 'streak', 'plan']) {
      await HomeWidget.saveWidgetData<String>(key, '–');
    }
    await HomeWidget.saveWidgetData<String>('next', 'Open CodeAtlas to sign in');
    await HomeWidget.saveWidgetData<String>('updated', '');
    await HomeWidget.updateWidget(qualifiedAndroidName: _provider);
  } catch (_) {
    // Widgets are a nice-to-have; never let them break the app.
  }
}
