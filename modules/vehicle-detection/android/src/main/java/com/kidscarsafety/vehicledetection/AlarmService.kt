package com.kidscarsafety.vehicledetection

import android.app.Notification
import android.app.PendingIntent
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
 * עוצר רק: "ראיתי" (EscalationScheduler.acknowledge), בזמן שיחה שיצאה (placeCall),
 * או תקרת זמן. אחרי השיחה, בלי "ראיתי", הוא חוזר (startFollowUp). אם השירות לא הצליח לעלות, EscalationScheduler נופל לשיטה הקודמת
 * (התראה עם צליל שחוזרת כל 30 שניות).
 */
class AlarmService : Service() {

  companion object {
    /** אזעקה אמיתית מתנגנת עכשיו (לא בדיקה). */
    @Volatile
    var running = false
      private set

    /** אזעקת בדיקה ("בדוק את ההגנה") מתנגנת עכשיו. */
    @Volatile
    var testing = false
      private set

    private const val NOTIFICATION_ID = 4716
    /** אזעקה ב-1:00, שיחה ב-4:00, ועוד 5 דקות במקרה שהשיחה לא יכולה לצאת. */
    private const val MAX_RUN_MS = 8 * 60_000L

    private const val EXTRA_TEST = "test"
    private const val EXTRA_FOLLOW_UP = "followUp"
    private const val IN_CALL_POLL_MS = 2_000L
    private const val ACTION_STOP_TEST = "com.kidscarsafety.vehicledetection.ALARM_STOP_TEST"
    private const val RC_STOP_TEST = 110

    /** false אם אנדרואיד סירב להפעיל את השירות - ואז נופלים לשיטת ההתראות. */
    fun start(context: Context): Boolean = launch(context, Intent(context, AlarmService::class.java))

    /**
     * האזעקה שאחרי השיחה, עד תקרת הזמן שנשארה. ההבדל: אם ההורה עונה לאיש הקשר
     * שחוזר אליו, הצליל נעצר בזמן השיחה וחוזר אחריה - אי אפשר לדבר מעל סירנה.
     */
    fun startFollowUp(context: Context, maxRunMs: Long): Boolean {
      val intent = Intent(context, AlarmService::class.java)
        .putExtra(EXTRA_FOLLOW_UP, true)
        .putExtra("durationMs", maxOf(1_000L, maxRunMs))
      return launch(context, intent)
    }

    /**
     * "בדוק את ההגנה": אותו צליל, באותה דרך, כדי שההורה ישמע ויראה בדיוק מה
     * יקרה באמת - כולל שהורדת הווילון לא משתיקה. בדיקת שטח 30.11: הבדיקה
     * ניגנה דרך התראה רגילה, הבעלים הוריד את הווילון והצליל נעצר, והבדיקה
     * "הוכיחה" שהאזעקה האמיתית נעצרת. בדיקה שלא מתנהגת כמו הדבר האמיתי מטעה.
     * לא מתחיל בדיקה באמצע אזעקה אמיתית.
     */
    fun startTest(context: Context, durationMs: Long): Boolean {
      if (running) return true
      val intent = Intent(context, AlarmService::class.java)
        .putExtra(EXTRA_TEST, true)
        .putExtra("durationMs", durationMs)
      return launch(context, intent)
    }

    /** כפתור "עצור בדיקה". לא עוצר אזעקה אמיתית. */
    fun stopTestIntent(context: Context): PendingIntent {
      val intent = Intent(context, AlarmService::class.java).setAction(ACTION_STOP_TEST)
      return PendingIntent.getService(
        context.applicationContext, RC_STOP_TEST, intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
    }

    private fun launch(context: Context, intent: Intent): Boolean {
      return try {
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

    /** צליל אזעקה מתנגן עכשיו - מהשירות או מהגיבוי (FallbackAlarmSound). */
    val soundActive: Boolean
      get() = running || FallbackAlarmSound.playing

    fun stop(context: Context) {
      FallbackAlarmSound.stop()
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
    if (intent?.action == ACTION_STOP_TEST) {
      // רק בדיקה נעצרת מכאן. אזעקה אמיתית עוצר רק "ראיתי" או השיחה.
      if (!running) stopSelf()
      return START_NOT_STICKY
    }
    val isTest = intent?.getBooleanExtra(EXTRA_TEST, false) == true
    if (isTest && running) return START_NOT_STICKY
    val notification: Notification = if (isTest) {
      EscalationScheduler.buildTestAlarmNotification(this)
    } else {
      EscalationScheduler.buildAlarmServiceNotification(this)
    }
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
      } else {
        startForeground(NOTIFICATION_ID, notification)
      }
    } catch (e: Exception) {
      VehicleDetectionStore.appendHistory(this, "ALARM_SERVICE_FAIL", e.javaClass.simpleName)
      stopSelf()
      // start() כבר החזיר true, ולכן postUrgent לא הפעיל גיבוי. מפעילים כאן.
      if (!isTest && !running) EscalationScheduler.alarmServiceFailed(this)
      return START_NOT_STICKY
    }
    if (!isTest && !running) VehicleDetectionStore.appendHistory(this, "ALARM_SERVICE_OK")
    val alreadyPlaying = running || testing
    // אזעקה אמיתית שמגיעה באמצע בדיקה הופכת אותה לאמיתית: תקרת הזמן המלאה.
    handler.removeCallbacksAndMessages(null)
    if (isTest) {
      testing = true
      val durationMs = intent?.getLongExtra("durationMs", 14_000L) ?: 14_000L
      handler.postDelayed({ stopSelf() }, durationMs)
    } else {
      testing = false
      running = true
      val isFollowUp = intent?.getBooleanExtra(EXTRA_FOLLOW_UP, false) == true
      val maxRunMs = if (isFollowUp) intent?.getLongExtra("durationMs", MAX_RUN_MS) ?: MAX_RUN_MS else MAX_RUN_MS
      handler.postDelayed({ stopSelf() }, maxRunMs)
      if (isFollowUp) watchForCall()
    }
    if (!alreadyPlaying) startSound()
    return START_NOT_STICKY
  }

  /**
   * משתיק בזמן שיחה, ומחזיר את הצליל כשהיא נגמרת. רק שיחה שהתחילה אחרי שהאזעקה
   * חזרה: שיחה שכבר הייתה פתוחה (תא קולי שמקליט שקט) לא משתיקה כלום.
   */
  private fun watchForCall() {
    var sawIdle = false
    var paused = false
    val check = object : Runnable {
      override fun run() {
        val inCall = EscalationScheduler.isInCall(this@AlarmService)
        if (!inCall) sawIdle = true
        if (inCall && sawIdle && !paused) {
          paused = true
          stopSound()
        } else if (!inCall && paused) {
          paused = false
          startSound()
        }
        handler.postDelayed(this, IN_CALL_POLL_MS)
      }
    }
    handler.postDelayed(check, IN_CALL_POLL_MS)
  }

  private fun startSound() {
    try {
      // הקול לפי השפה והפנייה, ובלעדיו הסירנה. ראה VoiceAlerts.
      val resId = resources.getIdentifier(VoiceAlerts.alarm(this), "raw", packageName)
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

  private fun stopSound() {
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
  }

  override fun onDestroy() {
    handler.removeCallbacksAndMessages(null)
    stopSound()
    running = false
    testing = false
    super.onDestroy()
  }
}
