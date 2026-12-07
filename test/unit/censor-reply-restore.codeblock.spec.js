// @vitest-environment jsdom
/**
 * content/censor-reply-restore.codeblock.js — native-parity code-block banner for restored replies (pure logic layer, written before the module exists).
 *
 * Expected values come from DeepSeek's own code block, never from the module under test:
 *   - Markup: test/fixtures/html-snippets/code-block.html (native English banner) and the native render in main.96803cb282.js (HAR tools/recordings/deepseek-2026-11-23.har entry 16, offset ~342,100): root div.md-code-block + md-code-block-dark | md-code-block-light, then div.md-code-block-banner-wrap > div.md-code-block-banner (+ md-code-block-banner-lite), then the pre; buttons are div[role="button"][tabindex="0"].ds-button holding span.code-info-button-text.
 *   - Labels: to-do/samples/markdown.html (zh_CN UI) shows 复制 / 下载; the fixture (English UI) shows Copy / Download.
 *   - Download filename and extension table: module 30928 of the same bundle, offset 21,190 (table `l`) and the filename builder `u` right after it; deliberate deviations ruled by the lead: the info segment is the first word of the info string, and the table lookup uses own properties only.
 *   - showButtonText: the banner ResizeObserver at offset ~478,900: `r.current.clientWidth>=s.current.clientWidth+a.current.clientWidth+100`.
 *
 * The target is loaded through createRequire after an explicit existence check, so a missing module fails with a message naming the file instead of a generic resolution error (testing-pitfalls: Red For the Right Reason).
 */
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { createHash, webcrypto } from 'crypto';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

const requireFromHere = createRequire(import.meta.url);
const TARGET_FILE = path.resolve(__dirname, '../../content/censor-reply-restore.codeblock.js');
const NATIVE_FIXTURE_FILE = path.resolve(__dirname, '../fixtures/html-snippets/code-block.html');
const Selectors = requireFromHere('../../content/ds-selectors.js');

function loadCodeblock() {
    if (!fs.existsSync(TARGET_FILE)) {
        throw new Error('content/censor-reply-restore.codeblock.js does not exist (module not implemented yet)');
    }
    return requireFromHere(TARGET_FILE);
}

let cb;
let savedTz;

beforeAll(() => {
    // The module may hash with crypto.subtle; give the jsdom environment Node's webcrypto when it lacks one.
    if (!globalThis.crypto || !globalThis.crypto.subtle) vi.stubGlobal('crypto', webcrypto);
    // Pin a time zone east of UTC so a local-date implementation produces a different date than the UTC rule.
    savedTz = process.env.TZ;
    process.env.TZ = 'Asia/Taipei';
    cb = loadCodeblock();
});

afterAll(() => {
    if (savedTz === undefined) delete process.env.TZ; else process.env.TZ = savedTz;
    vi.unstubAllGlobals();
});

/** Parses an HTML string the way innerHTML would and returns the fragment. */
function parse(html) {
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    return tpl.content;
}

/** Builds a block and returns its single root element; fails when the output holds anything else at top level. */
function buildRoot(opts) {
    const html = cb.buildCodeBlockHtml(opts);
    expect(typeof html).toBe('string');
    const frag = parse(html);
    expect(frag.children.length, 'output must hold exactly one top-level element').toBe(1);
    return frag.children[0];
}

/** Tag names and attribute names of every element in document order: the structure, without text or attribute values. */
function shape(root) {
    return [root, ...root.querySelectorAll('*')].map((el) => el.tagName + '[' + [...el.attributes].map((a) => a.name).sort().join(',') + ']');
}

function leafTexts(el) {
    return [...el.querySelectorAll('*')].filter((n) => n.children.length === 0).map((n) => n.textContent);
}

const EN = { copy: 'Copy', download: 'Download' };
const ZH = { copy: '复制', download: '下载' };

