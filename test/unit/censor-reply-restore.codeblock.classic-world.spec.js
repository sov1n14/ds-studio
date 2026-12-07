// @vitest-environment jsdom
/**
 * The restored code-block banner as Chrome runs it: content/ds-selectors.js, content/download-text.js, content/censor-reply-restore.codeblock.js and content/censor-reply-restore.codeblock.actions.js executed as classic scripts in one isolated world, in manifest order, with no `require` and no `module` (as in a content script).
 *
 * Why a vm world: every other spec loads these files through Node `require`, once per file and outside any test, so the module-level constants (icon paths, button classes, labels, the extension table) are never evaluated while a test runs, and the `require` fallbacks always resolve. Here each test boots a fresh world inside its own body; the Stryker namespace is forwarded into the context (test/helpers/stryker-namespace.js).
 *
 * Expected values come from DeepSeek, never from the module under test:
 *   - Native banner: test/fixtures/html-snippets/code-block-zh-cn.html, a verbatim copy of a native code block captured on the zh_CN UI (to-do/samples/markdown.html): its two buttons, their classes, structure, icon paths and the labels 复制 / 下载, and the label "text" of a fence with no language.
 *   - Check icon: the path DeepSeek's copy button shows after a copy, `NATIVE_CHECK_ICON_PATH` below, copied verbatim from the bundle main.96803cb282.js (HAR tools/recordings/deepseek-2026-11-23.har entry 16; the HAR is not in the repository).
 *   - File name and extension table: module 30928 of main.96803cb282.js (HAR tools/recordings/deepseek-2026-11-23.har entry 16): table `l` (quoted below), the extension rule `t.replace(/\d+$/, "")` (only a trailing digit run is stripped) and the builder `(a += i ? "_" + i : "") + "." + s` (no hash segment when hashing fails).
 *
 * Faked trust boundaries only: the Clipboard API, Blob and object URLs with the download link's navigation, crypto.subtle where a test makes hashing fail, and ResizeObserver with a layout model of the banner widths where a test lays out a banner.
 */
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { createHash, webcrypto } from 'crypto';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { forwardStrykerNamespace } from '../helpers/stryker-namespace.js';

const REPO_ROOT = path.resolve(__dirname, '../..');
const NATIVE_ZH_CN_BLOCK = path.resolve(__dirname, '../fixtures/html-snippets/code-block-zh-cn.html');

/** The restored code-block path in the isolated world; the load order comes from the manifest, not from this list. */
const CODE_BLOCK_PATH_SCRIPTS = new Set([
    'content/ds-selectors.js',
    'content/download-text.js',
    'content/censor-reply-restore.codeblock.js',
    'content/censor-reply-restore.codeblock.actions.js',
]);

/** Browser globals the world reads from the test realm through getters, so jsdom's document and vitest's timers apply inside it. */
const DELEGATED_GLOBALS = [
    'document', 'Node', 'Element', 'HTMLElement', 'Event', 'MouseEvent', 'KeyboardEvent',
    'setTimeout', 'clearTimeout', 'Date', 'TextEncoder', 'getComputedStyle',
];

// DeepSeek's table `l` (HAR entry 16, module 30928), copied from the bundle in its order.
const NATIVE_EXTENSION_TABLE = {
    javascript: 'js', typescript: 'ts', javascriptreact: 'jsx', typescriptreact: 'tsx', html: 'html', css: 'css',
    less: 'less', scss: 'scss', svg: 'svg', dart: 'dart', vue: 'vue', svelte: 'svelte', python: 'py', java: 'java',
    csharp: 'cs', c: 'c', cpp: 'cpp', golang: 'go', ruby: 'rb', rust: 'rs', php: 'php', sql: 'sql', cmake: 'cmake',
    makefile: 'mk', scala: 'scala', haskell: 'hs', erlang: 'erl', clojure: 'clj', fsharp: 'fs', swift: 'swift',
    objectivec: 'm', kotlin: 'kt', json: 'json', yaml: 'yaml', bash: 'sh', shell: 'sh', xml: 'xml', powershell: 'ps1',
    dockerfile: 'dockerfile', lua: 'lua', diff: 'diff', ini: 'ini', nginx: 'nginx', batch: 'bat', markdown: 'md',
    latex: 'tex', r: 'r', julia: 'jl', matlab: 'm', jupyter: 'ipynb', mermaid: 'mermaid',
};

