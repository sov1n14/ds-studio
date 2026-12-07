// @vitest-environment jsdom
/**
 * content/censor-reply-restore.codeblock.actions.js — the banner buttons of a restored-reply code block (DOM-adapter layer, written after the implementation).
 *
 * Requirement (lead rulings for the restored code-block banner): the copy button writes the block's code to the clipboard on a click or an Enter key, swaps its icon to DeepSeek's check icon for 1000 ms, and ignores a second copy of the same button within those 1000 ms; when the Clipboard API is missing or rejects, the copy falls back to a selected textarea and `document.execCommand('copy')`. The download button saves the code under DeepSeek's native file name (`deepseek_<first word>_<UTC yyyymmdd>_<sha1-6>.<ext>`, `deepseek_<UTC yyyymmdd>_<sha1-6>.txt` without an info string) as `application/octet-stream`. On a narrow banner the button texts hide by the native rule (container width >= label cell + button cell + 100 shows them). `CensorReplyRestore.disable()` stops all of it.
 *
 * Real modules: the CensorReplyRestore entry with every bundle, its injection path (`_injectRestoredContent`) rendering the block through the real renderer and builder, and content/download-text.js. Faked trust boundaries only: the Clipboard API (`navigator.clipboard`), `document.execCommand`, Blob and `URL.createObjectURL` / `revokeObjectURL` with the download link's navigation, `ResizeObserver` with a layout model of the banner widths, and time.
 * Expected values come from the requirement and from DeepSeek: the check icon path starts as in DeepSeek's own icon (HAR tools/recordings/deepseek-2026-11-23.har, `M15.0498 3.92579L8.49512 ...`), the file name hash is computed here with Node's SHA-1.
 */
import { createHash, webcrypto } from 'crypto';
import { createRequire } from 'module';
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import '../../utils/storage-manager.js';
import CensorReplyRestore from '../../content/censor-reply-restore.js';
import { resetCensorReplyRestore, buildChatPair } from '../helpers/censor-reply-restore-fixtures.js';

const CHECK_ICON_PREFIX = 'M15.0498 3.92579L8.49512';
const PY_CODE = 'def area(r):\n    return 3.14 * r * r  # "pi" < 4 && > 3\n\nprint(area(2))';
const PLAIN_CODE = 'plain <b>text</b> & more';
const NOW = Date.UTC(2026, 2, 4, 12, 0, 0);
const UTC_DAY = '20260304';

const sha6 = (code) => createHash('sha1').update(code, 'utf8').digest('hex').slice(0, 6);

beforeAll(() => {
    if (!globalThis.crypto || !globalThis.crypto.subtle) vi.stubGlobal('crypto', webcrypto);
});

afterAll(() => {
    vi.unstubAllGlobals();
});

// ─────────────────────────────────────────────────────────────────────────────
//  Page: restored blocks injected by the real restore path
// ─────────────────────────────────────────────────────────────────────────────

let pairSeq = 0;

/** Injects a restored reply holding `markdown` into a new censored chat pair and returns the restored code blocks of that reply, in document order. */
function injectRestoredReply(markdown) {
    pairSeq += 1;
    const msgEl = buildChatPair('a' + pairSeq, 'prompt ' + pairSeq);
    CensorReplyRestore._injectRestoredContent(msgEl, { message_id: pairSeq, fragments: [{ type: 'RESPONSE', content: markdown }] });
    const blocks = [...msgEl.querySelectorAll('[data-dss-restored-code]')];
    if (blocks.length === 0) throw new Error('harness: the restore path rendered no restored code block');
    return blocks;
}

const fence = (info, code) => '```' + info + '\n' + code + '\n```';

/** The block's copy and download buttons, found by their visible text position (copy first, as in DeepSeek's banner). */
function buttonsOf(block) {
    const buttons = [...block.querySelectorAll('.md-code-block-banner [role="button"]')];
    if (buttons.length !== 2) throw new Error('harness: a restored banner holds ' + buttons.length + ' buttons, expected copy and download');
    return { copy: buttons[0], download: buttons[1] };
}

const iconPath = (button) => button.querySelector('.ds-button__icon path').getAttribute('d');

function click(el) {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
}

