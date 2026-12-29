package com.kidscarsafety.vehicledetection

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioAttributes
import android.os.BatteryManager
import android.media.RingtoneManager
import android.os.Build
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.google.android.gms.location.ActivityTransition
import com.google.android.gms.location.ActivityTransitionResult
import com.google.android.gms.location.DetectedActivity

/**
 * המקלט שגוגל מעירה כשההורה נכנס לרכב או יוצא ממנו.
 *
 * רץ בתהליך קצר משלו, גם כשהאפליקציה סגורה לגמרי. לכן כל מה שצריך לקרות
 * ברגע היציאה מהרכב חייב לקרות כאן, בקוד נייטיב - כולל שליחת ההתראה עצמה.
 */
class VehicleTransitionReceiver : BroadcastReceiver() {

  companion object {
    /**
     * המזהה כולל מספר גרסה בכוונה.
     *
     * אנדרואיד לא מאפשר לשנות הגדרות של ערוץ שכבר נוצר במכשיר. יצירה
     * מחדש עם אותו מזהה פשוט לא עושה כלום, וההגדרות הישנות נשארות.
     * לכן כל שינוי בצליל או בעוצמה מחייב מזהה חדש - אחרת התיקון לא
     * מגיע למי שכבר התקין את האפליקציה, והוא ימשיך לקבל התראה שקטה.
     */
    const val CHANNEL_ID = "vehicle-exit-gentle-v3"

    /**
     * ההתראה הראשונה עם הקול "אל תשכח את הילדים ברכב" (בקשת הבעלים,
     * 29.12.2026), בעוצמת התראה רגילה. ערוץ לכל פנייה, כי צליל של ערוץ קיים
     * לא משתנה. בלי קול (שפה אחרת או קובץ חסר) - CHANNEL_ID הרגיל.
     */
    private const val VOICE_CHANNEL_MALE = "vehicle-exit-voice-v4-m"
    private const val VOICE_CHANNEL_FEMALE = "vehicle-exit-voice-v4-f"

    fun channelId(context: Context): String = when {
      VoiceAlerts.firstWarning(context) == null -> CHANNEL_ID
      VehicleDetectionStore.isFemale(context) -> VOICE_CHANNEL_FEMALE
      else -> VOICE_CHANNEL_MALE
    }
    const val NOTIFICATION_ID = 4711
    private const val BATTERY_NOTIFICATION_ID = 4713
    private const val BATTERY_CHANNEL_ID = "battery-low-v1"
    const val EXTRA_FROM_DETECTION = "from_vehicle_detection"
    private const val LOW_BATTERY_COOLDOWN_MS = 3 * 60 * 60_000L
    private const val HICCUP_ENTER_WITHIN_NANOS = 60_000_000_000L
    private const val HICCUP_NO_WALK_MS = 10 * 60_000L

    /**
     * מעבר שקרה עד כדי כך לפני המעבר האחרון שכבר התקבל נחשב לאותו מעבר.
     * השעון של המכשיר ושעון האתחול זזים מעט זה מול זה, ולכן אותו מעבר
     * בדיוק יכול לצאת שנייה-שתיים "מאוחר יותר" בכל חישוב.
     */
    private const val SAME_TRANSITION_TOLERANCE_MS = 10_000L
  }

