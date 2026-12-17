package com.kidscarsafety.vehicledetection

import android.Manifest
import android.app.Activity
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.telecom.TelecomManager
import android.telephony.TelephonyManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

/**
 * ההסלמה לאיש הקשר: אם ההורה לא אישר שראה את ההתראות, האפליקציה מתקשרת.
 *
 * הכלל שהבעלים קבע: ההורה לא צריך להוכיח שהילדים כבר בחוץ. מספיק שיגיד
 * "ראיתי, אני מטפל" בכל שלב - ומאותו רגע אין שום שיחה, גם אם לוקח לו
 * עשר דקות להוציא אותם. השיחה נועדה רק למקרה שההורה לא ראה כלום.
 *
 * למה כל זה נייטיב ולא JavaScript: זה חייב לעבוד כשהטלפון נעול
 * והאפליקציה סגורה לגמרי, כלומר בדיוק כשה-JavaScript לא רץ.
 *
 * הזרימה:
 *   1. schedule       - שני מעוררים: האזעקה, ותחילת הספירה (שיחה פחות דקה)
 *   2. postUrgent     - האזעקה: צליל 12 שניות בעוצמת שעון מעורר
 *   3. startCountdown - התראה על כל המסך עם ספירה לאחור + מעורר לרגע השיחה
 *   4. placeCall      - השיחה יוצאת, אלא אם בינתיים נלחץ "ראיתי"
 *
 * יש שני מסלולים שמגיעים לשיחה, בכוונה: מסך הספירה (כשהוא מוצג) ומעורר
 * השיחה (תמיד). אם אנדרואיד לא הציג את המסך המלא - למשל כי ההורה באמצע
 * שימוש בטלפון - המעורר עדיין מבצע את השיחה. השלב השמור ב-Store מבטיח
 * שהשיחה יוצאת פעם אחת בלבד.
 */
object EscalationScheduler {
  const val ACTION_COUNTDOWN = "com.kidscarsafety.vehicledetection.ESCALATION_COUNTDOWN"
  const val ACTION_CALL = "com.kidscarsafety.vehicledetection.ESCALATION_CALL"
  const val ACTION_ACKNOWLEDGE = "com.kidscarsafety.vehicledetection.ESCALATION_ACKNOWLEDGE"
  const val ACTION_URGENT = "com.kidscarsafety.vehicledetection.ESCALATION_URGENT"
  const val ACTION_REPEAT = "com.kidscarsafety.vehicledetection.ESCALATION_REPEAT"

  const val NOTIFICATION_ID = 4712
  private const val TEST_NOTIFICATION_ID = 4714
  /** כמה זמן עוצמת האזעקות נשארת על מקסימום בבדיקה - קצת יותר מאורך הצליל. */
  private const val TEST_VOLUME_HOLD_MS = 20_000L
  private const val CHANNEL_ID = "escalation-v1"

  private const val RC_COUNTDOWN = 101
  private const val RC_CALL = 102
  private const val RC_ACK = 103
  private const val RC_ACTIVITY = 104
  private const val RC_URGENT = 106
  private const val RC_TAP_ACK = 108
  private const val RC_REPEAT = 109
  /** 12 שניות צליל ועוד 18 שקט. ראה repeatAlarm. */
  private const val REPEAT_INTERVAL_MS = 30_000L
  /** בלי "ראיתי" ובלי שיחה (אין קליטה, אין איש קשר) - לא מצלצלים לנצח. הבעלים, 26.11: 5 דקות, לא 15 - הורה עסוק עם הילדים. */
  private const val REPEAT_MAX_AFTER_CALL_MS = 5 * 60_000L

  /**
   * אין קליטה בזמן השיחה: מנסים שוב כל דקה, עד רבע שעה (בקשת הבעלים, 23.11).
   * בכל ניסיון ההורה מקבל התראה בעוצמת אזעקה שהשיחה לא יצאה - כי אם אין
   * שיחה, הטלפון שלו הוא כל מה שנשאר. "ראיתי" עוצר גם את זה.
   */
  private const val CALL_RETRY_INTERVAL_MS = 60_000L
  private const val CALL_RETRY_MAX = 15

