package com.multiaihub

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import kotlin.io.path.createTempDirectory

class ModelTest {
    @Test fun urls() {
        assertEquals("https://claude.ai", normalizeUrl(" claude.ai "))
        assertEquals("http://localhost:8000/x", normalizeUrl("http://localhost:8000/x"))
        assertNull(normalizeUrl("javascript://alert.example"))
        assertNull(normalizeUrl("file:///etc/passwd"))
        assertNull(normalizeUrl("not a url"))
        assertNull(normalizeUrl("word"))
    }

    @Test fun importsDesktopExportAndSkipsBadEntries() {
        val json = """[
          {"id":"a","service":"claude","label":"Work","url":"https://claude.ai","partition":"p_a","zoom":1.2,"pinnedSplit":true,"pinHash":null},
          {"id":"b","service":"custom","label":"Bad","url":"file:///x"},
          {"service":"gemini","partition":"Default"}
        ]"""
        val list = parseAccounts(json)
        assertEquals(2, list.size)
        assertEquals(1.2, list[0].zoom, 0.001)
        assertNull(list[0].pinHash)
        assertEquals("https://gemini.google.com", list[1].url)
        assertEquals("p_${list[1].id}", list[1].partition)
        assertEquals(list, parseAccounts(accountsToJson(list)))
    }

    @Test fun resumesOnlyOnTheAccountsOwnSite() {
        val a = Account("i", "claude", "C", "https://claude.ai", "p")
        assertEquals("https://claude.ai/chat/1", resumeUrl(a.copy(lastUrl = "https://claude.ai/chat/1")))
        assertEquals(a.url, resumeUrl(a.copy(lastUrl = "https://accounts.google.com/gsi/select")))
        assertEquals(a.url, resumeUrl(a.copy(lastUrl = "https://evilclaude.ai/")))
    }

    @Test fun findsSharedLinks() {
        assertEquals("https://claude.ai/magic#abc", firstLink("Sign in: https://claude.ai/magic#abc."))
        assertNull(firstLink("no link here"))
        assertNull(firstLink("intent://claude.ai/x"))
    }

    @Test fun repeatedIdsAreImportedOnce() {
        val json = """[{"id":"a","service":"claude","label":"One"},{"id":"a","service":"gemini","label":"Two"}]"""
        assertEquals(listOf("One"), parseAccounts(json).map { it.label })
    }

    @Test fun exportsLeaveOutThePin() {
        val a = Account("i", "claude", "C", "https://claude.ai", "p", pinHash = hashPin("1234"))
        assertNull(parseAccounts(accountsToJson(listOf(a), includePins = false))[0].pinHash)
        assertEquals(a.pinHash, parseAccounts(accountsToJson(listOf(a)))[0].pinHash)
    }

    @Test fun profilesInUseAgainAreNotDeleted() {
        val a = Account("i", "claude", "C", "https://claude.ai", "p_back")
        assertEquals(setOf("p_gone"), profilesToDelete(setOf("p_back", "p_gone"), listOf(a)))
    }

    @Test fun damagedFileIsCopiedAside() {
        val dir = createTempDirectory().toFile()
        val file = java.io.File(dir, "accounts.json").apply { writeText("{broken") }
        assertNull(parseOrSetAside(file, file.readText(), ::parseAccounts))
        assertEquals("{broken", dir.listFiles()!!.single { "damaged" in it.name }.readText())
        dir.deleteRecursively()
    }

    @Test fun templates() {
        val t = "Fix {{CODE}} in {{LANGUAGE}}: {{CODE}}"
        assertEquals(listOf("CODE", "LANGUAGE"), placeholders(t))
        assertEquals("Fix x in {{LANGUAGE}}: x", fillTemplate(t, mapOf("CODE" to "x")))
        assertEquals("a\$1", fillTemplate("{{A}}", mapOf("A" to "a\$1")))
    }

    @Test fun pinHashMatchesDesktopSha256() {
        assertEquals("03ac674216f3e15c761ee1a5e255f067953623c8b388b4459e13f978d7c846f4", hashPin("1234"))
    }
}
