package com.calorirust.app

import android.Manifest
import android.app.AlarmManager
import android.app.PendingIntent
import android.content.ClipData
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.util.Base64
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

class MainActivity : TauriActivity() {
  private var webViewRef: WebView? = null
  private var pendingCsvContent: String? = null

  private val createCsvDocumentLauncher =
    registerForActivityResult(ActivityResultContracts.CreateDocument("text/csv")) { uri ->
      val content = pendingCsvContent
      pendingCsvContent = null
      if (uri == null || content == null) {
        dispatchSaveFileResult(
          JSONObject().put("ok", false).put("cancelled", true),
        )
        return@registerForActivityResult
      }
      try {
        contentResolver.openOutputStream(uri)?.use { out ->
          out.write(content.toByteArray(Charsets.UTF_8))
          out.flush()
        } ?: throw IllegalStateException("Cannot open output stream")

        var displayName: String? = null
        contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
          ?.use { cursor ->
            if (cursor.moveToFirst()) {
              val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
              if (idx >= 0) displayName = cursor.getString(idx)
            }
          }
        val finalPath = displayName ?: uri.lastPathSegment ?: "export.csv"
        dispatchSaveFileResult(
          JSONObject()
            .put("ok", true)
            .put("cancelled", false)
            .put("path", finalPath),
        )
      } catch (e: Exception) {
        dispatchSaveFileResult(
          JSONObject()
            .put("ok", false)
            .put("cancelled", false)
            .put("error", e.message ?: "Failed to write CSV file"),
        )
      }
    }

  private fun dispatchSaveFileResult(payload: JSONObject) {
    val js = "window.dispatchEvent(new CustomEvent('calorust-save-file-result', { detail: $payload }));"
    runOnUiThread {
      webViewRef?.evaluateJavascript(js, null)
    }
  }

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
    webViewRef = webView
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
        val prefs = getSharedPreferences(ReminderReceiver.PREFS_NAME, Context.MODE_PRIVATE)
        if (!root.optBoolean("enabled", false)) {
          prefs.edit().remove(ReminderReceiver.PREF_CONTEXT_JSON).apply()
          return
        }
        val contextObj = root.optJSONObject("context")
        if (contextObj != null) {
          prefs.edit().putString(ReminderReceiver.PREF_CONTEXT_JSON, contextObj.toString()).apply()
        }
        val items = root.optJSONArray("items") ?: JSONArray()
        val now = System.currentTimeMillis()

