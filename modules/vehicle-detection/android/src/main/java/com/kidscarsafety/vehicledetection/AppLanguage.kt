package com.kidscarsafety.vehicledetection

import android.content.Context
import com.facebook.react.modules.i18nmanager.I18nUtil

/**
 * שפת האפליקציה (בקשת הבעלים 17.12: עברית, אנגלית, רוסית, ערבית).
 *
 * נשמרת כאן ולא רק ב-JavaScript, כי ההתראות, האזעקה ומסך הספירה נשלחים מקוד
 * Kotlin כשה-JavaScript לא רץ בכלל - והם חייבים לדבר בשפה של ההורה.
 *
 * הכיוון (ימין לשמאל או שמאל לימין) נקבע כאן, בעליית המודול, לפני שריאקט
 * נטען - כך המסך הראשון כבר בכיוון הנכון. בלי שפה שמורה: עברית, כמו תמיד.
 */
object AppLanguage {
  const val HE = "he"
  const val EN = "en"
  const val RU = "ru"
  const val AR = "ar"
  private val ALL = setOf(HE, EN, RU, AR)

  private const val PREFS = "app_language"
  private const val KEY_LANGUAGE = "language"

  private fun prefs(context: Context) =
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun get(context: Context): String {
    val stored = prefs(context).getString(KEY_LANGUAGE, null)
    return if (stored != null && stored in ALL) stored else HE
  }

  /** האם ההורה כבר בחר שפה (מסך הבחירה מוצג רק כשלא). */
  fun isChosen(context: Context): Boolean =
    prefs(context).getString(KEY_LANGUAGE, null) in ALL

  /** commit ולא apply: מיד אחרי זה האפליקציה עולה מחדש, ושמירה ברקע הייתה הולכת לאיבוד. */
  fun set(context: Context, language: String): Boolean {
    if (language !in ALL) return false
    val ok = prefs(context).edit().putString(KEY_LANGUAGE, language).commit()
    applyDirection(context)
    return ok
  }

  fun isRtl(language: String): Boolean = language == HE || language == AR

  /**
   * ימין לשמאל לעברית וערבית, שמאל לימין לאנגלית ורוסית. allowRTL(false) נדרש
   * באנגלית: בטלפון שמוגדר בעברית, ריאקט היה הופך את המסך גם בלי forceRTL.
   */
  fun applyDirection(context: Context) {
    val rtl = isRtl(get(context))
    try {
      I18nUtil.instance.allowRTL(context, rtl)
      I18nUtil.instance.forceRTL(context, rtl)
    } catch (e: Throwable) {
      // כיוון שגוי הוא פגם תצוגה; אסור שיפיל את עליית האפליקציה.
    }
  }
}
