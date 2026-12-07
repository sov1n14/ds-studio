import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';

// Restored replies are model output rendered into innerHTML on chat.deepseek.com, so a markdown link target is attacker-controlled text.
// Every assertion parses the rendered HTML with jsdom and inspects the resulting elements and attributes, never the output string.
const requireFromHere = createRequire(import.meta.url);
const bundle = requireFromHere('../../content/censor-reply-restore.markdown.js');

const PAGE_ORIGIN = 'https://chat.deepseek.com/';
const DANGEROUS_PROTOCOLS = ['javascript:', 'data:', 'vbscript:'];
// The only protocols a rendered link may resolve to; a scheme-less relative link resolves to the page's own https:.
const ALLOWED_PROTOCOLS = ['http:', 'https:', 'mailto:'];
// Attribute set of a safe rendered link, taken from the exact-output case in censor-reply-restore.markdown.spec.js.
const SAFE_LINK_ATTRIBUTES = ['href', 'rel', 'target'];

function parse(html) {
    return JSDOM.fragment(`<div id="host">${html}</div>`).querySelector('#host');
}

function allElements(host) {
    return [host, ...host.querySelectorAll('*')];
}

function eventHandlerAttributes(host) {
    return allElements(host).flatMap((el) => Array.from(el.attributes)
        .filter((attr) => /^on/i.test(attr.name))
        .map((attr) => `<${el.tagName.toLowerCase()} ${attr.name}="${attr.value}">`));
}

// The protocol the browser would navigate to or fetch, after its own URL parsing (strips leading whitespace, tabs and newlines; lowercases the scheme).
function resolvedProtocol(value) {
    try {
        return new URL(value, PAGE_ORIGIN).protocol;
    } catch {
        return null;
    }
}

function dangerousUrlSinks(host) {
    return allElements(host).flatMap((el) => ['href', 'src']
        .filter((name) => el.hasAttribute(name))
        .map((name) => ({ tag: el.tagName.toLowerCase(), name, value: el.getAttribute(name), protocol: resolvedProtocol(el.getAttribute(name)) }))
        .filter((sink) => DANGEROUS_PROTOCOLS.includes(sink.protocol)));
}

function disallowedUrlSinks(host) {
    return allElements(host).flatMap((el) => ['href', 'src']
        .filter((name) => el.hasAttribute(name))
        .map((name) => ({ tag: el.tagName.toLowerCase(), name, value: el.getAttribute(name), protocol: resolvedProtocol(el.getAttribute(name)) }))
        .filter((sink) => !ALLOWED_PROTOCOLS.includes(sink.protocol)));
}

function render(markdown) {
    return parse(bundle._renderMarkdown(markdown));
}

const BREAKOUT_URLS = {
    'double quote': 'https://example.com/" onmouseover="alert(1)',
    'single quote': "https://example.com/' onmouseover='alert(1)",
};

const DANGEROUS_URLS = [
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    ' javascript:alert(1)',
    'java\tscript:alert(1)',
    // The browser strips every leading C0 control or space, not only the first one.
    '  javascript:alert(1)',
    '\u0001\u0002 javascript:alert(1)',
    // The browser removes every tab and carriage return anywhere in the URL, not only the first one.
    'java\rscript:alert(1)',
    'ja\tva\tscript:alert(1)',
    '&#106;avascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
];

// Every block construct passes its text through the same inline renderer, so each is a route to the link sink.
const BLOCK_CONTEXTS = {
    paragraph: (link) => link,
    heading: (link) => `## ${link}`,
    'unordered list item': (link) => `- ${link}`,
    'ordered list item': (link) => `1. ${link}`,
    blockquote: (link) => `> ${link}`,
    'table cell': (link) => `| H |\n|---|\n| ${link} |`,
};

describe('censor-reply-restore.markdown link target cannot break out of the href attribute', () => {
    for (const [variant, url] of Object.entries(BREAKOUT_URLS)) {
        const quote = variant === 'double quote' ? '"' : "'";

        it(`renders [click](${url}) (${variant}) with no on* attribute and a safe-link-shaped anchor`, () => {
            const host = render(`[click](${url})`);
            expect(eventHandlerAttributes(host), 'no element may carry an event-handler attribute').toEqual([]);
            expect(host.querySelectorAll('[onmouseover]').length, 'no onmouseover element').toBe(0);
            expect(host.textContent, 'link text stays visible').toContain('click');
            for (const anchor of host.querySelectorAll('a')) {
                const names = Array.from(anchor.attributes).map((attr) => attr.name).sort();
                expect(names, 'anchor carries only the safe-link attribute set').toEqual(SAFE_LINK_ATTRIBUTES);
                expect(anchor.getAttribute('target')).toBe('_blank');
                expect(anchor.getAttribute('rel')).toBe('noreferrer');
                const href = decodeURIComponent(anchor.getAttribute('href'));
                expect(href, 'quote characters stay inside the href value as data').toContain(`${quote} onmouseover=${quote}alert(1`);
            }
        });
    }
});

