package com.kidscarsafety.vehicledetection

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * אחסון קטן ומשותף בין המקלט (שרץ גם כשהאפליקציה סגורה) לבין שכבת ה-JavaScript.
 *
 * למה זה נחוץ: כשגוגל מזהה שההורה יצא מהרכב, היא מעירה רק את המקלט - לא את
 * האפליקציה. ה-JavaScript לא רץ באותו רגע ואי אפשר לשלוח לו אירוע. לכן המקלט
 * רושם כאן מה קרה, וכשההורה פותח את האפליקציה (בדרך כלל בלחיצה על ההתראה)
 * ה-JavaScript קורא את מה שנרשם ומגיב בהתאם.
 */
object VehicleDetectionStore {

  // ---------- פנייה להורה (משוב בודקים, 29.12.2026) ----------

  /** "male" / "female". ה-JS מסנכרן (setAddressForm). בלי ערך - זכר, כמו קודם. */
  private const val KEY_ADDRESS_FORM = "address_form"

  fun setAddressForm(context: Context, form: String) {
    prefs(context).edit().putString(KEY_ADDRESS_FORM, if (form == "female") "female" else "male").apply()
  }

  fun isFemale(context: Context): Boolean = prefs(context).getString(KEY_ADDRESS_FORM, "male") == "female"

  private const val PREFS = "vehicle_detection_prefs"

  private const val KEY_LAST_EVENT = "last_event"
  private const val KEY_LAST_EVENT_AT = "last_event_at"
  private const val KEY_TRACKING = "tracking_enabled"
  /**
   * ההורה רוצה הגנה (הדליק אותה ולא כיבה). שונה מ-KEY_TRACKING, שאומר אם הרישום
   * מול גוגל הצליח - כשהרישום נופל, ההורה עדיין רוצה הגנה, ובדיוק אז צריך להודיע לו.
   */
  private const val KEY_PROTECTION_WANTED = "protection_wanted"
  /** ההורה מחק את כל הנתונים, ועוד לא הדליק הגנה מחדש. ראה eraseAll. */
  private const val KEY_ERASED = "erased"

  /**
   * מתי זוהתה הכניסה לרכב, בנפרד מהאירוע האחרון.
   *
   * למה צריך שדה נפרד: יש כאן משבצת אחת לאירוע האחרון, ובנסיעה רגילה
   * היציאה דורסת את הכניסה. בלי הזמן הזה, כשההורה פותח את האפליקציה
   * אחרי שהיא הייתה סגורה כל הנסיעה, ה-JavaScript רואה "יציאה מרכב"
   * בלי שום עדות לכך שהייתה נסיעה - ומתעלם ממנה. ההורה היה מקבל התראה
   * שלוחצים עליה ולא קורה כלום.
   */
  private const val KEY_LAST_ENTER_AT = "last_enter_at"

  /**
   * מתי קרה (בפועל, לא מתי נמסר) מעבר הרכב האחרון שהתקבל. לא נמחק עם
   * clearEvent - הוא קיים כדי לזהות מעבר ישן שגוגל שולחת שוב.
   */
  private const val KEY_LAST_TRANSITION_AT = "last_transition_at"
  private const val KEY_LAST_TRANSITION_TYPE = "last_transition_type"
  private const val KEY_LAST_ALERT_AT = "last_alert_at"
  private const val SAME_MOMENT_MS = 5_000L
  /**
   * "ראיתי" מכסה רק יציאה שקרתה עד כמה דקות אחרי האזהרה שעליה נלחץ.
   * חייב להיות זהה ל-ACK_SAME_STOP_MINUTES ב-config.ts (יש בדיקה). ראה isTripAcknowledged.
   */
  const val ACK_SAME_STOP_MS = 10 * 60_000L
  private const val KEY_MOVING_SINCE = "moving_since"
  private const val KEY_MOVING_UPDATED_AT = "moving_updated_at"
  private const val KEY_MOVING_REQUIRED_MS = "moving_required_ms"
  private const val KEY_LAST_WALK_AT = "last_walk_at"
  private const val KEY_CAR_DEVICES = "car_bt_devices"
  private const val KEY_CAR_CONNECTED_AT = "car_bt_connected_at"
  private const val KEY_LAST_BT_ALERT_AT = "last_bt_alert_at"
  private const val BT_COVERS_MS = 10 * 60_000L
  private const val KEY_LOW_BATTERY_WARNED_AT = "low_battery_warned_at"

