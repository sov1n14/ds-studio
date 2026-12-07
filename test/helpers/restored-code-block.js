/**
 * Reads the code blocks of restored-reply HTML the way a user and the Markdown exporter see them, and builds the expected markup of one block.
 *
 * The banner shape follows DeepSeek's native code block (test/fixtures/html-snippets/code-block.html): the language label is the first span in `.md-code-block-banner` outside the two `[role="button"]` controls, and the code is the text of the block's `pre`.
 * The expected markup comes from the certified builder in content/censor-reply-restore.codeblock.js (test/unit/censor-reply-restore.codeblock.spec.js pins its native structure), so a renderer test compares its full output with the block the builder makes for the same code and info string.
 */
const codeblock = require('../../content/censor-reply-restore.codeblock.js');

export const EN_LABELS = Object.freeze({ copy: 'Copy', download: 'Download' });
export const ZH_CN_LABELS = Object.freeze({ copy: '复制', download: '下载' });

/** Parses an HTML string the way innerHTML would and returns the fragment. */
export function parseFragment(html) {
    const template = document.createElement('template');
    template.innerHTML = html;
    return template.content;
}

/** The visible language label of one `.md-code-block`: the first non-button span of its banner, or null when the block has no banner. */
export function bannerLabel(block) {
    const banner = block.querySelector('.md-code-block-banner');
    if (!banner) return null;
    const span = [...banner.querySelectorAll('span')].find((s) => !s.closest('[role="button"]'));
    return span ? span.textContent : null;
}

/**
 * Every `.md-code-block` in `htmlOrRoot`, in document order, as `{ label, info, code, theme, isRestored, buttonTexts }`.
 * `info` is the `data-dss-code-info` attribute (null when absent); `theme` is 'dark', 'light' or null.
 */
export function readCodeBlocks(htmlOrRoot) {
    const root = typeof htmlOrRoot === 'string' ? parseFragment(htmlOrRoot) : htmlOrRoot;
    return [...root.querySelectorAll('.md-code-block')].map((block) => {
        const pre = block.querySelector('pre');
        let theme = null;
        if (block.classList.contains('md-code-block-dark')) theme = 'dark';
        else if (block.classList.contains('md-code-block-light')) theme = 'light';
        return {
            label: bannerLabel(block),
            info: block.getAttribute('data-dss-code-info'),
            code: pre ? pre.textContent : null,
            theme,
            isRestored: block.hasAttribute('data-dss-restored-code'),
            buttonTexts: [...block.querySelectorAll('.code-info-button-text')].map((s) => s.textContent),
        };
    });
}

/** The renderer's expected output for one fenced block on a page with no theme or locale class on body (light, English), followed by the newline that ends every rendered token. */
export function expectedLightEnglishBlock(code, info) {
    return codeblock.buildCodeBlockHtml({ code, info, dark: false, labels: EN_LABELS }) + '\n';
}