describe('labelFromInfo', () => {
    it('returns the first whitespace-separated word of the info string', () => {
        expect(cb.labelFromInfo('python title=a.py')).toBe('python');
        expect(cb.labelFromInfo('python')).toBe('python');
        expect(cb.labelFromInfo('c++\tlinenos')).toBe('c++');
        expect(cb.labelFromInfo('  js  extra')).toBe('js');
    });

    it('keeps the word as written (no case change)', () => {
        expect(cb.labelFromInfo('Python')).toBe('Python');
    });

    it('falls back to "text" for an empty, whitespace-only or missing info string', () => {
        expect(cb.labelFromInfo('')).toBe('text');
        expect(cb.labelFromInfo('   \t ')).toBe('text');
        expect(cb.labelFromInfo(undefined)).toBe('text');
    });
});

describe('buttonLabels (DeepSeek UI locale from body classes)', () => {
    function classList(...tokens) {
        const el = document.createElement('body');
        for (const t of tokens) el.classList.add(t);
        return el.classList;
    }

    it('gives the Chinese labels when the body class list holds zh_CN', () => {
        expect(cb.buttonLabels(classList('zh_CN'))).toEqual(ZH);
        expect(cb.buttonLabels(classList('dark', 'zh_CN', 'other'))).toEqual(ZH);
    });

    it('gives the English labels otherwise', () => {
        expect(cb.buttonLabels(classList())).toEqual(EN);
        expect(cb.buttonLabels(classList('en_US'))).toEqual(EN);
        expect(cb.buttonLabels(classList('zh_HK'))).toEqual(EN);
        expect(cb.buttonLabels(classList('not-zh_CN'))).toEqual(EN);
    });
});