function pressKey(el, key) {
    el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

async function flushMicrotasks() {
    for (let i = 0; i < 20; i++) await Promise.resolve();
}

// ─────────────────────────────────────────────────────────────────────────────
//  Clipboard boundary: the Clipboard API and the execCommand fallback
// ─────────────────────────────────────────────────────────────────────────────

const clipboard = { writes: [], mode: 'resolve' };
const execCopies = [];
let execResult = true;

/** Installs navigator.clipboard whose writeText records the text and resolves or rejects (NotAllowedError, as Chrome does on an unfocused page) per `clipboard.mode`; mode 'absent' removes the API. */
function installClipboard(mode) {
    clipboard.mode = mode;
    if (mode === 'absent') {
        Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
        return;
    }
    Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
            writeText(text) {
                clipboard.writes.push(text);
                if (clipboard.mode === 'reject') return Promise.reject(new DOMException('Document is not focused.', 'NotAllowedError'));
                return Promise.resolve();
            },
        },
    });
}

/** document.execCommand('copy') as a browser runs it: it copies the current selection, here the selected range of a textarea on the page; returns `execResult`. */
function installExecCommand() {
    Object.defineProperty(document, 'execCommand', {
        configurable: true,
        value(command) {
            if (command !== 'copy') return false;
            const selected = [...document.querySelectorAll('textarea')].find((t) => t.selectionEnd > t.selectionStart);
            execCopies.push(selected ? selected.value.slice(selected.selectionStart, selected.selectionEnd) : '');
            return execResult;
        },
    });
}

// ─────────────────────────────────────────────────────────────────────────────
//  Download boundary: Blob, object URLs and the download link's navigation
// ─────────────────────────────────────────────────────────────────────────────

const blobs = [];
const downloads = [];
const revoked = [];
let urlSeq = 0;

class CapturingBlob {
    constructor(parts, options) {
        this.content = parts.join('');
        this.type = options && options.type;
        blobs.push(this);
    }
}

function onDownloadClick(event) {
    const anchor = event.target && event.target.closest && event.target.closest('a[download]');
    if (!anchor) return;
    const blob = blobs.find((b) => b.url === anchor.getAttribute('href'));
    downloads.push({ name: anchor.download, content: blob ? blob.content : null, type: blob ? blob.type : null });
    // jsdom does not implement navigation to a blob: URL; the browser would start the download here.
    event.preventDefault();
}

let savedCreateObjectURL;
let savedRevokeObjectURL;

function installDownloadBoundary() {
    vi.stubGlobal('Blob', CapturingBlob);
    savedCreateObjectURL = URL.createObjectURL;
    savedRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = (blob) => {
        urlSeq += 1;
        blob.url = 'blob:restored-' + urlSeq;
        return blob.url;
    };
    URL.revokeObjectURL = (url) => { revoked.push(url); };
    document.addEventListener('click', onDownloadClick, true);
}

function removeDownloadBoundary() {
    document.removeEventListener('click', onDownloadClick, true);
    URL.createObjectURL = savedCreateObjectURL;
    URL.revokeObjectURL = savedRevokeObjectURL;
}

// ─────────────────────────────────────────────────────────────────────────────
//  ResizeObserver boundary with a banner layout model
// ─────────────────────────────────────────────────────────────────────────────

const observers = [];

class FakeResizeObserver {
    constructor(callback) {
        this.callback = callback;
        this.targets = new Set();
        observers.push(this);
    }
    observe(target) { this.targets.add(target); }
    unobserve(target) { this.targets.delete(target); }
    disconnect() { this.targets.clear(); }
}

/** Delivers one resize notification for every observed element, as the browser does after a layout change. */
function fireResize() {
    for (const observer of observers) {
        if (observer.targets.size === 0) continue;
        observer.callback([...observer.targets].map((target) => ({ target })), observer);
    }
}

const LABEL_CELL_WIDTH = 40;
const ICON_WIDTH = 28;
const BUTTON_TEXT_WIDTH = 40;
// The native rule shows the texts when row >= label + buttons (measured with the texts shown) + 100.
const SHOW_THRESHOLD = LABEL_CELL_WIDTH + 2 * (ICON_WIDTH + BUTTON_TEXT_WIDTH) + 100;

const isTextShown = (span) => getComputedStyle(span).display !== 'none';

