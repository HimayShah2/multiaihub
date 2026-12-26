package com.multiaihub

import android.net.Uri
import android.view.ViewGroup
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.unit.sp
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.coroutines.launch

/** The one overlay that can be open at a time. */
sealed interface Overlay {
    data object None : Overlay
    data object Actions : Overlay
    data object Add : Overlay
    data class Edit(val account: Account) : Overlay
    data object Broadcast : Overlay
    data object Prompts : Overlay
    data object Capsules : Overlay
    data class OpenLink(val account: Account) : Overlay
    data class Pin(val account: Account) : Overlay
    data class ConfirmSignOut(val account: Account) : Overlay
    data class ConfirmRemove(val account: Account) : Overlay
}

@Composable
fun HubScreen(hub: Hub) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var overlay by remember { mutableStateOf<Overlay>(Overlay.None) }
    fun toast(text: String) = Toast.makeText(context, text, Toast.LENGTH_LONG).show()

    val exporter = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri: Uri? ->
        if (uri != null) runCatching {
            context.contentResolver.openOutputStream(uri, "wt")!!.use { it.write(hub.exportJson().toByteArray()) }
        }.onSuccess { toast("Accounts exported. Logins are not included.") }
            .onFailure { toast("Export failed: ${it.message}") }
    }
    val importer = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri: Uri? ->
        if (uri != null) runCatching {
            hub.importJson(context.contentResolver.openInputStream(uri)!!.bufferedReader().use { it.readText() })
        }.onSuccess { toast(if (it == 0) "No new accounts in that file" else "Imported $it. Sign in to each one.") }
            .onFailure { toast("That file isn't an accounts export") }
    }
    val importFile = { importer.launch(arrayOf("application/json", "text/plain", "application/octet-stream")) }

    Surface(Modifier.fillMaxSize(), color = Tokens.paper) {
        Column(Modifier.fillMaxSize().safeDrawingPadding()) {
            when {
                !hub.sessions.supported -> Message(
                    "Update Android System WebView",
                    "Keeping each account's login separate needs a newer WebView. Update Android System WebView (or Chrome) from the Play Store, then reopen the app.",
                    "Open Play Store",
                ) { hub.sessions.open(Uri.parse("market://details?id=com.google.android.webview")) }

                hub.accounts.isEmpty() -> EmptyState(onAdd = { overlay = Overlay.Add }, onImport = importFile)

                else -> {
                    TabRail(hub, onAdd = { overlay = Overlay.Add }, onMenu = { overlay = Overlay.Actions })
                    HorizontalDivider(color = Tokens.ink, thickness = 1.dp)
                    Stage(hub, Modifier.weight(1f))
                }
            }
        }
    }

    if (hub.damaged.isNotEmpty()) {
        AlertDialog(
            onDismissRequest = { hub.damaged = emptyList() },
            title = { Text("Some saved data couldn't be read") },
            text = { Text("Damaged: ${hub.damaged.joinToString()}. A copy was set aside, not deleted. If you exported your account list, you can import it again.") },
            confirmButton = { TextButton(onClick = { hub.damaged = emptyList() }) { Text("OK") } },
        )
    }

    val shared = hub.sharedLink
    if (shared != null && hub.accounts.isNotEmpty()) {
        SharedLinkDialog(hub, shared) { hub.sharedLink = null }
    }

    val active = hub.active
    val close = { overlay = Overlay.None }
    when (val o = overlay) {
        Overlay.None -> Unit
        Overlay.Add -> AccountDialog(null, close) { service, label, url, group ->
            hub.add(service, label, url, group); close()
        }
        is Overlay.Edit -> AccountDialog(o.account, close) { _, label, url, group ->
            hub.edit(o.account, label, url, group); close()
        }
        Overlay.Actions -> if (active != null) ActionsSheet(
            hub, active, close,
            open = { overlay = it },
            onCapture = {
                close()
                scope.launch {
                    val text = hub.sessions.extract(active).take(60_000)
                    if (text.isBlank()) toast("Nothing to capture on this page")
                    else {
                        hub.addCapsule(text.lineSequence().first { it.isNotBlank() }.take(60), active.label, text)
                        overlay = Overlay.Capsules
                    }
                }
            },
            onExport = { close(); exporter.launch("multiai-hub-accounts.json") },
            onImport = { close(); importFile() },
        )
        Overlay.Broadcast -> BroadcastSheet(hub, close)
        is Overlay.OpenLink -> LinkDialog(close) {
            hub.sessions.load(o.account, it)
            close()
        }
        Overlay.Prompts -> PromptSheet(hub, close) { text ->
            close()
            if (active != null) scope.launch { toast(hub.sessions.deliver(active, text, false)) }
        }
        Overlay.Capsules -> CapsuleSheet(hub, close) { capsule, target ->
            close()
            hub.select(target.id)
            val text = "Context from ${capsule.source}:\n\n${capsule.text}\n\n---\n\n"
            scope.launch { toast(hub.sessions.deliver(target, text, false)) }
        }
        is Overlay.Pin -> PinDialog(o.account, close) { pin ->
            hub.update(o.account.copy(pinHash = pin?.let(::hashPin))); close()
        }
        is Overlay.ConfirmSignOut -> Confirm(
            "Sign out of ${o.account.label}?",
            "Cookies and site data for this login are deleted from this phone. Tabs that share the login are signed out too.",
            "Sign out", close,
        ) {
            hub.signOut(o.account); close()
        }
        is Overlay.ConfirmRemove -> Confirm(
            "Remove ${o.account.label}?",
            "The tab is deleted. Its login is deleted too, unless a duplicate tab still uses it.",
            "Remove", close,
        ) {
            hub.remove(o.account); close()
        }
    }
}

