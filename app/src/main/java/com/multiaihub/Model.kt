package com.multiaihub

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.URI
import java.security.MessageDigest
import java.util.UUID

/** Same presets and colours as the desktop app. */
enum class Service(val key: String, val label: String, val url: String, val color: Long) {
    CLAUDE("claude", "Claude", "https://claude.ai", 0xFFD97757),
    GEMINI("gemini", "Gemini", "https://gemini.google.com", 0xFF4E8FF7),
    DEEPSEEK("deepseek", "DeepSeek", "https://chat.deepseek.com", 0xFF3FBF8F),
    CHATGPT("chatgpt", "ChatGPT", "https://chatgpt.com", 0xFF8FD9C4),
    PERPLEXITY("perplexity", "Perplexity", "https://www.perplexity.ai", 0xFF2FB6A6),
    MISTRAL("mistral", "Mistral Le Chat", "https://chat.mistral.ai", 0xFFFF7B00),
    POE("poe", "Poe", "https://poe.com", 0xFFB98CFF),
    HUGGINGCHAT("huggingchat", "HuggingChat", "https://huggingface.co/chat", 0xFFFFD21E),
    QWEN("qwen", "Qwen", "https://chat.qwen.ai", 0xFF7C6BFF),
    CUSTOM("custom", "Custom URL", "", 0xFF8A8D98);

    companion object {
        fun of(key: String) = entries.firstOrNull { it.key == key } ?: CUSTOM
    }
}

/** [partition] names the isolated cookie/storage profile. Accounts that share it share a login. */
data class Account(
    val id: String,
    val service: String,
    val label: String,
    val url: String,
    val partition: String,
    val group: String = "",
    val zoom: Double = 1.0,
    val forceDark: Boolean = false,
    val pinHash: String? = null,
    val lastUrl: String? = null,
) {
    fun toJson(includePin: Boolean = true): JSONObject = JSONObject()
        .put("id", id).put("service", service).put("label", label).put("url", url)
        .put("partition", partition).put("group", group).put("zoom", zoom)
        .put("forceDark", forceDark).put("pinHash", pinHash?.takeIf { includePin } ?: JSONObject.NULL)
        .put("lastUrl", lastUrl ?: JSONObject.NULL)
}

data class Capsule(val id: String, val title: String, val source: String, val text: String) {
    fun toJson(): JSONObject =
        JSONObject().put("id", id).put("title", title).put("source", source).put("text", text)
}

data class Prompt(
    val id: String,
    val title: String,
    val category: String,
    val description: String,
    val template: String,
    val custom: Boolean = false,
) {
    fun toJson(): JSONObject = JSONObject().put("id", id).put("title", title)
        .put("category", category).put("description", description).put("template", template)
}

fun newId(): String = UUID.randomUUID().toString().replace("-", "").take(16)

/** Returns a loadable http(s) URL, or null. A bare host gets https. */
fun normalizeUrl(input: String): String? {
    val raw = input.trim()
    if (raw.isEmpty() || raw.any { it.isWhitespace() }) return null
    val full = if ("://" in raw) raw else "https://$raw"
    return try {
        val uri = URI(full)
        val scheme = uri.scheme?.lowercase()
        if ((scheme == "https" || scheme == "http") && !uri.host.isNullOrBlank() &&
            ("." in uri.host || uri.host == "localhost")
        ) full else null
    } catch (e: Exception) {
        null
    }
}

private fun host(url: String) = runCatching { URI(url).host?.lowercase()?.removePrefix("www.") }.getOrNull()

/** True when [url] belongs to the account's own site, not a sign-in or error page elsewhere. */
fun isOwnSite(account: Account, url: String): Boolean {
    val own = host(account.url) ?: return false
    val other = host(url) ?: return false
    return other == own || other.endsWith(".$own")
}

fun resumeUrl(account: Account): String =
    account.lastUrl?.takeIf { isOwnSite(account, it) } ?: account.url

private val LINK = Regex("https?://[^\\s<>\"]+", RegexOption.IGNORE_CASE)

/** The first web link in shared text, or null. */
fun firstLink(text: String): String? =
    LINK.find(text)?.value?.trimEnd('.', ',', ')', ']', ';', '!')?.let(::normalizeUrl)

fun hashPin(pin: String): String = MessageDigest.getInstance("SHA-256")
    .digest(pin.toByteArray()).joinToString("") { "%02x".format(it) }

private fun JSONObject.stringOrNull(name: String): String? =
    if (!has(name) || isNull(name)) null else optString(name).ifEmpty { null }

/** Parses the desktop and Android accounts.json format. Unusable entries are skipped. */
fun parseAccounts(json: String): List<Account> {
    val array = JSONArray(json)
    // Tabs are keyed by id, so a repeated id would crash the tab bar.
    return (0 until array.length()).mapNotNull { i ->
        val o = array.optJSONObject(i) ?: return@mapNotNull null
        val service = Service.of(o.optString("service"))
        val url = normalizeUrl(o.optString("url").ifEmpty { service.url }) ?: return@mapNotNull null
        val id = o.stringOrNull("id") ?: newId()
        val partition = o.stringOrNull("partition")?.takeIf { it != "Default" } ?: "p_$id"
        Account(
            id = id,
            service = service.key,
            label = o.stringOrNull("label") ?: service.label,
            url = url,
            partition = partition,
            group = o.stringOrNull("group") ?: "",
            zoom = o.optDouble("zoom", 1.0).takeIf { it.isFinite() }?.coerceIn(0.5, 2.0) ?: 1.0,
            forceDark = o.optBoolean("forceDark", false),
            pinHash = o.stringOrNull("pinHash"),
            lastUrl = o.stringOrNull("lastUrl")?.let(::normalizeUrl),
        )
    }.distinctBy { it.id }
}

fun accountsToJson(accounts: List<Account>, includePins: Boolean = true): String =
    JSONArray(accounts.map { it.toJson(includePins) }).toString(2)

/** Profiles queued for deletion, minus any that an account uses again. */
fun profilesToDelete(pending: Set<String>, accounts: List<Account>): Set<String> =
    pending - accounts.map { it.partition }.toSet()

/** Parses [text], or keeps a copy of [file] beside it and returns null so it can't be overwritten unseen. */
fun <T> parseOrSetAside(file: File, text: String, parse: (String) -> T): T? = try {
    parse(text)
} catch (e: Exception) {
    runCatching { file.copyTo(File(file.path + ".damaged-" + System.currentTimeMillis())) }
    null
}

private val PLACEHOLDER = Regex("\\{\\{([A-Z0-9_]+)\\}\\}")

fun placeholders(template: String): List<String> =
    PLACEHOLDER.findAll(template).map { it.groupValues[1] }.distinct().toList()

/** Blank values keep their {{NAME}} marker so the gap stays visible in the chat box. */
fun fillTemplate(template: String, values: Map<String, String>): String =
    PLACEHOLDER.replace(template) { m -> values[m.groupValues[1]]?.ifBlank { null } ?: m.value }