/**
 * Layout model of one banner (DeepSeek's banner row holds the label cell and the button cell, test/fixtures/html-snippets/code-block.html): the row is as wide as `width.value`, the label cell is fixed, and the button cell shrinks when its button texts are hidden, as the browser lays it out. Returns the width handle and the button text spans.
 */
function modelBannerLayout(block, initialWidth) {
    const row = block.querySelector('.md-code-block-banner').firstElementChild;
    const [labelCell, buttonCell] = row.children;
    const width = { value: initialWidth };
    const texts = [...buttonCell.querySelectorAll('.code-info-button-text')];
    Object.defineProperty(row, 'clientWidth', { configurable: true, get: () => width.value });
    Object.defineProperty(labelCell, 'clientWidth', { configurable: true, get: () => LABEL_CELL_WIDTH });
    Object.defineProperty(buttonCell, 'clientWidth', {
        configurable: true,
        get: () => texts.reduce((sum, span) => sum + ICON_WIDTH + (isTextShown(span) ? BUTTON_TEXT_WIDTH : 0), 0),
    });
    return { width, texts };
}

// ─────────────────────────────────────────────────────────────────────────────

beforeEach(() => {
    resetCensorReplyRestore();
    clipboard.writes = [];
    execCopies.length = 0;
    execResult = true;
    blobs.length = 0;
    downloads.length = 0;
    revoked.length = 0;
    observers.length = 0;
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    installClipboard('resolve');
    installExecCommand();
    installDownloadBoundary();
});

afterEach(() => {
    resetCensorReplyRestore();
    removeDownloadBoundary();
    delete document.execCommand;
    vi.useRealTimers();
});

describe('harness self-checks', () => {
    it('the restore path renders the block with copy then download buttons and the code in its pre', () => {
        const [block] = injectRestoredReply(fence('python title=a.py', PY_CODE));
        const { copy, download } = buttonsOf(block);
        expect(block.querySelector('pre').textContent).toBe(PY_CODE);
        expect([copy, download].map((b) => b.textContent)).toEqual(['Copy', 'Download']);
        expect(iconPath(copy).startsWith(CHECK_ICON_PREFIX), 'the copy icon is not the check icon before any copy').toBe(false);
    });

    it('the execCommand model copies the selected range of a textarea', () => {
        const ta = document.createElement('textarea');
        ta.value = 'abc';
        document.body.appendChild(ta);
        ta.select();
        expect(document.execCommand('copy')).toBe(true);
        expect(execCopies).toEqual(['abc']);
    });
});

