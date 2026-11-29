package com.kidscarsafety.vehicledetection

import android.app.Notification
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator

/**
 * האזעקה עצמה, כמו שעון מעורר: צליל בלולאה עד "ראיתי" (בקשת הבעלים 29.11).
 *
 * בדיקת שטח: גם אחרי שהאזעקה חזרה כל 30 שניות (repeatAlarm), מספיק היה להוריד
 * את וילון ההתראות כדי להשתיק אותה עד הסבב הבא. זה לא באג שלנו - אנדרואיד עוצר
 * צליל של *התראה* כשהמשתמש מסתכל על ההתראות. לכן הצליל לא מתנגן יותר דרך
 * ההתראה אלא מכאן, ב-MediaPlayer על ערוץ האזעקות (USAGE_ALARM), בשירות חזית.
 * הורדת הווילון, פתיחת הנעילה והחלקת ההתראה לא נוגעות בו.
 *
 * עוצר רק: "ראיתי" (EscalationScheduler.acknowledge), שיחה שיצאה (placeCall),
 * או תקרת זמן. אם השירות לא הצליח לעלות, EscalationScheduler נופל לשיטה הקודמת
 * (התראה עם צליל שחוזרת כל 30 שניות).
 */
class AlarmService : Service() {

  companion object {
    @Volatile
    var running = false
      private set

    private const val NOTIFICATION_ID = 4716
    /** אזעקה ב-1:00, שיחה ב-4:00, ועוד 5 דקות במקרה שהשיחה לא יכולה לצאת. */
    private const val MAX_RUN_MS = 8 * 60_000L

    /** false אם אנדרואיד סירב להפעיל את השירות - ואז נופלים לשיטת ההתראות. */
    fun start(context: Context): Boolean {
      return try {
        val intent = Intent(context, AlarmService::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          context.startForegroundService(intent)
        } else {
          context.startService(intent)
        }
        true
      } catch (e: Exception) {
        VehicleDetectionStore.appendHistory(context, "ALARM_SERVICE_FAIL", e.javaClass.simpleName)
        false
      }
    }

    fun stop(context: Context) {
      try {
        context.stopService(Intent(context, AlarmService::class.java))
      } catch (e: Exception) {
        // לא רץ - אין מה לעצור.
      }
    }
  }

  private var player: MediaPlayer? = null
  private var vibrator: Vibrator? = null
  private val handler = Handler(Looper.getMainLooper())

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val notification: Notification = EscalationScheduler.buildAlarmServiceNotification(this)
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
      } else {
        startForeground(NOTIFICATION_ID, notification)
      }
    } catch (e: Exception) {
      VehicleDetectionStore.appendHistory(this, "ALARM_SERVICE_FAIL", e.javaClass.simpleName)
      stopSelf()
      return START_NOT_STICKY
    }
    if (!running) {
      running = true
      startSound()
      handler.postDelayed({ stopSelf() }, MAX_RUN_MS)
    }
    return START_NOT_STICKY
  }

  private fun startSound() {
    try {
      val resId = resources.getIdentifier("warning_alarm", "raw", packageName)
      if (resId != 0) {
        val mp = MediaPlayer()
        mp.setAudioAttributes(
          AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()
        )
        val afd = resources.openRawResourceFd(resId)
        mp.setDataSource(afd.fileDescriptor, afd.startOffset, afd.length)
        afd.close()
        mp.isLooping = true
        mp.prepare()
        mp.start()
        player = mp
      }
    } catch (e: Exception) {
      VehicleDetectionStore.appendHistory(this, "ALARM_SERVICE_FAIL", "sound " + e.javaClass.simpleName)
    }
    try {
      @Suppress("DEPRECATION")
      val v = getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
      val pattern = longArrayOf(0, 700, 400)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        v.vibrate(VibrationEffect.createWaveform(pattern, 0))
      } else {
        @Suppress("DEPRECATION")
        v.vibrate(pattern, 0)
      }
      vibrator = v
    } catch (e: Exception) {
      // לא קריטי.
    }
  }

  override fun onDestroy() {
    handler.removeCallbacksAndMessages(null)
    try {
      player?.stop()
      player?.release()
    } catch (e: Exception) {
      // לא קריטי.
    }
    player = null
    try {
      vibrator?.cancel()
    } catch (e: Exception) {
      // לא קריטי.
    }
    running = false
    super.onDestroy()
  }
}