  const val EVENT_ENTER = "ENTER_VEHICLE"
  const val EVENT_EXIT = "EXIT_VEHICLE"

  /**
   * היסטוריה מתגלגלת של כל מה שקרה בצד הנייטיב.
   *
   * למה זה קיים: בבדיקות שטח הזיהוי עבד "לפעמים". בלי היסטוריה אין שום
   * דרך לדעת למה - האם גוגל בכלל זיהתה יציאה מרכב, כמה זמן אחרי שזה
   * קרה היא שלחה את זה, ואם הרישום נפל. המשבצת הבודדת של "האירוע
   * האחרון" נדרסת בכל אירוע ולכן לא עוזרת לאבחון.
   *
   * נשמרים רק סוג האירוע, שעה ועיכוב. **שום מיקום.** זה עומד בכלל
   * הפרטיות של הפרויקט: לא כותבים לדיסק יומן מיקומים.
   */
  private const val KEY_HISTORY = "history"
  private const val HISTORY_MAX = 80

  fun appendHistory(context: Context, type: String, detail: String = "") {
    try {
      val arr = JSONArray(prefs(context).getString(KEY_HISTORY, "[]"))
      val entry = JSONObject()
        .put("type", type)
        .put("at", System.currentTimeMillis())
        .put("detail", detail)
      arr.put(entry)
      // שומרים רק את האחרונים, כדי שהקובץ לא יגדל בלי סוף.
      val trimmed = JSONArray()
      val from = maxOf(0, arr.length() - HISTORY_MAX)
      for (i in from until arr.length()) trimmed.put(arr.get(i))
      prefs(context).edit().putString(KEY_HISTORY, trimmed.toString()).apply()
    } catch (e: Exception) {
      // יומן אבחון בלבד - אסור שכישלון בו ישבור את הזיהוי עצמו.
    }
  }

  /** מוחזר כמחרוזת JSON ולא כאובייקט, כדי לחסוך המרות טיפוסים מול ה-JavaScript. */
  fun getHistory(context: Context): String = prefs(context).getString(KEY_HISTORY, "[]") ?: "[]"

  fun clearHistory(context: Context) {
    prefs(context).edit().remove(KEY_HISTORY).apply()
  }

  // ---------- הסלמה לאיש קשר ----------
  //
  // כל מה שהמקלט ומסך הספירה לאחור צריכים כדי לפעול בלי JavaScript:
  // פרטי איש הקשר (ה-JS מסנכרן אותם לכאן), כמה זמן לחכות, ובאיזה שלב
  // ההסלמה נמצאת. השלב נשמר כאן ולא בזיכרון, כי שלושה רכיבים שונים
  // (מקלט ההתראה, מקלט ההסלמה ומסך הספירה) צריכים לראות אותו, לפעמים
  // בתהליכים שונים.

  private const val KEY_CONTACT_NAME = "contact_name"
  private const val KEY_CONTACT_PHONE = "contact_phone"
  private const val KEY_SECOND_CONTACT_NAME = "second_contact_name"
  private const val KEY_SECOND_CONTACT_PHONE = "second_contact_phone"
  private const val KEY_CALL_PLACED_AT = "call_placed_at"
  private const val KEY_CALLS_PLACED = "calls_placed"
  private const val KEY_SECOND_CALL_WAITED = "second_call_waited"
  private const val KEY_CALL_DEADLINE_MS = "call_deadline_ms"
  private const val KEY_COUNTDOWN_MS = "countdown_ms"
  private const val KEY_URGENT_DELAY_MS = "urgent_delay_ms"
  private const val KEY_ACK_WINDOW_MS = "ack_window_ms"
  /** מתי ההורה אישר "ראיתי" לאחרונה. לא נמחק - ראה isTripAcknowledged. */
  private const val KEY_LAST_ACK_AT = "last_ack_at"
  /** מתי קרתה הכניסה האחרונה לרכב שהתקבלה. לא נמחק עם clearEvent. */
  private const val KEY_LAST_VEHICLE_ENTER_AT = "last_vehicle_enter_at"
  private const val KEY_ESC_STATE = "escalation_state"
  private const val KEY_ESC_FOR = "escalation_for"
  private const val KEY_ESC_CALL_AT = "escalation_call_at"
  private const val KEY_CALL_RETRIES = "call_retries"
  private const val KEY_LOW_BATTERY_PERCENT = "low_battery_percent"
  private const val KEY_SAVED_ALARM_VOLUME = "saved_alarm_volume"
  private const val KEY_CONFIRMED_AT = "native_confirmed_at"
  private const val KEY_SUPPRESS_UNTIL = "suppress_until"
  private const val KEY_SUPPRESS_NEXT = "suppress_next"
  private const val KEY_SUPPRESS_USED = "suppress_used"

