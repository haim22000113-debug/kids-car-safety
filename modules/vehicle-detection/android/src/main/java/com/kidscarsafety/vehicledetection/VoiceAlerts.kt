package com.kidscarsafety.vehicledetection

import android.content.Context

/**
 * קובצי הקול של האזהרות (משוב בודקים ובקשת הבעלים, 29.12.2026): קול שאומר
 * "אל תשכח את הילדים ברכב! בדקת שכולם יצאו?" במקום הסירנה, בלשון זכר או נקבה.
 *
 * הקול בעברית בלבד. בשפה אחרת - הסירנה, כמו קודם (קול עברי להורה שבחר אנגלית
 * היה מבלבל). קובץ חסר - הסירנה: האזהרה אף פעם לא שקטה.
 *
 * הקבצים נבנים ב-scripts/build-voice-alerts.py, ושמם הוא גם שם המשאב
 * (res/raw). אותם שמות ב-src/content/voiceAlerts.ts.
 */
object VoiceAlerts {
  /** הסירנה. */
  const val FALLBACK = "warning_alarm"

  private fun exists(context: Context, name: String): Boolean =
    context.resources.getIdentifier(name, "raw", context.packageName) != 0

  /** שם המשאב לפי הפנייה, או null כשהשפה לא עברית או שהקובץ חסר. */
  private fun voice(context: Context, base: String): String? {
    if (AppLanguage.get(context) != AppLanguage.HE) return null
    val name = base + if (VehicleDetectionStore.isFemale(context)) "_female" else "_male"
    return if (exists(context, name)) name else null
  }

  /** האזעקה (שירות האזעקה, הגיבוי, "בדוק את ההגנה"). alarm_voice_male / alarm_voice_female. */
  fun alarm(context: Context): String = voice(context, "alarm_voice") ?: FALLBACK

  /** מסך הספירה לפני השיחה. countdown_voice_male / countdown_voice_female. */
  fun countdown(context: Context): String = voice(context, "countdown_voice") ?: FALLBACK

  /**
   * ההתראה הראשונה, בעוצמת התראה רגילה. first_voice_male / first_voice_female.
   * null = צליל ההתראה הרגיל של הטלפון, כמו קודם.
   */
  fun firstWarning(context: Context): String? = voice(context, "first_voice")
}
