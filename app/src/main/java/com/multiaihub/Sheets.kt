package com.multiaihub

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Sheet(title: String, onClose: () -> Unit, content: @Composable ColumnScope.() -> Unit) {
    ModalBottomSheet(onDismissRequest = onClose, modifier = Modifier.statusBarsPadding(), sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 16.dp).imePadding()) {
            Text(title, style = MaterialTheme.typography.titleLarge,
                modifier = Modifier.padding(horizontal = 24.dp, vertical = 8.dp))
            HorizontalDivider(Modifier.padding(horizontal = 24.dp).padding(bottom = 8.dp), thickness = 2.dp, color = Tokens.ink)
            content()
        }
    }
}

@Composable
private fun Line(title: String, detail: String? = null, enabled: Boolean = true, color: Color = Tokens.ink,
                 trailing: (@Composable () -> Unit)? = null, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(enabled, onClick = onClick).heightIn(min = 48.dp).padding(horizontal = 24.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, color = if (enabled) color else Tokens.muted.copy(alpha = 0.5f))
            if (!detail.isNullOrEmpty()) Text(detail, color = Tokens.muted, style = MaterialTheme.typography.bodySmall,
                maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        trailing?.invoke()
    }
}

@Composable
private fun Divider() = HorizontalDivider(Modifier.padding(vertical = 8.dp), color = Tokens.rule)

@Composable
fun ActionsSheet(
    hub: Hub,
    account: Account,
    onClose: () -> Unit,
    open: (Overlay) -> Unit,
    onCapture: () -> Unit,
    onExport: () -> Unit,
    onImport: () -> Unit,
) {
    val locked = hub.isLocked(account)
    val index = hub.accounts.indexOfFirst { it.id == account.id }
    Sheet("${account.label} · ${Service.of(account.service).label}", onClose) {
        Line("Reload", enabled = !locked) { hub.sessions.retry(account); onClose() }
        Line("Go to start page", enabled = !locked) { hub.sessions.load(account, account.url); onClose() }
        Line("Open a link in this tab", "For emailed sign-in links", enabled = !locked) { open(Overlay.OpenLink(account)) }
        Line("Send to several accounts") { open(Overlay.Broadcast) }
        Line("Prompt library", enabled = !locked) { open(Overlay.Prompts) }
        Line("Capture this conversation", "Saves the selected text, or the whole chat", enabled = !locked) { onCapture() }
        Line("Saved captures (${hub.capsules.size})", enabled = !locked) { open(Overlay.Capsules) }
        Divider()
        Row(Modifier.fillMaxWidth().padding(horizontal = 24.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Text size ${(account.zoom * 100).toInt()}%", Modifier.weight(1f))
            TextButton(enabled = account.zoom > 0.55, onClick = { hub.update(account.copy(zoom = (account.zoom - 0.1).coerceAtLeast(0.5))) }) { Text("Smaller") }
            TextButton(enabled = account.zoom < 1.95, onClick = { hub.update(account.copy(zoom = (account.zoom + 0.1).coerceAtMost(2.0))) }) { Text("Larger") }
        }
        if (hub.sessions.canForceDark) {
            Line("Force dark pages", trailing = { Switch(account.forceDark, null) }) {
                hub.update(account.copy(forceDark = !account.forceDark))
            }
        }
        Line("Open page in browser", enabled = !locked) {
            hub.sessions.get(account.id)?.url?.let { hub.sessions.open(android.net.Uri.parse(it)) }
            onClose()
        }
        Divider()
        Line("Edit name, group or address", enabled = !locked) { open(Overlay.Edit(account)) }
        Line("Duplicate tab", "The copy shares this login", enabled = !locked) { hub.duplicate(account); onClose() }
        Line("Move left", enabled = index > 0) { hub.move(account, -1) }
        Line("Move right", enabled = index < hub.accounts.lastIndex) { hub.move(account, 1) }
        Line(if (account.pinHash == null) "Set PIN lock" else "Remove PIN lock", enabled = !locked) { open(Overlay.Pin(account)) }
        Divider()
        Line("Export account list") { onExport() }
        Line("Import account list") { onImport() }
        Divider()
        Line("Sign out and clear data", enabled = !locked, color = Tokens.accentText) { open(Overlay.ConfirmSignOut(account)) }
        Line("Remove tab", enabled = !locked, color = Tokens.accentText) { open(Overlay.ConfirmRemove(account)) }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AccountDialog(existing: Account?, onClose: () -> Unit, onSave: (Service, String, String, String) -> Unit) {
    var service by remember { mutableStateOf(existing?.let { Service.of(it.service) } ?: Service.CLAUDE) }
    var label by remember { mutableStateOf(existing?.label ?: "") }
    var url by remember { mutableStateOf(existing?.url ?: "") }
    var group by remember { mutableStateOf(existing?.group ?: "") }
    val needsUrl = existing != null || service == Service.CUSTOM
    val target = if (needsUrl) normalizeUrl(url) else service.url

    AlertDialog(
        onDismissRequest = onClose,
        title = { Text(if (existing == null) "Add account" else "Edit account") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (existing == null) {
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Service.entries.forEach {
                            FilterChip(service == it, { service = it }, { Text(it.label) }, leadingIcon = { ServiceDot(it) })
                        }
                    }
                }
                OutlinedTextField(label, { label = it }, singleLine = true, label = { Text("Name") },
                    placeholder = { Text("Work ${service.label}") })
                if (needsUrl) {
                    OutlinedTextField(url, { url = it }, singleLine = true, label = { Text("Address") },
                        placeholder = { Text("https://") }, isError = url.isNotBlank() && target == null,
                        supportingText = if (url.isNotBlank() && target == null) ({ Text("Enter a web address like example.com") }) else null,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri))
                }
                OutlinedTextField(group, { group = it }, singleLine = true, label = { Text("Group (optional)") })
            }
        },
        confirmButton = {
            SolidButton(enabled = target != null, onClick = {
                onSave(service, label.trim().ifEmpty { service.label }, target!!, group.trim())
            }) { Text(if (existing == null) "Add" else "Save") }
        },
        dismissButton = { TextButton(onClick = onClose) { Text("Cancel") } },
    )
}

