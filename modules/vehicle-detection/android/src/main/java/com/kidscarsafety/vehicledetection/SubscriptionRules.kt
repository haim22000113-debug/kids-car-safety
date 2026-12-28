package com.kidscarsafety.vehicledetection

/**
 * מה קורה להגנה כשיש או אין מנוי. פונקציות טהורות: בלי אנדרואיד, בלי רשת ובלי שעון.
 *
 * החלטת הבעלים (28.12.2026): כל האפליקציה בתשלום - חודש חינם ואז מנוי.
 *
 * הכלל שלא משתנה: **ההגנה לא נכבית בשקט, ולא בגלל ספק.** הורה שסומך על
 * הגנה שכבר לא פועלת נמצא במצב גרוע יותר ממי שלא התקין אותה. לכן:
 * - תקלה, חוסר אינטרנט או תשובה לא ברורה מגוגל לא משנים כלום.
 * - מנוי שנגמר: ההגנה ממשיכה 7 ימים, עם אזהרה בכל יום.
 * - לא נועלים לפני שההורה קיבל אזהרה ב-3 ימים שונים לפחות (טלפון שהיה כבוי שבוע).
 * - לא נועלים באמצע נסיעה או אזעקה.
 */
object SubscriptionRules {
  const val GRACE_MS = 7 * 24 * 60 * 60_000L
  const val MIN_WARNING_DAYS = 3
  const val DAY_MS = 24 * 60 * 60_000L

  /** עוד לא הייתה תשובה מגוגל. ההגנה פועלת. */
  const val UNKNOWN = "UNKNOWN"
  /** המנוי עוד לא הוגדר ב-Play Console (או לא נמכר במדינה הזו). הכל פתוח. */
  const val NOT_SOLD = "NOT_SOLD"
  const val ACTIVE = "ACTIVE"
  /** ההורה ביטל, אבל התקופה ששולמה (או חודש הניסיון) עוד לא נגמרה. */
  const val ENDING = "ENDING"
  /** התשלום עוד בדרך (למשל תשלום במזומן בחנות). עוד אין מנוי. */
  const val PENDING = "PENDING"
  const val NONE = "NONE"
  /** לא מצב, רק תשובה: לא הצלחנו לשאול את גוגל. */
  const val ERROR = "ERROR"

  data class State(
    val status: String = UNKNOWN,
    /** עד מתי ההגנה ממשיכה בלי מנוי. 0 = לא בתקופה כזו. */
    val graceUntil: Long = 0L,
    val locked: Boolean = false,
    /** בכמה ימים שונים ההורה הוזהר שההגנה עומדת להיכבות. */
    val warnedDays: Int = 0,
    val lastWarnedDay: Long = 0L,
  )

  /**
   * @param protectionWanted האם ההגנה כבר פעלה אצל ההורה הזה. הורה חדש, שעוד לא
   * הפעיל אותה, לא מאבד כלום - ולכן פשוט רואה את מסך המנוי. הורה שההגנה כבר
   * פועלת אצלו (גם אם אף פעם לא היה לו מנוי) מקבל את 7 הימים.
   */
  fun next(prev: State, answer: String, protectionWanted: Boolean, busy: Boolean, now: Long): State {
    when (answer) {
      ACTIVE, ENDING, NOT_SOLD -> return State(status = answer)
      NONE, PENDING -> Unit
      else -> return prev
    }
    if (prev.locked) return prev.copy(status = answer)
    if (prev.graceUntil == 0L) {
      return if (protectionWanted) {
        State(status = answer, graceUntil = now + GRACE_MS)
      } else {
        State(status = answer, locked = true)
      }
    }
    // שעון שהוזז אחורה לא מאריך את התקופה בלי סוף.
    val graceUntil = minOf(prev.graceUntil, now + GRACE_MS)
    val over = now >= graceUntil && prev.warnedDays >= MIN_WARNING_DAYS && !busy
    return prev.copy(status = answer, graceUntil = if (over) 0L else graceUntil, locked = over)
  }

  /** ההורה ראה היום אזהרה (התראה, או הכרטיס במסך הבית). נספר פעם אחת ביום. */
  fun warned(state: State, now: Long): State {
    val day = now / DAY_MS
    if (state.graceUntil == 0L || state.locked || state.lastWarnedDay == day) return state
    return state.copy(warnedDays = state.warnedDays + 1, lastWarnedDay = day)
  }
}