  const val ESC_IDLE = "IDLE"
  const val ESC_SCHEDULED = "SCHEDULED"
  const val ESC_COUNTDOWN = "COUNTDOWN"
  const val ESC_CANCELLED = "CANCELLED"
  /** שיחה יצאה, וממתינים שתסתיים. אחריה - ESC_FOLLOW_UP. */
  const val ESC_CALLED = "CALLED"
  /** אחרי השיחה, ועדיין בלי "ראיתי": האזעקה חזרה. ראה EscalationScheduler.followUp. */
  const val ESC_FOLLOW_UP = "FOLLOW_UP"
  /** הסתיים בלי שיחה כי אין איש קשר - הוצגה רק אזעקה. */
  const val ESC_ALERTED = "ALERTED"

  fun setEscalationConfig(
    context: Context, name: String, phone: String, deadlineMs: Long, countdownMs: Long, urgentDelayMs: Long,
    ackWindowMs: Long
  ) {
    prefs(context).edit()
      .putString(KEY_CONTACT_NAME, name)
      .putString(KEY_CONTACT_PHONE, phone)
      .putLong(KEY_CALL_DEADLINE_MS, deadlineMs)
      .putLong(KEY_COUNTDOWN_MS, countdownMs)
      .putLong(KEY_URGENT_DELAY_MS, urgentDelayMs)
      .putLong(KEY_ACK_WINDOW_MS, ackWindowMs)
      .apply()
  }

  fun getContactName(context: Context): String = prefs(context).getString(KEY_CONTACT_NAME, "") ?: ""
  fun getContactPhone(context: Context): String = prefs(context).getString(KEY_CONTACT_PHONE, "") ?: ""

  /** איש הקשר השני (רשות). ריק = אין. */
  fun setSecondContact(context: Context, name: String, phone: String) {
    prefs(context).edit()
      .putString(KEY_SECOND_CONTACT_NAME, name)
      .putString(KEY_SECOND_CONTACT_PHONE, phone)
      .apply()
  }
  fun getSecondContactName(context: Context): String = prefs(context).getString(KEY_SECOND_CONTACT_NAME, "") ?: ""
  fun getSecondContactPhone(context: Context): String = prefs(context).getString(KEY_SECOND_CONTACT_PHONE, "") ?: ""

  /** מתי יצאה השיחה האחרונה באירוע הנוכחי. */
  fun setCallPlacedAt(context: Context, at: Long) {
    prefs(context).edit().putLong(KEY_CALL_PLACED_AT, at).commit()
  }
  fun getCallPlacedAt(context: Context): Long = prefs(context).getLong(KEY_CALL_PLACED_AT, 0L)

  /** כמה שיחות יצאו באירוע הנוכחי: 0, 1 (איש הקשר), 2 (גם השני). */
  fun setCallsPlaced(context: Context, n: Int) {
    prefs(context).edit().putInt(KEY_CALLS_PLACED, n).commit()
  }
  fun getCallsPlaced(context: Context): Int = prefs(context).getInt(KEY_CALLS_PLACED, 0)

  /** השיחה לאיש הקשר השני נדחתה כי הטלפון היה באמצע שיחה. ראה callSecondContact. */
  fun setSecondCallWaited(context: Context, waited: Boolean) {
    prefs(context).edit().putBoolean(KEY_SECOND_CALL_WAITED, waited).commit()
  }
  fun didSecondCallWait(context: Context): Boolean = prefs(context).getBoolean(KEY_SECOND_CALL_WAITED, false)

  fun getCallDeadlineMs(context: Context): Long = prefs(context).getLong(KEY_CALL_DEADLINE_MS, 240_000L)
  fun getCountdownMs(context: Context): Long = prefs(context).getLong(KEY_COUNTDOWN_MS, 60_000L)
  /** כמה זמן מהיציאה מהרכב עד האזעקה. ברירת המחדל זהה ל-config.ts. */
  fun getUrgentDelayMs(context: Context): Long = prefs(context).getLong(KEY_URGENT_DELAY_MS, 60_000L)

