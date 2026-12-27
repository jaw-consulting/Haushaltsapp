package ch.jawconsulting.homewidgets

import android.content.Context
import org.json.JSONObject

/** Was ein Listen-Widget zeigt. Fehlt es, ist niemand angemeldet oder die App war noch nie offen. */
internal data class WidgetContent(val items: List<String>, val total: Int, val message: String?, val stand: String?)

internal object WidgetStore {
  private const val FILE = "ch.jawconsulting.homewidgets"

  fun set(context: Context, kind: String, json: String) {
    context.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().putString(kind, json).apply()
  }

  fun get(context: Context, kind: String): WidgetContent? {
    val raw = context.getSharedPreferences(FILE, Context.MODE_PRIVATE).getString(kind, null) ?: return null
    return try {
      val json = JSONObject(raw)
      val list = json.getJSONArray("items")
      val items = (0 until list.length()).map { list.getString(it) }
      WidgetContent(items, json.optInt("total", items.size), json.text("message"), json.text("stand"))
    } catch (_: Exception) {
      null
    }
  }

  private fun JSONObject.text(key: String): String? = if (isNull(key)) null else optString(key).ifEmpty { null }
}