describe('buildCodeBlockHtml: native code-block structure', () => {
    const CODE = 'def hello():\n    print("Hello")\n';

    it('marks the root as a restored md-code-block with the light or dark variant', () => {
        const light = buildRoot({ code: CODE, info: 'python', dark: false, labels: EN });
        expect(light.tagName).toBe('DIV');
        expect(light.classList.contains('md-code-block')).toBe(true);
        expect(light.classList.contains('md-code-block-light')).toBe(true);
        expect(light.classList.contains('md-code-block-dark')).toBe(false);
        expect(light.hasAttribute('data-dss-restored-code')).toBe(true);

        const dark = buildRoot({ code: CODE, info: 'python', dark: true, labels: EN });
        expect(dark.classList.contains('md-code-block-dark')).toBe(true);
        expect(dark.classList.contains('md-code-block-light')).toBe(false);
        expect(dark.hasAttribute('data-dss-restored-code')).toBe(true);
    });

    it('puts the banner as wrap > banner-lite directly under the root, showing the info label', () => {
        const root = buildRoot({ code: CODE, info: 'python title=a.py', dark: false, labels: EN });
        const banner = root.querySelector(':scope > .md-code-block-banner-wrap > .md-code-block-banner.md-code-block-banner-lite');
        expect(banner).not.toBeNull();
        // The label is the first word of the info string, in an element of its own.
        expect(leafTexts(banner)).toContain('python');
        expect(banner.textContent).not.toContain('title=a.py');
    });

    it('shows "text" as the label for an empty info string', () => {
        const root = buildRoot({ code: CODE, info: '', dark: false, labels: EN });
        const banner = root.querySelector('.md-code-block-banner');
        expect(leafTexts(banner)).toContain('text');
    });

    it('holds exactly two native-style buttons, copy then download, with the given labels and action markers', () => {
        const labels = { copy: 'COPY-LABEL', download: 'DOWNLOAD-LABEL' };
        const root = buildRoot({ code: CODE, info: 'python', dark: false, labels });
        const banner = root.querySelector('.md-code-block-banner');
        const buttons = [...banner.querySelectorAll('div[role="button"]')];
        expect(buttons).toHaveLength(2);
        expect(root.querySelectorAll('[role="button"]')).toHaveLength(2);
        for (const b of buttons) {
            expect(b.getAttribute('tabindex')).toBe('0');
            expect(b.classList.contains('ds-button')).toBe(true);
            const texts = b.querySelectorAll('.code-info-button-text');
            expect(texts).toHaveLength(1);
            // Native fixture: the label is a span (DeepSeek hides it by `instanceof HTMLSpanElement` on narrow banners).
            expect(texts[0].tagName).toBe('SPAN');
        }
        expect(buttons.map((b) => b.querySelector('.code-info-button-text').textContent)).toEqual(['COPY-LABEL', 'DOWNLOAD-LABEL']);
        expect(buttons.map((b) => b.getAttribute('data-dss-code-action'))).toEqual(['copy', 'download']);
        expect(root.querySelectorAll('[data-dss-code-action]')).toHaveLength(2);
    });

    it('renders the Chinese labels in the same positions', () => {
        const root = buildRoot({ code: CODE, info: 'python', dark: true, labels: ZH });
        const texts = [...root.querySelectorAll('.code-info-button-text')].map((n) => n.textContent);
        expect(texts).toEqual(['复制', '下载']);
    });

    it('is matched by the code-copy selector auto-copy uses (content/auto-copy.js:23), on its copy button, so auto-copy must skip restored blocks', () => {
        const codeCopySelector = Selectors.CODE_BLOCK_BANNER_SELECTOR + ' ' + Selectors.ROLE_BUTTON_DIV_SELECTOR + ':first-of-type';
        // The selector is real: it finds the native copy button in the captured fixture.
        const native = parse(fs.readFileSync(NATIVE_FIXTURE_FILE, 'utf8'));
        const nativeHit = native.querySelector(codeCopySelector);
        expect(nativeHit).not.toBeNull();
        expect(nativeHit.querySelector('.code-info-button-text').textContent).toBe('Copy');

        const root = buildRoot({ code: CODE, info: 'python', dark: false, labels: EN });
        const hit = root.querySelector(codeCopySelector);
        expect(hit).not.toBeNull();
        expect(hit.getAttribute('data-dss-code-action')).toBe('copy');
        expect(hit.closest('[data-dss-restored-code]')).toBe(root);
    });

    it.each([
        ['multi-line code', 'def a():\n    return 1\n\nprint(a())'],
        ['CJK code', '# 中文註解\nprint("你好，世界")'],
        ['a trailing newline', 'x = 1\n'],
        ['a leading newline (the HTML parser drops the first newline right after <pre>)', '\nfirst line after blank'],
        ['HTML-like text and both quote kinds', 'if (a < b && c > d) { s = "q" + \'r\'; } // &amp; stays literal'],
    ])('keeps the code text exactly in one pre: %s', (_name, code) => {
        const root = buildRoot({ code, info: 'python', dark: false, labels: EN });
        const pres = root.querySelectorAll('pre');
        expect(pres).toHaveLength(1);
        expect(pres[0].textContent).toBe(code);
        expect(pres[0].closest('.md-code-block-banner')).toBeNull();
    });

    it('emits no hashed DeepSeek classes', () => {
        const nativeHashed = new Set();
        const native = parse(fs.readFileSync(NATIVE_FIXTURE_FILE, 'utf8'));
        for (const el of native.querySelectorAll('[class]')) {
            for (const t of el.classList) if (/^_?[0-9a-f]{6,8}$/.test(t)) nativeHashed.add(t);
        }
        expect(nativeHashed.size).toBeGreaterThan(0);

        for (const dark of [false, true]) {
            const root = buildRoot({ code: 'x', info: 'python', dark, labels: EN });
            const tokens = [root, ...root.querySelectorAll('*')].flatMap((el) => [...el.classList]);
            expect(tokens.filter((t) => nativeHashed.has(t))).toEqual([]);
            expect(tokens.filter((t) => /^_?[0-9a-f]{6,8}$/.test(t))).toEqual([]);
        }
    });
});

