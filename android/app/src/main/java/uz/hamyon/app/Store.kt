package uz.hamyon.app

import android.content.Context
import android.provider.Telephony
import org.json.JSONArray
import org.json.JSONObject

/** Банк хабарлари навбати: фонда тўпланади, илова очилганда JS уни олиб, таҳлил қилиб сақлайди. */
object Store {
    private const val PREFS = "hamyon_queue"
    private const val KEY = "q"
    private const val MAX = 3000
    private val lock = Any()
    private val recent = LinkedHashSet<Int>()

    private fun norm(t: String) = t.replace(Regex("\\s+"), " ").trim().lowercase()

    /** force=true — фойдаланувчи ўзи «Улашиш» орқали юборган матн, фильтрсиз қабул қилинади. */
    fun add(ctx: Context, text: String, ts: Long, src: String, force: Boolean = false): Boolean {
        val t = text.trim()
        if (t.length < 6) return false
        // Фойдаланувчи автоматик йиғишни вақтинча тўхтатган бўлса — фақат «Улашиш» орқали юборилгани қабул қилинади
        if (!force && ctx.getSharedPreferences("hamyon_cfg", Context.MODE_PRIVATE).getBoolean("paused", false)) return false
        if (!force && !MoneyFilter.looksLikeTransaction(t)) return false
        val key = norm(t).hashCode()
        synchronized(lock) {
            if (!force && recent.contains(key)) return false
            recent.add(key)
            if (recent.size > 500) {
                val it = recent.iterator()
                it.next()
                it.remove()
            }
            val sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val arr = try { JSONArray(sp.getString(KEY, "[]")) } catch (e: Exception) { JSONArray() }
            arr.put(JSONObject().put("text", t).put("ts", ts).put("src", src))
            val out = if (arr.length() > MAX) {
                val cut = JSONArray()
                for (i in arr.length() - MAX until arr.length()) cut.put(arr.get(i))
                cut
            } else arr
            sp.edit().putString(KEY, out.toString()).commit()
        }
        return true
    }

    fun peek(ctx: Context): String = synchronized(lock) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "[]") ?: "[]"
    }

    /** JS сақлаб бўлгач, навбатнинг биринчи n та элементини ўчиради. */
    fun ack(ctx: Context, n: Int) = synchronized(lock) {
        val sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val arr = try { JSONArray(sp.getString(KEY, "[]")) } catch (e: Exception) { JSONArray() }
        val rest = JSONArray()
        for (i in n until arr.length()) rest.put(arr.get(i))
        sp.edit().putString(KEY, rest.toString()).commit()
    }

    fun importInbox(ctx: Context, days: Int): Int {
        val since = System.currentTimeMillis() - days * 86_400_000L
        var n = 0
        val c = ctx.contentResolver.query(
            Telephony.Sms.Inbox.CONTENT_URI,
            arrayOf("address", "body", "date"),
            "date > ?",
            arrayOf(since.toString()),
            "date ASC"
        ) ?: return 0
        c.use {
            while (it.moveToNext()) {
                val addr = it.getString(0)
                val body = it.getString(1) ?: continue
                val date = it.getLong(2)
                if (Sources.senderOk(ctx, addr) && add(ctx, body, date, "sms")) n++
            }
        }
        return n
    }
}

object MoneyFilter {
    private val amount = Regex(
        "(\\d[\\d \\u00a0\\u202f.,]*\\s*(uzs|usd|sum|so['ʻ`’]?m|soum|сум|сўм|\\$))|((uzs|usd|\\$)\\s*\\d)",
        RegexOption.IGNORE_CASE
    )
    private val otp = Regex(
        "(^|[^a-zа-яё])(kod|код|code|otp|parol|пароль)([^a-zа-яё]|$)|tasdiqlash|подтвержд|никому не|hech kimga",
        RegexOption.IGNORE_CASE
    )

    fun looksLikeTransaction(t: String): Boolean = amount.containsMatchIn(t) && !otp.containsMatchIn(t)
}

object Sources {
    val TELEGRAM = setOf(
        "org.telegram.messenger", "org.telegram.messenger.web", "org.telegram.messenger.beta",
        "org.thunderdog.challegram", "org.telegram.plus", "nekox.messenger", "tw.nekomimi.nekogram",
        "com.exteragram.messenger", "org.forkgram.messenger", "com.radolyn.ayugram"
    )
    private val SMS_APPS = setOf(
        "com.google.android.apps.messaging", "com.samsung.android.messaging", "com.android.mms",
        "com.android.messaging", "com.oneplus.mms", "com.motorola.messaging", "com.huawei.message",
        "com.hihonor.mms", "com.coloros.mms", "com.oplus.message", "com.vivo.mms", "com.transsion.message",
        "com.truecaller", "com.textra", "com.sonyericsson.conversations"
    )
    private val BANK = Regex(
        "(humo|uzcard|cardxabar|card ?xabar|click|payme|uzum|paynet|bank|банк|kapital|ipak|hamkor|agro|xalq|" +
            "nbu|sqb|asaka|anor|tbc|davr|infin|trast|aloqa|apelsin|oson|global ?pay|mkb|ofb|turon|apex|hayot|garant|" +
            "smartbank|ziraat|kdb|madad|poytaxt|universal|tenge|octo|visa|mastercard|alif|upay|xazna|kapitalbank)",
        RegexOption.IGNORE_CASE
    )

    fun isTelegram(pkg: String) = pkg in TELEGRAM

    fun isSmsApp(ctx: Context, pkg: String): Boolean =
        pkg in SMS_APPS || pkg == try { Telephony.Sms.getDefaultSmsPackage(ctx) } catch (e: Exception) { null }

    fun extraSenders(ctx: Context): List<String> =
        (ctx.getSharedPreferences("hamyon_cfg", Context.MODE_PRIVATE).getString("senders", "") ?: "")
            .split(',', ';', '\n').map { it.trim().lowercase() }.filter { it.isNotEmpty() }

    /** Жўнатувчи банк ёки тўлов тизимими: номида банк сўзи бор, қисқа рақам (900, 3500) ёки фойдаланувчи қўшган ном. */
    fun senderOk(ctx: Context, sender: String?): Boolean {
        val s = sender?.trim() ?: return false
        if (s.isEmpty()) return false
        if (BANK.containsMatchIn(s)) return true
        val compact = s.replace(" ", "").replace("+", "").replace("-", "")
        if (compact.length in 3..6 && compact.all { it.isDigit() }) return true
        val low = s.lowercase()
        return extraSenders(ctx).any { low.contains(it) }
    }
}