describe('copy button', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
        vi.setSystemTime(NOW);
        CensorReplyRestore.enable();
    });

    it('a click writes the block code to the clipboard exactly and swaps the icon to the check icon', async () => {
        const [block] = injectRestoredReply(fence('python', PY_CODE));
        const { copy } = buttonsOf(block);

        click(copy);
        await flushMicrotasks();

        expect(clipboard.writes).toEqual([PY_CODE]);
        expect(execCopies, 'no fallback copy when the Clipboard API succeeds').toEqual([]);
        expect(iconPath(copy).startsWith(CHECK_ICON_PREFIX), 'the icon shows the check icon after a copy').toBe(true);
    });

    it('a click on the icon inside the copy button copies too', async () => {
        const [block] = injectRestoredReply(fence('python', PY_CODE));
        click(buttonsOf(block).copy.querySelector('path'));
        await flushMicrotasks();

        expect(clipboard.writes).toEqual([PY_CODE]);
    });

    it('copies the code of the block whose button was pressed, in a reply with two blocks', async () => {
        const [first, second] = injectRestoredReply(fence('python', PY_CODE) + '\n\ntext between\n\n' + fence('', PLAIN_CODE));
        click(buttonsOf(second).copy);
        await flushMicrotasks();

        expect(clipboard.writes).toEqual([PLAIN_CODE]);
        expect(iconPath(buttonsOf(first).copy).startsWith(CHECK_ICON_PREFIX), 'the other block keeps its copy icon').toBe(false);
    });

    it('Enter on the focused copy button copies; another key does not', async () => {
        const [block] = injectRestoredReply(fence('python', PY_CODE));
        const { copy } = buttonsOf(block);

        pressKey(copy, 'a');
        await flushMicrotasks();
        expect(clipboard.writes, 'a key other than Enter copies nothing').toEqual([]);

        pressKey(copy, 'Enter');
        await flushMicrotasks();
        expect(clipboard.writes).toEqual([PY_CODE]);
    });

    it('shows the check icon for 1000 ms, then the original copy icon again', async () => {
        const [block] = injectRestoredReply(fence('python', PY_CODE));
        const { copy } = buttonsOf(block);
        const original = iconPath(copy);

        click(copy);
        await flushMicrotasks();
        await vi.advanceTimersByTimeAsync(999);
        expect(iconPath(copy).startsWith(CHECK_ICON_PREFIX), 'still the check icon at 999 ms').toBe(true);

        await vi.advanceTimersByTimeAsync(1);
        expect(iconPath(copy), 'the copy icon is back at 1000 ms').toBe(original);
    });

    it('ignores a second copy of the same button within 1000 ms and accepts one at 1000 ms', async () => {
        const [block] = injectRestoredReply(fence('python', PY_CODE));
        const { copy } = buttonsOf(block);

        click(copy);
        await flushMicrotasks();
        await vi.advanceTimersByTimeAsync(500);
        click(copy);
        pressKey(copy, 'Enter');
        await flushMicrotasks();
        expect(clipboard.writes, 'the click and the Enter 500 ms later are ignored').toEqual([PY_CODE]);

        await vi.advanceTimersByTimeAsync(500);
        click(copy);
        await flushMicrotasks();
        expect(clipboard.writes, 'a copy 1000 ms after the first is accepted').toEqual([PY_CODE, PY_CODE]);
    });

    it('a copy of another block within those 1000 ms is accepted', async () => {
        const [first, second] = injectRestoredReply(fence('python', PY_CODE) + '\n\n' + fence('', PLAIN_CODE));
        click(buttonsOf(first).copy);
        await flushMicrotasks();
        await vi.advanceTimersByTimeAsync(200);
        click(buttonsOf(second).copy);
        await flushMicrotasks();

        expect(clipboard.writes).toEqual([PY_CODE, PLAIN_CODE]);
    });

    it('falls back to a selected textarea and execCommand when the Clipboard API rejects, and leaves no textarea behind', async () => {
        installClipboard('reject');
        const [block] = injectRestoredReply(fence('python', PY_CODE));
        const { copy } = buttonsOf(block);

        click(copy);
        await flushMicrotasks();

        expect(clipboard.writes, 'the Clipboard API was tried first').toEqual([PY_CODE]);
        expect(execCopies, 'the fallback copied the code exactly').toEqual([PY_CODE]);
        expect(document.querySelectorAll('textarea'), 'the helper textarea is removed').toHaveLength(0);
        expect(iconPath(copy).startsWith(CHECK_ICON_PREFIX), 'a fallback copy shows the check icon').toBe(true);
    });

    it('falls back to execCommand when the page has no Clipboard API', async () => {
        installClipboard('absent');
        const [block] = injectRestoredReply(fence('python', PY_CODE));

        click(buttonsOf(block).copy);
        await flushMicrotasks();

        expect(execCopies).toEqual([PY_CODE]);
    });

    it.each(['reject', 'absent'])('the fallback textarea that execCommand copies from is read-only, as in the DeepSeek native fallback, and is removed afterwards (Clipboard API %s)', async (mode) => {
        installClipboard(mode);
        const seen = [];
        Object.defineProperty(document, 'execCommand', {
            configurable: true,
            value(command) {
                if (command !== 'copy') return false;
                const selected = [...document.querySelectorAll('textarea')].find((t) => t.selectionEnd > t.selectionStart);
                if (selected) seen.push({ el: selected, value: selected.value, readOnly: selected.readOnly, readonlyAttr: selected.hasAttribute('readonly') });
                return true;
            },
        });
        const [block] = injectRestoredReply(fence('python', PY_CODE));

        click(buttonsOf(block).copy);
        await flushMicrotasks();

        expect(seen.map(({ value, readOnly, readonlyAttr }) => ({ value, readOnly, readonlyAttr })), 'the selected textarea at the moment of the copy').toEqual([{ value: PY_CODE, readOnly: true, readonlyAttr: true }]);
        expect(seen[0].el.isConnected, 'the helper textarea is removed after the copy').toBe(false);
    });

    it('keeps the copy icon when both the Clipboard API and execCommand fail', async () => {
        installClipboard('reject');
        execResult = false;
        const [block] = injectRestoredReply(fence('python', PY_CODE));
        const { copy } = buttonsOf(block);
        const original = iconPath(copy);

        click(copy);
        await flushMicrotasks();

        expect(execCopies, 'the fallback was tried').toEqual([PY_CODE]);
        expect(iconPath(copy), 'no check icon for a copy that failed').toBe(original);
    });
});

