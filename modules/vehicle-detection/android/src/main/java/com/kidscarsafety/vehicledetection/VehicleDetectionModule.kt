package com.kidscarsafety.vehicledetection

import android.app.AlarmManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import com.facebook.react.ReactApplication
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * הגשר בין ה-JavaScript לבין שירות זיהוי התנועה של אנדרואיד.
 *
 * המודול עצמו רק מדליק ומכבה את המעקב, והלוגיקה עצמה יושבת ב-
 * VehicleTracking כדי שגם מקלט האתחול יוכל להשתמש בה. כל מה שקורה
 * בפועל ברגע שההורה נכנס לרכב או יוצא ממנו מטופל ב-
 * VehicleTransitionReceiver, שרץ עצמאית גם כשהאפליקציה סגורה.
 */
class VehicleDetectionModule : Module() {

  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private fun subscriptionMap(): Map<String, Any> {
    val s = Subscription.state(context)
    return mapOf("status" to s.status, "locked" to s.locked, "graceUntil" to s.graceUntil.toDouble())
  }

  override fun definition() = ModuleDefinition {
    Name("VehicleDetection")

    /**
     * הכיוון (ימין/שמאל) לפי השפה שנבחרה, לפני שריאקט נטען - כך גם המסך הראשון
     * בכיוון הנכון. זה מחליף את forcesRTL של expo-localization, שהיה מכריח עברית תמיד.
     */
    OnCreate {
      appContext.reactContext?.let { AppLanguage.applyDirection(it) }
    }

    Function("getAppLanguage") { AppLanguage.get(context) }

    Function("isAppLanguageChosen") { AppLanguage.isChosen(context) }

    Function("setAppLanguage") { language: String -> AppLanguage.set(context, language) }

    /**
     * טוען מחדש את ה-JavaScript אחרי החלפת שפה: ריאקט קורא את הכיוון רק בעלייה.
     * קודם reload בתוך התהליך (שירות המיקום ממשיך לרוץ). אם אין ReactHost -
     * פותחים את האפליקציה מחדש.
     */
    Function("restartApp") {
      val app = context.applicationContext
      Handler(Looper.getMainLooper()).post {
        try {
          val host = (app as? ReactApplication)?.reactHost
          if (host != null) {
            host.reload("language changed")
            return@post
          }
        } catch (e: Throwable) {
          // נופלים לפתיחה מחדש למטה.
        }
        val launch = app.packageManager.getLaunchIntentForPackage(app.packageName) ?: return@post
        app.startActivity(Intent.makeRestartActivityTask(launch.component))
        Runtime.getRuntime().exit(0)
      }
    }

    AsyncFunction("startTracking") { promise: Promise ->
      VehicleDetectionStore.setProtectionWanted(context, true)
      HealthCheck.schedule(context)
      VehicleTracking.start(context) { ok, error ->
        if (error != null) {
          promise.reject("ERR_START_TRACKING", error.message ?: "unknown error", error)
        } else {
          promise.resolve(ok)
        }
      }
    }

    AsyncFunction("stopTracking") { promise: Promise ->
      VehicleDetectionStore.setProtectionWanted(context, false)
      HealthCheck.cancel(context)
      VehicleTracking.stop(context) { ok, error ->
        if (error != null) {
          promise.reject("ERR_STOP_TRACKING", error.message ?: "unknown error", error)
        } else {
          promise.resolve(ok)
        }
      }
    }

    Function("isTracking") {
      VehicleDetectionStore.isTracking(context)
    }

    /**
     * מחזיר את האירוע האחרון שהמקלט רשם בזמן שהאפליקציה הייתה סגורה,
     * או null אם אין כזה. ה-JavaScript קורא לזה בכל פתיחה של האפליקציה
     * וגם מתוך משימת הרקע של המיקום.
     *
     * טיפוס ההחזרה מוצהר במפורש ולא מושאר להסקה: mapOf עם ערכים מטיפוסים
     * שונים (String ו-Long) מסיק טיפוס משותף צר ומוזר, וההמרה לצד
     * ה-JavaScript עלולה להיכשל עליו.
     */
    Function("getPendingEvent") {
      val event = VehicleDetectionStore.getLastEvent(context)

      val result: Map<String, Any>? = if (event == null) {
        null
      } else {
        mapOf(
          "type" to event,
          "at" to VehicleDetectionStore.getLastEventAt(context),
          // מאפשר ל-JavaScript לדעת שקדמה ליציאה כניסה לרכב, כלומר שבאמת
          // הייתה נסיעה - גם אם האפליקציה לא רצה בזמנה ולא ראתה אותה.
          "enteredAt" to VehicleDetectionStore.getLastEnterAt(context)
        )
      }

      result
    }

    Function("clearPendingEvent") {
      VehicleDetectionStore.clearEvent(context)
    }

    /** היסטוריית האבחון, כמחרוזת JSON. ראה VehicleDetectionStore.appendHistory. */
    Function("getHistory") {
      VehicleDetectionStore.getHistory(context)
    }

    Function("clearHistory") {
      VehicleDetectionStore.clearHistory(context)
    }

    // ---------- הסלמה לאיש קשר ----------

    /** ה-JS מסנכרן לכאן את איש הקשר והזמנים, כדי שהצד הנייטיב יפעל לבד. */
    Function("configureEscalation") { name: String, phone: String, deadlineMs: Double, countdownMs: Double, urgentDelayMs: Double, ackWindowMs: Double ->
      VehicleDetectionStore.setEscalationConfig(
        context, name, phone, deadlineMs.toLong(), countdownMs.toLong(), urgentDelayMs.toLong(), ackWindowMs.toLong()
      )
    }

    /** איש הקשר השני (רשות). פונקציה נפרדת ולא עוד שני פרמטרים למעלה. ריק = אין. */
    Function("setSecondContact") { name: String, phone: String ->
      VehicleDetectionStore.setSecondContact(context, name, phone)
    }

    /** "מחק הכל": עוצר כל אזהרה שרצה ומוחק את העותק הנייטיב של הנתונים. */
    Function("eraseAll") {
      HealthCheck.cancel(context)
      EscalationScheduler.eraseAll(context)
    }

    // ---------- מנוי ----------

    /** המצב השמור, בלי לשאול את גוגל. ראה SubscriptionRules. */
    Function("getSubscription") { subscriptionMap() }

    /** שואל את החנות ומחזיר את המצב המעודכן. בלי רשת - המצב השמור, אחרי 8 שניות לכל היותר. */
    AsyncFunction("refreshSubscription") { busyInApp: Boolean, promise: Promise ->
      Subscription.refresh(context, fromApp = true, busyInApp = busyInApp) { promise.resolve(subscriptionMap()) }
    }

    AsyncFunction("getSubscriptionPlans") { promise: Promise ->
      Subscription.plans(context) { plans -> promise.resolve(plans) }
    }

    AsyncFunction("buySubscription") { planId: String, promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.resolve(SubscriptionRules.ERROR)
      } else {
        Subscription.buy(activity, planId) { result -> promise.resolve(result) }
      }
    }