// The d attribute of the native check icon (HAR entry 16, main.96803cb282.js, the svg path after `M15.0498 3.92579L8.49512`), copied from the bundle.
const NATIVE_CHECK_ICON_PATH = 'M15.0498 3.92579L8.49512 12.3818C8.25774 12.6881 8.04517 12.9645 7.84668 13.1689C7.63957 13.3823 7.38732 13.5841 7.04492 13.6719C6.86373 13.7183 6.6757 13.7346 6.48926 13.7197C6.13666 13.6915 5.8528 13.5355 5.6123 13.3604C5.38201 13.1926 5.12573 12.9567 4.83984 12.6953L1.03125 9.21289L1.96875 8.1875L5.77734 11.6699C6.08684 11.9529 6.27773 12.1249 6.43066 12.2363C6.50183 12.2882 6.54699 12.3135 6.57324 12.3252C6.58525 12.3305 6.59269 12.3322 6.5957 12.333C6.59802 12.3336 6.59961 12.334 6.59961 12.334C6.63317 12.3367 6.66758 12.3335 6.7002 12.3252C6.7002 12.3252 6.70211 12.3251 6.7041 12.3242C6.70698 12.3229 6.71348 12.319 6.72461 12.3115C6.74849 12.2956 6.78843 12.2642 6.84961 12.2012C6.98138 12.0654 7.13957 11.8628 7.39648 11.5313L13.9502 3.07422L15.0498 3.92579Z';

const NOW = new Date(Date.UTC(2026, 11, 6, 23, 30, 0));
const UTC_DAY = '20261206';
const ABC_SHA6 = createHash('sha1').update('abc').digest('hex').slice(0, 6);
const sha6 = (code) => createHash('sha1').update(code, 'utf8').digest('hex').slice(0, 6);
const isHashedClass = (token) => /^_?[0-9a-f]{6,8}$/.test(token);

function scriptsInManifestOrder() {
    const manifest = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'manifest.json'), 'utf8'));
    const isolated = manifest.content_scripts.find((entry) => !entry.world || entry.world === 'ISOLATED');
    const files = isolated.js.filter((file) => CODE_BLOCK_PATH_SCRIPTS.has(file));
    expect(files.slice().sort(), 'harness: every code-block path script is listed in manifest content_scripts').toEqual([...CODE_BLOCK_PATH_SCRIPTS].sort());
    return files;
}

// Chrome always has ResizeObserver; jsdom has none, so a world that lays out no banner gets an inert one.
class InertResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
}

const startedActions = [];
const stopWatchers = [];

/**
 * Boots one isolated world: a fresh vm context as the global (window === globalThis) that runs the code-block path as classic scripts in manifest order.
 * Returns the world and the trust-boundary record: clipboard writes, Blobs and the download links clicked on the page.
 */
function bootWorld({ crypto = webcrypto, ResizeObserver = InertResizeObserver } = {}) {
    const record = { clipboardWrites: [], blobs: [] };
    let urlSeq = 0;
    const world = {
        crypto,
        ResizeObserver,
        navigator: {
            clipboard: {
                writeText(text) {
                    record.clipboardWrites.push(text);
                    return Promise.resolve();
                },
            },
        },
        Blob: class CapturingBlob {
            constructor(parts, options) {
                this.content = parts.join('');
                this.type = options && options.type;
                record.blobs.push(this);
            }
        },
        URL: {
            createObjectURL(blob) {
                urlSeq += 1;
                blob.url = 'blob:world-' + urlSeq;
                return blob.url;
            },
            revokeObjectURL() {},
        },
    };
    [...DELEGATED_GLOBALS, 'console'].forEach((name) => {
        Object.defineProperty(world, name, { get: () => globalThis[name], configurable: true, enumerable: true });
    });
    forwardStrykerNamespace(world);
    vm.createContext(world);
    const worldGlobal = vm.runInContext('globalThis', world);
    world.window = worldGlobal;
    world.self = worldGlobal;
    for (const rel of scriptsInManifestOrder()) {
        const file = path.join(REPO_ROOT, rel);
        vm.runInContext(fs.readFileSync(file, 'utf8'), world, { filename: file });
    }
    return { world, record };
}

