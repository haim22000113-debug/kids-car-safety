package com.kidscarsafety.vehicledetection

import android.app.Activity
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.android.billingclient.api.AcknowledgePurchaseParams
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.PurchasesUpdatedListener
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import com.google.android.gms.location.ActivityTransition
import java.text.DateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.atomic.AtomicBoolean

/**
 * המנוי ב-Google Play. ההחלטות עצמן ב-SubscriptionRules.
 *
 * בצד הנייטיב ולא ב-JavaScript, כי הבדיקה היומית (HealthCheck) רצה גם כשההורה
 * לא פותח את האפליקציה - וזה בדיוק מי שצריך לדעת שהמנוי נגמר.
 *
 * אין לנו שרת: השאלה "יש מנוי?" הולכת לחנות Play שבטלפון, והיא עונה. פרטי
 * התשלום אף פעם לא עוברים דרך האפליקציה.
 *
 * מנוי אחד עם שני מסלולים (base plans): חודשי ושנתי. המחירים, חודש הניסיון
 * והמדינות נקבעים ב-Play Console ולא כאן. כל עוד המוצר
 * PRODUCT_ID לא קיים שם, האפליקציה פתוחה לכולם.
 */
object Subscription {
  /** חייב להיות זהה למזהה המוצר ב-Play Console. אי אפשר לשנות אותו אחרי שנוצר. */
  const val PRODUCT_ID = "little_shield_monthly"

  private const val PREFS = "little_shield_subscription"
  private const val KEY_STATUS = "status"
  private const val KEY_GRACE_UNTIL = "graceUntil"
  private const val KEY_LOCKED = "locked"
  private const val KEY_WARNED_DAYS = "warnedDays"
  private const val KEY_LAST_WARNED_DAY = "lastWarnedDay"

  private const val CHANNEL_ID = "subscription-v1"
  // מספר ייחודי: 4716 הוא של האזעקה (AlarmService), והתראת מנוי הייתה מוחקת אותה.
  private const val NOTIFICATION_ID = 4717
  private const val RC_SUBSCRIPTION = 113
  /** הבדיקה היומית רצה בתוך מקלט, שאנדרואיד נותן לו זמן קצר. */
  private const val TIMEOUT_MS = 8_000L
  /** מיד אחרי רכישה החנות עוד עלולה לענות "אין מנוי". */
  private const val JUST_BOUGHT_MS = 2 * 60_000L
  private const val MAX_TRIP_MS = 6 * 60 * 60_000L
  private const val MAX_ESCALATION_MS = 60 * 60_000L

  @Volatile private var boughtAt = 0L
  private val main by lazy { Handler(Looper.getMainLooper()) }

  // קובץ נפרד מ-VehicleDetectionStore: "מחק הכל" לא מבטל מנוי, ואסור שיראה כאילו כן.
  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun state(context: Context): SubscriptionRules.State {
    val p = prefs(context)
    return SubscriptionRules.State(
      status = p.getString(KEY_STATUS, SubscriptionRules.UNKNOWN) ?: SubscriptionRules.UNKNOWN,
      graceUntil = p.getLong(KEY_GRACE_UNTIL, 0L),
      locked = p.getBoolean(KEY_LOCKED, false),
      warnedDays = p.getInt(KEY_WARNED_DAYS, 0),
      lastWarnedDay = p.getLong(KEY_LAST_WARNED_DAY, 0L),
    )
  }

  private fun save(context: Context, s: SubscriptionRules.State) {
    prefs(context).edit()
      .putString(KEY_STATUS, s.status)
      .putLong(KEY_GRACE_UNTIL, s.graceUntil)
      .putBoolean(KEY_LOCKED, s.locked)
      .putInt(KEY_WARNED_DAYS, s.warnedDays)
      .putLong(KEY_LAST_WARNED_DAY, s.lastWarnedDay)
      .commit()
  }

  fun isLocked(context: Context): Boolean = state(context).locked

  /** ההורה באמצע נסיעה, או שאזהרה רצה. אז לא מכבים את ההגנה. */
  private fun isBusy(context: Context, now: Long): Boolean {
    val escalation = VehicleDetectionStore.getEscalationState(context)
    val running = escalation == VehicleDetectionStore.ESC_SCHEDULED ||
      escalation == VehicleDetectionStore.ESC_COUNTDOWN ||
      escalation == VehicleDetectionStore.ESC_CALLED ||
      escalation == VehicleDetectionStore.ESC_FOLLOW_UP
    if (running && now - VehicleDetectionStore.getEscalationFor(context) < MAX_ESCALATION_MS) return true

    val driving = VehicleDetectionStore.getLastTransitionType(context) == ActivityTransition.ACTIVITY_TRANSITION_ENTER &&
      now - VehicleDetectionStore.getLastTransitionAt(context) < MAX_TRIP_MS
    val carAt = VehicleDetectionStore.getCarConnectedAt(context)
    return driving || (carAt > 0L && now - carAt < MAX_TRIP_MS)
  }