        for (i in 0 until items.length()) {
          val item = items.optJSONObject(i) ?: continue
          val id = item.optInt("id", 2001 + i)
          val title = item.optString("title", "Calorust")
          val body = item.optString("body", "")
          val dynamicDeficit = item.optBoolean("dynamicDeficit", false)
          val onlyIfDeficit = item.optBoolean("onlyIfDeficit", false)
          if (!dynamicDeficit && body.isBlank()) continue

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
            putExtra(ReminderReceiver.EXTRA_DYNAMIC_DEFICIT, dynamicDeficit)
            putExtra(ReminderReceiver.EXTRA_ONLY_IF_DEFICIT, onlyIfDeficit)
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

    private fun parseImageDataUrl(raw: String): Pair<String, ByteArray> {
      val trimmed = raw.trim()
      val commaIdx = trimmed.indexOf(',')
      val (header, payload) = if (trimmed.startsWith("data:") && commaIdx > 0) {
        trimmed.substring(5, commaIdx) to trimmed.substring(commaIdx + 1)
      } else {
        "image/png;base64" to trimmed
      }
      val mimeType = header.substringBefore(';').trim().lowercase(Locale.US).let {
        when (it) {
          "image/jpeg", "image/jpg" -> "image/jpeg"
          "image/webp" -> "image/webp"
          else -> "image/png"
        }
      }
      val bytes = Base64.decode(payload, Base64.DEFAULT)
      return mimeType to bytes
    }

    private fun buildImageFileName(suggestedName: String?, mimeType: String): String {
      val ext = when (mimeType) {
        "image/jpeg" -> "jpg"
        "image/webp" -> "webp"
        else -> "png"
      }
      val slug = (suggestedName ?: "")
        .trim()
        .lowercase(Locale.US)
        .replace(Regex("[^a-z0-9]+"), "-")
        .trim('-')
        .take(40)
        .ifEmpty { "photo" }
      val stamp = SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(Date())
      return "calorust-$slug-$stamp.$ext"
    }

    @JavascriptInterface
    fun saveImageToGallery(base64DataUrl: String, suggestedName: String): String {
      return try {
        val (mimeType, bytes) = parseImageDataUrl(base64DataUrl)
        val fileName = buildImageFileName(suggestedName, mimeType)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          val values = ContentValues().apply {
            put(MediaStore.Images.Media.DISPLAY_NAME, fileName)
            put(MediaStore.Images.Media.MIME_TYPE, mimeType)
            put(
              MediaStore.Images.Media.RELATIVE_PATH,
              "${Environment.DIRECTORY_PICTURES}/Calorust",
            )
            put(MediaStore.Images.Media.IS_PENDING, 1)
          }
          val uri = contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
            ?: throw IllegalStateException("MediaStore insert returned null")
          contentResolver.openOutputStream(uri)?.use { out ->
            out.write(bytes)
            out.flush()
          } ?: throw IllegalStateException("Cannot open MediaStore output stream")

          val readyValues = ContentValues().apply {
            put(MediaStore.Images.Media.IS_PENDING, 0)
          }
          contentResolver.update(uri, readyValues, null, null)

          JSONObject()
            .put("ok", true)
            .put("path", "Pictures/Calorust/$fileName")
            .toString()
        } else {
          if (ContextCompat.checkSelfPermission(
              this@MainActivity,
              Manifest.permission.WRITE_EXTERNAL_STORAGE,
            ) != PackageManager.PERMISSION_GRANTED
          ) {
            runOnUiThread {
              ActivityCompat.requestPermissions(
                this@MainActivity,
                arrayOf(Manifest.permission.WRITE_EXTERNAL_STORAGE),
                1003,
              )
            }
            return JSONObject()
              .put("ok", false)
              .put("error", "Storage permission required")
              .toString()
          }
          @Suppress("DEPRECATION")
          val picturesDir = File(
            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES),
            "Calorust",
          )
          if (!picturesDir.exists()) {
            picturesDir.mkdirs()
          }
          val outFile = File(picturesDir, fileName)
          outFile.writeBytes(bytes)
          MediaScannerConnection.scanFile(
            this@MainActivity,
            arrayOf(outFile.absolutePath),
            arrayOf(mimeType),
            null,
          )
          JSONObject()
            .put("ok", true)
            .put("path", outFile.absolutePath)
            .toString()
        }
      } catch (e: Exception) {
        JSONObject()
          .put("ok", false)
          .put("error", e.message ?: "Failed to save image")
          .toString()
      }
    }

    @JavascriptInterface
    fun shareImage(
      base64DataUrl: String,
      suggestedName: String,
      title: String,
      text: String,
    ): String {
      return try {
        val (mimeType, bytes) = parseImageDataUrl(base64DataUrl)
        val fileName = buildImageFileName(suggestedName, mimeType)

        val shareDir = File(cacheDir, "share")
        if (!shareDir.exists()) {
          shareDir.mkdirs()
        } else {
          shareDir.listFiles()?.forEach { old ->
            try {
              old.delete()
            } catch (_: Exception) {
              // Ignore cleanup errors
            }
          }
        }

        val outFile = File(shareDir, fileName)
        outFile.writeBytes(bytes)

        val authority = "${applicationContext.packageName}.fileprovider"
        val contentUri = FileProvider.getUriForFile(this@MainActivity, authority, outFile)

        val shareIntent = Intent(Intent.ACTION_SEND).apply {
          type = mimeType
          putExtra(Intent.EXTRA_STREAM, contentUri)
          if (title.isNotBlank()) {
            putExtra(Intent.EXTRA_SUBJECT, title)
          }
          if (text.isNotBlank()) {
            putExtra(Intent.EXTRA_TEXT, text)
          }
          clipData = ClipData.newRawUri(title.ifBlank { "Calorust" }, contentUri)
          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }

        val resolved = packageManager.queryIntentActivities(
          shareIntent,
          PackageManager.MATCH_DEFAULT_ONLY,
        )
        for (info in resolved) {
          grantUriPermission(
            info.activityInfo.packageName,
            contentUri,
            Intent.FLAG_GRANT_READ_URI_PERMISSION,
          )
        }

        val chooser = Intent.createChooser(shareIntent, title.ifBlank { "Calorust" }).apply {
          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }

        runOnUiThread {
          try {
            startActivity(chooser)
          } catch (_: Exception) {
            // Ignore if no share target is available
          }
        }

        JSONObject().put("ok", true).toString()
      } catch (e: Exception) {
        JSONObject()
          .put("ok", false)
          .put("error", e.message ?: "Failed to share image")
          .toString()
      }
    }

    @JavascriptInterface
    fun saveCsvFileAs(fileName: String, content: String) {
      pendingCsvContent = content
      runOnUiThread {
        try {
          createCsvDocumentLauncher.launch(fileName.ifBlank { "calorust-export.csv" })
        } catch (e: Exception) {
          pendingCsvContent = null
          dispatchSaveFileResult(
            JSONObject()
              .put("ok", false)
              .put("cancelled", false)
              .put("error", e.message ?: "Cannot open file picker"),
          )
        }
      }
    }
  }
}