  override fun onReceive(context: Context, intent: Intent) {
    if (!ActivityTransitionResult.hasResult(intent)) return
    val result = ActivityTransitionResult.extractResult(intent) ?: return
    // ההורה מחק את כל הנתונים, והרישום מול גוגל עוד לא בוטל. ראה eraseAll.
    if (VehicleDetectionStore.isErased(context)) return

    // לפי סדר ההתרחשות, לא לפי הסדר שגוגל שלחה. בדיקת שטח (24.11): כניסה
    // ויציאה הגיעו באותה הודעה, והיציאה טופלה ראשונה.
    val events = result.transitionEvents.sortedBy { it.elapsedRealTimeNanos }
    val walkInBatch = events.any {
      it.activityType == DetectedActivity.WALKING && it.transitionType == ActivityTransition.ACTIVITY_TRANSITION_ENTER
    }
    for ((index, event) in events.withIndex()) {
      // כמה שניות עברו מהרגע שהמעבר קרה בפועל ועד שגוגל מסרה אותו לנו.
      // זה המספר שמבדיל בין "גוגל לא זיהתה" לבין "גוגל זיהתה באיחור".
      val delayMs = (SystemClock.elapsedRealtimeNanos() - event.elapsedRealTimeNanos) / 1_000_000L
      val delaySec = delayMs / 1000L

      // תחילת הליכה: רק ליומן. ראה VehicleTracking.buildRequest.
      if (event.activityType == DetectedActivity.WALKING) {
        if (event.transitionType == ActivityTransition.ACTIVITY_TRANSITION_ENTER) {
          VehicleDetectionStore.appendHistory(context, "WALK", "walking delay=${delaySec}s")
          VehicleDetectionStore.setLastWalkAt(context, System.currentTimeMillis() - delayMs)
        }
        continue
      }
      if (event.activityType != DetectedActivity.IN_VEHICLE) continue

      /**
       * מעבר ישן שגוגל שולחת שוב.
       *
       * בדיקת שטח: בכל פתיחה של האפליקציה המעקב נרשם מחדש, וגוגל שלחה שוב
       * כניסה לרכב מלפני 17 דקות (delay=1013s) - אחרי שכבר התקבלה יציאה.
       * האפליקציה פתחה "נסיעה חדשה" שלא קרתה. מעבר שקרה לפני המעבר האחרון
       * שכבר התקבל הוא בהכרח ישן, ולכן מדלגים עליו.
       */
      val nowMs = System.currentTimeMillis()
      val happenedAt = nowMs - delayMs
      // שעון שהוזז אחורה (ידנית, או החלפת אזור זמן שגויה) היה משאיר "מעבר
      // אחרון" בעתיד וחוסם כל יציאה מרכב אחריו. יציאה שהוחמצה מסוכנת
      // הרבה יותר מכניסה כפולה, ולכן ערך מהעתיד לא נחשב.
      val lastAt = VehicleDetectionStore.getLastTransitionAt(context).let { if (it > nowMs) 0L else it }
      val type = event.transitionType
      /**
       * ישן = קרה לפני המעבר האחרון, או באותו רגע ומאותו סוג (אותו מעבר שנשלח
       * שוב). בדיקת שטח (24.11): גוגל שלחה כניסה ויציאה באותה שנייה. הכניסה
       * נזרקה כ"ישנה" כי הייתה בתוך מרווח הסובלנות של היציאה - וזמן הכניסה
       * לרכב לא נשמר. יציאה אמיתית בהמשך אותה נסיעה, בתוך חצי שעה מ"ראיתי"
       * קודם, הייתה נחשבת "כבר אושרה" - ואזהרה אמיתית לא הייתה יוצאת.
       */
      val isStale = happenedAt < lastAt - SAME_TRANSITION_TOLERANCE_MS ||
        (happenedAt <= lastAt + SAME_TRANSITION_TOLERANCE_MS &&
          type == VehicleDetectionStore.getLastTransitionType(context))
      if (isStale) {
        val label = if (type == ActivityTransition.ACTIVITY_TRANSITION_ENTER) "ENTER" else "EXIT"
        VehicleDetectionStore.appendHistory(context, "STALE", "$label delay=${delaySec}s")
        continue
      }
      VehicleDetectionStore.setLastTransitionAt(context, maxOf(happenedAt, lastAt))
      VehicleDetectionStore.setLastTransitionType(context, type)

      when (event.transitionType) {
        ActivityTransition.ACTIVITY_TRANSITION_ENTER -> {
          // נכנס לרכב: רק רושמים. אין טעם להפריע להורה בהתראה עכשיו -
          // האפליקציה תפתח נסיעה בשקט כשהיא תתעורר.
          VehicleDetectionStore.recordEvent(
            context, VehicleDetectionStore.EVENT_ENTER, System.currentTimeMillis()
          )
          VehicleDetectionStore.setLastVehicleEnterAt(context, happenedAt)
          VehicleDetectionStore.appendHistory(context, "ENTER", "delay=${delaySec}s")
          warnIfLowBattery(context)
        }

        ActivityTransition.ACTIVITY_TRANSITION_EXIT -> {
          VehicleDetectionStore.appendHistory(context, "EXIT", "delay=${delaySec}s")

          // ההורה הגדיר "הילדים לא איתי". בלי הבדיקה הזו, ההסלמה הייתה
          // מתקשרת לאיש הקשר בדיוק כשההורה אמר שאין סיבה.
          if (VehicleDetectionStore.consumeSuppression(context)) {
            VehicleDetectionStore.appendHistory(context, "SUPPRESSED", "children not with me")
            continue
          }

          // ההורה כבר לחץ "ראיתי" על הנסיעה הזו (בדרך כלל על אזהרה מהמזהה
          // לפי מיקום), ואין מאז כניסה חדשה לרכב. בדיקת שטח: יציאה כזו
          // שהגיעה באיחור פתחה שרשרת חדשה - עם אזעקה ושיחה - אחרי האישור.
          if (VehicleDetectionStore.isTripAcknowledged(context, nowMs, happenedAt)) {
            VehicleDetectionStore.appendHistory(context, "ACKED_SKIP")
            continue
          }

          /**
           * "שיהוק" של גוגל: יציאה ומיד כניסה, באותו רגע, באמצע נסיעה רציפה.
           *
           * החלטת הבעלים (29.11, אפשרות ב'): רק ההתראה העדינה, בלי אזעקה ובלי
           * שיחה. ביומנים (26.11, 29.11) כל היציאות האמיתיות הגיעו עם "התחלת
           * הליכה", וכל השיהוקים בלי. כל שלושת התנאים חייבים להתקיים:
           * 1. כניסה לרכב באותה הודעה, תוך דקה מהיציאה.
           * 2. בלי הליכה - לא בהודעה הזו ולא ב-10 הדקות האחרונות.
           * 3. המיקום מראה נסיעה רציפה, בלי שום עצירה, לפחות 10 דקות ועד עכשיו
           *    (החלפת רכבים דורשת לעמוד - והייתה שוברת את הרצף).
           * חסר אחד מהם, או שאין נתוני מיקום - אזהרה מלאה כרגיל.
           * הסיכון שנשאר: החלפת רכב מהירה מ-45 שניות (בין שתי דגימות מיקום),
           * בלי שגוגל זיהתה הליכה. גם אז מגיעה ההתראה העדינה.
           */
          val enterSoonAfter = events.drop(index + 1).any { e ->
            e.activityType == DetectedActivity.IN_VEHICLE &&
              e.transitionType == ActivityTransition.ACTIVITY_TRANSITION_ENTER &&
              (e.elapsedRealTimeNanos - event.elapsedRealTimeNanos) <= HICCUP_ENTER_WITHIN_NANOS
          }
          val recentWalk = nowMs - VehicleDetectionStore.getLastWalkAt(context) < HICCUP_NO_WALK_MS
          if (enterSoonAfter && !walkInBatch && !recentWalk &&
            VehicleDetectionStore.hasContinuousDriving(context, nowMs)
          ) {
            VehicleDetectionStore.appendHistory(context, "HICCUP_SOFT")
            notifyExitedVehicle(context)
            continue
          }

          /**
           * הבלוטות' של הרכב כבר הזהיר על העצירה הזו (CarBluetoothReceiver), וגוגל
           * מגיעה כמה דקות אחריו עם אותה יציאה. בלי הדילוג הזה, שרשרת שנייה הייתה
           * מתחילה - ואם השיחה כבר יצאה, שיחה שנייה. רק אם לא הייתה מאז כניסה
           * לרכב (גוגל) או חיבור מחדש לרכב (בלוטות' - מאפס את הזמן).
           */
          if (VehicleDetectionStore.isCoveredByBtAlert(context, nowMs)) {
            VehicleDetectionStore.appendHistory(context, "BT_ALREADY")
            continue
          }

          // יצא מהרכב: זה הרגע שכל המוצר קיים בשבילו.
          val now = System.currentTimeMillis()
          VehicleDetectionStore.recordEvent(context, VehicleDetectionStore.EVENT_EXIT, now)
          notifyExitedVehicle(context)

          // ההסלמה מתוזמנת כאן ולא מה-JavaScript, כי ה-JavaScript לא רץ
          // עכשיו. אם ההורה לא יאשר - השיחה תצא בזמן גם כשהאפליקציה מתה.
          EscalationScheduler.schedule(context, now + VehicleDetectionStore.getCallDeadlineMs(context), happenedAt)
        }
      }
    }
  }

