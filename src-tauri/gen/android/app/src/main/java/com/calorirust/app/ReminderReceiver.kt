package com.calorirust.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat

class ReminderReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val title = intent.getStringExtra(EXTRA_TITLE)?.takeIf { it.isNotBlank() } ?: "Calorust"
    val body = intent.getStringExtra(EXTRA_BODY)?.takeIf { it.isNotBlank() } ?: return
    val notifId = intent.getIntExtra(EXTRA_ID, 2001)
    showNotification(context, notifId, title, body)
  }

  companion object {
    const val CHANNEL_ID = "calorust_reminders"
    const val EXTRA_ID = "notif_id"
    const val EXTRA_TITLE = "notif_title"
    const val EXTRA_BODY = "notif_body"

    fun ensureChannel(context: Context) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channel = NotificationChannel(
          CHANNEL_ID,
          "Calorust Reminders",
          NotificationManager.IMPORTANCE_DEFAULT,
        ).apply {
          description = "Calorie and macro reminders"
        }
        manager.createNotificationChannel(channel)
      }
    }

    fun showNotification(context: Context, id: Int, title: String, body: String) {
      ensureChannel(context)
      val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
      }
      val pendingIntent = if (launchIntent != null) {
        PendingIntent.getActivity(
          context,
          id,
          launchIntent,
          PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
      } else {
        null
      }

      val notification = NotificationCompat.Builder(context, CHANNEL_ID)
        .setSmallIcon(R.mipmap.ic_launcher)
        .setContentTitle(title)
        .setContentText(body)
        .setStyle(NotificationCompat.BigTextStyle().bigText(body))
        .setAutoCancel(true)
        .setPriority(NotificationCompat.PRIORITY_DEFAULT)
        .apply {
          if (pendingIntent != null) setContentIntent(pendingIntent)
        }
        .build()

      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      manager.notify(id, notification)
    }
  }
}
