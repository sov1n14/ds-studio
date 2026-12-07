// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import '../../utils/storage-manager.js';
import CensorReplyRestore from '../../content/censor-reply-restore.js';
import { resetCensorReplyRestore } from '../helpers/censor-reply-restore-fixtures.js';
import DSSelectors from '../../content/ds-selectors.js';
import { loadThinkMessage, thinkParts } from '../helpers/think-block-fixtures.js';
import { readCodeBlocks } from '../helpers/restored-code-block.js';

/**
 * Markdown rendering, think-block construction, and _injectRestoredContent
 * placing restored content into a censored message element.
 *
 * Split out of the original censor-reply-restore.spec.js monolith.
 */
describe('CensorReplyRestore — rendering and content injection', () => {
    beforeEach(resetCensorReplyRestore);

    describe('_renderMarkdown()', () => {
        // Each row is a true parameter variation of the same assertion shape:
        // render the markdown input, then confirm every expected substring is present.
        it.each([
            ['renders a simple paragraph', 'Hello world', ['<p class="ds-markdown-paragraph">', '<span>Hello world</span>']],
            ['renders headings', '# Title\n## Sub', ['<h1><span>Title</span></h1>', '<h2><span>Sub</span></h2>']],
            ['renders bold and italic', '**bold** and *italic*', ['<strong><span>bold</span></strong>', '<em><span>italic</span></em>']],
            ['renders inline code', 'Use `code` here', ['<code>code</code>']],
            ['renders links', '[text](https://example.com)', ['<a href="https://example.com" target="_blank" rel="noreferrer">', '<span>text</span>']],
            ['renders horizontal rule', '---', ['<hr>']],
            ['renders blockquote', '> quote text', ['<blockquote>', 'quote text']],
            ['renders unordered list', '- item1\n- item2', ['<ul>', '<li><p><span>item1</span></p></li>', '<li><p><span>item2</span></p></li>']],
            ['renders ordered list', '1. first\n2. second', ['<ol start="1">', '<span>first</span>']],
            ['renders tables', '| H1 | H2 |\n|---|---|\n| A | B |', ['<table>', '<th><span>H1</span></th>', '<td><span>A</span></td>']]
        ])('%s', (_name, markdown, expectedSubstrings) => {
            const html = CensorReplyRestore._renderMarkdown(markdown);
            for (const substr of expectedSubstrings) {
                expect(html).toContain(substr);
            }
        });

        it('returns empty string for null/empty input', () => {
            expect(CensorReplyRestore._renderMarkdown('')).toBe('');
            expect(CensorReplyRestore._renderMarkdown(null)).toBe('');
        });
    });

    // Host contract: DeepSeek's theme switch puts `dark` or `light` on body (main bundle in HAR tools/recordings/deepseek-2026-11-23.har: `document.body.classList.add("dark")`) and its UI locale class on body; the lead ruled that zh_CN gives 复制 / 下载 and any other locale gives Copy / Download.
    describe('_renderMarkdown() code block banner follows the page theme and UI locale', () => {
        const JS_FENCE = '```js\nconst x = 1;\n```';

        afterEach(() => {
            document.body.className = '';
        });

        function renderedBlock() {
            const blocks = readCodeBlocks(CensorReplyRestore._renderMarkdown(JS_FENCE));
            expect(blocks, 'one code block').toHaveLength(1);
            return blocks[0];
        }

        it('renders a light block with English buttons on a page whose body has no theme or locale class', () => {
            expect(renderedBlock()).toEqual({ label: 'js', info: 'js', code: 'const x = 1;', theme: 'light', isRestored: true, buttonTexts: ['Copy', 'Download'] });
        });

        it('renders a dark block while the body carries the dark class', () => {
            document.body.classList.add('dark');
            expect(renderedBlock()).toEqual({ label: 'js', info: 'js', code: 'const x = 1;', theme: 'dark', isRestored: true, buttonTexts: ['Copy', 'Download'] });
        });

        it('stays light while the body carries the light class', () => {
            document.body.classList.add('light');
            expect(renderedBlock().theme).toBe('light');
        });

        it('labels the buttons 复制 and 下载 while the body carries the zh_CN locale class', () => {
            document.body.classList.add('dark', 'zh_CN');
            expect(renderedBlock()).toEqual({ label: 'js', info: 'js', code: 'const x = 1;', theme: 'dark', isRestored: true, buttonTexts: ['复制', '下载'] });
        });

        it('labels the buttons in English for another locale class', () => {
            document.body.classList.add('en_US');
            expect(renderedBlock().buttonTexts).toEqual(['Copy', 'Download']);
        });

        it('reads the theme at render time, so a block rendered after a theme switch follows the new theme', () => {
            expect(renderedBlock().theme).toBe('light');
            document.body.classList.add('dark');
            expect(renderedBlock().theme).toBe('dark');
        });
    });

    describe('_buildThinkBlock() — no longer forces collapse', () => {
        it('think block is expanded by default', () => {
            const container = CensorReplyRestore._buildThinkBlock({ content: 'test thinking' }, 1.5);

            expect(container.hasAttribute('data-ht-collapsed')).toBe(false);

            const thinkContent = container.querySelector('.ds-think-content');
            expect(thinkContent.style.display).not.toBe('none');
        });

        it('container click handler hides content when data-ht-collapsed is set', () => {
            const container = CensorReplyRestore._buildThinkBlock({ content: 'test' }, 1.5);
            document.body.appendChild(container);

            container.setAttribute('data-ht-collapsed', '1');
            container.click();

            const thinkContent = container.querySelector('.ds-think-content');
            expect(thinkContent.style.display).toBe('none');
        });

        it('container click handler shows content when data-ht-collapsed is cleared', () => {
            const container = CensorReplyRestore._buildThinkBlock({ content: 'test' }, 1.5);
            document.body.appendChild(container);

            container.setAttribute('data-ht-collapsed', '0');
            container.click();

            const thinkContent = container.querySelector('.ds-think-content');
            expect(thinkContent.style.display).not.toBe('none');
        });

        it('container click does NOT fire when header is clicked', () => {
            const container = CensorReplyRestore._buildThinkBlock({ content: 'test' }, 1.5);
            document.body.appendChild(container);

            const header = container.querySelector('._245c867');
            const thinkContent = container.querySelector('.ds-think-content');

            header.click();

            expect(container.getAttribute('data-ht-collapsed')).toBe('1');
            expect(thinkContent.style.display).toBe('none');

            header.click();

            expect(container.getAttribute('data-ht-collapsed')).toBe('0');
            expect(thinkContent.style.display).not.toBe('none');
        });
    });

    describe('_injectRestoredContent()', () => {
        function createMessageEl(withThinkContainer) {
            if (withThinkContainer) {
                // Real finished reply with an expanded think block (live snapshot copy), its answer standing in for the censored text.
                const thinkMsg = loadThinkMessage('open');
                thinkMsg.querySelector('.ds-assistant-message-main-content').textContent = 'censored text';
                return thinkMsg;
            }

            const msgEl = document.createElement('div');
            msgEl.className = 'ds-message _63c77b1';

            const mainContent = document.createElement('div');
            mainContent.className = 'ds-markdown ds-assistant-message-main-content';
            mainContent.textContent = 'censored text';
            msgEl.appendChild(mainContent);

            return msgEl;
        }

        it('injects response content without think fragment', () => {
            const msgEl = createMessageEl(false);
            const record = {
                message_id: 38,
                fragments: [{ type: 'RESPONSE', content: 'Hello' }]
            };

            CensorReplyRestore._injectRestoredContent(msgEl, record);
            const mainContent = msgEl.querySelector('.ds-assistant-message-main-content.restored-content');
            expect(mainContent).not.toBeNull();
            expect(mainContent.innerHTML).toContain('Hello');
            expect(mainContent.innerHTML).toContain('restored-badge');
        });

        it('injects response with think fragment when think container exists', () => {
            const msgEl = createMessageEl(true);
            const record = {
                message_id: 38,
                fragments: [
                    { type: 'THINK', content: 'thinking...' },
                    { type: 'RESPONSE', content: 'answer' }
                ],
                thinking_elapsed_secs: 2.5
            };

            CensorReplyRestore._injectRestoredContent(msgEl, record);
            const thinkBlock = thinkParts(msgEl).block;
            expect(thinkBlock.classList.contains('restored-content')).toBe(true);
            expect(thinkBlock.querySelector('.ds-think-content').textContent).toContain('thinking...');
            const restoredEl = msgEl.querySelector('.ds-assistant-message-main-content.restored-content');
            expect(restoredEl).not.toBeNull();
            expect(restoredEl.innerHTML).toContain('answer');
        });

        it('builds think block when think container is missing', () => {
            const msgEl = createMessageEl(false);
            const record = {
                message_id: 38,
                fragments: [
                    { type: 'THINK', content: 'thinking...' },
                    { type: 'RESPONSE', content: 'answer' }
                ]
            };

            CensorReplyRestore._injectRestoredContent(msgEl, record);
            const thinkBlock = msgEl.querySelector(DSSelectors.THINK_BLOCK_SELECTOR);
            expect(thinkBlock).not.toBeNull();
        });

        it('does nothing for empty fragments', () => {
            const msgEl = createMessageEl(false);
            CensorReplyRestore._injectRestoredContent(msgEl, { message_id: 38, fragments: [] });
            const mainContent = msgEl.querySelector('.restored-content');
            expect(mainContent).toBeNull();
        });

        it('adds dss-censored-hidden class to original content element', () => {
            const msgEl = createMessageEl(false);
            const record = { message_id: 38, fragments: [{ type: 'RESPONSE', content: 'Hello' }] };
            CensorReplyRestore._injectRestoredContent(msgEl, record);
            const originalContent = msgEl.querySelector('.ds-assistant-message-main-content:not(.restored-content)');
            expect(originalContent).not.toBeNull();
            expect(originalContent.classList.contains('dss-censored-hidden')).toBe(true);
        });

        it('does not double-inject when restored-content already exists', () => {
            const msgEl = createMessageEl(false);
            const mainContent = msgEl.querySelector('.ds-assistant-message-main-content');
            mainContent.classList.add('restored-content');
            const record = { message_id: 38, fragments: [{ type: 'RESPONSE', content: 'Hello' }] };
            CensorReplyRestore._tryRestoreMessage(msgEl);
            expect(msgEl.querySelectorAll('.restored-content')).toHaveLength(1);
        });
    });
});
