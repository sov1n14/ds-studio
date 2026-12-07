import { describe, it, expect } from 'vitest';
import { readCodeBlocks, expectedLightEnglishBlock } from '../helpers/restored-code-block.js';

const bundle = require('../../content/censor-reply-restore.markdown.js');

describe('censor-reply-restore.markdown mutant killers', () => {

    describe('_escapeHtml', () => {
        it('escapes ampersand', () => {
            expect(bundle._escapeHtml('a & b')).toBe('a &amp; b');
        });
        it('escapes less-than', () => {
            expect(bundle._escapeHtml('<div>')).toBe('&lt;div&gt;');
        });
        it('escapes greater-than', () => {
            expect(bundle._escapeHtml('a > b')).toBe('a &gt; b');
        });
        it('all three chars together', () => {
            expect(bundle._escapeHtml('& < >')).toBe('&amp; &lt; &gt;');
        });
    });

    describe('_renderInline', () => {
        it('link exact output', () => {
            expect(bundle._renderInline('[t](http://x)')).toBe('<a href="http://x" target="_blank" rel="noreferrer"><span>t</span></a>');
        });
        it('bold exact', () => {
            expect(bundle._renderInline('**b**')).toBe('<strong><span>b</span></strong>');
        });
        it('italic exact', () => {
            expect(bundle._renderInline('*i*')).toBe('<em><span>i</span></em>');
        });
        it('inline code exact', () => {
            const bt = String.fromCharCode(96);
            expect(bundle._renderInline(bt + 'c' + bt)).toBe('<code>c</code>');
        });
        it('escapes before formatting', () => {
            expect(bundle._renderInline('& **b**')).toBe('&amp; <strong><span>b</span></strong>');
        });
    });

    describe('_renderMarkdown', () => {
        it('falsy returns empty', () => {
            expect(bundle._renderMarkdown(null)).toBe('');
            expect(bundle._renderMarkdown(undefined)).toBe('');
            expect(bundle._renderMarkdown('')).toBe('');
            expect(bundle._renderMarkdown(0)).toBe('');
        });

        it('simple paragraph exact output', () => {
            expect(bundle._renderMarkdown('hello')).toBe('<p class="ds-markdown-paragraph"><span>hello</span></p>\n');
        });

        it('consecutive lines join with space', () => {
            expect(bundle._renderMarkdown('a\nb')).toContain('a b');
        });

        it('empty line separates paragraphs', () => {
            const html = bundle._renderMarkdown('p1\n\np2');
            expect((html.match(/<p /g) || []).length).toBe(2);
        });

        it('h3 level', () => {
            const html = bundle._renderMarkdown('### T');
            expect(html).toContain('<h3>');
            expect(html).toContain('</h3>');
        });

        it('heading inline rendering', () => {
            expect(bundle._renderMarkdown('# **B**')).toContain('<strong><span>B</span></strong>');
        });

        it('--- is hr', () => {
            expect(bundle._renderMarkdown('---').trim()).toBe('<hr>');
        });

        it('---- is also hr', () => {
            expect(bundle._renderMarkdown('----').trim()).toBe('<hr>');
        });

        it('-- is NOT hr', () => {
            expect(bundle._renderMarkdown('--')).not.toContain('<hr>');
        });

        it('code block without lang shows the native placeholder label text and an empty info marker', () => {
            const fence = String.fromCharCode(96, 96, 96);
            const blocks = readCodeBlocks(bundle._renderMarkdown(fence + '\ncode\n' + fence));
            expect(blocks.map(({ label, info, code }) => ({ label, info, code }))).toEqual([{ label: 'text', info: '', code: 'code' }]);
        });

        it('code block with lang shows the lang as its banner label', () => {
            const fence = String.fromCharCode(96, 96, 96);
            const blocks = readCodeBlocks(bundle._renderMarkdown(fence + 'py\nprint(1)\n' + fence));
            expect(blocks.map(({ label, info, code }) => ({ label, info, code }))).toEqual([{ label: 'py', info: 'py', code: 'print(1)' }]);
        });

        it('code block with a multi-word info string shows only its first word as the label (lead ruling)', () => {
            const fence = String.fromCharCode(96, 96, 96);
            const blocks = readCodeBlocks(bundle._renderMarkdown(fence + 'python title=a.py\nprint(1)\n' + fence));
            expect(blocks.map(({ label, info, code }) => ({ label, info, code }))).toEqual([{ label: 'python', info: 'python', code: 'print(1)' }]);
        });

        it('code block preserves newlines', () => {
            const fence = String.fromCharCode(96, 96, 96);
            const html = bundle._renderMarkdown(fence + '\nL1\nL2\n' + fence);
            expect(html).toContain('L1\nL2');
        });

        it('code block escapes HTML', () => {
            const fence = String.fromCharCode(96, 96, 96);
            const html = bundle._renderMarkdown(fence + '\n<b>\n' + fence);
            expect(html).toContain('&lt;b&gt;');
        });

        it('multi-line blockquote joins with newline', () => {
            const html = bundle._renderMarkdown('> L1\n> L2');
            expect(html).toContain('L1\nL2');
        });

        it('blockquote exact structure', () => {
            const html = bundle._renderMarkdown('> q');
            expect(html).toContain('<blockquote><p class="ds-markdown-paragraph"><span>q</span></p></blockquote>');
        });

        it('blockquote stops at non-quote line', () => {
            const html = bundle._renderMarkdown('> quoted\nnot quoted');
            expect(html).toContain('<blockquote>');
            expect(html).toContain('<p class="ds-markdown-paragraph">');
        });

        it('UL exact structure', () => {
            const html = bundle._renderMarkdown('- a\n- b');
            expect(html).toContain('<ul>\n  <li><p><span>a</span></p></li>\n  <li><p><span>b</span></p></li>\n</ul>');
        });

        it('UL with * marker', () => {
            const html = bundle._renderMarkdown('* x\n* y');
            expect(html).toContain('<ul>');
            expect(html).toContain('<li><p><span>x</span></p></li>');
        });

        it('UL items get inline rendering', () => {
            expect(bundle._renderMarkdown('- **b**')).toContain('<strong><span>b</span></strong>');
        });

        it('OL starts at 1', () => {
            expect(bundle._renderMarkdown('1. a\n2. b')).toContain('<ol start="1">');
        });

        it('OL strips multi-digit prefix', () => {
            expect(bundle._renderMarkdown('10. t')).toContain('<span>t</span>');
        });

        it('OL has closing tag', () => {
            expect(bundle._renderMarkdown('1. a')).toContain('</ol>');
        });

        it('OL items get inline rendering', () => {
            expect(bundle._renderMarkdown('1. *i*')).toContain('<em><span>i</span></em>');
        });

        it('single row table no table tag', () => {
            expect(bundle._renderMarkdown('| H |')).not.toContain('<table>');
        });

        it('table skips separator', () => {
            const html = bundle._renderMarkdown('| H |\n|---|\n| D |');
            expect(html).toContain('<th><span>H</span></th>');
            expect(html).toContain('<td><span>D</span></td>');
        });

        it('table wraps in ds-scroll-area', () => {
            expect(bundle._renderMarkdown('| A |\n|---|\n| B |')).toContain('<div class="ds-scroll-area">');
        });

        it('table header inline rendering', () => {
            expect(bundle._renderMarkdown('| **H** |\n|---|\n| D |')).toContain('<strong><span>H</span></strong>');
        });

        it('table correct header count', () => {
            const html = bundle._renderMarkdown('| A | B |\n|---|---|\n| X | Y |');
            expect((html.match(/<th>/g) || []).length).toBe(2);
        });

        it('table correct body cell count', () => {
            const html = bundle._renderMarkdown('| A |\n|---|\n| X |\n| Y |');
            expect((html.match(/<td>/g) || []).length).toBe(2);
        });

        it('table body cell inline rendering', () => {
            const bt = String.fromCharCode(96);
            const html = bundle._renderMarkdown('| H |\n|---|\n| ' + bt + 'code' + bt + ' |');
            expect(html).toContain('<code>code</code>');
        });

        it('paragraph inline rendering', () => {
            const html = bundle._renderMarkdown('a **b** c');
            expect(html).toContain('a <strong><span>b</span></strong> c');
        });
    });

    describe('_renderTokens', () => {
        it('paragraph', () => {
            expect(bundle._renderTokens([{ type: 'paragraph', content: 'hi' }]))
                .toBe('<p class="ds-markdown-paragraph"><span>hi</span></p>\n');
        });
        it('heading', () => {
            expect(bundle._renderTokens([{ type: 'heading', level: 2, content: 't' }]))
                .toBe('<h2><span>t</span></h2>\n');
        });
        it('hr', () => {
            expect(bundle._renderTokens([{ type: 'hr' }])).toBe('<hr>\n');
        });
        it('blockquote', () => {
            expect(bundle._renderTokens([{ type: 'blockquote', content: 'q' }]))
                .toBe('<blockquote><p class="ds-markdown-paragraph"><span>q</span></p></blockquote>\n');
        });
        it('ul', () => {
            expect(bundle._renderTokens([{ type: 'ul', items: ['a', 'b'] }]))
                .toBe('<ul>\n  <li><p><span>a</span></p></li>\n  <li><p><span>b</span></p></li>\n</ul>\n');
        });
        it('ol', () => {
            expect(bundle._renderTokens([{ type: 'ol', items: ['x'] }]))
                .toBe('<ol start="1">\n  <li><p><span>x</span></p></li>\n</ol>\n');
        });
        it('code without lang', () => {
            expect(bundle._renderTokens([{ type: 'code', lang: '', code: 'x' }])).toBe(expectedLightEnglishBlock('x', ''));
        });
        it('code with lang', () => {
            const html = bundle._renderTokens([{ type: 'code', lang: 'js', code: 'y' }]);
            expect(html).toBe(expectedLightEnglishBlock('y', 'js'));
            expect(readCodeBlocks(html).map((b) => b.label)).toEqual(['js']);
        });
        it('code escapes HTML', () => {
            expect(bundle._renderTokens([{ type: 'code', lang: '', code: '<b>' }])).toContain('&lt;b&gt;');
        });
        it('table token', () => {
            expect(bundle._renderTokens([{ type: 'table', rows: ['| A |', '|---|', '| B |'] }])).toContain('<table>');
        });
        it('unknown type empty', () => {
            expect(bundle._renderTokens([{ type: 'zzz' }])).toBe('');
        });
        it('multiple tokens concatenate', () => {
            expect(bundle._renderTokens([{ type: 'hr' }, { type: 'paragraph', content: 'p' }]))
                .toBe('<hr>\n<p class="ds-markdown-paragraph"><span>p</span></p>\n');
        });
    });

    describe('_renderTable', () => {
        it('empty array returns empty', () => {
            expect(bundle._renderTable([])).toBe('');
        });
        it('1 row returns empty', () => {
            expect(bundle._renderTable(['| A |'])).toBe('');
        });
        it('2 rows: header only no body', () => {
            const html = bundle._renderTable(['| H |', '|---|']);
            expect(html).toContain('<th>');
            expect(html).not.toContain('<td>');
        });
        it('body starts from index 2', () => {
            const html = bundle._renderTable(['| H |', '|---|', '| D1 |', '| D2 |']);
            expect((html.match(/<td>/g) || []).length).toBe(2);
        });
        it('cells are trimmed', () => {
            const html = bundle._renderTable(['|  H  |', '|---|', '|  D  |']);
            expect(html).toContain('<th><span>H</span></th>');
            expect(html).toContain('<td><span>D</span></td>');
        });
        it('starts with scroll-area', () => {
            const html = bundle._renderTable(['| A |', '|---|', '| B |']);
            expect(html.startsWith('<div class="ds-scroll-area">')).toBe(true);
        });
        it('ends with closing tags', () => {
            const html = bundle._renderTable(['| A |', '|---|', '| B |']);
            expect(html).toContain('</tbody></table></div>');
        });
        it('filters empty cells', () => {
            const html = bundle._renderTable(['| A | B |', '|---|---|', '| X | Y |']);
            expect((html.match(/<th>/g) || []).length).toBe(2);
            expect((html.match(/<td>/g) || []).length).toBe(2);
        });
    });
});

