package com.multiaihub

import android.content.Context
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/** Small JSON files in app-private storage, written atomically. */
class Store(private val context: Context) {
    private fun file(name: String) = AtomicFile(File(context.filesDir, name))

    /** Names of saved files that couldn't be read this launch. */
    val damaged = mutableListOf<String>()

    /** Returns [empty] for a file that doesn't exist yet. */
    private fun <T> load(name: String, empty: T, parse: (String) -> T): T {
        val text = try {
            String(file(name).readFully())
        } catch (e: java.io.FileNotFoundException) {
            return empty
        }
        return parseOrSetAside(File(context.filesDir, name), text, parse) ?: empty.also { damaged += name }
    }

    private fun write(name: String, text: String) {
        val f = file(name)
        val stream = f.startWrite()
        try {
            stream.write(text.toByteArray())
            f.finishWrite(stream)
        } catch (e: Exception) {
            f.failWrite(stream)
            throw e
        }
    }

    private fun <T> list(name: String, map: (JSONObject) -> T): List<T> = load(name, emptyList()) { text ->
        val a = JSONArray(text)
        (0 until a.length()).map { map(a.getJSONObject(it)) }
    }

    fun loadAccounts(): List<Account> = load("accounts.json", emptyList(), ::parseAccounts)

    fun saveAccounts(accounts: List<Account>) = write("accounts.json", accountsToJson(accounts))

    fun loadCapsules(): List<Capsule> = list("capsules.json") {
        Capsule(it.getString("id"), it.getString("title"), it.optString("source"), it.getString("text"))
    }

    fun saveCapsules(items: List<Capsule>) =
        write("capsules.json", JSONArray(items.map { it.toJson() }).toString())

    private fun prompt(o: JSONObject, custom: Boolean) = Prompt(
        o.getString("id"), o.getString("title"), o.optString("category", "Mine"),
        o.optString("description"), o.getString("template"), custom,
    )

    fun builtInPrompts(): List<Prompt> {
        val a = JSONArray(context.assets.open("prompts.json").bufferedReader().use { it.readText() })
        return (0 until a.length()).map { prompt(a.getJSONObject(it), false) }
    }

    fun loadCustomPrompts(): List<Prompt> = list("prompts.json") { prompt(it, true) }

    fun saveCustomPrompts(items: List<Prompt>) =
        write("prompts.json", JSONArray(items.map { it.toJson() }).toString())

    /** Profiles that could not be deleted while in use; retried on next launch. */
    var pendingProfileDeletes: Set<String>
        get() = context.getSharedPreferences("hub", 0).getStringSet("deletes", emptySet())!!.toSet()
        set(value) { context.getSharedPreferences("hub", 0).edit().putStringSet("deletes", value).apply() }
}