describe('buildCodeBlockHtml: hostile input', () => {
    const baseline = () => buildRoot({ code: 'print(1)', info: 'python', dark: false, labels: EN });

    function expectNoInjection(root) {
        expect(root.querySelectorAll('img, script, iframe, svg[onload], style')).toHaveLength(0);
        for (const el of [root, ...root.querySelectorAll('*')]) {
            for (const a of el.attributes) expect(a.name.startsWith('on'), `attribute ${a.name} on <${el.tagName}>`).toBe(false);
        }
        expect(shape(root)).toEqual(shape(baseline()));
    }

    it('shows a markup info string as text without creating elements', () => {
        const root = buildRoot({ code: 'print(1)', info: '<img src=x onerror=alert(1)>', dark: false, labels: EN });
        expectNoInjection(root);
        // The label is the first word of the hostile info string, rendered as text.
        expect(leafTexts(root.querySelector('.md-code-block-banner'))).toContain('<img');
    });

    it.each([
        ['double quote', 'x"onmouseover="alert(1)"'],
        ['single quote', "x'onfocus='alert(1)'"],
        ['closing tag', 'x></div><img/src=x/onerror=alert(1)>'],
    ])('lets no info string break out of an attribute or element: %s', (_name, info) => {
        const root = buildRoot({ code: 'print(1)', info, dark: false, labels: EN });
        expectNoInjection(root);
        expect(leafTexts(root.querySelector('.md-code-block-banner'))).toContain(info);
    });

    it('keeps code that closes the pre and opens a script as literal text', () => {
        const code = '</pre><script>alert(1)</script><img src=x onerror=alert(2)>"\'</div>';
        const root = buildRoot({ code, info: 'html', dark: false, labels: EN });
        expectNoInjection(root);
        expect(root.querySelector('pre').textContent).toBe(code);
    });

    it('treats hostile labels as text', () => {
        const labels = { copy: '<img src=x onerror=alert(1)>', download: '"><script>alert(1)</script>' };
        const root = buildRoot({ code: 'print(1)', info: 'python', dark: false, labels });
        expectNoInjection(root);
        expect([...root.querySelectorAll('.code-info-button-text')].map((n) => n.textContent)).toEqual([labels.copy, labels.download]);
    });
});

describe('buildCodeBlockHtml: data-dss-code-info on the block root (lead decision)', () => {
    // The download button builds its filename from the original info word; the visible label shows "text" for both an empty info string and a literal "text", so the root must carry the raw first word, or "" when there is none.
    function codeInfoOf(info) {
        const root = buildRoot({ code: 'print(1)', info, dark: false, labels: EN });
        expect(root.hasAttribute('data-dss-restored-code'), 'root must be the restored block').toBe(true);
        expect(root.hasAttribute('data-dss-code-info'), 'root must carry data-dss-code-info').toBe(true);
        // Only the root carries it.
        expect(root.querySelectorAll('[data-dss-code-info]')).toHaveLength(0);
        return { root, value: root.getAttribute('data-dss-code-info') };
    }

    it.each([
        ['a multi-word info string gives its first word', 'python title=a.py', 'python'],
        ['the word keeps its case', 'Python', 'Python'],
        ['a literal "text" stays "text"', 'text', 'text'],
        ['an empty info string gives an empty value', '', ''],
        ['a whitespace-only info string gives an empty value', '   \t ', ''],
        ['a missing info string gives an empty value', undefined, ''],
    ])('%s', (_name, info, expected) => {
        expect(codeInfoOf(info).value).toBe(expected);
    });

    it('carries the first word of a hostile info string verbatim, with no extra element or attribute', () => {
        const info = '"><img src=x onerror=1>';
        const { root, value } = codeInfoOf(info);
        expect(value).toBe('"><img');
        expect(root.querySelectorAll('img, script, iframe, svg[onload], style')).toHaveLength(0);
        for (const el of [root, ...root.querySelectorAll('*')]) {
            for (const a of el.attributes) expect(a.name.startsWith('on'), `attribute ${a.name} on <${el.tagName}>`).toBe(false);
        }
        // Same element and attribute-name structure as a benign block, so the value broke out of nothing.
        const benign = buildRoot({ code: 'print(1)', info: 'python', dark: false, labels: EN });
        expect(shape(root)).toEqual(shape(benign));
    });
});

