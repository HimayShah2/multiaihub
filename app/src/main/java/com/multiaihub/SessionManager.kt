package com.multiaihub

import android.annotation.SuppressLint
import android.app.DownloadManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.view.ContextThemeWrapper
import android.view.View
import android.view.ViewGroup
import android.webkit.RenderProcessGoneDetail
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.setValue
import androidx.webkit.ProfileStore
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.delay
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONTokener
import kotlin.coroutines.resume

/** Owns one WebView per account, each bound to that account's isolated profile. */
class SessionManager(
    private val context: Context,
    private val store: Store,
    private val chooseFiles: (ValueCallback<Array<Uri>>, Intent) -> Unit,
) {
    val host = FrameLayout(context)

    /** Page load progress (0..100) and main-frame error text, by account id. */
    val progress = mutableStateMapOf<String, Int>()
    val errors = mutableStateMapOf<String, String>()

    /** Bumped when open pages are closed on purpose, so the screen reloads them. */
    var generation by mutableIntStateOf(0)
        private set

    /** Address shown above a pop-up window (such as a sign-in page), by account id. */
    val popupAddress = mutableStateMapOf<String, String>()
    private val popups = HashMap<String, WebView>()

    private val views = LinkedHashMap<String, WebView>(16, 0.75f, true)
    private val partitions = HashMap<String, String>()
    private val loaded = HashMap<String, CompletableDeferred<Unit>>()
    private var visibleId: String? = null
    private val darkViews = HashSet<String>()

    val supported = WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)
    val canForceDark = WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)

    init {
        if (supported) {
            // Deletion only works before a profile is loaded, so it happens at startup.
            val pending = store.pendingProfileDeletes
            val due = if (pending.isEmpty()) pending else profilesToDelete(pending, store.loadAccounts())
            val left = due.filterNot { name ->
                runCatching { ProfileStore.getInstance().deleteProfile(name) }.isSuccess
            }
            store.pendingProfileDeletes = left.toSet()
        }
    }

    fun get(id: String): WebView? = views[id]

    fun ensure(account: Account): WebView = views[account.id] ?: create(account)

    fun show(account: Account) {
        ensure(account)
        views[account.id] // refresh LRU order
        visibleId = account.id
        views.forEach { (id, v) -> v.visibility = if (id == account.id) View.VISIBLE else View.INVISIBLE }
        popups.forEach { (id, v) -> v.visibility = if (id == account.id) View.VISIBLE else View.INVISIBLE }
        trim()
    }

    fun hideAll() {
        visibleId = null
        views.values.forEach { it.visibility = View.INVISIBLE }
        popups.values.forEach { it.visibility = View.INVISIBLE }
    }

    private fun trim() {
        while (views.size > MAX_LIVE) {
            val oldest = views.keys.firstOrNull { it != visibleId } ?: return
            destroy(oldest)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun create(account: Account): WebView {
        val theme = if (account.forceDark) android.R.style.Theme_Material_NoActionBar
        else android.R.style.Theme_Material_Light_NoActionBar
        val web = WebView(ContextThemeWrapper(context, theme))
        // Must be the first call on a new WebView.
        WebViewCompat.setProfile(web, account.partition)
        val profile = WebViewCompat.getProfile(web)
        profile.cookieManager.setAcceptThirdPartyCookies(web, true)
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = true
            builtInZoomControls = true
            displayZoomControls = false
            setSupportMultipleWindows(true)
            allowFileAccess = false
            allowContentAccess = false
        }
        if (canForceDark) WebSettingsCompat.setAlgorithmicDarkeningAllowed(web.settings, account.forceDark)
        if (account.forceDark) darkViews += account.id else darkViews -= account.id
        apply(web, account)
        val first = CompletableDeferred<Unit>()
        loaded[account.id] = first

        web.webViewClient = object : WebViewClient() {
            override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
                errors.remove(account.id)
            }

            override fun onPageFinished(view: WebView, url: String) {
                progress.remove(account.id)
                loaded[account.id]?.complete(Unit)
            }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame) errors[account.id] = error.description.toString()
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                return handledOutside(request.url)
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                destroy(account.id)
                errors[account.id] = "The page stopped unexpectedly, possibly from low memory."
                return true
            }
        }

        web.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView, newProgress: Int) {
                if (newProgress < 100) progress[account.id] = newProgress
                else progress.remove(account.id)
            }

            override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message): Boolean {
                if (!isUserGesture) return false
                openPopup(account, resultMsg)
                return true
            }

            override fun onShowFileChooser(
                view: WebView,
                callback: ValueCallback<Array<Uri>>,
                params: FileChooserParams,
            ): Boolean {
                val intent = params.createIntent()
                if (params.mode == FileChooserParams.MODE_OPEN_MULTIPLE) {
                    intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                }
                chooseFiles(callback, intent)
                return true
            }
        }

        web.setDownloadListener { url, userAgent, disposition, mime, _ ->
            if (!url.startsWith("http")) {
                toast("This download type isn't supported. Copy the content instead.")
                return@setDownloadListener
            }
            val name = URLUtil.guessFileName(url, disposition, mime)
            val request = DownloadManager.Request(Uri.parse(url))
                .setMimeType(mime)
                .addRequestHeader("User-Agent", userAgent)
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
            profile.cookieManager.getCookie(url)?.let { request.addRequestHeader("Cookie", it) }
            (context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager).enqueue(request)
            toast("Downloading $name")
        }

        host.addView(web, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        web.visibility = View.INVISIBLE
        views[account.id] = web
        partitions[account.id] = account.partition
        web.loadUrl(resumeUrl(account))
        return web
    }

    private fun handledOutside(uri: Uri): Boolean {
        val scheme = uri.scheme?.lowercase()
        if (scheme == "http" || scheme == "https" || scheme == "about") return false
        if (scheme in setOf("mailto", "tel", "market")) open(uri)
        return true
    }

    /** A real child window in the account's own profile, so it can report back to the page that opened it. */
    @SuppressLint("SetJavaScriptEnabled")
    private fun openPopup(account: Account, resultMsg: Message) {
        closePopup(account.id)
        val popup = WebView(context)
        WebViewCompat.setProfile(popup, account.partition)
        WebViewCompat.getProfile(popup).cookieManager.setAcceptThirdPartyCookies(popup, true)
        popup.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
        }
        popup.webViewClient = object : WebViewClient() {
            override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
                popupAddress[account.id] = Uri.parse(url).host ?: "Loading"
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) =
                handledOutside(request.url)

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                closePopup(account.id)
                return true
            }
        }
        popup.webChromeClient = object : WebChromeClient() {
            override fun onCloseWindow(window: WebView) = closePopup(account.id)
        }
        host.addView(popup, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        popups[account.id] = popup
        popupAddress[account.id] = "Loading"
        popup.visibility = if (visibleId == account.id) View.VISIBLE else View.INVISIBLE
        (resultMsg.obj as WebView.WebViewTransport).webView = popup
        resultMsg.sendToTarget()
    }

    fun closePopup(id: String) {
        popupAddress.remove(id)
        popups.remove(id)?.let {
            host.removeView(it)
            // Not it.post: a removed view never runs its queue.
            Handler(Looper.getMainLooper()).post { it.destroy() }
        }
    }

    /** Goes back in the pop-up or page. Returns false when there is nothing to go back to. */
    fun back(id: String): Boolean {
        val popup = popups[id]
        if (popup != null) {
            if (popup.canGoBack()) popup.goBack() else closePopup(id)
            return true
        }
        val web = views[id] ?: return false
        if (web.canGoBack()) web.goBack() else return false
        return true
    }

    /** Applies per-account display settings. A dark-mode change needs a new WebView. */
    fun apply(web: WebView, account: Account) {
        web.settings.textZoom = (account.zoom * 100).toInt()
        if (account.forceDark != (account.id in darkViews)) {
            destroy(account.id)
            generation++
        }
    }

    fun load(account: Account, url: String) {
        errors.remove(account.id)
        ensure(account).loadUrl(url)
    }

    fun retry(account: Account) {
        errors.remove(account.id)
        val web = views[account.id]
        if (web == null) show(account) else web.reload()
    }

    fun destroy(id: String) {
        closePopup(id)
        views.remove(id)?.let {
            host.removeView(it)
            it.destroy()
        }
        loaded.remove(id)
        progress.remove(id)
    }

    fun destroyAll() = views.keys.toList().forEach(::destroy)

    fun flush() {
        if (!supported) return
        partitions.values.toSet().forEach { name ->
            ProfileStore.getInstance().getProfile(name)?.cookieManager?.flush()
        }
    }

    /** Removes cookies and site storage for a profile, and closes every tab using it. */
    fun clearPartition(partition: String, accounts: List<Account>) {
        val sharing = accounts.filter { it.partition == partition }
        sharing.forEach { views[it.id]?.clearCache(true) }
        sharing.forEach { destroy(it.id) }
        val profile = ProfileStore.getInstance().getOrCreateProfile(partition)
        profile.cookieManager.removeAllCookies(null)
        profile.cookieManager.flush()
        profile.webStorage.deleteAllData()
        profile.geolocationPermissions.clearAll()
        generation++
    }

    /** Call when no remaining account uses [partition]. */
    fun discardPartition(partition: String, removed: Account) {
        clearPartition(partition, listOf(removed))
        store.pendingProfileDeletes = store.pendingProfileDeletes + partition
    }

    private suspend fun eval(web: WebView, script: String): String? = withTimeoutOrNull(5_000) {
        suspendCancellableCoroutine { done ->
            web.evaluateJavascript(script) { raw ->
                done.resume(runCatching { JSONTokener(raw).nextValue() as? String }.getOrNull())
            }
        }
    }

    /** Puts [text] in the account's message box, optionally sending it. Returns a status for the user. */
    suspend fun deliver(account: Account, text: String, send: Boolean): String {
        val web = ensure(account)
        withTimeoutOrNull(20_000) { loaded[account.id]?.await() } ?: return "Page didn't finish loading"
        if (errors.containsKey(account.id)) return "Page failed to load"
        // Chat apps render their input after the load event.
        var filled = false
        for (attempt in 0 until 12) {
            if (eval(web, Scripts.fill(text)) != null) { filled = true; break }
            delay(500)
        }
        if (!filled) return "No message box found. Check you're signed in."
        if (!send) return FILLED
        delay(400)
        return when (eval(web, Scripts.submit)) {
            "clicked" -> SENT
            "enter" -> ENTERED
            else -> "Filled, but couldn't send"
        }
    }

    suspend fun extract(account: Account): String =
        views[account.id]?.let { eval(it, Scripts.extract) }.orEmpty()

    fun open(uri: Uri) {
        try {
            context.startActivity(Intent(Intent.ACTION_VIEW, uri))
        } catch (e: ActivityNotFoundException) {
            toast("No app can open this link")
        }
    }

    private fun toast(text: String) = Toast.makeText(context, text, Toast.LENGTH_SHORT).show()

    companion object {
        private const val MAX_LIVE = 6
        private const val FILLED = "Filled, not sent"
        private const val SENT = "Pressed send"
        private const val ENTERED = "Pressed Enter. Check that it sent."
        val DELIVERED = setOf(FILLED, SENT, ENTERED)
    }
}