  /**
   * שואל את החנות אם יש מנוי, ופועל לפי התשובה. onDone נקרא תמיד, פעם אחת.
   *
   * @param fromApp ההורה רואה עכשיו את האפליקציה: היא מציגה את המצב, בלי התראה.
   */
  fun refresh(context: Context, fromApp: Boolean, busyInApp: Boolean = false, onDone: () -> Unit) {
    val app = context.applicationContext
    ask(app) { answer ->
      try {
        apply(app, answer, fromApp, busyInApp, onDone)
      } catch (e: Exception) {
        onDone()
      }
    }
  }

  @Synchronized
  internal fun apply(context: Context, answer: String, fromApp: Boolean, busyInApp: Boolean, onDone: () -> Unit) {
    val now = System.currentTimeMillis()
    val noSubscription = answer == SubscriptionRules.NONE || answer == SubscriptionRules.PENDING
    if (noSubscription && now - boughtAt in 0 until JUST_BOUGHT_MS) return onDone()

    val before = state(context)
    var after = SubscriptionRules.next(
      before, answer, VehicleDetectionStore.isProtectionWanted(context), busyInApp || isBusy(context, now), now
    )
    val warnNow = noSubscription && after.graceUntil > 0L && !after.locked
    val firstToday = after.lastWarnedDay != now / SubscriptionRules.DAY_MS
    if (warnNow) after = SubscriptionRules.warned(after, now)
    if (after != before) save(context, after)
    if (after.status != before.status) {
      VehicleDetectionStore.appendHistory(context, "SUB_STATUS", after.status)
    }

    if (warnNow && firstToday && !fromApp) {
      VehicleDetectionStore.appendHistory(context, "SUB_WARNED", "day=${after.warnedDays}")
      // התאריך שכבר עבר (הנעילה נדחתה) לא אומר כלום להורה. אז: מחר.
      val endsAt = maxOf(after.graceUntil, now + SubscriptionRules.DAY_MS)
      notify(
        context,
        NativeTexts.get(context, "sub_ending_title"),
        NativeTexts.get(context, "sub_ending_body", "date" to formatDate(context, endsAt))
      )
    }

    if (after.locked && !before.locked) {
      VehicleDetectionStore.appendHistory(context, "SUB_LOCKED")
      if (!fromApp) {
        notify(context, NativeTexts.get(context, "sub_off_title"), NativeTexts.get(context, "sub_off_body"))
      }
      VehicleTracking.stop(context) { _, _ -> onDone() }
      return
    }
    if (before.locked && !after.locked) {
      VehicleDetectionStore.appendHistory(context, "SUB_BACK")
      NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
      if (VehicleDetectionStore.isProtectionWanted(context)) {
        // מעקב המיקום לא יכול להתחיל מהרקע, ולכן ההתראה מבקשת לפתוח את האפליקציה.
        if (!fromApp) {
          notify(context, NativeTexts.get(context, "sub_back_title"), NativeTexts.get(context, "sub_back_body"))
        }
        VehicleTracking.start(context) { _, _ -> onDone() }
        return
      }
    }
    if (before.graceUntil > 0L && after.graceUntil == 0L && !after.locked) {
      NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
    }
    onDone()
  }

  // ---------- השיחה עם החנות ----------

  private fun client(context: Context, listener: PurchasesUpdatedListener): BillingClient =
    BillingClient.newBuilder(context)
      .setListener(listener)
      .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
      .build()

  private fun isOk(result: BillingResult) = result.responseCode == BillingClient.BillingResponseCode.OK

  private fun connect(client: BillingClient, onReady: () -> Unit, onFail: () -> Unit) {
    client.startConnection(object : BillingClientStateListener {
      override fun onBillingSetupFinished(result: BillingResult) {
        if (isOk(result)) onReady() else onFail()
      }

      // תשובה שלא הגיעה נסגרת בזמן הקצוב.
      override fun onBillingServiceDisconnected() = Unit
    })
  }

  private fun ask(context: Context, onAnswer: (String) -> Unit) {
    val answered = AtomicBoolean(false)
    var client: BillingClient? = null
    val finish = { answer: String ->
      if (answered.compareAndSet(false, true)) {
        main.post {
          try {
            client?.endConnection()
          } catch (e: Exception) {
            // החיבור כבר סגור.
          }
          onAnswer(answer)
        }
      }
    }
    main.postDelayed({ finish(SubscriptionRules.ERROR) }, TIMEOUT_MS)
    try {
      val c = client(context) { _, _ -> }
      client = c
      connect(c, onReady = { askPurchases(c, finish) }, onFail = { finish(SubscriptionRules.ERROR) })
    } catch (e: Exception) {
      finish(SubscriptionRules.ERROR)
    }
  }

