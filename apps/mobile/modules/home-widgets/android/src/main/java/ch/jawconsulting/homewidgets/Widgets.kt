package ch.jawconsulting.homewidgets

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews

/** Gemeinsam: zeichnen beim Hinzufügen, nach einem Neustart und wenn sich die Grösse ändert. */
abstract class HomeWidget(private val kind: String) : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    ids.forEach { WidgetRenderer.draw(context, manager, it, kind) }
  }

  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
    WidgetRenderer.draw(context, manager, id, kind)
  }
}

class ShoppingWidget : HomeWidget("shopping")

class TodoWidget : HomeWidget("todo")

class QuickWidget : HomeWidget("quick")

internal object WidgetRenderer {
  // Masse aus hw_list.xml in dp: Rahmen oben und unten, Kopfzeile, Fusszeile, eine Zeile
  private const val FRAME = 24
  private const val HEADER = 44
  private const val FOOTER = 18
  private const val ROW = 28
  private const val MAX_ROWS = 12

  fun provider(kind: String): Class<out HomeWidget>? = when (kind) {
    "shopping" -> ShoppingWidget::class.java
    "todo" -> TodoWidget::class.java
    "quick" -> QuickWidget::class.java
    else -> null
  }

  fun refresh(context: Context, kind: String) {
    val provider = provider(kind) ?: return
    val manager = AppWidgetManager.getInstance(context)
    manager.getAppWidgetIds(ComponentName(context, provider)).forEach { draw(context, manager, it, kind) }
  }

  fun draw(context: Context, manager: AppWidgetManager, id: Int, kind: String) {
    val views = if (kind == "quick") {
      quick(context)
    } else {
      // Hochformat gilt MAX_HEIGHT; 0 = der Startbildschirm sagt nichts
      val height = manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0)
      list(context, kind, if (height > 0) height else 150)
    }
    manager.updateAppWidget(id, views)
  }

  fun list(context: Context, kind: String, heightDp: Int): RemoteViews {
    val shopping = kind == "shopping"
    val views = RemoteViews(context.packageName, R.layout.hw_list)
    val content = WidgetStore.get(context, kind)
    val title = context.getString(if (shopping) R.string.hw_shopping_name else R.string.hw_todo_name)

    views.setTextViewText(R.id.hw_title, title)
    views.setImageViewResource(R.id.hw_icon, if (shopping) R.drawable.hw_ic_cart else R.drawable.hw_ic_todo)
    views.setContentDescription(R.id.hw_add, context.getString(if (shopping) R.string.hw_shopping_add else R.string.hw_todo_add))
    views.setOnClickPendingIntent(R.id.hw_add, open(context, if (shopping) "eintragen?was=einkauf" else "eintragen?was=todo"))
    views.setOnClickPendingIntent(R.id.hw_root, open(context, if (shopping) "shopping" else "todo"))

    views.removeAllViews(R.id.hw_rows)
    val items = content?.items.orEmpty()
    val total = maxOf(content?.total ?: 0, items.size)
    if (items.isEmpty()) {
      val empty = context.getString(if (shopping) R.string.hw_shopping_empty else R.string.hw_todo_empty)
      views.setTextViewText(R.id.hw_message, content?.message ?: if (content == null) context.getString(R.string.hw_open_app) else empty)
      views.setViewVisibility(R.id.hw_message, View.VISIBLE)
      views.setViewVisibility(R.id.hw_rows, View.GONE)
      views.setViewVisibility(R.id.hw_count, View.GONE)
    } else {
      val space = ((heightDp - FRAME - HEADER - FOOTER) / ROW).coerceIn(1, MAX_ROWS)
      val shown = items.take(space)
      for (item in shown) {
        val row = RemoteViews(context.packageName, R.layout.hw_row)
        row.setTextViewText(R.id.hw_row_text, item)
        views.addView(R.id.hw_rows, row)
      }
      views.setTextViewText(R.id.hw_count, total.toString())
      views.setViewVisibility(R.id.hw_count, View.VISIBLE)
      views.setViewVisibility(R.id.hw_message, View.GONE)
      views.setViewVisibility(R.id.hw_rows, View.VISIBLE)
    }

    // Fusszeile: was nicht Platz hat und wie alt der Inhalt ist
    val hidden = if (items.isEmpty()) 0 else total - minOf(items.size, ((heightDp - FRAME - HEADER - FOOTER) / ROW).coerceIn(1, MAX_ROWS))
    val footer = listOfNotNull(
      if (hidden > 0) context.getString(R.string.hw_more, hidden) else null,
      content?.stand?.let { context.getString(R.string.hw_stand, it) }
    ).joinToString(" · ")
    views.setTextViewText(R.id.hw_footer, footer)
    views.setViewVisibility(R.id.hw_footer, if (footer.isEmpty()) View.GONE else View.VISIBLE)
    return views
  }

  fun quick(context: Context): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.hw_quick)
    views.setOnClickPendingIntent(R.id.hw_q_shopping, open(context, "eintragen?was=einkauf"))
    views.setOnClickPendingIntent(R.id.hw_q_todo, open(context, "eintragen?was=todo"))
    views.setOnClickPendingIntent(R.id.hw_q_task, open(context, "quick-add"))
    views.setOnClickPendingIntent(R.id.hw_q_event, open(context, "event"))
    return views
  }

  private fun open(context: Context, path: String): PendingIntent {
    // Die Adresse unterscheidet die PendingIntents, darum genügt requestCode 0
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse("haushaltsapp:///$path"))
      .setPackage(context.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }
}