  fun setLastAckAt(context: Context, at: Long) {
    prefs(context).edit().putLong(KEY_LAST_ACK_AT, at).commit()
  }

  fun getLastAckAt(context: Context): Long = prefs(context).getLong(KEY_LAST_ACK_AT, 0L)

  fun setLastVehicleEnterAt(context: Context, at: Long) {
    prefs(context).edit().putLong(KEY_LAST_VEHICLE_ENTER_AT, at).commit()
  }

  /**
   * האם הנסיעה הנוכחית כבר אושרה ("ראיתי").
   *
   * כן, אם ההורה אישר אחרי הכניסה האחרונה לרכב, ולפני פחות מחלון האישור
   * (ACK_COVERS_TRIP_MINUTES ב-config.ts). אז יציאה נוספת שמגיעה - בדרך
   * כלל מהמזהה השני, באיחור - שייכת לאותה נסיעה ולא מתריעה שוב.
   *
   * @param exitAt מתי קרתה היציאה שבודקים (זמן ההתרחשות לפי גוגל, או רגע ההחלטה
   * של המזהה לפי מיקום). ברירת מחדל: עכשיו.
   */
  fun isTripAcknowledged(context: Context, now: Long, exitAt: Long = now): Boolean {
    val p = prefs(context)
    val ackAt = p.getLong(KEY_LAST_ACK_AT, 0L)
    if (ackAt == 0L || ackAt > now) return false
    val window = p.getLong(KEY_ACK_WINDOW_MS, 30 * 60_000L)
    val enterAt = p.getLong(KEY_LAST_VEHICLE_ENTER_AT, 0L)
    /**
     * "ראיתי" מכסה רק את היציאה שעליה הוזהר. אם אחרי היציאה הזו גוגל דיווחה
     * על כניסה לרכב - ההורה המשיך לנסוע, ויציאה הבאה היא יציאה חדשה.
     *
     * בדיקת שטח (26.11): אזהרת שווא באמצע נסיעה (יציאה+כניסה באותה שנייה),
     * ההורה לחץ "ראיתי", ושש דקות אחר כך יציאה אמיתית עם הליכה נזרקה
     * כ-ACKED_SKIP - כי הכניסה (11:11:09) הייתה לפני האישור (11:14:35).
     * בלי התנאי הזה, אזהרת שווא אחת משתיקה את האמיתית שאחריה.
     */
    val alertAt = p.getLong(KEY_LAST_ALERT_AT, 0L)
    // סובלנות של כמה שניות: יציאה וכניסה מגוגל מגיעות לפעמים באותה שנייה
    // בדיוק (שוב 29.11, 11:24:33 ו-11:25:10), וזמן ההתרחשות של כל אחת מחושב
    // בנפרד - הכניסה יכולה לצאת מילישניות "לפני" היציאה. בלי הסובלנות, אותו
    // מקרה בדיוק שהתיקון נועד לו היה נופל בצד הלא נכון.
    if (alertAt != 0L && enterAt >= alertAt - SAME_MOMENT_MS) return false
    /**
     * "ראיתי" מכסה רק את העצירה שעליה הוזהר - גם כשגוגל לא דיווחה בינתיים על כניסה.
     *
     * בדיקת שטח (16.12, תחנת דלק): המזהה לפי מיקום הזהיר ב-16:12 בזמן שההורה
     * עמד בתור (אזהרת שווא), ההורה לחץ "ראיתי" והמשיך לנסוע. גוגל לא דיווחה על
     * כניסה - כי מבחינתה הוא לא יצא מהרכב. ב-16:29 הוא חנה ויצא (יציאה + הליכה
     * מגוגל), והיציאה נזרקה כ-ACKED_SKIP. אותה עצירה מדווחת משני המזהים בהפרש
     * של דקות ספורות; יציאה שקרתה יותר מ-ACK_SAME_STOP_MS אחרי האזהרה היא
     * עצירה אחרת. המחיר (נדיר): אזהרה שנייה על אותה עצירה, אם גוגל החליטה מאוד
     * באיחור - עוד לחיצה על "ראיתי". בספק - מזהירים.
     */
    if (alertAt != 0L && exitAt - alertAt > ACK_SAME_STOP_MS) return false
    return ackAt > enterAt && now - ackAt < window
  }

