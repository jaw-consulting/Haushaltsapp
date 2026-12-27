package ch.jawconsulting.homewidgets

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.os.Build
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Verbindet die App mit den Widgets: Inhalt setzen und ein Widget zum Startbildschirm hinzufügen. */
class HomeWidgetsModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("HomeWidgets")

    // kind: "shopping" oder "todo"; json siehe src/lib/home-widgets.ts
    Function("setContent") { kind: String, json: String ->
      WidgetStore.set(context, kind, json)
      WidgetRenderer.refresh(context, kind)
    }

    Function("canPin") {
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
        AppWidgetManager.getInstance(context).isRequestPinAppWidgetSupported
    }

    Function("pin") { kind: String ->
      val provider = WidgetRenderer.provider(kind)
      if (provider == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
        false
      } else {
        AppWidgetManager.getInstance(context).requestPinAppWidget(ComponentName(context, provider), null, null)
      }
    }
  }
}