@Composable
fun BroadcastSheet(hub: Hub, onClose: () -> Unit) {
    var text by remember { mutableStateOf("") }
    var send by remember { mutableStateOf(true) }
    var chosen by remember { mutableStateOf(hub.accounts.filterNot(hub::isLocked).map { it.id }.toSet()) }
    val busy = hub.sending

    Sheet("Send to several accounts", onClose) {
        OutlinedTextField(text, { text = it }, label = { Text("Message") }, minLines = 3, maxLines = 8,
            modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp))
        hub.accounts.forEach { account ->
            val locked = hub.isLocked(account)
            Line(account.label, if (locked) "Locked. Unlock its tab first." else hub.sendStatus[account.id],
                enabled = !locked && !busy, trailing = { Checkbox(account.id in chosen, null, enabled = !locked && !busy) }) {
                chosen = if (account.id in chosen) chosen - account.id else chosen + account.id
            }
        }
        Line("Press send in each chat", "Off: only fill the message box", enabled = !busy,
            trailing = { Switch(send, null, enabled = !busy) }) { send = !send }
        SolidButton(
            enabled = !busy && text.isNotBlank() && chosen.isNotEmpty(),
            modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp),
            onClick = { hub.broadcast(chosen, text, send) },
        ) { Text(if (busy) "Sending…" else "Send to ${chosen.size}") }
    }
}

@Composable
fun PromptSheet(hub: Hub, onClose: () -> Unit, onInsert: (String) -> Unit) {
    var query by remember { mutableStateOf("") }
    var picked by remember { mutableStateOf<Prompt?>(null) }
    var creating by remember { mutableStateOf(false) }
    val values = remember { mutableStateMapOf<String, String>() }
    var title by remember { mutableStateOf("") }
    var body by remember { mutableStateOf("") }
    val field = Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 4.dp)
    val prompt = picked

    Sheet(prompt?.title ?: if (creating) "New prompt" else "Prompt library", onClose) {
        if (creating) {
            OutlinedTextField(title, { title = it }, field, label = { Text("Title") }, singleLine = true)
            OutlinedTextField(body, { body = it }, field, label = { Text("Prompt") }, minLines = 4, maxLines = 10,
                supportingText = { Text("Write {{NAME}} for a blank to fill in later.") })
            Row(field, horizontalArrangement = Arrangement.End) {
                TextButton(onClick = { creating = false }) { Text("Cancel") }
                SolidButton(enabled = title.isNotBlank() && body.isNotBlank(), onClick = {
                    hub.addPrompt(title.trim(), body); title = ""; body = ""; creating = false
                }) { Text("Save") }
            }
        } else if (prompt != null) {
            placeholders(prompt.template).forEach { name ->
                OutlinedTextField(values[name] ?: "", { values[name] = it }, field, maxLines = 8,
                    label = { Text(name.lowercase().replace('_', ' ').replaceFirstChar(Char::uppercase)) })
            }
            Text(fillTemplate(prompt.template, values), field, color = Tokens.muted,
                style = MaterialTheme.typography.bodySmall, maxLines = 10, overflow = TextOverflow.Ellipsis)
            Row(field, horizontalArrangement = Arrangement.End) {
                if (prompt.custom) TextButton(onClick = { hub.removePrompt(prompt); picked = null }) {
                    Text("Delete", color = Tokens.accentText)
                }
                TextButton(onClick = { picked = null }) { Text("Back") }
                SolidButton(onClick = { onInsert(fillTemplate(prompt.template, values)) }) { Text("Insert") }
            }
        } else {
            OutlinedTextField(query, { query = it }, field, label = { Text("Search prompts") }, singleLine = true)
            TextButton(onClick = { creating = true }, modifier = Modifier.padding(horizontal = 16.dp)) { Text("New prompt") }
            val matches = hub.prompts.filter {
                "${it.title} ${it.category} ${it.description}".contains(query.trim(), ignoreCase = true)
            }
            if (matches.isEmpty()) Text("No prompts match \"$query\".", field, color = Tokens.muted)
            matches.forEach { p ->
                Line(p.title, listOf(p.category, p.description).filter { it.isNotEmpty() }.joinToString(" · ")) {
                    values.clear(); picked = p
                }
            }
        }
    }
}

