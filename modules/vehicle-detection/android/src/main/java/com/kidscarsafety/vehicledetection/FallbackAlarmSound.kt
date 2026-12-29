package com.kidscarsafety.vehicledetection

import android.content.Context
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator

/**
 * גיבוי לשירות האזעקה: אותו צליל בלולאה, אבל ישירות בתהליך של האפליקציה.
 *
 * בדיקת שטח 30.11 (אזהרה אמיתית): הורדת הווילון עדיין השתיקה את האזעקה.
 * הסיבה הסבירה: אנדרואיד (12 ומעלה) לא נותן להפעיל שירות חזית מהרקע אלא בתנאים
 * מסוימים - למשל כשההורה לא אישר "התראות ותזכורות" (תזמון מדויק). אז השירות לא
 * עלה, ונשארה רק ההתראה עם הצליל - שהווילון משתיק.
 *
 * MediaPlayer שמנגן ישירות לא צריך אישור כזה. החיסרון: בלי שירות חזית אנדרואיד
 * יכול לסגור את התהליך. לכן repeatAlarm (כל 30 שניות, מעורר) מפעיל אותו שוב
 * אם הוא נעצר. עוצר יחד עם השירות: "ראיתי", שיחה שיצאה, או תקרת זמן.
 */
object FallbackAlarmSound {
  @Volatile
  var playing = false
    private set

  private const val MAX_RUN_MS = 8 * 60_000L

  private var player: MediaPlayer? = null
  private var vibrator: Vibrator? = null
  private val handler = Handler(Looper.getMainLooper())

  @Synchronized
  fun start(context: Context): Boolean {
    if (playing) return true
    val app = context.applicationContext
    try {
      val resId = app.resources.getIdentifier(VoiceAlerts.alarm(app), "raw", app.packageName)
      if (resId == 0) return false
      val mp = MediaPlayer()
      mp.setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_ALARM)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build()
      )
      val afd = app.resources.openRawResourceFd(resId)
      mp.setDataSource(afd.fileDescriptor, afd.startOffset, afd.length)
      afd.close()
      mp.isLooping = true
      mp.prepare()
      mp.start()
      player = mp
    } catch (e: Exception) {
      VehicleDetectionStore.appendHistory(app, "ALARM_FALLBACK_FAIL", e.javaClass.simpleName)
      return false
    }
    try {
      @Suppress("DEPRECATION")
      val v = app.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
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
    playing = true
    handler.removeCallbacksAndMessages(null)
    handler.postDelayed({ stop() }, MAX_RUN_MS)
    VehicleDetectionStore.appendHistory(app, "ALARM_FALLBACK_SOUND")
    return true
  }

  @Synchronized
  fun stop() {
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
    vibrator = null
    playing = false
  }
}