/** Starts the banner actions the way the entry merges its bundles (Object.assign onto one object), and stops them after the test. */
function startActions(world) {
    const actions = Object.assign({}, world.__DS_CensorReplyRestore_codeblock_actions);
    actions._startCodeBlockActions();
    startedActions.push(actions);
    return actions;
}

/** Records each clicked download link with the Blob behind its URL, and blocks the navigation jsdom cannot perform. */
function watchDownloads(record) {
    const downloads = [];
    const onClick = (event) => {
        const anchor = event.target && event.target.closest && event.target.closest('a[download]');
        if (!anchor) return;
        const blob = record.blobs.find((b) => b.url === anchor.getAttribute('href'));
        downloads.push({ name: anchor.download, content: blob ? blob.content : null, type: blob ? blob.type : null });
        event.preventDefault();
    };
    document.addEventListener('click', onClick, true);
    stopWatchers.push(() => document.removeEventListener('click', onClick, true));
    return downloads;
}

afterEach(() => {
    startedActions.splice(0).forEach((actions) => actions._stopCodeBlockActions());
    stopWatchers.splice(0).forEach((stop) => stop());
    document.body.innerHTML = '';
    document.body.className = '';
    vi.useRealTimers();
    vi.restoreAllMocks();
});

function parse(html) {
    const template = document.createElement('template');
    template.innerHTML = html;
    return template.content;
}

/** Every element of a button in document order: tag, non-hashed classes, attributes (values included, the extension's own data-dss-* markers left out) and the text of leaf elements. */
function buttonSignature(button) {
    return [button, ...button.querySelectorAll('*')].map((el) => ({
        tag: el.tagName.toLowerCase(),
        classes: [...el.classList].filter((token) => !isHashedClass(token)).sort(),
        attributes: [...el.attributes]
            .filter((a) => a.name !== 'class' && !a.name.startsWith('data-dss-'))
            .map((a) => a.name + '=' + a.value)
            .sort(),
        leafText: el.children.length === 0 ? el.textContent : null,
    }));
}

/** The banner label: the first span of the banner outside its buttons. */
function bannerLabel(block) {
    const span = [...block.querySelector('.md-code-block-banner').querySelectorAll('span')].find((s) => !s.closest('[role="button"]'));
    return span ? span.textContent : null;
}

function nativeZhCnBlock() {
    const block = parse(fs.readFileSync(NATIVE_ZH_CN_BLOCK, 'utf8')).querySelector('.md-code-block');
    const buttons = [...block.querySelectorAll('.md-code-block-banner [role="button"]')];
    // Fixture self-check: the captured block holds the two native buttons with the zh_CN labels and the label of a fence without a language.
    expect(buttons.map((b) => b.querySelector('.code-info-button-text').textContent), 'fixture: native button labels').toEqual(['复制', '下载']);
    expect(bannerLabel(block), 'fixture: native label of a fence without a language').toBe('text');
    return { block, buttons };
}

function click(el) {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
}