describe('download button', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(NOW);
        CensorReplyRestore.enable();
    });

    afterEach(async () => {
        // download-text.js revokes each object URL after the click; wait for it so no cleanup runs after the boundary is removed.
        await vi.waitFor(() => expect(revoked.length).toBe(blobs.length), { timeout: 2000, interval: 5 });
    });

    async function awaitDownloads(count) {
        await vi.waitFor(() => expect(downloads.length).toBeGreaterThanOrEqual(count), { timeout: 2000, interval: 5 });
    }

    it('downloads the code under the native file name from the first word of the info string, as application/octet-stream', async () => {
        const [block] = injectRestoredReply(fence('python title=a.py', PY_CODE));
        click(buttonsOf(block).download);
        await awaitDownloads(1);

        expect(downloads).toEqual([{ name: 'deepseek_python_' + UTC_DAY + '_' + sha6(PY_CODE) + '.py', content: PY_CODE, type: 'application/octet-stream' }]);
        expect(clipboard.writes, 'a download copies nothing').toEqual([]);
    });

    it('names a block without an info string deepseek_<date>_<hash>.txt', async () => {
        const [block] = injectRestoredReply(fence('', PLAIN_CODE));
        click(buttonsOf(block).download);
        await awaitDownloads(1);

        expect(downloads).toEqual([{ name: 'deepseek_' + UTC_DAY + '_' + sha6(PLAIN_CODE) + '.txt', content: PLAIN_CODE, type: 'application/octet-stream' }]);
    });

    it('Enter on the focused download button downloads too', async () => {
        const [block] = injectRestoredReply(fence('python', PY_CODE));
        pressKey(buttonsOf(block).download, 'Enter');
        await awaitDownloads(1);

        expect(downloads.map((d) => d.name)).toEqual(['deepseek_python_' + UTC_DAY + '_' + sha6(PY_CODE) + '.py']);
    });

    it('downloads again on a second click right after the first, as the native button does', async () => {
        const [block] = injectRestoredReply(fence('python', PY_CODE));
        const { download } = buttonsOf(block);
        click(download);
        click(download);
        await awaitDownloads(2);

        expect(downloads).toHaveLength(2);
    });
});

describe('disable() and enable()', () => {
    it('after disable() neither a click nor Enter copies or downloads; enable() brings both back', async () => {
        CensorReplyRestore.enable();
        const [block] = injectRestoredReply(fence('python', PY_CODE));
        const { copy, download } = buttonsOf(block);

        click(copy);
        await flushMicrotasks();
        expect(clipboard.writes, 'positive control: copy works while enabled').toEqual([PY_CODE]);

        CensorReplyRestore.disable();
        // Step past the 1000 ms copy guard so only the disabled state can block the next copy.
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(Date.now() + 5000);
        click(copy);
        pressKey(copy, 'Enter');
        click(download);
        pressKey(download, 'Enter');
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(clipboard.writes, 'no copy after disable()').toEqual([PY_CODE]);
        expect(downloads, 'no download after disable()').toEqual([]);

        CensorReplyRestore.enable();
        click(copy);
        await flushMicrotasks();
        expect(clipboard.writes, 'copy works again after enable()').toEqual([PY_CODE, PY_CODE]);
    });
});

