package dev.codeatlas.codeatlas

import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.TimeUnit

/**
 * Fetches the widget's numbers from the server (GET /api/stats/widget) in the background and
 * redraws the widget. Uses the token and server address the app saved; does nothing when signed out.
 */
class WidgetRefreshWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        val data = applicationContext.getSharedPreferences(CodeAtlasWidgetProvider.DATA, Context.MODE_PRIVATE)
        // shared_preferences stores the app's values in this file with a "flutter." prefix.
        val flutter = applicationContext.getSharedPreferences("FlutterSharedPreferences", Context.MODE_PRIVATE)
        val token = flutter.getString("flutter.token", null)
        if (token.isNullOrBlank()) {
            // Signed out: don't keep showing the last account's numbers.
            showSignedOut(data)
            return Result.success()
        }
        val base = data.getString("apiBase", null) ?: return Result.success()
        val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
        var conn: HttpURLConnection? = null
        return try {
            conn = URL("$base/stats/widget?today=${URLEncoder.encode(today, "UTF-8")}").openConnection() as HttpURLConnection
            // The free server can take up to a minute to wake up.
            conn.connectTimeout = 60_000
            conn.readTimeout = 60_000
            conn.setRequestProperty("Authorization", "Bearer $token")
            conn.setRequestProperty("Accept", "application/json")
            data.getString("client", null)?.let { conn.setRequestProperty("X-CodeAtlas-Client", it) }
            when (conn.responseCode) {
                200 -> {
                    // While the server wakes up it can answer with a web page instead of JSON: try again later.
                    val j = JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
                    val total = j.optInt("planTotal", 0)
                    val done = j.optInt("planDone", 0)
                    val next = if (j.isNull("next")) null else j.optString("next").take(80)
                    data.edit()
                        .putString("due", j.optInt("due", 0).toString())
                        .putString("streak", j.optInt("streak", 0).toString())
                        .putString("plan", if (total == 0) "–" else "$done/$total")
                        .putString("next", next?.let { "Next: $it" } ?: if (total > 0 && done == total) "Today's plan is done" else "Nothing planned today")
                        .putString("updated", SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date()))
                        .apply()
                    CodeAtlasWidgetProvider.redraw(applicationContext)
                    Result.success()
                }
                401 -> {
                    // The session ended (logged out everywhere): say so instead of showing old numbers.
                    showSignedOut(data)
                    Result.success()
                }
                in 500..599 -> if (runAttemptCount < 3) Result.retry() else Result.success()
                else -> Result.success()
            }
        } catch (e: Exception) {
            // Offline, timeout or a waking server: retry a few times, then wait for the next run.
            if (runAttemptCount < 3) Result.retry() else Result.success()
        } finally {
            conn?.disconnect()
        }
    }

    private fun showSignedOut(data: android.content.SharedPreferences) {
        data.edit()
            .putString("due", "–").putString("streak", "–").putString("plan", "–")
            .putString("next", "Open CodeAtlas to sign in").putString("updated", "")
            .apply()
        CodeAtlasWidgetProvider.redraw(applicationContext)
    }

    companion object {
        private const val PERIODIC = "codeatlas-widget-refresh"
        private const val NOW = "codeatlas-widget-refresh-now"
        private val online = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

        /** About every 30 minutes while a widget is on the home screen (Android may batch it). */
        fun schedule(context: Context) {
            val request = PeriodicWorkRequestBuilder<WidgetRefreshWorker>(30, TimeUnit.MINUTES).setConstraints(online).build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP, request)
        }

        fun refreshNow(context: Context) {
            val request = OneTimeWorkRequestBuilder<WidgetRefreshWorker>().setConstraints(online).build()
            WorkManager.getInstance(context).enqueueUniqueWork(NOW, ExistingWorkPolicy.REPLACE, request)
        }

        fun cancel(context: Context) {
            WorkManager.getInstance(context).cancelUniqueWork(PERIODIC)
            WorkManager.getInstance(context).cancelUniqueWork(NOW)
        }
    }
}
