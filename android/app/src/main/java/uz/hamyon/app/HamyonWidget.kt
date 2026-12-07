package uz.hamyon.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject

/** Бош экран виджети: бугунги ва ойлик чиқим, бюджет қолдиғи. Маълумотни илова очилганда JS юборади. */
class HamyonWidget : AppWidgetProvider() {

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        val views = build(context)
        for (id in appWidgetIds) appWidgetManager.updateAppWidget(id, views)
    }

    companion object {
        private const val PREFS = "hamyon_widget"

        fun save(ctx: Context, json: String) {
            ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("w", json).apply()
            val manager = AppWidgetManager.getInstance(ctx)
            val ids = manager.getAppWidgetIds(ComponentName(ctx, HamyonWidget::class.java))
            if (ids.isNotEmpty()) {
                val views = build(ctx)
                for (id in ids) manager.updateAppWidget(id, views)
            }
        }

        fun build(ctx: Context): RemoteViews {
            val views = RemoteViews(ctx.packageName, R.layout.widget_hamyon)
            val raw = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("w", "{}") ?: "{}"
            val o = try { JSONObject(raw) } catch (e: Exception) { JSONObject() }
            views.setTextViewText(R.id.wToday, o.optString("today", "—"))
            views.setTextViewText(R.id.wMonth, "Ой чиқими: " + o.optString("month", "—"))
            views.setTextViewText(R.id.wIn, "Ой кирими: " + o.optString("monthIn", "—"))
            val budget = o.optString("budget", "")
            views.setTextViewText(R.id.wBudget, budget)
            views.setViewVisibility(R.id.wBudget, if (budget.isEmpty()) View.GONE else View.VISIBLE)
            val open = Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            val pi = PendingIntent.getActivity(ctx, 0, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            views.setOnClickPendingIntent(R.id.wRoot, pi)
            return views
        }
    }
}