describe('button texts on a narrow banner', () => {
    it('hides both button texts when the banner is narrower than label + buttons + 100, and shows them at that width', () => {
        CensorReplyRestore.enable();
        const [block] = injectRestoredReply(fence('python', PY_CODE));
        const { width, texts } = modelBannerLayout(block, SHOW_THRESHOLD - 1);

        fireResize();
        expect(texts.map(isTextShown), 'hidden one pixel below the threshold').toEqual([false, false]);

        width.value = SHOW_THRESHOLD;
        fireResize();
        expect(texts.map(isTextShown), 'shown at the threshold').toEqual([true, true]);
    });

    it('stays hidden on a later resize notification at the same narrow width (measures with the texts shown, so it does not flip)', () => {
        CensorReplyRestore.enable();
        const [block] = injectRestoredReply(fence('python', PY_CODE));
        const { texts } = modelBannerLayout(block, SHOW_THRESHOLD - 1);

        for (const notification of [1, 2, 3]) {
            fireResize();
            expect(texts.map(isTextShown), 'after resize notification ' + notification).toEqual([false, false]);
        }
    });

    it('shows the texts again when a narrow banner widens', () => {
        CensorReplyRestore.enable();
        const [block] = injectRestoredReply(fence('python', PY_CODE));
        const { width, texts } = modelBannerLayout(block, 120);
        fireResize();
        expect(texts.map(isTextShown)).toEqual([false, false]);

        width.value = 800;
        fireResize();
        expect(texts.map(isTextShown)).toEqual([true, true]);
    });

    it('lays out each banner by its own width', () => {
        CensorReplyRestore.enable();
        const [narrow, wide] = injectRestoredReply(fence('python', PY_CODE) + '\n\n' + fence('', PLAIN_CODE));
        const narrowLayout = modelBannerLayout(narrow, 120);
        const wideLayout = modelBannerLayout(wide, 800);

        fireResize();
        expect(narrowLayout.texts.map(isTextShown), 'narrow banner').toEqual([false, false]);
        expect(wideLayout.texts.map(isTextShown), 'wide banner').toEqual([true, true]);
    });

    it('also lays out a restored block that was on the page before enable()', () => {
        const [block] = injectRestoredReply(fence('python', PY_CODE));
        const { texts } = modelBannerLayout(block, 120);

        CensorReplyRestore.enable();
        fireResize();
        expect(texts.map(isTextShown)).toEqual([false, false]);
    });
});

describe('copy icon when clipboard writes take different times', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
        vi.setSystemTime(NOW);
        CensorReplyRestore.enable();
    });

    /** navigator.clipboard whose n-th write resolves after the n-th delay in `delaysMs` (the Clipboard API is asynchronous and its latency varies). */
    function installSlowClipboard(delaysMs) {
        const delays = [...delaysMs];
        Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: {
                writeText(text) {
                    clipboard.writes.push(text);
                    const ms = delays.shift();
                    return new Promise((resolve) => setTimeout(resolve, ms));
                },
            },
        });
    }

    it('a copy that completes while the previous check icon still shows keeps the check icon for its own full 1000 ms, then shows the copy icon', async () => {
        // First write resolves at 300 ms (check icon until 1300 ms); the second copy, accepted at 1000 ms, resolves at 1100 ms (check icon until 2100 ms).
        installSlowClipboard([300, 100]);
        const [block] = injectRestoredReply(fence('python', PY_CODE));
        const { copy } = buttonsOf(block);
        const original = iconPath(copy);

        click(copy);
        await vi.advanceTimersByTimeAsync(1000);
        expect(iconPath(copy).startsWith(CHECK_ICON_PREFIX), 'the first copy shows the check icon at 1000 ms').toBe(true);

        click(copy);
        await vi.advanceTimersByTimeAsync(500);
        expect(clipboard.writes, 'the second copy, 1000 ms after the first, was accepted').toEqual([PY_CODE, PY_CODE]);
        expect(iconPath(copy).startsWith(CHECK_ICON_PREFIX), 'at 1500 ms, 400 ms after the second copy completed, the check icon still shows').toBe(true);

        await vi.advanceTimersByTimeAsync(599);
        expect(iconPath(copy).startsWith(CHECK_ICON_PREFIX), 'at 2099 ms the check icon still shows').toBe(true);

        await vi.advanceTimersByTimeAsync(1);
        expect(iconPath(copy), 'at 2100 ms, 1000 ms after the second copy completed, the original copy icon is back').toBe(original);
    });
});

describe('button texts after disable()', () => {
    it('a resize after disable() no longer hides the button texts', () => {
        CensorReplyRestore.enable();
        const [block] = injectRestoredReply(fence('python', PY_CODE));
        const { width, texts } = modelBannerLayout(block, SHOW_THRESHOLD);
        fireResize();
        expect(texts.map(isTextShown), 'positive control: shown at the threshold while enabled').toEqual([true, true]);

        CensorReplyRestore.disable();
        width.value = 120;
        fireResize();
        expect(texts.map(isTextShown), 'disable() stopped the width layout').toEqual([true, true]);
    });
});