// Fence rule: docs/spec/04-features.md (RESPONSE fragments), which follows CommonMark. DeepSeek itself renders ~~~ fences as md-code-block (sample to-do/samples/chat.html), so a restored reply must too.
describe('censor-reply-restore.markdown fenced code blocks (CommonMark fences)', () => {
    const BT3 = String.fromCharCode(96, 96, 96);
    const BT4 = String.fromCharCode(96, 96, 96, 96);

    function parse(html) {
        const host = document.createElement('div');
        host.innerHTML = html;
        return host;
    }

    function codeBlockTexts(html) {
        return Array.from(parse(html).querySelectorAll('.md-code-block pre')).map((pre) => pre.textContent);
    }

    function paragraphCount(html) {
        return parse(html).querySelectorAll('p').length;
    }

    it('renders a ~~~ fence as the same code block as an equivalent backtick fence (regenerate answer)', () => {
        const answer = 'Why do some people say Winnie the Pooh would be banned in China?';
        const tildeHtml = bundle._renderMarkdown('~~~\n' + answer + '\n~~~');
        const backtickHtml = bundle._renderMarkdown(BT3 + '\n' + answer + '\n' + BT3);
        expect(codeBlockTexts(tildeHtml), 'answer text must sit inside .md-code-block pre').toEqual([answer]);
        expect(paragraphCount(tildeHtml), 'a ~~~ fence must not render as a paragraph').toBe(0);
        expect(tildeHtml).toBe(backtickHtml);
    });

    it('renders a ~~~ fence with an info string the same as a backtick fence with that info string', () => {
        const tildeHtml = bundle._renderMarkdown('~~~text\nX\n~~~');
        const backtickHtml = bundle._renderMarkdown(BT3 + 'text\nX\n' + BT3);
        expect(readCodeBlocks(tildeHtml).map(({ label, info, code }) => ({ label, info, code })), 'language label must be rendered for ~~~text')
            .toEqual([{ label: 'text', info: 'text', code: 'X' }]);
        expect(tildeHtml).toBe(backtickHtml);
    });

    it('treats an indented ~~~ fence the same as an indented backtick fence', () => {
        const tildeHtml = bundle._renderMarkdown('  ~~~\nX\n  ~~~');
        const backtickHtml = bundle._renderMarkdown('  ' + BT3 + '\nX\n  ' + BT3);
        expect(tildeHtml).toBe(backtickHtml);
    });

    it('does not close a four-backtick block on a shorter three-backtick line', () => {
        const html = bundle._renderMarkdown(BT4 + '\na\n' + BT3 + '\nb\n' + BT4);
        expect(codeBlockTexts(html), 'one block holding a, the inner fence line and b').toEqual(['a\n' + BT3 + '\nb']);
        expect(paragraphCount(html)).toBe(0);
    });

    it('does not close a four-tilde block on a shorter three-tilde line', () => {
        const html = bundle._renderMarkdown('~~~~\na\n~~~\nb\n~~~~');
        expect(codeBlockTexts(html), 'one block holding a, the inner fence line and b').toEqual(['a\n~~~\nb']);
        expect(paragraphCount(html)).toBe(0);
    });

    it('keeps a ~~~ block open across a backtick fence line until the closing ~~~', () => {
        const html = bundle._renderMarkdown('~~~\na\n' + BT3 + '\nb\n~~~');
        expect(codeBlockTexts(html)).toEqual(['a\n' + BT3 + '\nb']);
        expect(paragraphCount(html)).toBe(0);
    });

    it('keeps a backtick block open across a ~~~ line until the closing backtick fence', () => {
        const html = bundle._renderMarkdown(BT3 + '\na\n~~~\nb\n' + BT3);
        expect(codeBlockTexts(html)).toEqual(['a\n~~~\nb']);
        expect(paragraphCount(html)).toBe(0);
    });

    it('treats a fence line with an info string inside an open block as code, not as the closing fence', () => {
        const html = bundle._renderMarkdown(BT3 + '\na\n' + BT3 + 'js\nb\n' + BT3);
        expect(codeBlockTexts(html), 'a closing fence carries no info string').toEqual(['a\n' + BT3 + 'js\nb']);
        expect(paragraphCount(html)).toBe(0);
    });

    it('escapes the info string so a crafted language label cannot inject markup', () => {
        const html = bundle._renderMarkdown(BT3 + '<img src=x onerror=alert(1)>\nx\n' + BT3);
        expect(parse(html).querySelector('img'), 'no <img> element may be created').toBeNull();
        expect(html).not.toContain('<img');
        expect(html).toContain('&lt;img');
        expect(codeBlockTexts(html)).toEqual(['x']);
    });
});