  /** מתי קרתה היציאה שעליה הוזהר ההורה לאחרונה. ראה isTripAcknowledged. */
  fun setLastAlertAt(context: Context, at: Long) {
    prefs(context).edit().putLong(KEY_LAST_ALERT_AT, at).commit()
  }

  // commit ולא apply: השלב נקרא מיד ברכיב אחר, ואסור שהכתיבה תהיה עדיין בדרך.
  fun setEscalationState(context: Context, state: String) {
    prefs(context).edit().putString(KEY_ESC_STATE, state).commit()
  }
  fun getEscalationState(context: Context): String = prefs(context).getString(KEY_ESC_STATE, ESC_IDLE) ?: ESC_IDLE

  /** מזהה את האירוע שההסלמה שייכת לו - הזמן שבו השיחה אמורה לצאת. */
  fun setEscalationFor(context: Context, callAt: Long) {
    prefs(context).edit().putLong(KEY_ESC_FOR, callAt).commit()
  }
  fun getEscalationFor(context: Context): Long = prefs(context).getLong(KEY_ESC_FOR, 0L)

  /** מתי בדיוק השיחה יוצאת, כדי שמסך הספירה יראה את אותו שעון כמו ההתראה. */
  fun setCallAt(context: Context, at: Long) {
    prefs(context).edit().putLong(KEY_ESC_CALL_AT, at).commit()
  }
  fun getCallAt(context: Context): Long = prefs(context).getLong(KEY_ESC_CALL_AT, 0L)

  /** עוצמת האזעקות של ההורה לפני שהגברנו אותה, או -1. ראה boostAlarmVolume. */
  fun setSavedAlarmVolume(context: Context, volume: Int) {
    prefs(context).edit().putInt(KEY_SAVED_ALARM_VOLUME, volume).commit()
  }
  fun getSavedAlarmVolume(context: Context): Int = prefs(context).getInt(KEY_SAVED_ALARM_VOLUME, -1)

  /** ברירת המחדל זהה ל-LOW_BATTERY_WARNING_PERCENT ב-config.ts. */
  fun setLowBatteryPercent(context: Context, percent: Int) {
    prefs(context).edit().putInt(KEY_LOW_BATTERY_PERCENT, percent).apply()
  }
  fun getLowBatteryPercent(context: Context): Int = prefs(context).getInt(KEY_LOW_BATTERY_PERCENT, 20)

  // ---------- הרכב בבלוטות' (CarBluetoothReceiver) ----------

  /** הרכבים שההורה בחר: "כתובת|שם" לכל שורה. */
  fun setCarDevices(context: Context, devices: List<Pair<String, String>>) {
    val value = devices.joinToString("\n") { (address, name) -> address + "|" + name.replace("\n", " ") }
    prefs(context).edit().putString(KEY_CAR_DEVICES, value).apply()
  }

  fun getCarDevices(context: Context): List<Pair<String, String>> {
    val raw = prefs(context).getString(KEY_CAR_DEVICES, "") ?: ""
    return raw.split("\n").filter { it.contains("|") }.map {
      val i = it.indexOf('|')
      it.substring(0, i) to it.substring(i + 1)
    }
  }

  fun isCarDevice(context: Context, address: String): Boolean =
    getCarDevices(context).any { it.first.equals(address, ignoreCase = true) }

  fun setCarConnectedAt(context: Context, at: Long) {
    prefs(context).edit().putLong(KEY_CAR_CONNECTED_AT, at).commit()
    // חיבור מחדש לרכב = נסיעה חדשה. אזהרת בלוטות' קודמת כבר לא מכסה כלום.
    if (at > 0L) prefs(context).edit().putLong(KEY_LAST_BT_ALERT_AT, 0L).commit()
  }
  fun getCarConnectedAt(context: Context): Long = prefs(context).getLong(KEY_CAR_CONNECTED_AT, 0L)

  fun setLastBtAlertAt(context: Context, at: Long) {
    prefs(context).edit().putLong(KEY_LAST_BT_ALERT_AT, at).commit()
  }

  /**
   * יציאה מגוגל שהיא אותה עצירה שהבלוטות' כבר הזהיר עליה: עד 10 דקות אחריו,
   * ובלי כניסה לרכב מגוגל מאז.
   */
  fun isCoveredByBtAlert(context: Context, now: Long): Boolean {
    val p = prefs(context)
    val btAt = p.getLong(KEY_LAST_BT_ALERT_AT, 0L)
    if (btAt <= 0L || btAt > now || now - btAt > BT_COVERS_MS) return false
    return p.getLong(KEY_LAST_VEHICLE_ENTER_AT, 0L) < btAt - SAME_MOMENT_MS
  }

