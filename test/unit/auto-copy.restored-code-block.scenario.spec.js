// @vitest-environment jsdom
/**
 * Scenario: auto-copy code blocks on a reply that holds a restored code block (rendered by the extension's restore path) next to a native DeepSeek code block.
 *
 * Requirement (lead ruling "跳過還原區塊"): auto-copy code blocks copies only DeepSeek's own code blocks; a code block of a restored reply is skipped, so the clipboard never receives the restored code from an auto-copy. The restored block's copy button itself keeps working when the user presses it.
 *
 * Why this is observable: the restored banner reuses DeepSeek's banner shape, so the code-copy selector matches its copy button too (test/unit/censor-reply-restore.codeblock.spec.js). The MAIN-world bridge falls back to `element.click()` for a button without a React onClick, and the restored copy button answers a click by writing its code to the clipboard. An auto-copy that targeted the restored button would therefore put the restored code on the clipboard.
 *
 * Real modules: content/auto-copy.js with its dependencies and the MAIN-world bridge (test/helpers/auto-copy-harness.js), and the CensorReplyRestore entry with its restore path and code-block actions. Faked trust boundaries only: chrome.runtime (settings) and the Clipboard API (focused, so writes resolve).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import '../../utils/storage-manager.js';
import CensorReplyRestore from '../../content/censor-reply-restore.js';
import { broadcast, changes } from '../helpers/auto-click-harness.js';
import {
    MASTER_KEY, REPLY_KEY, CODE_KEY, installChromeRuntime, activations, resetActivations,
    addCodeBlock, mountPage, awaitingItem, flush, completeNewReply, loadAutoCopy,
} from '../helpers/auto-copy-harness.js';
import { clipboardState, resetClipboard, installClipboard, resetSite, makeSiteCopyButton } from '../helpers/auto-copy-capture-harness.js';

const settings = ({ reply = false, code = false } = {}) => ({ [MASTER_KEY]: true, [REPLY_KEY]: reply, [CODE_KEY]: code });
const NATIVE_CODE_TEXT = 'native code block text';
const RESTORED_CODE = 'restored_secret = 42\nprint(restored_secret)';

beforeEach(() => {
    document.body.innerHTML = '';
    resetActivations();
    resetSite();
    installClipboard();
    installChromeRuntime();
});

afterEach(async () => {
    broadcast(changes([MASTER_KEY, false, true]));
    await flush();
    CensorReplyRestore.disable();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
});

/**
 * Mounts the page, loads auto-copy with `values`, enables the restore feature and prepares a new reply (key 4, name "new") holding one native code block whose site copy writes NATIVE_CODE_TEXT and one restored reply rendered by the real restore path. Returns the list, the reply parts and the restored block's copy button.
 */
async function setup(values) {
    const { list } = mountPage();
    await loadAutoCopy(values);
    resetClipboard({ isFocused: true });
    CensorReplyRestore.enable();

    const fresh = awaitingItem(4, 'new');
    const native = addCodeBlock(fresh.item, 'new', 0);
    makeSiteCopyButton(native.copy, NATIVE_CODE_TEXT);
    const msgEl = fresh.item.querySelector('.ds-message');
    CensorReplyRestore._injectRestoredContent(msgEl, { message_id: 4, fragments: [{ type: 'RESPONSE', content: 'Restored answer.\n\n```python\n' + RESTORED_CODE + '\n```' }] });
    const restoredBlocks = fresh.item.querySelectorAll('[data-dss-restored-code]');
    expect(restoredBlocks, 'harness: the restore path rendered one restored code block in the reply').toHaveLength(1);
    const restoredCopy = restoredBlocks[0].querySelector('.md-code-block-banner [role="button"]');
    return { list, fresh, restoredCopy };
}

describe('scenario: auto-copy with a restored code block and a native code block in one reply', () => {
    it('code copy on: copies only the native block; the restored code never reaches the clipboard, and the user can still copy it', async () => {
        const { list, fresh, restoredCopy } = await setup(settings({ code: true }));

        await completeNewReply(list, fresh);

        expect(activations(), 'only the native code block copy button is activated').toEqual(['new:code#0']);
        expect(clipboardState.writes, 'the clipboard holds only the native code').toEqual([NATIVE_CODE_TEXT]);

        // Positive control: the restored copy button writes its code when the user presses it, so an auto-copy that reached it would have shown above.
        restoredCopy.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        await flush();
        expect(clipboardState.writes, 'a user click on the restored copy button copies the restored code').toEqual([NATIVE_CODE_TEXT, RESTORED_CODE]);
    });

    it('both toggles on: copies the native block, then the reply, and never the restored block', async () => {
        const { list, fresh } = await setup(settings({ reply: true, code: true }));

        await completeNewReply(list, fresh);

        expect(activations()).toEqual(['new:code#0', 'new:reply']);
        expect(clipboardState.writes, 'no restored code on the clipboard').not.toContain(RESTORED_CODE);
        expect(clipboardState.writes).toEqual([NATIVE_CODE_TEXT]);
    });
});