describe('errors on the banner action boundaries', () => {
    // Guideline (chrome-extension-coding-guidelines, error reporting): a listener or an un-awaited promise catches and logs console.error('[DSS] <context>:', err) instead of letting the error escape or vanish.
    let errorSpy;
    const dssLogs = () => errorSpy.mock.calls.filter(([first]) => String(first).startsWith('[DSS] censor-reply-restore'));

    beforeEach(() => {
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(NOW);
        CensorReplyRestore.enable();
    });

    afterEach(() => {
        errorSpy.mockRestore();
    });

    it('a click or Enter outside the banner buttons, on the page or inside the block, copies nothing, downloads nothing and logs no error', async () => {
        const [block] = injectRestoredReply(fence('python', PY_CODE));
        const outside = document.createElement('p');
        outside.textContent = 'page text';
        document.body.appendChild(outside);
        const label = [...block.querySelector('.md-code-block-banner').querySelectorAll('span')].find((s) => !s.closest('[role="button"]'));

        for (const el of [outside, block.querySelector('pre'), label]) {
            click(el);
            pressKey(el, 'Enter');
        }
        await new Promise((resolve) => setTimeout(resolve, 50));

        expect(clipboard.writes).toEqual([]);
        expect(downloads).toEqual([]);
        expect(errorSpy.mock.calls, 'console.error calls').toEqual([]);
    });

    it('logs a [DSS] error carrying the failure when the Clipboard API rejects and execCommand throws, and keeps the copy icon', async () => {
        installClipboard('reject');
        const thrown = new Error('execCommand is blocked');
        Object.defineProperty(document, 'execCommand', { configurable: true, value() { throw thrown; } });
        const [block] = injectRestoredReply(fence('python', PY_CODE));
        const { copy } = buttonsOf(block);
        const original = iconPath(copy);

        click(copy);
        await vi.waitFor(() => expect(dssLogs().length).toBeGreaterThan(0), { timeout: 2000, interval: 5 });

        expect(dssLogs().map((args) => args.includes(thrown)), 'each [DSS] censor-reply-restore log carries the thrown error').toEqual([true]);
        expect(iconPath(copy), 'no check icon for a failed copy').toBe(original);
        expect(document.querySelectorAll('textarea'), 'the helper textarea is removed').toHaveLength(0);
    });

    it('logs a [DSS] error carrying the failure when the download cannot start', async () => {
        const thrown = new Error('createObjectURL failed');
        URL.createObjectURL = () => { throw thrown; };
        const [block] = injectRestoredReply(fence('python', PY_CODE));

        click(buttonsOf(block).download);
        await vi.waitFor(() => expect(dssLogs().length).toBeGreaterThan(0), { timeout: 2000, interval: 5 });

        expect(dssLogs().map((args) => args.includes(thrown)), 'each [DSS] censor-reply-restore log carries the thrown error').toEqual([true]);
        expect(downloads).toEqual([]);
    });
});

describe('Node require of the actions bundle', () => {
    // In Node the entry content/censor-reply-restore.js takes the actions bundle from the return value of require('./censor-reply-restore.codeblock.actions.js') when no earlier script has registered it, so every Node spec of the entry depends on that return value. The file is loaded inside the test body, so the loading code runs while the test runs.
    it('a fresh require returns the bundle with the start and stop methods, the same object the file registers on globalThis', () => {
        const nodeRequire = createRequire(import.meta.url);
        const file = nodeRequire.resolve('../../content/censor-reply-restore.codeblock.actions.js');
        const cached = nodeRequire.cache[file];
        const registered = globalThis.__DS_CensorReplyRestore_codeblock_actions;
        delete nodeRequire.cache[file];
        try {
            const exported = nodeRequire(file);
            expect(typeof exported._startCodeBlockActions).toBe('function');
            expect(typeof exported._stopCodeBlockActions).toBe('function');
            expect(exported, 'require returns the registered bundle').toBe(globalThis.__DS_CensorReplyRestore_codeblock_actions);
        } finally {
            if (cached) nodeRequire.cache[file] = cached;
            else delete nodeRequire.cache[file];
            globalThis.__DS_CensorReplyRestore_codeblock_actions = registered;
        }
    });
});