function pressKey(el, key) {
    el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

/** Puts one restored block built by the world's own builder on the page and returns it with its copy and download buttons (copy first, as in DeepSeek's banner). */
function mountRestoredBlock(world, code, info) {
    const host = document.createElement('div');
    host.innerHTML = world.__DS_CensorReplyRestore_codeblock.buildCodeBlockHtml({ code, info, dark: false, labels: { copy: 'Copy', download: 'Download' } });
    document.body.appendChild(host);
    const block = host.firstElementChild;
    const [copy, download] = block.querySelectorAll('.md-code-block-banner [role="button"]');
    return { block, copy, download };
}

const iconPath = (button) => button.querySelector('.ds-button__icon path').getAttribute('d');

/** A ResizeObserver for the world that records its instances, so a test can deliver the resize notifications the browser would send after a layout change. */
function recordingResizeObserver() {
    const instances = [];
    class RecordingResizeObserver {
        constructor(callback) {
            this.callback = callback;
            this.targets = new Set();
            instances.push(this);
        }
        observe(target) { this.targets.add(target); }
        unobserve(target) { this.targets.delete(target); }
        disconnect() { this.targets.clear(); }
    }
    const fireResize = () => instances.forEach((observer) => {
        if (observer.targets.size > 0) observer.callback([...observer.targets].map((target) => ({ target })), observer);
    });
    return { ResizeObserver: RecordingResizeObserver, fireResize };
}

/**
 * A ResizeObserver for the world that logs every observe and unobserve call with its element, and delivers one notification for the elements a test names, as the browser does after a layout change; the browser also notifies an observed element that left the document, because its size dropped to 0.
 */
function trackingResizeObserver() {
    const instances = [];
    const calls = [];
    class TrackingResizeObserver {
        constructor(callback) {
            this.callback = callback;
            this.targets = new Set();
            instances.push(this);
        }
        observe(target) { calls.push({ op: 'observe', target }); this.targets.add(target); }
        unobserve(target) { calls.push({ op: 'unobserve', target }); this.targets.delete(target); }
        disconnect() { calls.push({ op: 'disconnect', target: null }); this.targets.clear(); }
    }
    const notify = (targets) => {
        const observer = instances.find((o) => targets.every((t) => o.targets.has(t)));
        if (!observer) throw new Error('harness: the browser notifies only elements an observer observes');
        observer.callback(targets.map((target) => ({ target })), observer);
    };
    const count = (op, target) => calls.filter((c) => c.op === op && c.target === target).length;
    return { ResizeObserver: TrackingResizeObserver, notify, count };
}

const LABEL_CELL_WIDTH = 40;
const ICON_WIDTH = 28;
const BUTTON_TEXT_WIDTH = 40;
// The native rule shows the button texts when the banner row is at least label cell + button cell (measured with the texts shown) + 100 wide.
const SHOW_THRESHOLD = LABEL_CELL_WIDTH + 2 * (ICON_WIDTH + BUTTON_TEXT_WIDTH) + 100;

const isTextShown = (span) => getComputedStyle(span).display !== 'none';

/**
 * Layout model of one banner, structured as DeepSeek's (test/fixtures/html-snippets/code-block-zh-cn.html: .md-code-block-banner > row > [label cell, button cell]): the row is `width.value` wide, the label cell is fixed, and the button cell shrinks when its button texts are hidden. Returns the width handle and the button text spans.
 */
function modelBannerLayout(block, initialWidth) {
    const row = block.querySelector('.md-code-block-banner').firstElementChild;
    const [labelCell, buttonCell] = row.children;
    const width = { value: initialWidth };
    const texts = [...buttonCell.querySelectorAll('.code-info-button-text')];
    expect(texts.map((t) => t.textContent), 'fixture: the button cell holds the two button texts').toEqual(['Copy', 'Download']);
    Object.defineProperty(row, 'clientWidth', { configurable: true, get: () => width.value });
    Object.defineProperty(labelCell, 'clientWidth', { configurable: true, get: () => LABEL_CELL_WIDTH });
    Object.defineProperty(buttonCell, 'clientWidth', {
        configurable: true,
        get: () => texts.reduce((sum, span) => sum + ICON_WIDTH + (isTextShown(span) ? BUTTON_TEXT_WIDTH : 0), 0),
    });
    return { width, texts };
}

describe('restored code block in a classic-script isolated world', () => {
    it('loads in manifest order with no require and no module, and registers each bundle on the shared global', () => {
        const { world } = bootWorld();
        expect(world.module, 'harness: no CommonJS module in a content script').toBeUndefined();
        expect(world.require, 'harness: no require in a content script').toBeUndefined();
        expect(typeof world.__DS_DownloadText?.downloadText).toBe('function');
        expect(typeof world.__DS_CensorReplyRestore_codeblock?.buildCodeBlockHtml).toBe('function');
        expect(typeof world.__DS_CensorReplyRestore_codeblock_actions?._startCodeBlockActions).toBe('function');
    });

    it('builds the banner of a fence without a language on the zh_CN UI exactly like DeepSeek: label "text", the same two buttons with the same classes, icons and labels', () => {
        const { world } = bootWorld();
        const codeblock = world.__DS_CensorReplyRestore_codeblock;
        document.body.classList.add('zh_CN');
        const labels = codeblock.buttonLabels(document.body.classList);
        const restored = parse(codeblock.buildCodeBlockHtml({ code: '測試', info: '', dark: true, labels })).firstElementChild;
        const native = nativeZhCnBlock();

        expect([...restored.classList].filter((t) => t.startsWith('md-code-block')).sort()).toEqual([...native.block.classList].filter((t) => t.startsWith('md-code-block')).sort());
        expect(bannerLabel(restored)).toBe(bannerLabel(native.block));
        const restoredButtons = [...restored.querySelectorAll('.md-code-block-banner [role="button"]')];
        expect(restoredButtons.map(buttonSignature)).toEqual(native.buttons.map(buttonSignature));
    });

    it('names a download with the extension of every language in the DeepSeek table, and of every extension in it written as the language', async () => {
        const { world } = bootWorld();
        const codeblock = world.__DS_CensorReplyRestore_codeblock;
        const names = async (pairs) => Promise.all(pairs.map(([info]) => codeblock.downloadFilename('abc', info, NOW)));

        const byLanguage = Object.entries(NATIVE_EXTENSION_TABLE);
        expect(await names(byLanguage)).toEqual(byLanguage.map(([info, ext]) => `deepseek_${info}_${UTC_DAY}_${ABC_SHA6}.${ext}`));

        const byExtension = [...new Set(Object.values(NATIVE_EXTENSION_TABLE))].map((ext) => [ext, ext]);
        expect(await names(byExtension)).toEqual(byExtension.map(([info, ext]) => `deepseek_${info}_${UTC_DAY}_${ABC_SHA6}.${ext}`));
    });

    it('falls back to txt, strips only a trailing digit run, and omits the hash segment when hashing fails, as the native builder does', async () => {
        const { world } = bootWorld();
        const codeblock = world.__DS_CensorReplyRestore_codeblock;
        expect(await codeblock.downloadFilename('abc', '', NOW)).toBe(`deepseek_${UTC_DAY}_${ABC_SHA6}.txt`);
        expect(await codeblock.downloadFilename('abc', 'css3', NOW)).toBe(`deepseek_css3_${UTC_DAY}_${ABC_SHA6}.css`);
        // A digit run inside the word is kept: "c1ss" is not "css".
        expect(await codeblock.downloadFilename('abc', 'c1ss', NOW)).toBe(`deepseek_c1ss_${UTC_DAY}_${ABC_SHA6}.txt`);

        const failing = bootWorld({ crypto: { subtle: { digest: () => Promise.reject(new Error('SHA-1 unavailable')) } } });
        expect(await failing.world.__DS_CensorReplyRestore_codeblock.downloadFilename('abc', 'python', NOW)).toBe(`deepseek_python_${UTC_DAY}.py`);
    });

    it('copies and downloads a restored block through its banner buttons', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(NOW);
        const { world, record } = bootWorld();
        const downloads = watchDownloads(record);
        const code = 'print("你好")\nx = 1';
        const host = document.createElement('div');
        host.innerHTML = world.__DS_CensorReplyRestore_codeblock.buildCodeBlockHtml({ code, info: 'python title=a.py', dark: false, labels: { copy: 'Copy', download: 'Download' } });
        document.body.appendChild(host);
        startActions(world);
        const [copy, download] = host.querySelectorAll('.md-code-block-banner [role="button"]');

        click(copy);
        await vi.waitFor(() => expect(record.clipboardWrites).toEqual([code]), { timeout: 2000, interval: 5 });

        click(download);
        await vi.waitFor(() => expect(downloads).toHaveLength(1), { timeout: 2000, interval: 5 });
        expect(downloads).toEqual([{ name: `deepseek_python_${UTC_DAY}_${sha6(code)}.py`, content: code, type: 'application/octet-stream' }]);
    });

    it('Enter on the focused copy button copies the code; another key copies nothing', async () => {
        const { world, record } = bootWorld();
        const code = 'const a = 1;';
        const { copy } = mountRestoredBlock(world, code, 'javascript');
        startActions(world);

        pressKey(copy, 'a');
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(record.clipboardWrites, 'a key other than Enter copies nothing').toEqual([]);

        pressKey(copy, 'Enter');
        await vi.waitFor(() => expect(record.clipboardWrites).toEqual([code]), { timeout: 2000, interval: 5 });
    });

    it('a copy swaps the copy icon for DeepSeek\'s check icon', async () => {
        const { world, record } = bootWorld();
        const { copy } = mountRestoredBlock(world, 'x = 1', 'python');
        startActions(world);
        expect(iconPath(copy), 'the copy icon before any copy').not.toBe(NATIVE_CHECK_ICON_PATH);

        click(copy);
        await vi.waitFor(() => expect(record.clipboardWrites).toEqual(['x = 1']), { timeout: 2000, interval: 5 });
        await vi.waitFor(() => expect(iconPath(copy)).toBe(NATIVE_CHECK_ICON_PATH), { timeout: 2000, interval: 5 });
    });

    it('hides the button texts of a banner narrower than label + buttons + 100, and shows them again when it widens', () => {
        const resize = recordingResizeObserver();
        const { world } = bootWorld({ ResizeObserver: resize.ResizeObserver });
        const { block } = mountRestoredBlock(world, 'x = 1', 'python');
        const { width, texts } = modelBannerLayout(block, SHOW_THRESHOLD - 1);
        startActions(world);

        resize.fireResize();
        expect(texts.map(isTextShown), 'hidden one pixel below the threshold').toEqual([false, false]);

        width.value = SHOW_THRESHOLD;
        resize.fireResize();
        expect(texts.map(isTextShown), 'shown at the threshold').toEqual([true, true]);
    });

    it('stops observing the banner row of a restored block that left the document, exactly once, and leaves that block as it was', () => {
        const resize = trackingResizeObserver();
        const { world } = bootWorld({ ResizeObserver: resize.ResizeObserver });
        const { block } = mountRestoredBlock(world, 'x = 1', 'python');
        const row = block.querySelector('.md-code-block-banner').firstElementChild;
        // Narrow enough that laying the row out would hide its button texts and change the block.
        modelBannerLayout(block, SHOW_THRESHOLD - 1);
        startActions(world);
        expect(resize.count('observe', row), 'harness: the started actions observe the banner row of the block on the page').toBe(1);
        const before = block.outerHTML;

        block.parentElement.remove();
        resize.notify([row]);

        expect(resize.count('unobserve', row), 'the row that left the document is no longer observed').toBe(1);
        expect(block.outerHTML, 'the row that left the document is not laid out').toBe(before);
    });

    it('keeps observing and lays out a banner row still in the document when the same notification reports a row that left it', () => {
        const resize = trackingResizeObserver();
        const { world } = bootWorld({ ResizeObserver: resize.ResizeObserver });
        const gone = mountRestoredBlock(world, 'x = 1', 'python').block;
        const { block } = mountRestoredBlock(world, 'y = 2', 'python');
        const goneRow = gone.querySelector('.md-code-block-banner').firstElementChild;
        const row = block.querySelector('.md-code-block-banner').firstElementChild;
        const { texts } = modelBannerLayout(block, SHOW_THRESHOLD - 1);
        startActions(world);

        gone.parentElement.remove();
        resize.notify([goneRow, row]);

        expect(resize.count('unobserve', row), 'the row still in the document stays observed').toBe(0);
        expect(texts.map(isTextShown), 'the row still in the document is laid out: hidden one pixel below the threshold').toEqual([false, false]);
    });
});