  /** מרווח שבתוכו שני תזמונים נחשבים לאותו אירוע. */
  private const val SAME_EVENT_WINDOW_MS = 30_000L

  private fun broadcast(context: Context, action: String, rc: Int): PendingIntent {
    val intent = Intent(context, EscalationReceiver::class.java).setAction(action)
    return PendingIntent.getBroadcast(
      context.applicationContext, rc, intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  /** הכפתור "ראיתי, אני מטפל" - משמש גם בהתראה הראשונה וגם בהתראת הספירה. */
  fun acknowledgeIntent(context: Context): PendingIntent = broadcast(context, ACTION_ACKNOWLEDGE, RC_ACK)

  /** לחיצה על ההתראה עצמה: מאשרת "ראיתי" ופותחת את האפליקציה. ראה AcknowledgeActivity. */
  fun tapToAcknowledgeIntent(context: Context): PendingIntent {
    val intent = Intent(context, AcknowledgeActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    return PendingIntent.getActivity(
      context.applicationContext, RC_TAP_ACK, intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  private fun canExact(context: Context): Boolean {
    val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    return Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()
  }

  private fun setAlarm(context: Context, atMillis: Long, operation: PendingIntent) {
    val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    // תזמון מדויק כשמותר, אחרת "בערך". ב"בערך" אנדרואיד יכול לאחר בדקות
    // כשהטלפון בשינה עמוקה - ולכן SCHEDULE_EXACT_ALARM מוצהר במניפסט,
    // ומסך ההרשאות שולח את ההורה לאשר אותו (מאנדרואיד 14 הוא כבוי מראש).
    if (canExact(context)) {
      am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMillis, operation)
    } else {
      am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMillis, operation)
    }
  }

  private fun cancelAlarm(context: Context, operation: PendingIntent) {
    val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    am.cancel(operation)
  }

  /**
   * מתזמן שיחה לאיש הקשר בזמן callAt, אלא אם ההורה יאשר לפני.
   *
   * בטוח לקרוא לזה כמה פעמים לאותו אירוע (גם מהמקלט הנייטיב וגם מה-JS):
   * תזמון חוזר לאותו אירוע לא מאפס הסלמה שכבר רצה או הסתיימה. בלי זה,
   * ה-JS שמגיע באיחור היה יכול להתחיל ספירה שנייה אחרי שהשיחה כבר יצאה.
   */
  /**
   * @param exitHappenedAt מתי היציאה קרתה בפועל (מהמקלט הנייטיב, לפי זמן גוגל).
   * מה-JS לא מועבר, ואז נגזר מרגע השיחה. משמש את isTripAcknowledged.
   */
  fun schedule(context: Context, callAt: Long, exitHappenedAt: Long = 0L) {
    val now = System.currentTimeMillis()
    if (callAt < now - SAME_EVENT_WINDOW_MS) {
      VehicleDetectionStore.appendHistory(context, "ESC_SKIP_STALE")
      return
    }
    // ההורה כבר אמר "ראיתי" על הנסיעה הזו - המזהה השני לא מתחיל שרשרת חדשה.
    val exitAtForAck =
      if (exitHappenedAt > 0L) exitHappenedAt else callAt - VehicleDetectionStore.getCallDeadlineMs(context)
    if (VehicleDetectionStore.isTripAcknowledged(context, now, exitAtForAck)) {
      VehicleDetectionStore.appendHistory(context, "ESC_SKIP_ACKED")
      return
    }

    val state = VehicleDetectionStore.getEscalationState(context)
    val prevFor = VehicleDetectionStore.getEscalationFor(context)
    val sameEvent = Math.abs(prevFor - callAt) < SAME_EVENT_WINDOW_MS
    if (sameEvent && state != VehicleDetectionStore.ESC_IDLE) return

    VehicleDetectionStore.setEscalationFor(context, callAt)
    VehicleDetectionStore.setEscalationState(context, VehicleDetectionStore.ESC_SCHEDULED)
    VehicleDetectionStore.setLastAlertAt(context, exitAtForAck)
    VehicleDetectionStore.setCallRetries(context, 0)

    val countdownAt = maxOf(now + 1_000L, callAt - VehicleDetectionStore.getCountdownMs(context))
    setAlarm(context, countdownAt, broadcast(context, ACTION_COUNTDOWN, RC_COUNTDOWN))

    /**
     * האזעקה מתוזמנת כאן, באותו רגע, ולא מה-JavaScript.
     *
     * בדיקת שטח: ההתראה הראשונה הגיעה והאזעקה לא. את האזעקה תזמן עד
     * עכשיו רק ה-JavaScript, והוא מתעורר רק אם משימת המיקום ברקע חיה -
     * ובסמסונג ובשיאומי חיסכון הסוללה מרדים אותה. המעורר הזה לא תלוי בה.
     *
     * הזמן נגזר מרגע השיחה, כי זה מה שמגיע לכאן משני המסלולים (המקלט
     * הנייטיב וה-JavaScript): רגע היציאה = השיחה פחות הזמן הכולל.
     */
    val exitAt = callAt - VehicleDetectionStore.getCallDeadlineMs(context)
    val urgentAt = exitAt + VehicleDetectionStore.getUrgentDelayMs(context)
    if (urgentAt < countdownAt) {
      setAlarm(context, maxOf(now + 1_000L, urgentAt), broadcast(context, ACTION_URGENT, RC_URGENT))
    }
    VehicleDetectionStore.appendHistory(
      context, "ESC_SCHEDULED", "alarm_in=${(urgentAt - now) / 1000}s call_in=${(callAt - now) / 1000}s" +
        // בלי אישור "התראות ותזכורות" הזמנים האלה הם "בערך". חייב להופיע ביומן.
        (if (canExact(context)) "" else " inexact")
    )
  }

  /** שלב 2: האזעקה, אם ההורה עדיין לא אישר. */
  fun postUrgent(context: Context) {
    if (VehicleDetectionStore.getEscalationState(context) != VehicleDetectionStore.ESC_SCHEDULED) return
    ensureChannel(context)
    boostAlarmVolume(context)
    // השירות מנגן בלולאה ומציג התראה שקטה משלו. אם לא עלה - השיטה הקודמת:
    // התראה עם צליל שחוזרת כל 30 שניות (repeatAlarm בודק AlarmService.running).
    if (!AlarmService.start(context)) alarmServiceFailed(context)
    VehicleDetectionStore.appendHistory(context, "ESC_ALARM")
    scheduleRepeat(context)
  }


  /** ההתראה של אזעקת הבדיקה: בלי "ראיתי" (שהיה נרשם כאישור אמיתי), רק "עצור בדיקה". */
  fun buildTestAlarmNotification(context: Context): android.app.Notification {
    ensureChannel(context)
    val stop = AlarmService.stopTestIntent(context)
    return NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(smallIcon(context))
      .setContentTitle(NativeTexts.get(context, "test_title"))
      .setContentText(NativeTexts.get(context, "test_body"))
      .setStyle(NotificationCompat.BigTextStyle().bigText(NativeTexts.get(context, "test_body")))
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setSilent(true)
      .setOngoing(true)
      .addAction(0, NativeTexts.get(context, "stop_test"), stop)
      .setContentIntent(stop)
      .build()
  }

  /**
   * שירות האזעקה לא עלה (בדרך כלל: אנדרואיד חוסם שירות חזית מהרקע). מנגנים את
   * הצליל ישירות (FallbackAlarmSound), כדי שהווילון לא ישתיק. רק אם גם זה נכשל -
   * התראה עם צליל, כמו פעם.
   */
  fun alarmServiceFailed(context: Context) {
    val sounding = FallbackAlarmSound.start(context)
    postUrgentNotification(context, silent = sounding)
  }

  /** ההתראה של שירות האזעקה: אותו טקסט וכפתורים, בלי צליל (השירות מנגן). */
  fun buildAlarmServiceNotification(context: Context): android.app.Notification {
    ensureChannel(context)
    return urgentBuilder(context).setSilent(true).setOngoing(true).setAutoCancel(false).build()
  }

  private fun postUrgentNotification(context: Context, silent: Boolean = false) {
    post(context, urgentBuilder(context).setSilent(silent))
  }

  private fun urgentBuilder(context: Context): NotificationCompat.Builder {

    val name = NativeTexts.contactName(context)
    val hasContact = VehicleDetectionStore.getContactPhone(context).isNotBlank()
    // אותו ניסוח כמו בשרשרת של ה-JavaScript. אף פעם לא "שכחת ילד ברכב".
    val body = if (hasContact) {
      NativeTexts.get(context, "urgent_body_contact", "name" to name)
    } else {
      NativeTexts.get(context, "check_children")
    }

    val builder = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(smallIcon(context))
      .setContentTitle(NativeTexts.get(context, "urgent_title"))
      .setContentText(body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(body))
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setAutoCancel(true)
      .addAction(0, NativeTexts.get(context, "ack"), acknowledgeIntent(context))
      // לחיצה על ההתראה עצמה = ראיתי. בסמסונג הכפתור מוסתר כשהיא מכווצת.
      .setContentIntent(tapToAcknowledgeIntent(context))

    // אותו מזהה כמו התראת הספירה: כשהספירה מתחילה היא מחליפה את האזעקה,
    // ולא מצלצלות שתיים יחד. "ראיתי" מבטל את שתיהן.
    return builder
  }

  /**
   * האזעקה חוזרת כל חצי דקה עד "ראיתי" (בקשת הבעלים, 26.11, "סופר חשוב").
   *
   * בדיקת שטח: מספיק היה לפתוח את נעילת המסך או להוריד את וילון ההתראות -
   * והאזעקה השתתקה. זו התנהגות של אנדרואיד עצמו: צליל של התראה נעצר ברגע
   * שהמשתמש מסתכל על ההתראות. הורה שרק רצה להשתיק את הרעש, ושכח בדיוק את
   * מה שהרעש בא להזכיר, היה נשאר בשקט - והשרשרת ממשיכה לשיחה בלי שהוא שומע.
   * עכשיו ההתראה מתפרסמת מחדש (עם הצליל) כל REPEAT_INTERVAL_MS, כל עוד
   * לא נלחץ "ראיתי". גם החלקה של ההתראה הצידה לא מעלימה אותה.
   * עוצר: "ראיתי" (acknowledge מבטל את המעורר), שיחה שיצאה, או תקרת זמן.
   */
  fun repeatAlarm(context: Context) {
    val now = System.currentTimeMillis()
    // צליל רציף כבר מתנגן (שירות או גיבוי) - אין צורך לפרסם מחדש (וזה היה מנגן פעמיים).
    if (AlarmService.soundActive) {
      scheduleRepeat(context)
      return
    }
    val callAt = VehicleDetectionStore.getEscalationFor(context)
    if (callAt > 0L && now > callAt + REPEAT_MAX_AFTER_CALL_MS) return
    // הגיבוי נעצר (אנדרואיד סגר את התהליך)? המעורר הזה העיר אותו - מנגנים שוב.
    when (VehicleDetectionStore.getEscalationState(context)) {
      VehicleDetectionStore.ESC_SCHEDULED -> postUrgentNotification(context, silent = FallbackAlarmSound.start(context))
      // מסך הספירה מנגן אזעקה משלו בלולאה. רק כשהוא לא מוצג - ההתראה.
      VehicleDetectionStore.ESC_COUNTDOWN -> if (!CountdownActivity.visible) {
        FallbackAlarmSound.start(context)
        postCountdownNotification(context)
      }
      VehicleDetectionStore.ESC_ALERTED -> {
        FallbackAlarmSound.start(context)
        postUrgentNoContact(context)
      }
      else -> return
    }
    scheduleRepeat(context)
  }

  private fun scheduleRepeat(context: Context) {
    setAlarm(context, System.currentTimeMillis() + REPEAT_INTERVAL_MS, broadcast(context, ACTION_REPEAT, RC_REPEAT))
  }

  /** ההורה אישר שראה. עוצר הכל - מעוררים, התראות, ספירה. */
  fun acknowledge(context: Context, fromUser: Boolean, via: String = "native") {
    cancelAlarm(context, broadcast(context, ACTION_URGENT, RC_URGENT))
    cancelAlarm(context, broadcast(context, ACTION_REPEAT, RC_REPEAT))
    AlarmService.stop(context)
    cancelAlarm(context, broadcast(context, ACTION_COUNTDOWN, RC_COUNTDOWN))
    cancelAlarm(context, broadcast(context, ACTION_CALL, RC_CALL))
    val nm = NotificationManagerCompat.from(context)
    nm.cancel(NOTIFICATION_ID)
    nm.cancel(VehicleTransitionReceiver.NOTIFICATION_ID)
    restoreAlarmVolume(context)

    val state = VehicleDetectionStore.getEscalationState(context)
    if (state != VehicleDetectionStore.ESC_CALLED) {
      VehicleDetectionStore.setEscalationState(context, VehicleDetectionStore.ESC_CANCELLED)
    }
    // גם כשהאישור הגיע מתוך האפליקציה (fromUser=false): ההורה טיפל.
    VehicleDetectionStore.setLastAckAt(context, System.currentTimeMillis())
    if (fromUser) {
      VehicleDetectionStore.markConfirmed(context)
      VehicleDetectionStore.appendHistory(context, "ACKNOWLEDGED", via)
    }
  }

  /** שלב 2: מתחילים ספירה לאחור, אם ההורה עדיין לא אישר. */
  fun startCountdown(context: Context) {
    if (VehicleDetectionStore.getEscalationState(context) != VehicleDetectionStore.ESC_SCHEDULED) return

    val phone = VehicleDetectionStore.getContactPhone(context)
    if (phone.isBlank()) {
      // אין איש קשר מוגדר - אין למי להתקשר. מתריעים בלבד.
      // מצב סופי ולא IDLE: עם IDLE, תזמון מאוחר מה-JS לאותו אירוע היה
      // מתחיל את כל השרשרת מחדש, עם אזעקה שנייה.
      VehicleDetectionStore.setEscalationState(context, VehicleDetectionStore.ESC_ALERTED)
      boostAlarmVolume(context)
      postUrgentNoContact(context)
      VehicleDetectionStore.appendHistory(context, "ESC_NO_CONTACT")
      scheduleRepeat(context)
      return
    }

    val callAt = System.currentTimeMillis() + VehicleDetectionStore.getCountdownMs(context)
    VehicleDetectionStore.setCallAt(context, callAt)
    VehicleDetectionStore.setEscalationState(context, VehicleDetectionStore.ESC_COUNTDOWN)

    boostAlarmVolume(context)
    postCountdownNotification(context)
    setAlarm(context, callAt, broadcast(context, ACTION_CALL, RC_CALL))
    VehicleDetectionStore.appendHistory(context, "ESC_COUNTDOWN")
  }

  /**
   * שלב 3: השיחה. activity לא null כשקוראים מתוך מסך הספירה - אז אפשר
   * גם לפתוח את מסך החיוג אם אין הרשאה, כי האפליקציה בחזית.
   */
  fun placeCall(context: Context, activity: Activity?) {
    if (VehicleDetectionStore.getEscalationState(context) != VehicleDetectionStore.ESC_COUNTDOWN) return

    // אין קליטה (או אין סים, או מצב טיסה): שיחה עכשיו פשוט לא תצא, בשקט.
    // משאירים את השלב בספירה ומתזמנים ניסיון נוסף. אחרי רבע שעה - מנסים בכל זאת.
    if (!hasCellService(context)) {
      val tries = VehicleDetectionStore.getCallRetries(context) + 1
      VehicleDetectionStore.setCallRetries(context, tries)
      if (tries <= CALL_RETRY_MAX) {
        VehicleDetectionStore.appendHistory(context, "CALL_NO_SIGNAL", "try=$tries")
        boostAlarmVolume(context)
        postNoSignal(context)
        setAlarm(
          context, System.currentTimeMillis() + CALL_RETRY_INTERVAL_MS, broadcast(context, ACTION_CALL, RC_CALL)
        )
        return
      }
      VehicleDetectionStore.appendHistory(context, "CALL_GAVE_UP")
    }
    // מסמנים לפני החיוג, כדי שהמסלול השני (מסך/מעורר) לא יחייג שוב.
    VehicleDetectionStore.setEscalationState(context, VehicleDetectionStore.ESC_CALLED)
    AlarmService.stop(context)
    restoreAlarmVolume(context)
    cancelAlarm(context, broadcast(context, ACTION_CALL, RC_CALL))
    NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)

    val phone = VehicleDetectionStore.getContactPhone(context)
    val uri = Uri.fromParts("tel", phone, null)
    val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.CALL_PHONE) ==
      PackageManager.PERMISSION_GRANTED

    if (granted) {
      try {
        // TelecomManager ולא ACTION_CALL: הוא לא פותח Activity מטעם
        // האפליקציה, ולכן אמור לעבוד גם כשהאפליקציה ברקע והמסך נעול.
        val telecom = context.getSystemService(Context.TELECOM_SERVICE) as TelecomManager
        telecom.placeCall(uri, Bundle())
        VehicleDetectionStore.appendHistory(context, "CALL_PLACED")
        return
      } catch (e: Exception) {
        VehicleDetectionStore.appendHistory(context, "CALL_FAILED", e.javaClass.simpleName)
      }
    } else {
      VehicleDetectionStore.appendHistory(context, "CALL_NO_PERMISSION")
    }

    // נפילה לאחור: בלי הרשאה או כשהחיוג נכשל.
    if (activity != null) {
      try {
        activity.startActivity(Intent(Intent.ACTION_DIAL, uri))
        return
      } catch (e: Exception) {
        // ממשיכים להתראה.
      }
    }
    postDialFallback(context)
  }

  /**
   * האם יש לטלפון רשת סלולרית לשיחה. בלי הרשאות נוספות: סים מוכן, מפעיל
   * רשום, ולא מצב טיסה. בספק - מחזירים true ומנסים להתקשר: עדיף ניסיון
   * שנכשל מאשר שיחה שלא נוסתה.
   */
  private fun hasCellService(context: Context): Boolean {
    return try {
      val airplane = Settings.Global.getInt(context.contentResolver, Settings.Global.AIRPLANE_MODE_ON, 0) != 0
      if (airplane) return false
      val tm = context.getSystemService(Context.TELEPHONY_SERVICE) as TelephonyManager
      tm.simState == TelephonyManager.SIM_STATE_READY && !tm.networkOperator.isNullOrEmpty()
    } catch (e: Exception) {
      true
    }
  }

  /**
   * עוצמת האזעקות של הטלפון למקסימום, בזמן שהאזעקה שלנו מצלצלת.
   *
   * בקשת הבעלים (24.11): "בקושי שומעים". הצליל שלנו מתנגן בערוץ האזעקות
   * (USAGE_ALARM), ולכן העוצמה שלו היא עוצמת האזעקות שההורה כיוון - ולפעמים
   * היא נמוכה, כי מישהו הנמיך את השעון המעורר. הורה שלא שומע את האזעקה הוא
   * בדיוק המקרה שהמוצר קיים בשבילו. העוצמה הקודמת נשמרת ומוחזרת ב"ראיתי"
   * או כשהשיחה יוצאת.
   */
  private fun boostAlarmVolume(context: Context) {
    try {
      val am = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
      val max = am.getStreamMaxVolume(AudioManager.STREAM_ALARM)
      val current = am.getStreamVolume(AudioManager.STREAM_ALARM)
      if (VehicleDetectionStore.getSavedAlarmVolume(context) < 0) {
        VehicleDetectionStore.setSavedAlarmVolume(context, current)
      }
      if (current < max) {
        am.setStreamVolume(AudioManager.STREAM_ALARM, max, 0)
        VehicleDetectionStore.appendHistory(context, "ALARM_VOLUME_MAX", "from=$current/$max")
      }
    } catch (e: Exception) {
      // "נא לא להפריע" יכול לחסום שינוי עוצמה. האזעקה עדיין מצלצלת בעוצמה הקיימת.
    }
  }

  private fun restoreAlarmVolume(context: Context) {
    val saved = VehicleDetectionStore.getSavedAlarmVolume(context)
    if (saved < 0) return
    try {
      val am = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
      am.setStreamVolume(AudioManager.STREAM_ALARM, saved, 0)
    } catch (e: Exception) {
      // לא קריטי.
    }
    VehicleDetectionStore.setSavedAlarmVolume(context, -1)
  }

  /**
   * "בדוק את ההגנה" (בקשת הבעלים, 24.11): מצלצל את האזעקה האמיתית, באותו ערוץ
   * ובאותה עוצמה כמו באזעקה אמיתית, ומחזיר מה יכול לחסום אותה. בלי שיחה ובלי
   * לגעת במצב ההסלמה. הורה ששמע את האזעקה פעם אחת סומך עליה - ומגלה מראש
   * אם ההתראות חסומות או שהעוצמה מושתקת.
   */
  fun runTest(context: Context): Map<String, Any> {
    ensureChannel(context)
    val notificationsEnabled = NotificationManagerCompat.from(context).areNotificationsEnabled()
    var channelBlocked = false
    var dndOn = false
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      val importance = nm.getNotificationChannel(CHANNEL_ID)?.importance ?: NotificationManager.IMPORTANCE_HIGH
      channelBlocked = importance < NotificationManager.IMPORTANCE_DEFAULT
      dndOn = nm.currentInterruptionFilter > NotificationManager.INTERRUPTION_FILTER_ALL
    }

    val am = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    val max = am.getStreamMaxVolume(AudioManager.STREAM_ALARM)
    val before = am.getStreamVolume(AudioManager.STREAM_ALARM)
    try {
      if (before < max) {
        am.setStreamVolume(AudioManager.STREAM_ALARM, max, 0)
        Handler(Looper.getMainLooper()).postDelayed({
          try {
            am.setStreamVolume(AudioManager.STREAM_ALARM, before, 0)
          } catch (e: Exception) {
            // לא קריטי.
          }
        }, TEST_VOLUME_HOLD_MS)
      }
    } catch (e: Exception) {
      // "נא לא להפריע" יכול לחסום שינוי עוצמה - הבדיקה תראה את זה.
    }

    // הבדיקה מנגנת בדיוק כמו האזעקה האמיתית: משירות האזעקה, ולא כצליל של התראה
    // (שאנדרואיד עוצר בהורדת הווילון). רק אם השירות לא עלה - ההתראה הישנה.
    if (AlarmService.startTest(context, TEST_VOLUME_HOLD_MS)) {
      VehicleDetectionStore.appendHistory(context, "TEST_ALARM")
      return mapOf(
        "notificationsEnabled" to notificationsEnabled,
        "channelBlocked" to channelBlocked,
        "dndOn" to dndOn,
        "alarmVolumeBefore" to before,
        "alarmVolumeMax" to max
      )
    }
    val body = NativeTexts.get(context, "test_body")
    val builder = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(smallIcon(context))
      .setContentTitle(NativeTexts.get(context, "test_title"))
      .setContentText(body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(body))
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setAutoCancel(true)
    try {
      NotificationManagerCompat.from(context).notify(TEST_NOTIFICATION_ID, builder.build())
    } catch (e: SecurityException) {
      // notificationsEnabled כבר יגיד false.
    }
    VehicleDetectionStore.appendHistory(context, "TEST_ALARM")

    val result: Map<String, Any> = mapOf(
      "notificationsEnabled" to notificationsEnabled,
      "channelBlocked" to channelBlocked,
      "dndOn" to dndOn,
      "alarmVolumeBefore" to before,
      "alarmVolumeMax" to max
    )
    return result
  }