@Composable
fun ServiceDot(service: Service) {
    Box(Modifier.size(8.dp).clip(CircleShape).background(Color(service.color)))
}

@Composable
private fun TabRail(hub: Hub, onAdd: () -> Unit, onMenu: () -> Unit) {
    val groups = hub.accounts.map { it.group }.filter { it.isNotEmpty() }.distinct().sorted()
    val shown = hub.accounts.filter { hub.groupFilter == null || it.group == hub.groupFilter }
    val listState = rememberLazyListState()
    LaunchedEffect(hub.activeId, shown.size) {
        val i = shown.indexOfFirst { it.id == hub.activeId }
        if (i >= 0 && listState.layoutInfo.visibleItemsInfo.none { it.index == i }) listState.animateScrollToItem(i)
    }
    Row(Modifier.fillMaxWidth().height(52.dp), verticalAlignment = Alignment.CenterVertically) {
        if (groups.isNotEmpty()) {
            var open by remember { mutableStateOf(false) }
            Box {
                TextButton(onClick = { open = true }) { Text(hub.groupFilter ?: "All", maxLines = 1) }
                DropdownMenu(open, { open = false }) {
                    (listOf<String?>(null) + groups).forEach { group ->
                        DropdownMenuItem(text = { Text(group ?: "All accounts") }, onClick = {
                            hub.groupFilter = group
                            open = false
                            if (group != null && hub.active?.group != group) {
                                hub.accounts.firstOrNull { it.group == group }?.let { hub.select(it.id) }
                            }
                        })
                    }
                }
            }
        }
        LazyRow(
            state = listState,
            modifier = Modifier.weight(1f),
            contentPadding = PaddingValues(horizontal = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            items(shown, key = { it.id }) { account ->
                val selected = account.id == hub.activeId
                val service = Service.of(account.service)
                Row(
                    Modifier.fillMaxHeight().clickable { hub.select(account.id) }
                        .drawBehind {
                            if (selected) {
                                val h = 3.dp.toPx()
                                drawRect(Tokens.vermilion, Offset(12.dp.toPx(), size.height - h), Size(size.width - 24.dp.toPx(), h))
                            }
                        }
                        .padding(horizontal = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    ServiceDot(service)
                    Text(
                        account.label,
                        color = if (selected) Tokens.ink else Tokens.muted,
                        fontFamily = Display,
                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                        style = MaterialTheme.typography.bodyLarge,
                        maxLines = 1, overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.widthIn(max = 140.dp),
                    )
                    if (account.pinHash != null) {
                        Icon(Icons.Default.Lock, "PIN protected", Modifier.size(12.dp), tint = Tokens.muted)
                    }
                }
            }
        }
        IconButton(onClick = onAdd) { Icon(Icons.Default.Add, "Add account") }
        IconButton(onClick = onMenu) { Icon(Icons.Default.MoreVert, "Account actions") }
    }
}

@Composable
private fun Stage(hub: Hub, modifier: Modifier) {
    val account = hub.active ?: return
    val locked = hub.isLocked(account)
    val error = hub.sessions.errors[account.id]

    LaunchedEffect(account.id, locked, account.url, hub.sessions.generation) {
        if (locked) hub.sessions.hideAll() else hub.sessions.show(account)
    }
    val context = LocalContext.current
    BackHandler(enabled = !locked) {
        if (!hub.sessions.back(account.id)) (context as? android.app.Activity)?.moveTaskToBack(true)
    }

    Column(modifier.fillMaxWidth()) {
    hub.sessions.popupAddress[account.id]?.takeIf { !locked }?.let { address ->
        Row(Modifier.fillMaxWidth().padding(start = 20.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(address, Modifier.weight(1f), color = Tokens.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            TextButton(onClick = { hub.sessions.closePopup(account.id) }) { Text("Close") }
        }
    }
    Box(Modifier.weight(1f).fillMaxWidth()) {
        AndroidView(
            factory = { hub.sessions.host.also { (it.parent as? ViewGroup)?.removeView(it) } },
            modifier = Modifier.fillMaxSize(),
        )
        hub.sessions.progress[account.id]?.let {
            LinearProgressIndicator(progress = { it / 100f }, modifier = Modifier.fillMaxWidth().height(2.dp))
        }
        if (locked) {
            UnlockPane(hub, account)
        } else if (error != null) {
            Box(Modifier.fillMaxSize().background(Tokens.paper)) {
                Message("Couldn't load ${account.label}", error, "Retry") { hub.sessions.retry(account) }
            }
        }
    }
    }
}

@Composable
private fun UnlockPane(hub: Hub, account: Account) {
    var pin by remember(account.id) { mutableStateOf("") }
    var wrong by remember(account.id) { mutableStateOf(false) }
    var forgot by remember(account.id) { mutableStateOf(false) }
    val submit = { if (!hub.unlock(account, pin)) { wrong = true; pin = "" } }
    Column(
        Modifier.fillMaxSize().background(Tokens.paper).verticalScroll(rememberScrollState()).padding(32.dp),
        horizontalAlignment = Alignment.Start,
        verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
    ) {
        Icon(Icons.Default.Lock, null, tint = Tokens.muted)
        Text("${account.label} is locked", style = MaterialTheme.typography.headlineMedium)
        OutlinedTextField(
            pin, { pin = it; wrong = false },
            label = { Text("PIN") }, singleLine = true, isError = wrong,
            supportingText = if (wrong) ({ Text("Wrong PIN") }) else null,
            visualTransformation = PasswordVisualTransformation(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword, imeAction = ImeAction.Done),
            keyboardActions = KeyboardActions(onDone = { submit() }),
        )
        SolidButton(onClick = { submit() }, enabled = pin.isNotEmpty()) { Text("Unlock") }
        TextButton(onClick = { forgot = true }) { Text("Forgot PIN?") }
    }
    if (forgot) {
        Confirm(
            "Reset the PIN?",
            "This signs ${account.label} out on this phone and removes its PIN. You'll need to sign in again.",
            "Sign out and reset", { forgot = false },
        ) { forgot = false; hub.resetPin(account) }
    }
}

@Composable
private fun Message(title: String, body: String, action: String, onAction: () -> Unit) {
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(32.dp),
        horizontalAlignment = Alignment.Start,
        verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically),
    ) {
        Text(title, style = MaterialTheme.typography.headlineMedium)
        Text(body, color = Tokens.muted)
        SolidButton(onClick = onAction) { Text(action) }
    }
}

@Composable
private fun EmptyState(onAdd: () -> Unit, onImport: () -> Unit) {
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 24.dp, end = 40.dp, top = 40.dp, bottom = 24.dp),
    ) {
        Text("MultiAI Hub", style = MaterialTheme.typography.labelLarge, color = Tokens.muted)
        HorizontalDivider(Modifier.padding(top = 8.dp, bottom = 40.dp), thickness = 2.dp, color = Tokens.ink)
        Text("Every account,\nits own page.", fontFamily = Display, fontSize = 44.sp, lineHeight = 48.sp)
        Text(
            "Add each AI account as a tab. Each tab keeps a separate login, so two Claude accounts stay signed in side by side.",
            Modifier.padding(top = 20.dp, bottom = 32.dp), color = Tokens.muted,
            style = MaterialTheme.typography.bodyLarge,
        )
        SolidButton(onClick = onAdd, modifier = Modifier.fillMaxWidth()) { Text("Add account") }
        TextButton(onClick = onImport, contentPadding = PaddingValues(0.dp)) { Text("Import from desktop export") }
        Spacer(Modifier.height(40.dp))
        Service.entries.filter { it != Service.CUSTOM }.forEach {
            HorizontalDivider(color = Tokens.rule)
            Row(Modifier.padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                ServiceDot(it)
                Text(it.label, fontFamily = Display)
            }
        }
    }
}