    Function("setLowBatteryPercent") { percent: Double ->
      VehicleDetectionStore.setLowBatteryPercent(context, percent.toInt())
    }

    /**
     * המכשירים המצומדים (paired) בבלוטות' - כדי שההורה יבחר את הרכב.
     * צריך BLUETOOTH_CONNECT מאנדרואיד 12; בלעדיה מחזיר רשימה ריקה.
     */
    Function("getPairedDevices") {
      try {
        val manager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? android.bluetooth.BluetoothManager
        val adapter = manager?.adapter
        adapter?.bondedDevices?.map { d ->
          mapOf("address" to d.address, "name" to (d.name ?: d.address))
        } ?: emptyList()
      } catch (e: SecurityException) {
        emptyList<Map<String, String>>()
      }
    }

    /** הרכבים שההורה בחר. [{address, name}] */
    Function("setCarDevices") { devices: List<Map<String, String>> ->
      VehicleDetectionStore.setCarDevices(
        context,
        devices.mapNotNull { m -> m["address"]?.let { it to (m["name"] ?: it) } }
      )
    }

    Function("getCarDevices") {
      VehicleDetectionStore.getCarDevices(context).map { (address, name) -> mapOf("address" to address, "name" to name) }
    }

    /** ממתי הרכב נוסע ברצף לפי המיקום. ראה VehicleTransitionReceiver.isHiccup. */
    Function("setMovementEvidence") { movingSince: Double, updatedAt: Double, requiredMs: Double ->
      VehicleDetectionStore.setMovementEvidence(context, movingSince.toLong(), updatedAt.toLong(), requiredMs.toLong())
    }

    /** "בדוק את ההגנה": מצלצל את האזעקה האמיתית ומחזיר מה יכול לחסום אותה. */
    Function("testAlarm") {
      EscalationScheduler.runTest(context)
    }

    Function("scheduleEscalation") { callAtMs: Double ->
      EscalationScheduler.schedule(context, callAtMs.toLong())
    }

    /** נקרא כשההורה אישר מתוך האפליקציה עצמה. */
    Function("cancelEscalation") {
      EscalationScheduler.acknowledge(context, false)
    }

    /** מתי ההורה לחץ "ראיתי" בצד הנייטיב, או 0. נמחק אחרי הקריאה. */
    Function("consumeConfirmation") {
      VehicleDetectionStore.consumeConfirmed(context).toDouble()
    }

    Function("setSuppression") { untilMs: Double, nextOnce: Boolean ->
      VehicleDetectionStore.setSuppression(context, untilMs.toLong(), nextOnce)
    }

    Function("consumeSuppressionUsed") {
      VehicleDetectionStore.consumeSuppressionUsed(context)
    }

    /**
     * האם האפליקציה פטורה מחיסכון הסוללה ("ללא הגבלה").
     *
     * בדיקת שטח בסמסונג: גוגל זיהתה כניסה לרכב, אבל ההודעה הגיעה לאפליקציה
     * רק 35 דקות אחר כך, כשההורה פתח אותה. חיסכון הסוללה חסם את ההודעות
     * בזמן שהאפליקציה ברקע - ולכן גם את האזהרה.
     */
    Function("isIgnoringBatteryOptimizations") {
      val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
      pm.isIgnoringBatteryOptimizations(context.packageName)
    }

    /**
     * האם מותר לתזמן מעורר מדויק ("התראות ותזכורות" בהגדרות).
     *
     * מאנדרואיד 14 ההרשאה כבויה כברירת מחדל באפליקציות חדשות. בלעדיה האזעקה
     * והשיחה מתוזמנות "בערך", ואנדרואיד רשאי לאחר אותן בעשרות שניות ויותר.
     */
    Function("canScheduleExactAlarms") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        am.canScheduleExactAlarms()
      } else {
        true
      }
    }

    /** מתי ההורה לחץ "ראיתי" לאחרונה (גם בהתראה נייטיב), או 0. */
    Function("getLastAckAt") {
      VehicleDetectionStore.getLastAckAt(context).toDouble()
    }

    /** מאנדרואיד 14 מסך מלא מעל הנעילה דורש אישור ידני של ההורה. */
    Function("canUseFullScreenIntent") {
      if (Build.VERSION.SDK_INT >= 34) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.canUseFullScreenIntent()
      } else {
        true
      }
    }
  }
}