  private fun askPurchases(client: BillingClient, finish: (String) -> Unit) {
    val params = QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.SUBS).build()
    client.queryPurchasesAsync(params) { result, purchases ->
      val mine = purchases.filter { PRODUCT_ID in it.products }
      val paid = mine.firstOrNull { it.purchaseState == Purchase.PurchaseState.PURCHASED }
      when {
        !isOk(result) -> finish(SubscriptionRules.ERROR)
        paid != null -> {
          val answer = if (paid.isAutoRenewing) SubscriptionRules.ACTIVE else SubscriptionRules.ENDING
          acknowledge(client, paid) { finish(answer) }
        }
        else -> askProduct(client) { ok, product ->
          finish(
            when {
              !ok -> SubscriptionRules.ERROR
              product == null -> SubscriptionRules.NOT_SOLD
              mine.isNotEmpty() -> SubscriptionRules.PENDING
              else -> SubscriptionRules.NONE
            }
          )
        }
      }
    }
  }

  private fun askProduct(client: BillingClient, onAnswer: (Boolean, ProductDetails?) -> Unit) {
    val params = QueryProductDetailsParams.newBuilder()
      .setProductList(
        listOf(
          QueryProductDetailsParams.Product.newBuilder()
            .setProductId(PRODUCT_ID)
            .setProductType(BillingClient.ProductType.SUBS)
            .build()
        )
      )
      .build()
    client.queryProductDetailsAsync(params) { result, found ->
      val product = found.productDetailsList.firstOrNull { !it.subscriptionOfferDetails.isNullOrEmpty() }
      onAnswer(isOk(result), product)
    }
  }

  /** בלי אישור קבלה, גוגל מבטלת את הרכישה ומחזירה את הכסף אחרי 3 ימים. נבדק בכל רענון. */
  private fun acknowledge(client: BillingClient, purchase: Purchase, onDone: () -> Unit) {
    if (purchase.isAcknowledged) return onDone()
    val params = AcknowledgePurchaseParams.newBuilder().setPurchaseToken(purchase.purchaseToken).build()
    client.acknowledgePurchase(params) { onDone() }
  }

  /**
   * המסלולים (חודשי, שנתי): לכל base plan ההצעה הטובה ביותר להורה הזה - עם הניסיון
   * החינמי אם הוא זכאי לה (גוגל לא מחזירה אותה למי שכבר ניצל), אחרת המחיר הרגיל.
   */
  private fun plansOf(product: ProductDetails): Map<String, ProductDetails.SubscriptionOfferDetails> =
    product.subscriptionOfferDetails.orEmpty().groupBy { it.basePlanId }.mapValues { (_, offers) ->
      offers.firstOrNull { o -> o.pricingPhases.pricingPhaseList.any { it.priceAmountMicros == 0L } }
        ?: offers.firstOrNull { it.offerId == null }
        ?: offers.first()
    }

  /**
   * מה להציג במסך המנוי: לכל מסלול מחיר, כל כמה זמן, וכמה זמן חינם. רשימה ריקה =
   * אין מה למכור / אין רשת.
   */
  fun plans(context: Context, onResult: (List<Map<String, Any>>) -> Unit) {
    val answered = AtomicBoolean(false)
    var client: BillingClient? = null
    val finish = { plans: List<Map<String, Any>> ->
      if (answered.compareAndSet(false, true)) {
        main.post {
          try {
            client?.endConnection()
          } catch (e: Exception) {
            // החיבור כבר סגור.
          }
          onResult(plans)
        }
      }
    }
    main.postDelayed({ finish(emptyList()) }, TIMEOUT_MS)
    try {
      val c = client(context.applicationContext) { _, _ -> }
      client = c
      connect(
        c,
        onReady = {
          askProduct(c) { _, product ->
            finish(
              product?.let { plansOf(it) }.orEmpty().mapNotNull { (id, offer) ->
                val phases = offer.pricingPhases.pricingPhaseList
                val regular = phases.lastOrNull() ?: return@mapNotNull null
                mapOf<String, Any>(
                  "id" to id,
                  "price" to regular.formattedPrice,
                  // מספר, רק כדי לחשב כמה המסלול השנתי חוסך.
                  "amount" to regular.priceAmountMicros / 1_000_000.0,
                  "period" to regular.billingPeriod,
                  "trial" to (phases.firstOrNull { it.priceAmountMicros == 0L }?.billingPeriod ?: "")
                )
              }
            )
          }
        },
        onFail = { finish(emptyList()) }
      )
    } catch (e: Exception) {
      finish(emptyList())
    }
  }

  /**
   * פותח את חלון התשלום של גוגל. התוצאה: ACTIVE, PENDING, CANCELLED או ERROR.
   *
   * @param planId המסלול שההורה בחר. מסלול שלא נמצא = ERROR, ולעולם לא מסלול אחר
   * במקומו: אסור לחייב הורה על משהו שלא בחר.
   */
  fun buy(activity: Activity, planId: String, onResult: (String) -> Unit) {
    val app = activity.applicationContext
    val answered = AtomicBoolean(false)
    var client: BillingClient? = null
    val finish = { result: String ->
      if (answered.compareAndSet(false, true)) {
        main.post {
          try {
            client?.endConnection()
          } catch (e: Exception) {
            // החיבור כבר סגור.
          }
          onResult(result)
        }
      }
    }
    // כאן אין זמן קצוב: ההורה ממלא פרטי תשלום בקצב שלו.
    val listener = PurchasesUpdatedListener { result, purchases ->
      val mine = purchases?.firstOrNull { PRODUCT_ID in it.products }
      when {
        result.responseCode == BillingClient.BillingResponseCode.USER_CANCELED -> finish("CANCELLED")
        result.responseCode == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED ->
          refresh(app, fromApp = true) { finish(if (hasAccessNow(app)) SubscriptionRules.ACTIVE else SubscriptionRules.ERROR) }
        !isOk(result) || mine == null -> finish(SubscriptionRules.ERROR)
        mine.purchaseState == Purchase.PurchaseState.PURCHASED -> {
          boughtAt = System.currentTimeMillis()
          apply(app, SubscriptionRules.ACTIVE, fromApp = true, busyInApp = false) {}
          client?.let { acknowledge(it, mine) { finish(SubscriptionRules.ACTIVE) } } ?: finish(SubscriptionRules.ACTIVE)
        }
        else -> {
          apply(app, SubscriptionRules.PENDING, fromApp = true, busyInApp = false) {}
          finish(SubscriptionRules.PENDING)
        }
      }
    }
    try {
      val c = client(app, listener)
      client = c
      connect(
        c,
        onReady = {
          askProduct(c) { _, product ->
            val offer = product?.let { plansOf(it)[planId] }
            if (product == null || offer == null) {
              finish(SubscriptionRules.ERROR)
            } else {
              main.post {
                val params = BillingFlowParams.newBuilder()
                  .setProductDetailsParamsList(
                    listOf(
                      BillingFlowParams.ProductDetailsParams.newBuilder()
                        .setProductDetails(product)
                        .setOfferToken(offer.offerToken)
                        .build()
                    )
                  )
                  .build()
                val launched = c.launchBillingFlow(activity, params)
                // כישלון בפתיחת החלון חוזר כאן, ולא תמיד גם ל-listener.
                if (!isOk(launched)) listener.onPurchasesUpdated(launched, null)
              }
            }
          }
        },
        onFail = { finish(SubscriptionRules.ERROR) }
      )
    } catch (e: Exception) {
      finish(SubscriptionRules.ERROR)
    }
  }

  private fun hasAccessNow(context: Context): Boolean =
    state(context).status.let { it == SubscriptionRules.ACTIVE || it == SubscriptionRules.ENDING }

  // ---------- התראות ----------

  private fun formatDate(context: Context, at: Long): String =
    DateFormat.getDateInstance(DateFormat.LONG, Locale(AppLanguage.get(context))).format(Date(at))

  private fun notify(context: Context, title: String, body: String) {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val channel = NotificationChannel(
          CHANNEL_ID, NativeTexts.get(context, "sub_channel_name"), NotificationManager.IMPORTANCE_HIGH
        )
        channel.description = NativeTexts.get(context, "sub_channel_desc")
        (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager)
          .createNotificationChannel(channel)
      }
      val open = Intent(Intent.ACTION_VIEW, Uri.parse("hashivapkucha://subscribe"))
        .setPackage(context.packageName)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      val pi = PendingIntent.getActivity(
        context, RC_SUBSCRIPTION, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
      val iconId = context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
        .takeIf { it != 0 } ?: android.R.drawable.ic_dialog_alert
      val builder = NotificationCompat.Builder(context, CHANNEL_ID)
        .setSmallIcon(iconId)
        .setContentTitle(title)
        .setContentText(body)
        .setStyle(NotificationCompat.BigTextStyle().bigText(body))
        .setPriority(NotificationCompat.PRIORITY_HIGH)
        .setAutoCancel(true)
        .setContentIntent(pi)
      NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, builder.build())
    } catch (e: SecurityException) {
      // בלי הרשאת התראות: מסך הבית מציג את זה בפתיחה הבאה.
      VehicleDetectionStore.appendHistory(context, "NOTIFY_BLOCKED", "no notification permission")
    }
  }
}
