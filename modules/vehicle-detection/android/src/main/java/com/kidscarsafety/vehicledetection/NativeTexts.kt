package com.kidscarsafety.vehicledetection

import android.content.Context

/**
 * כל הטקסטים שהצד הנייטיב מציג להורה (התראות, אזעקה, מסך הספירה), בארבע שפות.
 *
 * הפונקציה tr מחייבת את כל ארבע השפות - מהדר Kotlin לא יבנה טקסט שחסרה לו שפה.
 * בדיקה ב-__tests__/i18n.test.ts מוודאת שאין טקסט עברי שנשאר בקבצים האחרים.
 *
 * כלל הניסוח בכל שפה: שואלים "בדקת שכל הילדים יצאו?", ולעולם לא טוענים
 * שיש ילד ברכב. התרגומים לערבית ולרוסית צריכים בדיקה של דובר שפת אם.
 *
 * {name}, {seconds}, {percent} מוחלפים בערכים.
 */
object NativeTexts {

  private class Tr(val he: String, val en: String, val ru: String, val ar: String)

  private fun tr(he: String, en: String, ru: String, ar: String) = Tr(he, en, ru, ar)

  private val TEXTS: Map<String, Tr> = mapOf(
    "contact_fallback" to tr(
      he = "איש הקשר",
      en = "your contact",
      ru = "вашему контакту",
      ar = "جهة الاتصال",
    ),
    "ack" to tr(
      he = "ראיתי, אני מטפל",
      en = "I saw it, I'm on it",
      ru = "Вижу, уже проверяю",
      ar = "رأيت، أنا أتولى الأمر",
    ),
    "ack_cancel_call" to tr(
      he = "ראיתי — בטל שיחה",
      en = "I saw it — cancel the call",
      ru = "Вижу — отменить звонок",
      ar = "رأيت — ألغِ المكالمة",
    ),
    "call_now" to tr(
      he = "התקשר עכשיו",
      en = "Call now",
      ru = "Позвонить сейчас",
      ar = "اتصل الآن",
    ),
    "no_confirmation" to tr(
      he = "לא התקבל אישור",
      en = "No confirmation received",
      ru = "Нет подтверждения",
      ar = "لم يصل أي تأكيد",
    ),
    "check_children" to tr(
      he = "בדקת שכל הילדים יצאו מהרכב?",
      en = "Did you check that all the children are out of the car?",
      ru = "Вы проверили, что все дети вышли из машины?",
      ar = "هل تأكدت من أن جميع الأطفال خرجوا من السيارة؟",
    ),
    "calling_in" to tr(
      he = "מתקשרים ל{name} בעוד",
      en = "Calling {name} in",
      ru = "Звоним: {name}, через",
      ar = "سنتصل بـ{name} خلال",
    ),
    "calling_in_seconds" to tr(
      he = "מתקשרים ל{name} בעוד {seconds} שניות",
      en = "Calling {name} in {seconds} seconds",
      ru = "Звоним: {name}, через {seconds} сек.",
      ar = "سنتصل بـ{name} خلال {seconds} ثانية",
    ),
    "urgent_title" to tr(
      he = "חשוב לבדוק את הרכב עכשיו",
      en = "Please check the car now",
      ru = "Важно проверить машину сейчас",
      ar = "من المهم أن تتحقق من السيارة الآن",
    ),
    "urgent_body_contact" to tr(
      he = "לא התקבל אישור. אם לא תאשר, נתקשר ל{name}.",
      en = "No confirmation received. If you don't confirm, we'll call {name}.",
      ru = "Нет подтверждения. Если вы не подтвердите, мы позвоним: {name}.",
      ar = "لم يصل أي تأكيد. إذا لم تؤكد، سنتصل بـ{name}.",
    ),
    "follow_up_body" to tr(
      he = "ניסינו להתקשר ל{name}, ועדיין לא אישרת. בדקת שכל הילדים יצאו מהרכב?",
      en = "We tried to call {name}, and you still haven't confirmed. Did you check that all the children are out of the car?",
      ru = "Мы пытались позвонить: {name}, но вы всё ещё не подтвердили. Вы проверили, что все дети вышли из машины?",
      ar = "حاولنا الاتصال بـ{name}، ولم تؤكد بعد. هل تأكدت من أن جميع الأطفال خرجوا من السيارة؟",
    ),
    "follow_up_body_next" to tr(
      he = "ניסינו להתקשר ל{name}. אם לא תאשר, נתקשר גם ל{second}.",
      en = "We tried to call {name}. If you don't confirm, we'll also call {second}.",
      ru = "Мы пытались позвонить: {name}. Если вы не подтвердите, мы позвоним ещё: {second}.",
      ar = "حاولنا الاتصال بـ{name}. إذا لم تؤكد، سنتصل أيضًا بـ{second}.",
    ),
    "follow_up_body_both" to tr(
      he = "ניסינו להתקשר ל{name} ול{second}, ועדיין לא אישרת. בדקת שכל הילדים יצאו מהרכב?",
      en = "We tried to call {name} and {second}, and you still haven't confirmed. Did you check that all the children are out of the car?",
      ru = "Мы пытались позвонить: {name} и {second}, но вы всё ещё не подтвердили. Вы проверили, что все дети вышли из машины?",
      ar = "حاولنا الاتصال بـ{name} وبـ{second}، ولم تؤكد بعد. هل تأكدت من أن جميع الأطفال خرجوا من السيارة؟",
    ),
    "still_not_confirmed" to tr(
      he = "עדיין לא אישרת",
      en = "You haven't confirmed yet",
      ru = "Вы ещё не подтвердили",
      ar = "لم تؤكد بعد",
    ),
    "call_failed_title" to tr(
      he = "השיחה לא יצאה",
      en = "The call didn't go through",
      ru = "Звонок не прошёл",
      ar = "لم تتم المكالمة",
    ),
    "no_signal_body" to tr(
      he = "אין קליטה, ולא הצלחנו להתקשר ל{name}. בדקת שכל הילדים יצאו מהרכב? ננסה שוב בעוד דקה.",
      en = "No signal, so we couldn't call {name}. Did you check that all the children are out of the car? We'll try again in a minute.",
      ru = "Нет связи, позвонить не удалось: {name}. Вы проверили, что все дети вышли из машины? Попробуем снова через минуту.",
      ar = "لا توجد تغطية، ولم نتمكن من الاتصال بـ{name}. هل تأكدت من أن جميع الأطفال خرجوا من السيارة؟ سنحاول مجددًا خلال دقيقة.",
    ),
    "tap_to_call" to tr(
      he = "לחץ כדי להתקשר ל{name}",
      en = "Tap to call {name}",
      ru = "Нажмите, чтобы позвонить: {name}",
      ar = "اضغط للاتصال بـ{name}",
    ),
    "test_title" to tr(
      he = "בדיקה: כך תישמע האזעקה",
      en = "Test: this is how the alarm sounds",
      ru = "Проверка: так звучит сигнал тревоги",
      ar = "اختبار: هكذا يبدو صوت الإنذار",
    ),
    "test_body" to tr(
      he = "זו רק בדיקה, אין שום דבר לעשות. כך תישמע האזעקה אם לא תאשר שראית את ההתראה אחרי יציאה מהרכב. " +
        "נסה להוריד את וילון ההתראות או לנעול את המסך - הצליל ממשיך.",
      en = "This is only a test, there's nothing to do. This is how the alarm will sound if you don't confirm " +
        "that you saw the alert after leaving the car. Try pulling down the notification shade or locking the screen - the sound keeps going.",
      ru = "Это только проверка, ничего делать не нужно. Так будет звучать сигнал, если вы не подтвердите, " +
        "что увидели уведомление после выхода из машины. Попробуйте опустить шторку уведомлений или заблокировать экран - звук продолжится.",
      ar = "هذا مجرد اختبار، لا داعي لفعل أي شيء. هكذا سيبدو الإنذار إذا لم تؤكد أنك رأيت التنبيه بعد الخروج من السيارة. " +
        "جرّب سحب لوحة الإشعارات أو قفل الشاشة - الصوت يستمر.",
    ),
    "stop_test" to tr(
      he = "עצור בדיקה",
      en = "Stop test",
      ru = "Остановить проверку",
      ar = "أوقف الاختبار",
    ),
    "alarm_channel_name" to tr(
      he = "אזעקה ושיחה לאיש קשר",
      en = "Alarm and call to contact",
      ru = "Сигнал тревоги и звонок контакту",
      ar = "إنذار واتصال بجهة الاتصال",
    ),
    "alarm_channel_desc" to tr(
      he = "האזעקה כשלא התקבל אישור, והספירה לאחור לפני שיחה לאיש הקשר.",
      en = "The alarm when no confirmation is received, and the countdown before calling your contact.",
      ru = "Сигнал, когда нет подтверждения, и обратный отсчёт перед звонком контакту.",
      ar = "الإنذار عند عدم وصول تأكيد، والعد التنازلي قبل الاتصال بجهة الاتصال.",
    ),
    "health_channel_name" to tr(
      he = "מצב ההגנה",
      en = "Protection status",
      ru = "Состояние защиты",
      ar = "حالة الحماية",
    ),
    "health_channel_desc" to tr(
      he = "כשההגנה האוטומטית לא פועלת במלואה, למשל כי הרשאה נלקחה.",
      en = "When automatic protection isn't fully working, for example because a permission was removed.",
      ru = "Когда автоматическая защита работает не полностью, например, если отозвано разрешение.",
      ar = "عندما لا تعمل الحماية التلقائية بالكامل، مثلًا بسبب إلغاء إذن.",
    ),
    "health_title" to tr(
      he = "ההגנה לא פועלת במלואה",
      en = "Protection isn't fully working",
      ru = "Защита работает не полностью",
      ar = "الحماية لا تعمل بالكامل",
    ),
    "health_body" to tr(
      he = "חסרה הרשאה או הגדרה, ולכן אזהרה עלולה לא להגיע. לחץ כדי לתקן.",
      en = "A permission or setting is missing, so a warning might not arrive. Tap to fix.",
      ru = "Не хватает разрешения или настройки, поэтому предупреждение может не прийти. Нажмите, чтобы исправить.",
      ar = "ينقص إذن أو إعداد، لذلك قد لا يصل التحذير. اضغط للإصلاح.",
    ),
    "battery_channel_name" to tr(
      he = "סוללה חלשה",
      en = "Low battery",
      ru = "Низкий заряд",
      ar = "بطارية منخفضة",
    ),
    "battery_channel_desc" to tr(
      he = "כשהסוללה חלשה בתחילת נסיעה. טלפון כבוי לא יכול להזהיר.",
      en = "When the battery is low at the start of a drive. A phone that's off can't warn you.",
      ru = "Когда заряд низкий в начале поездки. Выключенный телефон не сможет предупредить.",
      ar = "عندما تكون البطارية منخفضة في بداية الرحلة. الهاتف المطفأ لا يستطيع التحذير.",
    ),
    "battery_title" to tr(
      he = "הסוללה חלשה ({percent}%)",
      en = "Battery is low ({percent}%)",
      ru = "Низкий заряд ({percent}%)",
      ar = "البطارية منخفضة ({percent}%)",
    ),
    "battery_body" to tr(
      he = "אם הטלפון ייכבה, ההגנה תיפסק. כדאי לחבר אותו למטען.",
      en = "If the phone turns off, protection stops. It's a good idea to plug it in.",
      ru = "Если телефон выключится, защита прекратится. Лучше подключить зарядку.",
      ar = "إذا انطفأ الهاتف، تتوقف الحماية. يُفضّل توصيله بالشاحن.",
    ),
    "sub_channel_name" to tr(
      he = "מנוי",
      en = "Subscription",
      ru = "Подписка",
      ar = "الاشتراك",
    ),
    "sub_channel_desc" to tr(
      he = "הודעה לפני שההגנה נכבית כי אין מנוי פעיל.",
      en = "A notice before protection turns off because there is no active subscription.",
      ru = "Уведомление до отключения защиты, если нет активной подписки.",
      ar = "إشعار قبل إيقاف الحماية لعدم وجود اشتراك نشط.",
    ),
    "sub_ending_title" to tr(
      he = "אין מנוי פעיל",
      en = "No active subscription",
      ru = "Нет активной подписки",
      ar = "لا يوجد اشتراك نشط",
    ),
    "sub_ending_body" to tr(
      he = "ההגנה עדיין פועלת, ותיכבה ב-{date}. לחיצה כאן מפעילה מנוי וההגנה ממשיכה.",
      en = "Protection is still on and will turn off on {date}. Tap to start a subscription and keep it on.",
      ru = "Защита пока работает и отключится {date}. Нажмите, чтобы оформить подписку и сохранить защиту.",
      ar = "الحماية ما زالت تعمل وستتوقف في {date}. اضغط لتفعيل الاشتراك ومواصلة الحماية.",
    ),
    "sub_off_title" to tr(
      he = "ההגנה כבויה",
      en = "Protection is off",
      ru = "Защита отключена",
      ar = "الحماية متوقفة",
    ),
    "sub_off_body" to tr(
      he = "אין מנוי פעיל, ולכן לא יגיעו אליך אזהרות אחרי נסיעה. לחיצה כאן מפעילה את ההגנה מחדש.",
      en = "There is no active subscription, so you won't get warnings after a drive. Tap to turn protection back on.",
      ru = "Нет активной подписки, поэтому предупреждений после поездки не будет. Нажмите, чтобы снова включить защиту.",
      ar = "لا يوجد اشتراك نشط، لذلك لن تصلك تحذيرات بعد القيادة. اضغط لتشغيل الحماية من جديد.",
    ),
    "sub_back_title" to tr(
      he = "המנוי פעיל שוב",
      en = "Your subscription is active again",
      ru = "Подписка снова активна",
      ar = "اشتراكك نشط من جديد",
    ),
    "sub_back_body" to tr(
      he = "צריך לפתוח את האפליקציה פעם אחת, כדי שההגנה תחזור לפעול במלואה.",
      en = "Open the app once so that protection is fully back on.",
      ru = "Откройте приложение один раз, чтобы защита снова полностью заработала.",
      ar = "افتح التطبيق مرة واحدة لتعود الحماية للعمل بالكامل.",
    ),
    "gentle_title" to tr(
      he = "עוצרים רגע",
      en = "Take a moment",
      ru = "Минутку",
      ar = "لحظة من فضلك",
    ),
    "gentle_text" to tr(
      he = "יצאת מהרכב — בדקת שכל הילדים יצאו?",
      en = "Out of the car — did you check that all the children got out?",
      ru = "Вышли из машины — вы проверили, что все дети вышли?",
      ar = "خرجت من السيارة — هل تأكدت من خروج جميع الأطفال؟",
    ),
    "gentle_big" to tr(
      he = "יצאת מהרכב — בדקת שכל הילדים יצאו? הקש כדי לאשר.",
      en = "Out of the car — did you check that all the children got out? Tap to confirm.",
      ru = "Вышли из машины — вы проверили, что все дети вышли? Нажмите, чтобы подтвердить.",
      ar = "خرجت من السيارة — هل تأكدت من خروج جميع الأطفال؟ اضغط للتأكيد.",
    ),
    "gentle_channel_name" to tr(
      he = "אזהרה ראשונה",
      en = "First warning",
      ru = "Первое предупреждение",
      ar = "التحذير الأول",
    ),
    "gentle_channel_desc" to tr(
      he = "התזכורת הראשונה כשזוהתה יציאה מהרכב.",
      en = "The first reminder when leaving the car is detected.",
      ru = "Первое напоминание, когда обнаружен выход из машины.",
      ar = "التذكير الأول عند رصد الخروج من السيارة.",
    ),
  )

  /** הטקסט בשפה שההורה בחר. מפתח לא מוכר מחזיר את המפתח עצמו (באג, לא קריסה). */
  fun get(context: Context, key: String, vararg args: Pair<String, Any>): String {
    val entry = TEXTS[key] ?: return key
    var text = when (AppLanguage.get(context)) {
      AppLanguage.EN -> entry.en
      AppLanguage.RU -> entry.ru
      AppLanguage.AR -> entry.ar
      else -> entry.he
    }
    for ((name, value) in args) text = text.replace("{$name}", value.toString())
    return text
  }

  /** שם איש הקשר, או "איש הקשר" בשפה של ההורה אם אין שם. */
  fun contactName(context: Context): String =
    VehicleDetectionStore.getContactName(context).ifBlank { get(context, "contact_fallback") }
}
