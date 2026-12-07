package uz.hamyon.app

import android.Manifest
import android.app.Notification
import android.content.pm.PackageManager
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

/**
 * SMS иловаси ва Telegram бильдиришномаларини ўқийди.
 * Фақат банк/тўлов тизими жўнатган ва сумма бор хабарлар навбатга тушади.
 */
class BankNotificationListener : NotificationListenerService() {

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        try {
            val s = sbn ?: return
            val pkg = s.packageName ?: return
            if (pkg == packageName) return
            val tg = Sources.isTelegram(pkg)
            val sms = !tg && Sources.isSmsApp(this, pkg)
            if (!tg && !sms) return
            // SMS рухсати берилган бўлса, SMS'ни SmsReceiver тўлиқ матни билан олади — такрорламаймиз
            if (sms && ContextCompat.checkSelfPermission(this, Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED) return
            val n = s.notification ?: return
            if ((n.flags and Notification.FLAG_GROUP_SUMMARY) != 0) return

            val extras = n.extras
            val title = listOfNotNull(
                extras?.getCharSequence(Notification.EXTRA_TITLE)?.toString(),
                extras?.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE)?.toString()
            ).joinToString(" ")
            val src = if (tg) "telegram" else "sms"

            val style = NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(n)
            if (style != null && style.messages.isNotEmpty()) {
                val conv = style.conversationTitle?.toString() ?: ""
                for (m in style.messages) {
                    val text = m.text?.toString() ?: continue
                    val who = m.person?.name?.toString() ?: ""
                    if (!Sources.senderOk(this, "$title $conv $who")) continue
                    val ts = if (m.timestamp > 0) m.timestamp else s.postTime
                    Store.add(this, text, ts, src)
                }
                return
            }

            if (!Sources.senderOk(this, title)) return
            val lines = extras?.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)
            if (lines != null && lines.isNotEmpty()) {
                for (l in lines) Store.add(this, l.toString(), s.postTime, src)
                return
            }
            val text = (extras?.getCharSequence(Notification.EXTRA_BIG_TEXT)
                ?: extras?.getCharSequence(Notification.EXTRA_TEXT))?.toString() ?: return
            Store.add(this, text, s.postTime, src)
        } catch (e: Throwable) {
            // бильдиришнома тузилиши кутилмаган бўлса — ўтказиб юборамиз
        }
    }
}
