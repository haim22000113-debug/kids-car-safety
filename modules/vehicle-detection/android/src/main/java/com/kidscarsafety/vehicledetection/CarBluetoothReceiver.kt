package com.kidscarsafety.vehicledetection

import android.bluetooth.BluetoothDevice
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

/**
 * הרכב של ההורה בבלוטות' (החלטת הבעלים 29.11: "נתחיל ב-1").
 *
 * גוגל מחליטה "יצא מהרכב" בערך 5 דקות אחרי היציאה. ברכב עם בלוטות', כיבוי
 * המנוע מנתק את הטלפון תוך שניות - סימן מהיר ואמין בהרבה. **תוספת בלבד**:
 * בלי רכב שנבחר, או בלי ההרשאה, הכל עובד כמו קודם (גוגל + מיקום).
 *
 * מוצהר במניפסט: ACL_CONNECTED/ACL_DISCONNECTED ברשימת החריגים של אנדרואיד 8,
 * ולכן המקלט מתעורר גם כשהאפליקציה סגורה לגמרי. מאנדרואיד 12 נדרשת ההרשאה
 * BLUETOOTH_CONNECT ("מכשירים בקרבת מקום") כדי לקבל אותם.
 */
class CarBluetoothReceiver : BroadcastReceiver() {

  companion object {
    /**
     * חיבור קצר מזה לא נחשב נסיעה (הנעה וכיבוי, הזזת הרכב בחניה). במקרה כזה
     * גוגל והמיקום עדיין שומרים - זה רק לא יוצא מהר.
     */
    private const val MIN_CONNECTED_MS = 2 * 60_000L
  }

  override fun onReceive(context: Context, intent: Intent) {
    val action = intent.action ?: return
    if (action != BluetoothDevice.ACTION_ACL_CONNECTED && action != BluetoothDevice.ACTION_ACL_DISCONNECTED) return

    val device: BluetoothDevice? = if (Build.VERSION.SDK_INT >= 33) {
      intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE, BluetoothDevice::class.java)
    } else {
      @Suppress("DEPRECATION")
      intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE)
    }
    val address = try {
      device?.address
    } catch (e: SecurityException) {
      null
    } ?: return
    if (!VehicleDetectionStore.isCarDevice(context, address)) return
    if (!VehicleDetectionStore.isProtectionWanted(context)) return
    if (Subscription.isLocked(context)) return

    val now = System.currentTimeMillis()
    if (action == BluetoothDevice.ACTION_ACL_CONNECTED) {
      VehicleDetectionStore.setCarConnectedAt(context, now)
      VehicleDetectionStore.appendHistory(context, "BT_CONNECT")
      return
    }

    val connectedAt = VehicleDetectionStore.getCarConnectedAt(context)
    VehicleDetectionStore.setCarConnectedAt(context, 0L)
    // לא יודעים מתי התחבר (האפליקציה הותקנה באמצע נסיעה, אתחול) - מזהירים.
    if (connectedAt in 1..now && now - connectedAt < MIN_CONNECTED_MS) {
      VehicleDetectionStore.appendHistory(context, "BT_SHORT", "after=${(now - connectedAt) / 1000}s")
      return
    }

    // "הילדים לא איתי" - כמו ביציאה מגוגל. בלי לצרוך את הדילוג החד-פעמי:
    // הוא שייך ליציאה של גוגל מאותה נסיעה, שתגיע אחר כך.
    if (VehicleDetectionStore.isSuppressedNow(context)) {
      VehicleDetectionStore.appendHistory(context, "SUPPRESSED", "children not with me")
      return
    }
    if (VehicleDetectionStore.isTripAcknowledged(context, now)) {
      VehicleDetectionStore.appendHistory(context, "ACKED_SKIP")
      return
    }

    VehicleDetectionStore.appendHistory(context, "BT_EXIT")
    VehicleDetectionStore.setLastBtAlertAt(context, now)
    VehicleDetectionStore.recordEvent(context, VehicleDetectionStore.EVENT_EXIT, now)
    VehicleTransitionReceiver().notifyExitedVehicle(context)
    EscalationScheduler.schedule(context, now + VehicleDetectionStore.getCallDeadlineMs(context), now)
  }
}