  /** "הילדים לא איתי" פעיל, בלי לצרוך את הדילוג החד-פעמי. */
  fun isSuppressedNow(context: Context): Boolean {
    val p = prefs(context)
    return p.getLong(KEY_SUPPRESS_UNTIL, 0L) > System.currentTimeMillis() || p.getBoolean(KEY_SUPPRESS_NEXT, false)
  }

  /** ראיה מהמיקום (ה-JS): ממתי הרכב נוסע ברצף. 0 = אין ראיה. */
  fun setMovementEvidence(context: Context, movingSince: Long, updatedAt: Long, requiredMs: Long) {
    prefs(context).edit()
      .putLong(KEY_MOVING_SINCE, movingSince)
      .putLong(KEY_MOVING_UPDATED_AT, updatedAt)
      .putLong(KEY_MOVING_REQUIRED_MS, requiredMs)
      .apply()
  }

  /**
   * האם המיקום מראה נסיעה רציפה בלי עצירה, לפחות requiredMs, עד ממש עכשיו.
   * ראיה ישנה מ-2 דקות לא נחשבת (משימת המיקום אולי הורדמה) - ואז false.
   */
  fun hasContinuousDriving(context: Context, now: Long): Boolean {
    val p = prefs(context)
    val since = p.getLong(KEY_MOVING_SINCE, 0L)
    val updatedAt = p.getLong(KEY_MOVING_UPDATED_AT, 0L)
    val required = p.getLong(KEY_MOVING_REQUIRED_MS, 10 * 60_000L)
    if (since <= 0L || updatedAt <= 0L || updatedAt > now + 5_000L) return false
    if (now - updatedAt > 2 * 60_000L) return false
    return updatedAt - since >= required
  }

  fun setLastWalkAt(context: Context, at: Long) {
    prefs(context).edit().putLong(KEY_LAST_WALK_AT, at).apply()
  }
  fun getLastWalkAt(context: Context): Long = prefs(context).getLong(KEY_LAST_WALK_AT, 0L)

  /** מתי נשלחה אזהרת הסוללה האחרונה (פעם בשלוש שעות לכל היותר). */
  fun setLowBatteryWarnedAt(context: Context, at: Long) {
    prefs(context).edit().putLong(KEY_LOW_BATTERY_WARNED_AT, at).apply()
  }
  fun getLowBatteryWarnedAt(context: Context): Long = prefs(context).getLong(KEY_LOW_BATTERY_WARNED_AT, 0L)

  /** כמה פעמים השיחה נדחתה בגלל שאין קליטה. מתאפס בכל הסלמה חדשה. */
  fun setCallRetries(context: Context, n: Int) {
    prefs(context).edit().putInt(KEY_CALL_RETRIES, n).commit()
  }
  fun getCallRetries(context: Context): Int = prefs(context).getInt(KEY_CALL_RETRIES, 0)

  /** ההורה לחץ "ראיתי" בצד הנייטיב. ה-JS קורא את זה ומסיים את האירוע. */
  fun markConfirmed(context: Context) {
    prefs(context).edit().putLong(KEY_CONFIRMED_AT, System.currentTimeMillis()).commit()
  }
  fun consumeConfirmed(context: Context): Long {
    val at = prefs(context).getLong(KEY_CONFIRMED_AT, 0L)
    if (at > 0L) prefs(context).edit().remove(KEY_CONFIRMED_AT).commit()
    return at
  }

  /**
   * מצב "הילדים לא איתי". מסונכרן מה-JS.
   * until - עד מתי (למשל סוף היום); next - דילוג חד-פעמי על היציאה הבאה.
   */
  fun setSuppression(context: Context, untilMs: Long, nextOnce: Boolean) {
    prefs(context).edit().putLong(KEY_SUPPRESS_UNTIL, untilMs).putBoolean(KEY_SUPPRESS_NEXT, nextOnce).apply()
  }