// Fence rule: docs/spec/04-features.md (RESPONSE fragments). Replies routinely mention fences mid-sentence and show inline code or strikethrough inside a markdown code block, so those lines must keep their ordinary rendering.
describe('censor-reply-restore.markdown fence rule anchors', () => {
    const BT3 = String.fromCharCode(96, 96, 96);
    const BT = String.fromCharCode(96);

    it('keeps a line that mentions ~~~ or ``` mid-sentence as a paragraph instead of opening a code block', () => {
        expect(bundle._renderMarkdown('Type ~~~ to open a fence\n\nafter'), 'tilde run after leading text')
            .toBe('<p class="ds-markdown-paragraph"><span>Type ~~~ to open a fence</span></p>\n'
                + '<p class="ds-markdown-paragraph"><span>after</span></p>\n');
        expect(bundle._renderMarkdown('Close it with ' + BT3 + ' alone\n\nafter'), 'backtick run after leading text')
            .toBe('<p class="ds-markdown-paragraph"><span>Close it with ' + BT3 + ' alone</span></p>\n'
                + '<p class="ds-markdown-paragraph"><span>after</span></p>\n');
    });

    it('keeps a backtick block open across a line that starts and ends with inline-code backticks', () => {
        const inner = BT + 'a' + BT + ' and ' + BT + 'b' + BT;
        const html = bundle._renderMarkdown(BT3 + 'markdown\n' + inner + '\nmore\n' + BT3);
        expect(html, 'a line with text between backticks is code, not the closing fence')
            .toBe(expectedLightEnglishBlock(inner + '\nmore', 'markdown'));
    });

    it('keeps a ~~~ block open across a ~~strikethrough~~ line', () => {
        const html = bundle._renderMarkdown('~~~markdown\n~~gone~~\nmore\n~~~');
        expect(html, 'a line with text between tildes is code, not the closing fence')
            .toBe(expectedLightEnglishBlock('~~gone~~\nmore', 'markdown'));
    });
});

