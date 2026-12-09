package dev.codeatlas.codeatlas

import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.SharedPreferences
import android.widget.RemoteViews
import es.antonborri.home_widget.HomeWidgetLaunchIntent
import es.antonborri.home_widget.HomeWidgetProvider

/**
 * Home-screen widget: cards due, streak, today's plan and the next problem.
 * The Flutter app writes the values (lib/home_widget.dart) whenever it loads Today.
 */
class CodeAtlasWidgetProvider : HomeWidgetProvider() {
    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray,
        widgetData: SharedPreferences,
    ) {
        for (widgetId in appWidgetIds) {
            val views = RemoteViews(context.packageName, R.layout.codeatlas_widget).apply {
                setTextViewText(R.id.widget_due, widgetData.getString("due", "–"))
                setTextViewText(R.id.widget_streak, widgetData.getString("streak", "–"))
                setTextViewText(R.id.widget_plan, widgetData.getString("plan", "–"))
                setTextViewText(R.id.widget_next, widgetData.getString("next", "Open CodeAtlas to load your day"))
                setTextViewText(R.id.widget_updated, widgetData.getString("updated", ""))
                setOnClickPendingIntent(R.id.widget_root, HomeWidgetLaunchIntent.getActivity(context, MainActivity::class.java))
            }
            appWidgetManager.updateAppWidget(widgetId, views)
        }
    }
}
