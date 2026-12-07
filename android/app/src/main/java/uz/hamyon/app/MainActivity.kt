package uz.hamyon.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.io.File

class MainActivity : AppCompatActivity() {

    private lateinit var web: WebView
    private var fileCallback: ValueCallback<Array<Uri>>? = null

    private val pickFile = registerForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        fileCallback?.onReceiveValue(if (uri != null) arrayOf(uri) else null)
        fileCallback = null
    }

    private val askSms = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        js("window.hamyonNativeChanged && hamyonNativeChanged()")
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        web = WebView(this)
        setContentView(web)

        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mediaPlaybackRequiresUserGesture = true
        }
        web.addJavascriptInterface(Bridge(), "HamyonNative")

        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                loader.shouldInterceptRequest(request.url)

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val u = request.url
                if (u.host == "appassets.androidplatform.net") return false
                try { startActivity(Intent(Intent.ACTION_VIEW, u)) } catch (e: Exception) { }
                return true
            }
        }

        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView,
                filePathCallback: ValueCallback<Array<Uri>>,
                fileChooserParams: FileChooserParams
            ): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = filePathCallback
                return try {
                    pickFile.launch("*/*")
                    true
                } catch (e: Exception) {
                    fileCallback = null
                    false
                }
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                web.evaluateJavascript("(window.hamyonBack ? hamyonBack() : false)") { r ->
                    if (r != "true") moveTaskToBack(true)
                }
            }
        })

        handleShare(intent)
        web.loadUrl("https://appassets.androidplatform.net/assets/www/index.html")
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleShare(intent)
        js("window.hamyonNativePoll && hamyonNativePoll()")
    }

    override fun onResume() {
        super.onResume()
        js("window.hamyonNativeResume && hamyonNativeResume()")
    }

    private fun handleShare(i: Intent?) {
        if (i?.action != Intent.ACTION_SEND) return
        val text = listOfNotNull(
            i.getStringExtra(Intent.EXTRA_SUBJECT),
            i.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()
        ).joinToString("\n").trim()
        if (text.isNotEmpty()) Store.add(this, text, System.currentTimeMillis(), "share", force = true)
        i.action = null
    }

    private fun js(code: String) {
        runOnUiThread { if (::web.isInitialized) web.evaluateJavascript(code, null) }
    }

    private fun notificationAccess(): Boolean =
        NotificationManagerCompat.getEnabledListenerPackages(this).contains(packageName)

    private fun smsGranted(): Boolean =
        ContextCompat.checkSelfPermission(this, Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED

    private fun canBiometric(): Boolean =
        BiometricManager.from(this).canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK) ==
            BiometricManager.BIOMETRIC_SUCCESS

    private fun showBiometric() {
        val info = BiometricPrompt.PromptInfo.Builder()
            .setTitle("Ҳамён")
            .setSubtitle("Бармоқ изи ёки юз билан очинг")
            .setNegativeButtonText("PIN-код")
            .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_WEAK)
            .build()
        val prompt = BiometricPrompt(this, ContextCompat.getMainExecutor(this),
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    js("window.__hamyonBio && __hamyonBio(true)")
                }
                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    js("window.__hamyonBio && __hamyonBio(false)")
                }
            })
        prompt.authenticate(info)
    }

    inner class Bridge {
        @JavascriptInterface fun version(): String = "1"

        @JavascriptInterface fun peek(): String = Store.peek(this@MainActivity)

        @JavascriptInterface fun ack(n: Int) { Store.ack(this@MainActivity, n) }

        @JavascriptInterface fun status(): String = JSONObject()
            .put("notif", notificationAccess())
            .put("sms", smsGranted())
            .put("bio", canBiometric())
            .put("senders", Sources.extraSenders(this@MainActivity).joinToString(", "))
            .put("paused", getSharedPreferences("hamyon_cfg", Context.MODE_PRIVATE).getBoolean("paused", false))
            .toString()

        @JavascriptInterface fun openNotificationAccess() = runOnUiThread {
            try { startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) } catch (e: Exception) { openAppSettingsNow() }
        }

        @JavascriptInterface fun openAppSettings() = runOnUiThread { openAppSettingsNow() }

        @JavascriptInterface fun requestSms() = runOnUiThread {
            askSms.launch(arrayOf(Manifest.permission.RECEIVE_SMS, Manifest.permission.READ_SMS))
        }

        @JavascriptInterface fun importInbox(days: Int): Int =
            if (smsGranted()) Store.importInbox(this@MainActivity, days) else -1

        @JavascriptInterface fun setSenders(s: String) {
            getSharedPreferences("hamyon_cfg", Context.MODE_PRIVATE).edit().putString("senders", s).apply()
        }

        @JavascriptInterface fun setPaused(p: Boolean) {
            getSharedPreferences("hamyon_cfg", Context.MODE_PRIVATE).edit().putBoolean("paused", p).apply()
        }

        @JavascriptInterface fun setWidget(json: String) {
            try { HamyonWidget.save(this@MainActivity, json) } catch (e: Exception) { }
        }

        @JavascriptInterface fun canBio(): Boolean = canBiometric()

        @JavascriptInterface fun bio() = runOnUiThread {
            try { showBiometric() } catch (e: Exception) { js("window.__hamyonBio && __hamyonBio(false)") }
        }

        @JavascriptInterface fun clipboard(): String {
            val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            val clip = cm.primaryClip ?: return ""
            if (clip.itemCount == 0) return ""
            return clip.getItemAt(0).coerceToText(this@MainActivity)?.toString() ?: ""
        }

        @JavascriptInterface fun saveFile(name: String, content: String) = runOnUiThread {
            try {
                val f = File(cacheDir, name.replace(Regex("[^A-Za-z0-9._-]"), "_"))
                f.writeText(content)
                val uri = FileProvider.getUriForFile(this@MainActivity, "uz.hamyon.app.files", f)
                val send = Intent(Intent.ACTION_SEND)
                    .setType(if (name.endsWith(".csv")) "text/csv" else "application/json")
                    .putExtra(Intent.EXTRA_STREAM, uri)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                startActivity(Intent.createChooser(send, if (name.endsWith(".csv")) "CSV файлни сақлаш" else "Захира нусхани сақлаш"))
            } catch (e: Exception) { }
        }
    }

    private fun openAppSettingsNow() {
        try {
            startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
        } catch (e: Exception) { }
    }
}