describe('downloadFilename (native builder, module 30928)', () => {
    // 2026-12-06T23:30Z is 2026-12-07 07:30 in Asia/Taipei: a local-date implementation writes 20261207.
    const NOW = new Date(Date.UTC(2026, 11, 6, 23, 30, 0));
    const UTC_DAY = '20261206';

    function sha6(code) {
        const bytes = new TextEncoder().encode(code.slice(0, 2000));
        return createHash('sha1').update(bytes).digest('hex').slice(0, 6);
    }

    it('precondition: the pinned time zone makes the local date differ from the UTC date', () => {
        expect(NOW.getDate()).toBe(7);
        expect(NOW.getUTCDate()).toBe(6);
    });

    it('returns a promise of deepseek_<word>_<UTC yyyymmdd>_<sha1-6>.<ext>', async () => {
        const result = cb.downloadFilename('abc', 'python', NOW);
        expect(typeof result?.then).toBe('function');
        // SHA-1("abc") = a9993e36...
        expect(await result).toBe('deepseek_python_20261206_a9993e.py');
    });

    it('omits the info segment and uses txt for an empty, whitespace-only or missing info string', async () => {
        expect(await cb.downloadFilename('abc', '', NOW)).toBe('deepseek_20261206_a9993e.txt');
        expect(await cb.downloadFilename('abc', '   ', NOW)).toBe('deepseek_20261206_a9993e.txt');
        expect(await cb.downloadFilename('abc', undefined, NOW)).toBe('deepseek_20261206_a9993e.txt');
    });

    it('uses only the first word of a multi-word info string (lead ruling)', async () => {
        expect(await cb.downloadFilename('abc', 'python title=a.py', NOW)).toBe('deepseek_python_20261206_a9993e.py');
    });

    it('dates by UTC on the other side of midnight too', async () => {
        const justAfter = new Date(Date.UTC(2026, 11, 7, 0, 30, 0));
        expect(await cb.downloadFilename('abc', 'python', justAfter)).toBe('deepseek_python_20261207_a9993e.py');
    });

    it('hashes the UTF-8 bytes of the code', async () => {
        const code = '中文 print("你好")';
        expect(await cb.downloadFilename(code, 'python', NOW)).toBe(`deepseek_python_${UTC_DAY}_${sha6(code)}.py`);
        expect(sha6(code)).not.toBe(createHash('sha1').update(Buffer.from(code, 'latin1')).digest('hex').slice(0, 6));
    });

    it('hashes only the first 2000 UTF-16 code units', async () => {
        const head = 'x'.repeat(2000);
        const a = await cb.downloadFilename(head + 'AAAA', 'js', NOW);
        const b = await cb.downloadFilename(head + 'BBBB', 'js', NOW);
        expect(a).toBe(b);
        expect(a).toBe(`deepseek_js_${UTC_DAY}_${sha6(head)}.js`);
        // A difference at unit 2000 (index 1999) still counts.
        const c = await cb.downloadFilename('x'.repeat(1999) + 'Y' + 'AAAA', 'js', NOW);
        expect(c).not.toBe(a);
        // The cut falls inside a surrogate pair: code units, not code points.
        const astral = 'x'.repeat(1999) + '\u{1F600}tail';
        expect(sha6(astral)).not.toBe(createHash('sha1').update('x'.repeat(1999) + '\u{1F600}').digest('hex').slice(0, 6));
        expect(await cb.downloadFilename(astral, 'js', NOW)).toBe(`deepseek_js_${UTC_DAY}_${sha6(astral)}.js`);
    });

    // Pairs from the native table `l` (HAR entry 16, offset 21,190): python:"py", golang:"go", bash:"sh", javascript:"js", objectivec:"m", powershell:"ps1"; values include "js", "m", "ps1".
    it.each([
        ['python', 'py'],
        ['python3', 'py'],
        ['PYTHON', 'py'],
        ['javascript', 'js'],
        ['bash', 'sh'],
        ['golang', 'go'],
        ['objectivec', 'm'],
        ['js', 'js'],
        ['m', 'm'],
        ['ps1', 'ps1'],
        ['cpp17', 'cpp'],
        ['c++', 'c'],
        ['foo+python', 'py'],
        ['foo+bar', 'txt'],
        ['brainfuck', 'txt'],
        ['constructor', 'txt'],
        ['__proto__', 'txt'],
        ['toString', 'txt'],
        ['hasOwnProperty', 'txt'],
    ])('maps info %s to extension %s', async (info, ext) => {
        expect(await cb.downloadFilename('abc', info, NOW)).toBe(`deepseek_${info}_${UTC_DAY}_a9993e.${ext}`);
    });
});

