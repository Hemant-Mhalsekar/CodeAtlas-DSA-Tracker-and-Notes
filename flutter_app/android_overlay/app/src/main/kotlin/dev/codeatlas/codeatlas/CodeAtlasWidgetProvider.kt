package dev.codeatlas.codeatlas

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.SharedPreferences
import android.widget.RemoteViews
import es.antonborri.home_widget.HomeWidgetLaunchIntent
import es.antonborri.home_widget.HomeWidgetProvider

/**
 * Home-screen widget: cards due, streak, today's plan and the next problem.
 * The Flutter app writes the values (lib/home_widget_sync.dart) whenever it loads Today, and
 * [WidgetRefreshWorker] fetches fresh ones about every 30 minutes, so the widget stays current
 * without opening the app.
 */
class CodeAtlasWidgetProvider : HomeWidgetProvider() {
    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray,
        widgetData: SharedPreferences,
    ) {
        for (widgetId in appWidgetIds) appWidgetManager.updateAppWidget(widgetId, views(context, widgetData))
        WidgetRefreshWorker.schedule(context)
    }

    override fun onEnabled(context: Context) {
        super.onEnabled(context)
        WidgetRefreshWorker.schedule(context)
        WidgetRefreshWorker.refreshNow(context)
    }

    override fun onDisabled(context: Context) {
        super.onDisabled(context)
        WidgetRefreshWorker.cancel(context)
    }

    companion object {
        /** The file home_widget keeps widget data in (HomeWidgetPlugin.PREFERENCES). */
        const val DATA = "HomeWidgetPreferences"

        fun views(context: Context, data: SharedPreferences) =
            RemoteViews(context.packageName, R.layout.codeatlas_widget).apply {
                setTextViewText(R.id.widget_due, data.getString("due", "–"))
                setTextViewText(R.id.widget_streak, data.getString("streak", "–"))
                setTextViewText(R.id.widget_plan, data.getString("plan", "–"))
                setTextViewText(R.id.widget_next, data.getString("next", "Open CodeAtlas to load your day"))
                setTextViewText(R.id.widget_updated, data.getString("updated", ""))
                setOnClickPendingIntent(R.id.widget_root, HomeWidgetLaunchIntent.getActivity(context, MainActivity::class.java))
            }

        /** Redraws every CodeAtlas widget from the saved data. */
        fun redraw(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, CodeAtlasWidgetProvider::class.java))
            val data = context.getSharedPreferences(DATA, Context.MODE_PRIVATE)
            for (id in ids) manager.updateAppWidget(id, views(context, data))
        }
    }
}
