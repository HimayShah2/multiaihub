package com.multiaihub

import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.lifecycle.lifecycleScope

class MainActivity : ComponentActivity() {
    private var fileCallback: ValueCallback<Array<Uri>>? = null

    private val filePicker =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val clip = result.data?.clipData
            val uris = if (clip != null && result.resultCode == RESULT_OK) {
                Array(clip.itemCount) { clip.getItemAt(it).uri }
            } else {
                WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
            }
            fileCallback?.onReceiveValue(uris)
            fileCallback = null
        }

    private lateinit var hub: Hub

    private fun chooseFiles(callback: ValueCallback<Array<Uri>>, intent: Intent) {
        fileCallback?.onReceiveValue(null)
        fileCallback = callback
        try {
            filePicker.launch(intent)
        } catch (e: ActivityNotFoundException) {
            callback.onReceiveValue(null)
            fileCallback = null
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
        )
        val store = Store(applicationContext)
        hub = Hub(store, SessionManager(this, store, ::chooseFiles), lifecycleScope) {
            Toast.makeText(this, it, Toast.LENGTH_LONG).show()
        }
        if (savedInstanceState == null) receive(intent)
        setContent { HubTheme { HubScreen(hub) } }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        receive(intent)
    }

    private fun receive(intent: Intent) {
        if (intent.action != Intent.ACTION_SEND) return
        val link = intent.getStringExtra(Intent.EXTRA_TEXT)?.let(::firstLink)
        if (link == null) Toast.makeText(this, "No web link in what you shared", Toast.LENGTH_LONG).show()
        else hub.sharedLink = link
    }

    override fun onStop() {
        super.onStop()
        hub.rememberUrls()
        hub.sessions.flush()
    }

    override fun onDestroy() {
        hub.sessions.destroyAll()
        super.onDestroy()
    }
}