describe('acceptCopyClick (1000 ms guard)', () => {
    it('accepts the first click', () => {
        expect(cb.acceptCopyClick(null, 5000)).toBe(true);
        // A small clock value (performance.now() early in page life) must not turn the first click into a rejected one.
        expect(cb.acceptCopyClick(null, 0)).toBe(true);
        expect(cb.acceptCopyClick(null, 999)).toBe(true);
    });

    it('rejects a click less than 1000 ms after the last accepted one', () => {
        expect(cb.acceptCopyClick(1000, 1000)).toBe(false);
        expect(cb.acceptCopyClick(1000, 1500)).toBe(false);
        expect(cb.acceptCopyClick(1000, 1999)).toBe(false);
    });

    it('accepts a click 1000 ms or more after the last accepted one', () => {
        expect(cb.acceptCopyClick(1000, 2000)).toBe(true);
        expect(cb.acceptCopyClick(1000, 2001)).toBe(true);
    });

    it('treats a last-accepted time of 0 as a real time, not as missing', () => {
        expect(cb.acceptCopyClick(0, 999)).toBe(false);
        expect(cb.acceptCopyClick(0, 1000)).toBe(true);
    });
});

describe('showButtonText (native banner width rule)', () => {
    it('shows the button text when the container is at least left + right + 100 wide', () => {
        expect(cb.showButtonText(300, 100, 100)).toBe(true);
        expect(cb.showButtonText(301, 100, 100)).toBe(true);
    });

    it('hides it when the container is narrower', () => {
        expect(cb.showButtonText(299, 100, 100)).toBe(false);
        expect(cb.showButtonText(0, 0, 0)).toBe(false);
        expect(cb.showButtonText(100, 0, 0)).toBe(true);
    });

    it('weighs left and right widths alike', () => {
        expect(cb.showButtonText(250, 150, 0)).toBe(true);
        expect(cb.showButtonText(250, 0, 151)).toBe(false);
    });
});

describe('Node require of the code-block bundle', () => {
    // A fresh require evaluates the module-level constants (labels, action markers, the ds-selectors lookup) inside the test, so each one is observed through the bundle's output, not through the copy a spec loaded once at import.
    it('a fresh require returns the bundle the file registers on globalThis, with English labels and the literal copy and download action markers', () => {
        const file = requireFromHere.resolve(TARGET_FILE);
        const cached = requireFromHere.cache[file];
        const registered = globalThis.__DS_CensorReplyRestore_codeblock;
        delete requireFromHere.cache[file];
        try {
            const exported = requireFromHere(file);
            expect(exported, 'require returns the registered bundle').toBe(globalThis.__DS_CensorReplyRestore_codeblock);
            const labels = exported.buttonLabels(undefined);
            expect(labels).toEqual({ copy: 'Copy', download: 'Download' });
            const template = document.createElement('template');
            template.innerHTML = exported.buildCodeBlockHtml({ code: 'x', info: 'js', dark: false, labels });
            const block = template.content.firstElementChild;
            expect(block.hasAttribute('data-dss-restored-code'), 'restored marker').toBe(true);
            const buttons = [...block.querySelectorAll('[role="button"]')];
            expect(buttons.map((b) => b.getAttribute('data-dss-code-action'))).toEqual(['copy', 'download']);
        } finally {
            if (cached) requireFromHere.cache[file] = cached;
            else delete requireFromHere.cache[file];
            globalThis.__DS_CensorReplyRestore_codeblock = registered;
        }
    });
});
