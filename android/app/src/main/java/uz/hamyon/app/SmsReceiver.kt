package uz.hamyon.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony

/** Янги SMS келганда (илова ёпиқ бўлса ҳам) банк хабарини навбатга қўшади. */
class SmsReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
        try {
            val parts = Telephony.Sms.Intents.getMessagesFromIntent(intent) ?: return
            val bySender = LinkedHashMap<String, StringBuilder>()
            var ts = System.currentTimeMillis()
            for (p in parts) {
                if (p == null) continue
                val addr = p.originatingAddress ?: ""
                bySender.getOrPut(addr) { StringBuilder() }.append(p.messageBody ?: "")
                if (p.timestampMillis > 0) ts = p.timestampMillis
            }
            for ((addr, body) in bySender) {
                if (Sources.senderOk(context, addr)) Store.add(context, body.toString(), ts, "sms")
            }
        } catch (e: Throwable) {
        }
    }
}