describe('censor-reply-restore.markdown blocks dangerous link schemes', () => {
    for (const url of DANGEROUS_URLS) {
        it(`renders [click](${JSON.stringify(url)}) with no href or src resolving to javascript:, data: or vbscript:`, () => {
            const host = render(`[click](${url})`);
            expect(dangerousUrlSinks(host), 'no element may point at a dangerous scheme').toEqual([]);
            expect(eventHandlerAttributes(host)).toEqual([]);
            expect(host.querySelector('script'), 'no script element').toBeNull();
            expect(host.textContent, 'link text stays visible').toContain('click');
        });
    }
});

describe('censor-reply-restore.markdown blocks a newline-split dangerous scheme', () => {
    // A paragraph joins its lines with a space, but a blockquote keeps the newline between its lines, so the link target holds a real newline.
    it('renders a blockquote link whose target is java<newline>script:alert(1) with no href resolving to javascript:', () => {
        const host = render('> [click](java\n> script:alert(1))');
        expect(dangerousUrlSinks(host), 'the browser removes the newline, so the href would be javascript:').toEqual([]);
        expect(eventHandlerAttributes(host)).toEqual([]);
        expect(host.textContent, 'link text stays visible').toContain('click');
    });
});

describe('censor-reply-restore.markdown allows only http, https and mailto schemes', () => {
    // Schemes outside the allowlist, including ones whose names hold a digit, a dot, a plus or a hyphen.
    for (const url of ['view-source:https://example.com', 'svn+ssh://example.com/repo', 'z39.50s://example.com', 'file:///C:/Windows/win.ini']) {
        it(`renders [click](${url}) with no href or src resolving outside http:, https: and mailto:`, () => {
            const host = render(`[click](${url})`);
            expect(disallowedUrlSinks(host), 'no element may point at a scheme outside the allowlist').toEqual([]);
            expect(host.textContent, 'link text stays visible').toContain('click');
        });
    }
});

describe('censor-reply-restore.markdown image syntax reaches no dangerous URL sink', () => {
    for (const url of [...DANGEROUS_URLS, BREAKOUT_URLS['double quote'], BREAKOUT_URLS['single quote']]) {
        it(`renders ![click](${JSON.stringify(url)}) with no dangerous href or src and no on* attribute`, () => {
            const host = render(`![click](${url})`);
            expect(dangerousUrlSinks(host)).toEqual([]);
            expect(eventHandlerAttributes(host)).toEqual([]);
            expect(host.querySelector('script')).toBeNull();
            expect(host.textContent).toContain('click');
        });
    }
});

describe('censor-reply-restore.markdown link safety holds in every block construct', () => {
    for (const [context, wrap] of Object.entries(BLOCK_CONTEXTS)) {
        it(`blocks attribute breakout and javascript: inside a ${context}`, () => {
            const breakout = render(wrap(`[click](${BREAKOUT_URLS['double quote']})`));
            expect(eventHandlerAttributes(breakout), 'breakout: no on* attribute').toEqual([]);
            const scheme = render(wrap('[click](javascript:alert(1))'));
            expect(dangerousUrlSinks(scheme), 'javascript: no dangerous sink').toEqual([]);
            expect(scheme.textContent).toContain('click');
        });
    }
});

describe('censor-reply-restore.markdown safe links keep working', () => {
    for (const url of ['https://example.com/a?b=1&c=2', 'http://example.com', 'mailto:a@example.com', 'HTTPS://EXAMPLE.COM/Path']) {
        it(`renders [click](${url}) as one anchor resolving to the input URL`, () => {
            const host = render(`[click](${url})`);
            const anchors = host.querySelectorAll('a');
            expect(anchors.length).toBe(1);
            expect(new URL(anchors[0].getAttribute('href'), PAGE_ORIGIN).href).toBe(new URL(url).href);
            expect(anchors[0].textContent).toBe('click');
            expect(eventHandlerAttributes(host)).toEqual([]);
        });
    }
});

describe('censor-reply-restore.markdown scheme-less relative links keep working', () => {
    // Each target has no scheme by browser URL parsing: it starts with a character that cannot begin a scheme, or a character that cannot appear in a scheme comes before the first colon.
    for (const url of ['/path?q=1', 'page.html', '#frag', '/wiki/Help:Contents', 'Note 1:intro.html']) {
        it(`renders [click](${url}) as one anchor resolving against the page like the browser does`, () => {
            const host = render(`[click](${url})`);
            const anchors = host.querySelectorAll('a');
            expect(anchors.length, 'a relative link renders one anchor').toBe(1);
            expect(new URL(anchors[0].getAttribute('href'), PAGE_ORIGIN).href).toBe(new URL(url, PAGE_ORIGIN).href);
            expect(anchors[0].textContent).toBe('click');
        });
    }
});

describe('censor-reply-restore.markdown link text is escaped', () => {
    it('renders [<img src=x onerror=alert(1)>](https://example.com) with no img element and the text shown literally', () => {
        const host = render('[<img src=x onerror=alert(1)>](https://example.com)');
        expect(host.querySelector('img'), 'no img element').toBeNull();
        expect(eventHandlerAttributes(host)).toEqual([]);
        expect(host.textContent).toContain('<img src=x onerror=alert(1)>');
    });
});