  /**
   * סוללה חלשה בתחילת נסיעה: התראה עדינה אחת (בקשת הבעלים, 23.11).
   *
   * בדיקת שטח: הטלפון נכבה באמצע היום ואזהרה אחת לא הגיעה. טלפון כבוי
   * הוא אפס הגנה, ותחילת הנסיעה היא הרגע שבו עוד אפשר לחבר מטען ברכב.
   * צליל רגיל ולא אזעקה - ההורה נוהג. לא כשהטלפון כבר בטעינה.
   */
  private fun warnIfLowBattery(context: Context) {
    try {
      val status = context.applicationContext.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED)) ?: return
      val level = status.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
      val scale = status.getIntExtra(BatteryManager.EXTRA_SCALE, -1)
      if (level < 0 || scale <= 0) return
      val percent = level * 100 / scale
      val plugged = status.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0
      if (plugged || percent > VehicleDetectionStore.getLowBatteryPercent(context)) return
      // פעם בשלוש שעות לכל היותר. בנסיעה ארוכה גוגל מדווחת "נכנס לרכב" שוב ושוב
      // (אחרי כל עצירה), והאזהרה הזו חזרה בכל פעם (בדיקת שטח 26.11).
      val nowMs = System.currentTimeMillis()
      val lastAt = VehicleDetectionStore.getLowBatteryWarnedAt(context)
      if (lastAt in 1..nowMs && nowMs - lastAt < LOW_BATTERY_COOLDOWN_MS) return
      VehicleDetectionStore.setLowBatteryWarnedAt(context, nowMs)

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val channel = NotificationChannel(BATTERY_CHANNEL_ID, NativeTexts.get(context, "battery_channel_name"), NotificationManager.IMPORTANCE_DEFAULT)
        channel.description = NativeTexts.get(context, "battery_channel_desc")
        (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager)
          .createNotificationChannel(channel)
      }
      val iconId = context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
        .takeIf { it != 0 } ?: android.R.drawable.ic_dialog_info
      val body = NativeTexts.get(context, "battery_body")
      val builder = NotificationCompat.Builder(context, BATTERY_CHANNEL_ID)
        .setSmallIcon(iconId)
        .setContentTitle(NativeTexts.get(context, "battery_title", "percent" to percent))
        .setContentText(body)
        .setStyle(NotificationCompat.BigTextStyle().bigText(body))
        .setAutoCancel(true)
      NotificationManagerCompat.from(context).notify(BATTERY_NOTIFICATION_ID, builder.build())
      VehicleDetectionStore.appendHistory(context, "LOW_BATTERY", "level=$percent")
    } catch (e: Exception) {
      // רק אזהרה - אסור שתפריע לזיהוי הנסיעה.
    }
  }

  internal fun notifyExitedVehicle(context: Context) {
    createChannel(context)


    val iconId = context.resources.getIdentifier(
      "notification_icon", "drawable", context.packageName
    ).takeIf { it != 0 } ?: android.R.drawable.ic_dialog_info

    val builder = NotificationCompat.Builder(context, channelId(context))
      .setSmallIcon(iconId)
      .setContentTitle(NativeTexts.get(context, "gentle_title"))
      .setContentText(NativeTexts.get(context, "gentle_text"))
      .setStyle(
        NotificationCompat.BigTextStyle()
          .bigText(NativeTexts.get(context, "gentle_big"))
      )
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setAutoCancel(true)

    // לחיצה על ההתראה עצמה = "ראיתי, אני מטפל", ואז נפתחת האפליקציה.
    // בסמסונג הכפתורים מוסתרים כשההתראה מכווצת, וההורה פשוט לוחץ עליה.
    builder.setContentIntent(EscalationScheduler.tapToAcknowledgeIntent(context))

    // הכפתור שעוצר הכל, כולל השיחה לאיש הקשר. "ראיתי" ולא "כולם יצאו":
    // ההורה רק צריך להגיד שהוא ראה ומטפל, לא להוכיח שהילדים כבר בחוץ.
    builder.addAction(0, NativeTexts.get(context, "ack"), EscalationScheduler.acknowledgeIntent(context))

    /**
     * בלי FLAG_INSISTENT ובלי צליל אזעקה, בכוונה.
     *
     * זו האזהרה **הראשונה** בשרשרת, והיא נשלחת ברגע שזוהתה יציאה מהרכב -
     * כלומר בדיוק כשההורה עסוק בפריקת הרכב ובילדים, ורוב הסיכויים שהכל
     * בסדר. התראה מבהילה ברגע הזה היא מה שגורם להורים לכבות התראות,
     * ואז הם מאבדים גם את האזהרות שבאמת חשובות.
     *
     * האזעקה מגיעה אחר כך, בעוצמת שעון מעורר, ממעורר ש-EscalationScheduler
     * מתזמן מיד למטה - בלי לחכות ל-JavaScript.
     */
    try {
      NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, builder.build())
      VehicleDetectionStore.appendHistory(context, "NOTIFY_OK")
    } catch (e: SecurityException) {
      VehicleDetectionStore.appendHistory(context, "NOTIFY_BLOCKED", "no notification permission")
      // באנדרואיד 13 ומעלה ההורה יכול לסרב להרשאת התראות.
      // לא מקריסים - האירוע כבר נרשם, והאפליקציה תציג את הבדיקה בפתיחה הבאה.
    }
  }

  private fun createChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return

    val voice = VoiceAlerts.firstWarning(context)
    val sound = if (voice != null) {
      android.net.Uri.parse("android.resource://${context.packageName}/raw/$voice")
    } else {
      RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
    }
    val channel = NotificationChannel(
      channelId(context),
      NativeTexts.get(context, "gentle_channel_name"),
      NotificationManager.IMPORTANCE_HIGH
    ).apply {
      description = NativeTexts.get(context, "gentle_channel_desc")
      enableVibration(true)
      vibrationPattern = longArrayOf(0, 300, 150, 300)
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC

      // הקול (או צליל התראה רגיל) בעוצמת התראה רגילה. ההסלמה לעוצמת שעון
      // מעורר קורית בשלבים הבאים של השרשרת, לא כאן.
      setSound(
        sound,
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_NOTIFICATION)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build()
      )
    }

    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    manager.createNotificationChannel(channel)
  }
}
