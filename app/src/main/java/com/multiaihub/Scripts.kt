package com.multiaihub

import org.json.JSONObject

/** JavaScript run inside chat pages. Best effort: these sites change their markup often. */
object Scripts {
    private const val FIND_INPUT = """
        function visible(el) { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
        function findInput() {
            const all = Array.from(document.querySelectorAll(
                'div[contenteditable="true"], textarea, [role="textbox"]'));
            const shown = all.filter(visible);
            return shown[shown.length - 1] || null;
        }
    """

    /** Evaluates to "filled", or null when the page has no message box. */
    fun fill(text: String) = """
        (function() {
            $FIND_INPUT
            const text = ${JSONObject.quote(text)};
            const el = findInput();
            if (!el) return null;
            el.focus();
            if (el.tagName === 'TEXTAREA') {
                Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, text);
            } else {
                document.execCommand('selectAll', false, null);
                document.execCommand('insertText', false, text);
            }
            el.dispatchEvent(new Event('input', { bubbles: true }));
            return 'filled';
        })();
    """.trimIndent()

    /** Clicks the send button ("clicked"), else presses Enter ("enter"). */
    val submit = """
        (function() {
            $FIND_INPUT
            const buttons = Array.from(document.querySelectorAll(
                'button[data-testid*="send" i], button[aria-label*="send" i], button[aria-label*="submit" i], button[type="submit"]'
            )).filter(b => visible(b) && !b.disabled);
            if (buttons.length) { buttons[buttons.length - 1].click(); return 'clicked'; }
            const el = findInput();
            if (!el) return null;
            ['keydown', 'keypress', 'keyup'].forEach(type => el.dispatchEvent(new KeyboardEvent(type, {
                key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true })));
            return 'enter';
        })();
    """.trimIndent()

    /** Evaluates to the selected text, or else the visible conversation. */
    val extract = """
        (function() {
            const selected = String(window.getSelection() || '').trim();
            if (selected) return selected;
            let nodes = Array.from(document.querySelectorAll(
                '[data-message-author-role], [data-testid*="turn"], [data-testid*="message"], user-query, model-response, .font-user-message, .font-claude-message'));
            nodes = nodes.filter(n => !nodes.some(o => o !== n && o.contains(n)));
            const seen = new Set();
            const parts = nodes.map(n => (n.innerText || '').trim())
                .filter(t => t && !seen.has(t) && seen.add(t));
            if (parts.length) return parts.join('\n\n---\n\n');
            const main = document.querySelector('main') || document.body;
            return main ? (main.innerText || '').trim() : '';
        })();
    """.trimIndent()
}