@Composable
fun CapsuleSheet(hub: Hub, onClose: () -> Unit, onSend: (Capsule, Account) -> Unit) {
    var picked by remember { mutableStateOf<Capsule?>(null) }
    val capsule = picked
    Sheet(if (capsule == null) "Saved captures" else "Add to which account?", onClose) {
        if (capsule == null) {
            if (hub.capsules.isEmpty()) {
                Text("Nothing saved yet. Open a chat, then choose \"Capture this conversation\".",
                    Modifier.padding(horizontal = 24.dp), color = Tokens.muted)
            }
            hub.capsules.forEach { c ->
                Line(c.title, "${c.source} · ${c.text.length} characters",
                    trailing = { TextButton(onClick = { hub.removeCapsule(c) }) { Text("Delete", color = Tokens.accentText) } }) {
                    picked = c
                }
            }
        } else {
            Text(capsule.text, Modifier.padding(horizontal = 24.dp, vertical = 8.dp), color = Tokens.muted,
                style = MaterialTheme.typography.bodySmall, maxLines = 6, overflow = TextOverflow.Ellipsis)
            hub.accounts.forEach { account ->
                Line(account.label, if (hub.isLocked(account)) "Locked" else "Fills the message box. You press send.",
                    enabled = !hub.isLocked(account)) { onSend(capsule, account) }
            }
            TextButton(onClick = { picked = null }, modifier = Modifier.padding(horizontal = 16.dp)) { Text("Back") }
        }
    }
}

@Composable
fun PinDialog(account: Account, onClose: () -> Unit, onSave: (String?) -> Unit) {
    val removing = account.pinHash != null
    var pin by remember { mutableStateOf("") }
    var wrong by remember { mutableStateOf(false) }
    AlertDialog(
        onDismissRequest = onClose,
        title = { Text(if (removing) "Remove PIN" else "Set PIN") },
        text = {
            OutlinedTextField(pin, { pin = it; wrong = false }, singleLine = true, isError = wrong,
                label = { Text(if (removing) "Current PIN" else "New PIN, 4 digits or more") },
                supportingText = {
                    Text(if (wrong) "Wrong PIN" else "Keeps casual users out of this tab. It doesn't encrypt anything.")
                },
                visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword))
        },
        confirmButton = {
            SolidButton(enabled = pin.length >= 4 || removing, onClick = {
                if (!removing) onSave(pin)
                else if (hashPin(pin) == account.pinHash) onSave(null)
                else wrong = true
            }) { Text(if (removing) "Remove" else "Set PIN") }
        },
        dismissButton = { TextButton(onClick = onClose) { Text("Cancel") } },
    )
}

@Composable
fun Confirm(title: String, body: String, action: String, onClose: () -> Unit, onConfirm: () -> Unit) {
    AlertDialog(
        onDismissRequest = onClose,
        title = { Text(title) },
        text = { Text(body) },
        confirmButton = { TextButton(onClick = onConfirm) { Text(action, color = Tokens.accentText) } },
        dismissButton = { TextButton(onClick = onClose) { Text("Cancel") } },
    )
}

@Composable
fun LinkDialog(onClose: () -> Unit, onOpen: (String) -> Unit) {
    var text by remember { mutableStateOf("") }
    val url = normalizeUrl(text)
    AlertDialog(
        onDismissRequest = onClose,
        title = { Text("Open a link") },
        text = {
            OutlinedTextField(text, { text = it }, label = { Text("Paste the link") }, maxLines = 4,
                isError = text.isNotBlank() && url == null,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri))
        },
        confirmButton = { SolidButton(onClick = { onOpen(url!!) }, enabled = url != null) { Text("Open") } },
        dismissButton = { TextButton(onClick = onClose) { Text("Cancel") } },
    )
}

@Composable
fun SharedLinkDialog(hub: Hub, link: String, onClose: () -> Unit) {
    AlertDialog(
        onDismissRequest = onClose,
        title = { Text("Open in which tab?") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                // Show where the link really goes before anything loads.
                Text(android.net.Uri.parse(link).host.orEmpty(), color = Tokens.muted)
                hub.accounts.forEach { account ->
                    val locked = hub.isLocked(account)
                    HorizontalDivider(color = Tokens.rule)
                    Text(
                        if (locked) "${account.label} (locked)" else account.label,
                        color = if (locked) Tokens.muted else Tokens.ink,
                        modifier = Modifier.fillMaxWidth().clickable(enabled = !locked) {
                            hub.select(account.id)
                            hub.groupFilter = null
                            hub.sessions.load(account, link)
                            onClose()
                        }.padding(vertical = 14.dp),
                    )
                }
            }
        },
        confirmButton = {},
        dismissButton = { TextButton(onClick = onClose) { Text("Cancel") } },
    )
}
