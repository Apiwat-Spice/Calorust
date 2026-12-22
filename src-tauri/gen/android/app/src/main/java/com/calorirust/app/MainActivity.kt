package com.calorirust.app

import android.Manifest
import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)

    val contentView = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(contentView) { view, windowInsets ->
      val bars = windowInsets.getInsets(
        WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
      )
      view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
      WindowInsetsCompat.Builder(windowInsets)
        .setInsets(WindowInsetsCompat.Type.systemBars(), Insets.NONE)
        .setInsets(WindowInsetsCompat.Type.displayCutout(), Insets.NONE)
        .build()
    }
    ViewCompat.requestApplyInsets(contentView)

    if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
      ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.CAMERA), 1001)
    }
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    webView.addJavascriptInterface(NativeBrowserBridge(), "CaloriRustNative")
  }

  private inner class NativeBrowserBridge {
    @JavascriptInterface
    fun openExternalUrl(url: String) {
      val trimmed = url.trim()
      if (!trimmed.startsWith("https://") && !trimmed.startsWith("http://")) {
        return
      }
      runOnUiThread {
        try {
          val intent = Intent(Intent.ACTION_VIEW, Uri.parse(trimmed)).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          }
          startActivity(intent)
        } catch (_: Exception) {
          // Ignore if no browser handler is installed
        }
      }
    }

    @JavascriptInterface
    fun requestNotificationPermission() {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        if (ContextCompat.checkSelfPermission(
            this@MainActivity,
            Manifest.permission.POST_NOTIFICATIONS,
          ) != PackageManager.PERMISSION_GRANTED
        ) {
          runOnUiThread {
            ActivityCompat.requestPermissions(
              this@MainActivity,
              arrayOf(Manifest.permission.POST_NOTIFICATIONS),
              1002,
            )
          }
        }
      }
    }

    @JavascriptInterface
    fun sendNotificationNow(title: String, body: String) {
      ReminderReceiver.showNotification(this@MainActivity, 2099, title, body)
    }

    @JavascriptInterface
    fun scheduleNotifications(payloadJson: String) {
      val alarmManager = getSystemService(Context.ALARM_SERVICE) as AlarmManager
      // Cancel previous scheduled reminder slots (2001..2010)
      for (slotId in 2001..2010) {
        val cancelIntent = Intent(this@MainActivity, ReminderReceiver::class.java)
        val pending = PendingIntent.getBroadcast(
          this@MainActivity,
          slotId,
          cancelIntent,
          PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE,
        )
        if (pending != null) {
          alarmManager.cancel(pending)
          pending.cancel()
        }
      }

      try {
        val root = JSONObject(payloadJson)
        if (!root.optBoolean("enabled", false)) return
        val items = root.optJSONArray("items") ?: JSONArray()
        val now = System.currentTimeMillis()

        for (i in 0 until items.length()) {
          val item = items.optJSONObject(i) ?: continue
          val id = item.optInt("id", 2001 + i)
          val title = item.optString("title", "Calorust")
          val body = item.optString("body", "")
          if (body.isBlank()) continue

          val triggerAtMillis = if (item.has("delayHours")) {
            val hours = item.optLong("delayHours", 24L).coerceAtLeast(1L)
            now + hours * 3_600_000L
          } else {
            val hour = item.optInt("hour", 12).coerceIn(0, 23)
            val minute = item.optInt("minute", 0).coerceIn(0, 59)
            val cal = Calendar.getInstance().apply {
              set(Calendar.HOUR_OF_DAY, hour)
              set(Calendar.MINUTE, minute)
              set(Calendar.SECOND, 0)
              set(Calendar.MILLISECOND, 0)
              if (timeInMillis <= now) {
                add(Calendar.DAY_OF_YEAR, 1)
              }
            }
            cal.timeInMillis
          }

          val intent = Intent(this@MainActivity, ReminderReceiver::class.java).apply {
            putExtra(ReminderReceiver.EXTRA_ID, id)
            putExtra(ReminderReceiver.EXTRA_TITLE, title)
            putExtra(ReminderReceiver.EXTRA_BODY, body)
          }
          val pending = PendingIntent.getBroadcast(
            this@MainActivity,
            id,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
          )

          if (item.optBoolean("repeatingDaily", false)) {
            alarmManager.setInexactRepeating(
              AlarmManager.RTC_WAKEUP,
              triggerAtMillis,
              AlarmManager.INTERVAL_DAY,
              pending,
            )
          } else {
            alarmManager.set(AlarmManager.RTC_WAKEUP, triggerAtMillis, pending)
          }
        }
      } catch (_: Exception) {
        // Ignore malformed schedule payload
      }
    }
  }
}
