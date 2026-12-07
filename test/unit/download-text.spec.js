// @vitest-environment jsdom
/**
 * content/download-text.js — the shared helper that saves a piece of text as a file (Markdown export and the restored code-block download).
 *
 * Requirement: `downloadText(content, filename, mime)` makes the browser download a file named `filename` whose bytes are `content` and whose type is `mime`, through a Blob, an object URL and a clicked `<a download>`; once the click has started the download, the link leaves the page and the object URL is revoked, so nothing leaks. A missing content string or file name downloads nothing.
 *
 * Faked trust boundaries only: Blob, `URL.createObjectURL` / `revokeObjectURL` and the download link's navigation (jsdom does not navigate to blob: URLs); timers are faked so the cleanup can be observed before and after it runs.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const { downloadText } = require('../../content/download-text.js');

const blobs = [];
const downloads = [];
const revoked = [];
let urlSeq = 0;
let savedCreateObjectURL;
let savedRevokeObjectURL;

class CapturingBlob {
    constructor(parts, options) {
        this.content = parts.join('');
        this.type = options && options.type;
        blobs.push(this);
    }
}

/** Records each clicked download link with the Blob behind its URL and whether that URL was still live at click time. */
function onDownloadClick(event) {
    const anchor = event.target && event.target.closest && event.target.closest('a[download]');
    if (!anchor) return;
    const href = anchor.getAttribute('href');
    const blob = blobs.find((b) => b.url === href);
    downloads.push({ name: anchor.download, content: blob ? blob.content : null, type: blob ? blob.type : null, isUrlLive: !revoked.includes(href) });
    event.preventDefault();
}

beforeEach(() => {
    blobs.length = 0;
    downloads.length = 0;
    revoked.length = 0;
    document.body.innerHTML = '';
    vi.stubGlobal('Blob', CapturingBlob);
    savedCreateObjectURL = URL.createObjectURL;
    savedRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = (blob) => {
        urlSeq += 1;
        blob.url = 'blob:download-' + urlSeq;
        return blob.url;
    };
    URL.revokeObjectURL = (url) => { revoked.push(url); };
    document.addEventListener('click', onDownloadClick, true);
    vi.useFakeTimers();
});

afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
    document.removeEventListener('click', onDownloadClick, true);
    URL.createObjectURL = savedCreateObjectURL;
    URL.revokeObjectURL = savedRevokeObjectURL;
    vi.unstubAllGlobals();
});

describe('downloadText', () => {
    it('downloads one file with the given name, the content exactly and the given MIME type', () => {
        const content = '# 標題\n\n```js\nconst a = "<b>";\n```\n';
        downloadText(content, 'deepseek-chat-20260304-120000.md', 'text/markdown;charset=utf-8');

        expect(downloads).toEqual([{ name: 'deepseek-chat-20260304-120000.md', content, type: 'text/markdown;charset=utf-8', isUrlLive: true }]);
    });

    it('keeps the octet-stream type of a code download', () => {
        downloadText('print(1)', 'deepseek_python_20260304_abcdef.py', 'application/octet-stream');

        expect(downloads.map((d) => d.type)).toEqual(['application/octet-stream']);
    });

    it('keeps the object URL live through the click, then removes the link and revokes that URL', () => {
        downloadText('x', 'a.txt', 'text/plain');
        const linkUrl = blobs[0].url;
        expect(revoked, 'the URL is not revoked while the download starts').toEqual([]);

        vi.runAllTimers();

        expect(revoked, 'the object URL of the download is revoked').toEqual([linkUrl]);
        expect(document.querySelectorAll('a[download]'), 'the download link leaves the page').toHaveLength(0);
    });

    it('gives each download its own object URL and revokes each one', () => {
        downloadText('first', 'one.md', 'text/markdown;charset=utf-8');
        downloadText('second', 'two.py', 'application/octet-stream');
        vi.runAllTimers();

        expect(downloads.map((d) => [d.name, d.content])).toEqual([['one.md', 'first'], ['two.py', 'second']]);
        expect(revoked.slice().sort()).toEqual(blobs.map((b) => b.url).sort());
        expect(new Set(revoked).size).toBe(2);
    });

    it('downloads an empty string as an empty file', () => {
        downloadText('', 'empty.txt', 'text/plain');

        expect(downloads).toEqual([{ name: 'empty.txt', content: '', type: 'text/plain', isUrlLive: true }]);
    });

    it.each([
        ['content is not a string', [undefined, 'a.txt', 'text/plain']],
        ['the file name is empty', ['x', '', 'text/plain']],
    ])('throws and downloads nothing when %s', (_name, args) => {
        expect(() => downloadText(...args)).toThrow(TypeError);
        vi.runAllTimers();

        expect(downloads).toEqual([]);
        expect(blobs, 'no Blob is made').toEqual([]);
        expect(document.querySelectorAll('a'), 'no link is left on the page').toHaveLength(0);
    });
});
