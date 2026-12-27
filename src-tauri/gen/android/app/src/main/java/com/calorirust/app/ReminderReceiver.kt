package com.calorirust.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.database.sqlite.SQLiteDatabase
import android.os.Build
import androidx.core.app.NotificationCompat
import org.json.JSONObject
import java.io.File
import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.roundToLong

data class NutritionValues(
  val calories: Double,
  val carbsG: Double,
  val proteinG: Double,
  val fatG: Double,
) {
  companion object {
    val ZERO = NutritionValues(0.0, 0.0, 0.0, 0.0)
  }
}

data class ReminderContext(
  val lang: String,
  val scheduledDate: String,
  val metrics: List<String>,
  val goal: NutritionValues?,
  val totals: NutritionValues?,
)

data class DeficitSummary(
  val hasDeficit: Boolean,
  val body: String,
)

object ReminderDeficitCalculator {
  private val DEFAULT_METRICS = listOf("calories", "carbs", "protein", "fat")

  fun resolveTotalsForDate(
    fireDate: String,
    dbTotals: NutritionValues?,
    savedContext: ReminderContext?,
  ): NutritionValues {
    if (dbTotals != null) return dbTotals
    if (savedContext != null && savedContext.scheduledDate == fireDate && savedContext.totals != null) {
      return savedContext.totals
    }
    return NutritionValues.ZERO
  }

  fun buildDeficitSummary(
    goal: NutritionValues?,
    totals: NutritionValues,
    metrics: List<String>,
    lang: String,
  ): DeficitSummary {
    val activeMetrics = if (metrics.isNotEmpty()) metrics else DEFAULT_METRICS
    val isEn = lang == "en"

    if (goal == null) {
      return DeficitSummary(
        hasDeficit = true,
        body = if (isEn) {
          "Log your meals today to stay on top of your calorie & macro goals."
        } else {
          "อย่าลืมบันทึกอาหารวันนี้เพื่อติดตามแคลอรี่และสารอาหารให้ครบเป้านะครับ"
        },
      )
    }

    val parts = mutableListOf<String>()
    val numFmt = NumberFormat.getIntegerInstance(Locale.US)

    if (activeMetrics.contains("calories")) {
      val rem = (goal.calories - totals.calories).roundToLong()
      if (rem > 0L) {
        val formatted = numFmt.format(rem)
        parts.add(if (isEn) "Calories $formatted kcal" else "แคลอรี่ $formatted kcal")
      }
    }
    if (activeMetrics.contains("protein")) {
      val rem = (goal.proteinG - totals.proteinG).roundToLong()
      if (rem > 0L) {
        parts.add(if (isEn) "Protein ${rem}g" else "โปรตีน $rem ก.")
      }
    }
    if (activeMetrics.contains("carbs")) {
      val rem = (goal.carbsG - totals.carbsG).roundToLong()
      if (rem > 0L) {
        parts.add(if (isEn) "Carbs ${rem}g" else "คาร์บ $rem ก.")
      }
    }
    if (activeMetrics.contains("fat")) {
      val rem = (goal.fatG - totals.fatG).roundToLong()
      if (rem > 0L) {
        parts.add(if (isEn) "Fat ${rem}g" else "ไขมัน $rem ก.")
      }
    }

    if (parts.isEmpty()) {
      return DeficitSummary(
        hasDeficit = false,
        body = if (isEn) {
          "Great job! You've hit all your selected nutrition targets today."
        } else {
          "เยี่ยมมาก! วันนี้คุณกินครบทุกเป้าหมายที่เลือกไว้แล้ว"
        },
      )
    }

    val prefix = if (isEn) "Still needed today: " else "วันนี้ยังขาด: "
    return DeficitSummary(
      hasDeficit = true,
      body = "$prefix${parts.joinToString(" · ")}",
    )
  }
}

class ReminderReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val title = intent.getStringExtra(EXTRA_TITLE)?.takeIf { it.isNotBlank() } ?: "Calorust"
    val fallbackBody = intent.getStringExtra(EXTRA_BODY).orEmpty()
    val notifId = intent.getIntExtra(EXTRA_ID, 2001)
    val dynamicDeficit = intent.getBooleanExtra(EXTRA_DYNAMIC_DEFICIT, false)
    val onlyIfDeficit = intent.getBooleanExtra(EXTRA_ONLY_IF_DEFICIT, false)

    if (!dynamicDeficit) {
      if (fallbackBody.isBlank()) return
      showNotification(context, notifId, title, fallbackBody)
      return
    }

    val fireDate = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
    val savedContext = loadReminderContext(context)
    val dbSnapshot = readTodaySnapshotFromDb(context, fireDate)

    val goal = dbSnapshot?.goal ?: savedContext?.goal
    val totals = ReminderDeficitCalculator.resolveTotalsForDate(
      fireDate = fireDate,
      dbTotals = dbSnapshot?.totals,
      savedContext = savedContext,
    )
    val lang = savedContext?.lang ?: "th"
    val metrics = savedContext?.metrics ?: emptyList()

    val summary = ReminderDeficitCalculator.buildDeficitSummary(
      goal = goal,
      totals = totals,
      metrics = metrics,
      lang = lang,
    )

    if (onlyIfDeficit && !summary.hasDeficit) {
      return
    }

    showNotification(context, notifId, title, summary.body)
  }

  private data class DbTodaySnapshot(
    val goal: NutritionValues?,
    val totals: NutritionValues,
  )

  private fun loadReminderContext(context: Context): ReminderContext? {
    return try {
      val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      val raw = prefs.getString(PREF_CONTEXT_JSON, null) ?: return null
      val obj = JSONObject(raw)
      val lang = obj.optString("lang", "th")
      val scheduledDate = obj.optString("scheduledDate", "")
      val metricsArr = obj.optJSONArray("metrics")
      val metrics = mutableListOf<String>()
      if (metricsArr != null) {
        for (i in 0 until metricsArr.length()) {
          val m = metricsArr.optString(i, "")
          if (m.isNotBlank()) metrics.add(m)
        }
      }
      val goalObj = obj.optJSONObject("goal")
      val goal = if (goalObj != null) {
        NutritionValues(
          calories = goalObj.optDouble("calories", 0.0),
          carbsG = goalObj.optDouble("carbsG", 0.0),
          proteinG = goalObj.optDouble("proteinG", 0.0),
          fatG = goalObj.optDouble("fatG", 0.0),
        )
      } else {
        null
      }
      val totalsObj = obj.optJSONObject("totals")
      val totals = if (totalsObj != null) {
        NutritionValues(
          calories = totalsObj.optDouble("calories", 0.0),
          carbsG = totalsObj.optDouble("carbsG", 0.0),
          proteinG = totalsObj.optDouble("proteinG", 0.0),
          fatG = totalsObj.optDouble("fatG", 0.0),
        )
      } else {
        null
      }
      ReminderContext(
        lang = lang,
        scheduledDate = scheduledDate,
        metrics = metrics,
        goal = goal,
        totals = totals,
      )
    } catch (_: Exception) {
      null
    }
  }

  private fun readTodaySnapshotFromDb(context: Context, fireDate: String): DbTodaySnapshot? {
    val dbFile = File(context.filesDir, "calorirust.db")
    if (!dbFile.exists()) return null

    var db: SQLiteDatabase? = null
    return try {
      db = SQLiteDatabase.openDatabase(
        dbFile.absolutePath,
        null,
        SQLiteDatabase.OPEN_READONLY,
      )
      var totals = NutritionValues.ZERO
      db.rawQuery(
        "SELECT COALESCE(SUM(calories), 0), COALESCE(SUM(carbs_g), 0), COALESCE(SUM(protein_g), 0), COALESCE(SUM(fat_g), 0) FROM food_logs WHERE date = ?",
        arrayOf(fireDate),
      ).use { cursor ->
        if (cursor.moveToFirst()) {
          totals = NutritionValues(
            calories = cursor.getDouble(0),
            carbsG = cursor.getDouble(1),
            proteinG = cursor.getDouble(2),
            fatG = cursor.getDouble(3),
          )
        }
      }

      var goal: NutritionValues? = null
      db.rawQuery(
        "SELECT value FROM app_kv WHERE key = 'goal_json'",
        null,
      ).use { cursor ->
        if (cursor.moveToFirst()) {
          val rawGoal = cursor.getString(0)
          if (!rawGoal.isNullOrBlank()) {
            val goalJson = JSONObject(rawGoal)
            goal = NutritionValues(
              calories = goalJson.optDouble("calories", 0.0),
              carbsG = goalJson.optDouble("carbsG", 0.0),
              proteinG = goalJson.optDouble("proteinG", 0.0),
              fatG = goalJson.optDouble("fatG", 0.0),
            )
          }
        }
      }

      DbTodaySnapshot(goal = goal, totals = totals)
    } catch (_: Exception) {
      null
    } finally {
      try {
        db?.close()
      } catch (_: Exception) {
        // Ignore close errors
      }
    }
  }

  companion object {
    const val CHANNEL_ID = "calorust_reminders"
    const val PREFS_NAME = "calorust_reminder_prefs"
    const val PREF_CONTEXT_JSON = "reminder_context_json"
    const val EXTRA_ID = "notif_id"
    const val EXTRA_TITLE = "notif_title"
    const val EXTRA_BODY = "notif_body"
    const val EXTRA_DYNAMIC_DEFICIT = "notif_dynamic_deficit"
    const val EXTRA_ONLY_IF_DEFICIT = "notif_only_if_deficit"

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