  /** בודק אם להתעלם מהיציאה הזו, וצורך את הדילוג החד-פעמי אם יש. */
  fun consumeSuppression(context: Context): Boolean {
    val p = prefs(context)
    if (p.getLong(KEY_SUPPRESS_UNTIL, 0L) > System.currentTimeMillis()) return true
    if (p.getBoolean(KEY_SUPPRESS_NEXT, false)) {
      p.edit().putBoolean(KEY_SUPPRESS_NEXT, false).putBoolean(KEY_SUPPRESS_USED, true).commit()
      return true
    }
    return false
  }

  /** האם הדילוג החד-פעמי נוצל - כדי שה-JS ינקה את ההגדרה אצל ההורה. */
  fun consumeSuppressionUsed(context: Context): Boolean {
    val used = prefs(context).getBoolean(KEY_SUPPRESS_USED, false)
    if (used) prefs(context).edit().putBoolean(KEY_SUPPRESS_USED, false).commit()
    return used
  }

  private fun prefs(context: Context) =
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun recordEvent(context: Context, event: String, atMillis: Long) {
    val editor = prefs(context).edit()
      .putString(KEY_LAST_EVENT, event)
      .putLong(KEY_LAST_EVENT_AT, atMillis)

    // כניסה לרכב נשמרת גם בשדה משלה, שהיציאה לא דורסת.
    if (event == EVENT_ENTER) {
      editor.putLong(KEY_LAST_ENTER_AT, atMillis)
    }

    editor.apply()
  }

  fun getLastEvent(context: Context): String? = prefs(context).getString(KEY_LAST_EVENT, null)

  fun getLastEventAt(context: Context): Long = prefs(context).getLong(KEY_LAST_EVENT_AT, 0L)

  /** מתי זוהתה הכניסה האחרונה לרכב, או 0 אם לא זוהתה כזו. */
  fun getLastEnterAt(context: Context): Long = prefs(context).getLong(KEY_LAST_ENTER_AT, 0L)

  fun getLastTransitionAt(context: Context): Long = prefs(context).getLong(KEY_LAST_TRANSITION_AT, 0L)

  /** סוג המעבר האחרון שהתקבל (כניסה/יציאה). ראה הבדיקה של מעבר ישן במקלט. */
  fun setLastTransitionType(context: Context, type: Int) {
    prefs(context).edit().putInt(KEY_LAST_TRANSITION_TYPE, type).commit()
  }
  fun getLastTransitionType(context: Context): Int = prefs(context).getInt(KEY_LAST_TRANSITION_TYPE, -1)

  fun setLastTransitionAt(context: Context, at: Long) {
    prefs(context).edit().putLong(KEY_LAST_TRANSITION_AT, at).commit()
  }

  /** נקרא אחרי שה-JavaScript טיפל באירוע, כדי שלא יטופל שוב בפתיחה הבאה. */
  fun clearEvent(context: Context) {
    prefs(context).edit()
      .remove(KEY_LAST_EVENT)
      .remove(KEY_LAST_EVENT_AT)
      .remove(KEY_LAST_ENTER_AT)
      .apply()
  }

  fun setTracking(context: Context, enabled: Boolean) {
    prefs(context).edit().putBoolean(KEY_TRACKING, enabled).apply()
  }

  fun isTracking(context: Context): Boolean = prefs(context).getBoolean(KEY_TRACKING, false)

  fun setProtectionWanted(context: Context, wanted: Boolean) {
    val editor = prefs(context).edit().putBoolean(KEY_PROTECTION_WANTED, wanted)
    if (wanted) editor.remove(KEY_ERASED)
    editor.apply()
  }

  /**
   * "מחק הכל" בהגדרות: אנשי הקשר, הרכב, היומן וכל המצב. commit ולא apply - מיד
   * אחרי זה אסור שרכיב אחר עוד יקרא את איש הקשר.
   *
   * KEY_ERASED נשאר: ביטול הרישום מול גוגל יכול להתעכב או להיכשל, ואז עוד תגיע
   * יציאה מרכב. הסימון נפרד מ-KEY_PROTECTION_WANTED בכוונה: הוא נדלק רק במחיקה
   * מפורשת, ולכן לא יכול להשתיק הורה שלא מחק כלום.
   */
  fun eraseAll(context: Context) {
    prefs(context).edit().clear().putBoolean(KEY_ERASED, true).commit()
  }
  fun isErased(context: Context): Boolean = prefs(context).getBoolean(KEY_ERASED, false)
  fun isProtectionWanted(context: Context): Boolean = prefs(context).getBoolean(KEY_PROTECTION_WANTED, false)
}