  // ---------- התראות ----------

  private fun ensureChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    // שם ותיאור מותר לעדכן בערוץ קיים (רק צליל ועוצמה לא), ולכן אותו מזהה.
    val channel = NotificationChannel(CHANNEL_ID, NativeTexts.get(context, "alarm_channel_name"), NotificationManager.IMPORTANCE_HIGH)
    channel.description = NativeTexts.get(context, "alarm_channel_desc")
    channel.enableVibration(true)
    channel.vibrationPattern = longArrayOf(0, 700, 300, 700, 300, 700)
    channel.lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
    channel.setSound(
      Uri.parse("android.resource://${context.packageName}/raw/warning_alarm"),
      AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_ALARM)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build()
    )
    val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    nm.createNotificationChannel(channel)
  }

  private fun smallIcon(context: Context): Int {
    val id = context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
    return if (id != 0) id else android.R.drawable.ic_dialog_alert
  }

  private fun post(context: Context, builder: NotificationCompat.Builder) {
    try {
      NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, builder.build())
    } catch (e: SecurityException) {
      VehicleDetectionStore.appendHistory(context, "NOTIFY_BLOCKED", "escalation")
    }
  }

  private fun postCountdownNotification(context: Context) {
    ensureChannel(context)
    val name = NativeTexts.contactName(context)
    val seconds = VehicleDetectionStore.getCountdownMs(context) / 1000

    val activityIntent = Intent(context, CountdownActivity::class.java)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_USER_ACTION)
    val activityPi = PendingIntent.getActivity(
      context, RC_ACTIVITY, activityIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val builder = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(smallIcon(context))
      .setContentTitle(NativeTexts.get(context, "no_confirmation"))
      .setContentText(NativeTexts.get(context, "calling_in_seconds", "name" to name, "seconds" to seconds))
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setOngoing(true)
      .setAutoCancel(false)
      // מסך מלא מעל מסך הנעילה, כמו שעון מעורר או שיחה נכנסת.
      .setFullScreenIntent(activityPi, true)
      .setContentIntent(activityPi)
      .setSilent(AlarmService.soundActive)
      .addAction(0, NativeTexts.get(context, "ack_cancel_call"), acknowledgeIntent(context))
    post(context, builder)
  }

  private fun postUrgentNoContact(context: Context) {
    ensureChannel(context)
    val builder = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(smallIcon(context))
      .setContentTitle(NativeTexts.get(context, "still_not_confirmed"))
      .setContentText(NativeTexts.get(context, "check_children"))
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setAutoCancel(true)
      .addAction(0, NativeTexts.get(context, "ack"), acknowledgeIntent(context))
      .setContentIntent(tapToAcknowledgeIntent(context))
      .setSilent(AlarmService.soundActive)
    post(context, builder)
  }

  private fun postNoSignal(context: Context) {
    ensureChannel(context)
    val name = NativeTexts.contactName(context)
    val body = NativeTexts.get(context, "no_signal_body", "name" to name)
    val builder = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(smallIcon(context))
      .setContentTitle(NativeTexts.get(context, "call_failed_title"))
      .setContentText(body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(body))
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setAutoCancel(true)
      .addAction(0, NativeTexts.get(context, "ack"), acknowledgeIntent(context))
      .setContentIntent(tapToAcknowledgeIntent(context))
    post(context, builder)
  }

  private fun postDialFallback(context: Context) {
    ensureChannel(context)
    val name = NativeTexts.contactName(context)
    val phone = VehicleDetectionStore.getContactPhone(context)
    val dialPi = PendingIntent.getActivity(
      context, RC_ACTIVITY + 1, Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", phone, null)),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val builder = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(smallIcon(context))
      .setContentTitle(NativeTexts.get(context, "no_confirmation"))
      .setContentText(NativeTexts.get(context, "tap_to_call", "name" to name))
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setAutoCancel(true)
      .setContentIntent(dialPi)
    post(context, builder)
  }
}