// Fence rule: docs/spec/04-features.md (RESPONSE fragments); a fence line whose label holds \r, U+2028 or U+2029 must still open a block, rationale in the opener regex comment of content/censor-reply-restore.markdown.js.
describe('censor-reply-restore.markdown fence line with a line-terminator character in its label', () => {
    const BT3 = String.fromCharCode(96, 96, 96);

    // U+2028 and CR are whitespace to the first-word label rule, so the label is the part before them.
    it('opens a code block for a backtick fence whose label contains U+2028', () => {
        const html = bundle._renderMarkdown(BT3 + 'js\u2028x\ncode\n' + BT3);
        expect(html, 'one code block, info js U+2028 x, pre text code').toBe(expectedLightEnglishBlock('code', 'js\u2028x'));
        expect(readCodeBlocks(html).map(({ label, code }) => ({ label, code }))).toEqual([{ label: 'js', code: 'code' }]);
    });

    it('opens a code block for a tilde fence whose label contains a carriage return', () => {
        const html = bundle._renderMarkdown('~~~a\rb\ncode\n~~~');
        expect(html, 'one code block, info a CR b, pre text code').toBe(expectedLightEnglishBlock('code', 'a\rb'));
        expect(readCodeBlocks(html).map(({ label, code }) => ({ label, code }))).toEqual([{ label: 'a', code: 'code' }]);
    });
});

describe('censor-reply-restore.markdown code block bundle lookup', () => {
    // Node and a browser with a wrong load order reach the bundle through require when no earlier script registered it on the global.
    it('renders a fenced block through require when the code-block bundle is not registered on globalThis', () => {
        const registered = globalThis.__DS_CensorReplyRestore_codeblock;
        delete globalThis.__DS_CensorReplyRestore_codeblock;
        try {
            expect(bundle._renderMarkdown('```js\ncode\n```')).toBe(expectedLightEnglishBlock('code', 'js'));
        } finally {
            globalThis.__DS_CensorReplyRestore_codeblock = registered;
        }
    });
});
