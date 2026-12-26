package com.multiaihub

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/** App state shown by the UI, saved through [Store]. */
class Hub(
    private val store: Store,
    val sessions: SessionManager,
    private val scope: CoroutineScope,
    private val notify: (String) -> Unit,
) {
    val accounts = mutableStateListOf<Account>().apply { addAll(store.loadAccounts()) }
    val capsules = mutableStateListOf<Capsule>().apply { addAll(store.loadCapsules()) }
    private val builtIn = store.builtInPrompts()
    val customPrompts = mutableStateListOf<Prompt>().apply { addAll(store.loadCustomPrompts()) }
    /** Set when a saved file couldn't be read. */
    var damaged by mutableStateOf(store.damaged.distinct())

    val prompts: List<Prompt> get() = customPrompts + builtIn

    var activeId by mutableStateOf(accounts.firstOrNull()?.id)
        private set
    var unlocked by mutableStateOf(emptySet<String>())
        private set
    /** A link shared from another app, waiting for the user to pick a tab. */
    var sharedLink by mutableStateOf<String?>(null)
    var groupFilter by mutableStateOf<String?>(null)
    /** Send status by account id. Lives here so closing the sheet doesn't stop a send. */
    val sendStatus = mutableStateMapOf<String, String>()
    var sending by mutableStateOf(false)
        private set

    fun broadcast(ids: Set<String>, text: String, send: Boolean) {
        if (sending) return
        sending = true
        sendStatus.clear()
        val targets = accounts.filter { it.id in ids && !isLocked(it) }
        scope.launch {
            try {
                // One at a time, so the live-tab limit can't evict a page mid-send.
                targets.forEach {
                    sendStatus[it.id] = "Working…"
                    sendStatus[it.id] = sessions.deliver(it, text, send)
                }
                val done = targets.count { sendStatus[it.id] in SessionManager.DELIVERED }
                notify("Delivered to $done of ${targets.size}")
            } finally {
                sending = false
            }
        }
    }

    /** For a forgotten PIN: the lock goes, and so does the login it protected. */
    fun resetPin(account: Account) {
        sessions.clearPartition(account.partition, accounts)
        accounts.indices.filter { accounts[it].partition == account.partition }
            .forEach { accounts[it] = accounts[it].copy(pinHash = null, lastUrl = null) }
        save()
    }

    val active: Account? get() = accounts.firstOrNull { it.id == activeId }

    fun isLocked(account: Account) = account.pinHash != null && account.id !in unlocked

    fun select(id: String) {
        rememberUrls()
        activeId = id
    }

    fun unlock(account: Account, pin: String): Boolean {
        if (hashPin(pin) != account.pinHash) return false
        unlocked = unlocked + account.id
        return true
    }

    private fun save() = store.saveAccounts(accounts.toList())

    fun update(account: Account) {
        val i = accounts.indexOfFirst { it.id == account.id }
        if (i < 0) return
        accounts[i] = account
        sessions.get(account.id)?.let { sessions.apply(it, account) }
        save()
    }

    fun add(service: Service, label: String, url: String, group: String) {
        val id = newId()
        accounts.add(Account(id, service.key, label, url, partition = "p_$id", group = group))
        save()
        groupFilter = null
        select(id)
    }

    fun edit(account: Account, label: String, url: String, group: String) {
        if (url != account.url) sessions.destroy(account.id)
        update(account.copy(label = label, url = url, group = group,
            lastUrl = if (url != account.url) null else account.lastUrl))
        groupFilter = null
    }

    /** The copy shares the original's login. */
    fun duplicate(account: Account) {
        val copy = account.copy(id = newId(), label = "${account.label} copy")
        accounts.add(accounts.indexOfFirst { it.id == account.id } + 1, copy)
        if (account.id in unlocked) unlocked = unlocked + copy.id
        save()
        select(copy.id)
    }

    fun move(account: Account, by: Int) {
        val from = accounts.indexOfFirst { it.id == account.id }
        val to = from + by
        if (from < 0 || to !in accounts.indices) return
        accounts.add(to, accounts.removeAt(from))
        save()
    }

    fun remove(account: Account) {
        val i = accounts.indexOfFirst { it.id == account.id }
        if (i < 0) return
        accounts.removeAt(i)
        if (accounts.none { it.partition == account.partition }) {
            sessions.discardPartition(account.partition, account)
        } else {
            sessions.destroy(account.id)
        }
        activeId = accounts.getOrNull(i.coerceAtMost(accounts.lastIndex))?.id
        groupFilter = null
        save()
    }

    fun signOut(account: Account) {
        sessions.clearPartition(account.partition, accounts)
        accounts.indices.filter { accounts[it].partition == account.partition }
            .forEach { accounts[it] = accounts[it].copy(lastUrl = null) }
        save()
    }

    /** Stores where each open tab is, so it reopens there next launch. */
    fun rememberUrls() {
        var changed = false
        accounts.indices.forEach { i ->
            val url = sessions.get(accounts[i].id)?.url?.let(::normalizeUrl)
                ?.takeIf { isOwnSite(accounts[i], it) } ?: return@forEach
            if (url != accounts[i].lastUrl) {
                accounts[i] = accounts[i].copy(lastUrl = url)
                changed = true
            }
        }
        if (changed) save()
    }

    fun exportJson() = accountsToJson(accounts.toList(), includePins = false)

    /** Adds accounts that aren't already present. Returns how many were added. */
    fun importJson(json: String): Int {
        val fresh = parseAccounts(json).filter { new -> accounts.none { it.id == new.id } }
        accounts.addAll(fresh)
        save()
        if (activeId == null) activeId = accounts.firstOrNull()?.id
        return fresh.size
    }

    fun addCapsule(title: String, source: String, text: String) {
        capsules.add(0, Capsule(newId(), title, source, text))
        store.saveCapsules(capsules.toList())
    }

    fun removeCapsule(capsule: Capsule) {
        capsules.remove(capsule)
        store.saveCapsules(capsules.toList())
    }

    fun addPrompt(title: String, template: String) {
        customPrompts.add(0, Prompt(newId(), title, "Mine", "", template, custom = true))
        store.saveCustomPrompts(customPrompts.toList())
    }

    fun removePrompt(prompt: Prompt) {
        customPrompts.remove(prompt)
        store.saveCustomPrompts(customPrompts.toList())
    }
}
