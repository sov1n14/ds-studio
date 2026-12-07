/**
 * DS studio — Censor Reply Restore :: Markdown Bundle
 * Markdown → HTML 渲染子系統。由 censor-reply-restore.js 以 Object.assign 合入。
 */
(function (root) {
    'use strict';

    // 共用 DOM 選擇器常數（瀏覽器：由 content/ds-selectors.js 於前載入設定 window.DSstudio；Node.js 測試：直接 require）
    const selectors = (globalThis).DSstudio?.Selectors ||
        (typeof require !== 'undefined' ? require('./ds-selectors.js') : {});

    /**
     * 程式碼區塊純邏輯 bundle：manifest 中載入於本檔之後，故於呼叫時才取得（瀏覽器：全域；Node.js 測試：直接 require）。
     * @returns {Object}
     */
    function codeBlockBundle() {
        return root.__DS_CensorReplyRestore_codeblock || ((
                // Stryker disable next-line ConditionalExpression,StringLiteral: 等價變異 — 守衛為真的替換只在沒有 require 的環境（載入順序錯誤的瀏覽器）才有差異，測試環境必有 require；typeof 永不回傳空字串
                typeof require !== 'undefined'
            ) && require('./censor-reply-restore.codeblock.js')) ||
            // Stryker disable next-line StringLiteral: 等價變異 — 缺件訊息只在載入順序錯誤時拋出，不會執行
            missingDependency('censor-reply-restore.markdown.js 需要 content/censor-reply-restore.codeblock.js 載入後才能渲染程式碼區塊');
    }

    /** 缺少載入順序相依檔時拋錯。 */
    // Stryker disable next-line BlockStatement,CallExpression: 等價變異 — 只在載入順序錯誤時被呼叫：渲染發生時相依檔已載入，Node.js 測試以 require 補上
    function missingDependency(message) { throw new Error(message); }

    const SAFE_LINK_SCHEMES = new Set(['http', 'https', 'mailto']);

    /** 還原回覆是模型輸出，連結網址屬不可信文字：只允許 SAFE_LINK_SCHEMES 與沒有 scheme 的相對網址。依 WHATWG URL 解析規則讀出瀏覽器會採用的 scheme：去除開頭的 C0 控制字元與空白、移除所有 tab 與換行，再不分大小寫讀取。傳入 _escapeHtml 跳脫後的網址即可：跳脫只把 &、<、> 換成以 & 開頭的實體，三者都不是 scheme 字元，第一個冒號前是否構成 scheme 與瀏覽器解碼後的網址相同；結尾字元也不影響 scheme，故不必去除。 */
    function isAllowedLinkUrl(url) {
        const schemeMatch = url.replace(/^[\u0000-\u0020]+/, '').replace(/[\t\n\r]/g, '').match(/^([a-z][a-z0-9+.-]*):/i);
        if (!schemeMatch) return true;
        return SAFE_LINK_SCHEMES.has(schemeMatch[1].toLowerCase());
    }

    /** 以已跳脫的連結文字與網址組出 HTML：允許的網址輸出 <a>，雙引號跳脫為 &quot; 使網址無法離開 href 屬性；其餘只保留連結文字。 */
    function renderLink(_match, escapedLabel, escapedUrl) {
        if (!isAllowedLinkUrl(escapedUrl)) return `<span>${escapedLabel}</span>`;
        return `<a href="${escapedUrl.replace(/"/g, '&quot;')}" target="_blank" rel="noreferrer"><span>${escapedLabel}</span></a>`;
    }

    /**
     * 依目前頁面組出程式碼區塊 HTML：主題取 body 的深色 class，按鈕文字跟隨 DeepSeek 介面語系；沒有 document（Node.js）時為淺色、英文。
     * @param {string} code
     * @param {string} info - 圍欄 info string
     * @returns {string}
     */
    function renderCodeBlock(code, info) {
        const { buildCodeBlockHtml, buttonLabels } = codeBlockBundle();
        // Stryker disable next-line OptionalChaining: 等價變異 — 環境守衛：content script 必定有 document.body，只有無 DOM 的 Node.js 會得到 undefined
        const bodyClassList = globalThis.document?.body?.classList;
        const isDark = !!bodyClassList && bodyClassList.contains(selectors.BODY_DARK_THEME_CLASS);
        return buildCodeBlockHtml({ code, info, dark: isDark, labels: buttonLabels(bodyClassList) });
    }

    const bundle = {

        // ────────────────────────────────────────────
        // Subsystem F: Markdown → HTML renderer
        // ────────────────────────────────────────────

        _renderInline(text) {
            let result = this._escapeHtml(text)
                .replace(/\[([^\]]+)\]\(([^)]+)\)/g, renderLink)
                .replace(/`([^`]+)`/g, '<code>$1</code>')
                .replace(/\*\*([^*]+)\*\*/g, '<strong><span>$1</span></strong>')
                .replace(/\*([^*]+)\*/g, '<em><span>$1</span></em>');
            return result;
        },

        _renderMarkdown(text) {
            if (!text) return '';
            const lines = text.split('\n');
            const tokens = [];
            let i = 0;

            while (i < lines.length) {
                const line = lines[i];
                const trimmed = line.trim();

                // 圍欄規則見 docs/spec/04-features.md（RESPONSE fragments）與 _isClosingFence
                // 只比對圍欄字元本身，標籤以 slice 取得，避免 `.` 不匹配 CR、U+2028、U+2029 時整行無法開啟區塊
                const fenceMatch = trimmed.match(/^(`{3,}|~{3,})/);
                if (fenceMatch) {
                    const openingFence = fenceMatch[1];
                    const lang = trimmed.slice(openingFence.length).trim();
                    const codeLines = [];
                    i++;
                    while (i < lines.length && !this._isClosingFence(lines[i].trim(), openingFence)) {
                        codeLines.push(lines[i]);
                        i++;
                    }
                    i++;
                    const code = codeLines.join('\n');
                    tokens.push({ type: 'code', lang, code });
                    continue;
                }

                if (trimmed.startsWith('#')) {
                    const level = trimmed.match(/^#{1,6}/)[0].length;
                    const content = this._renderInline(trimmed.slice(level).trim());
                    tokens.push({ type: 'heading', level, content });
                    i++;
                    continue;
                }

                if (/^-{3,}$/.test(trimmed)) {
                    tokens.push({ type: 'hr' });
                    i++;
                    continue;
                }

                if (trimmed.startsWith('> ')) {
                    const quoteLines = [];
                    while (i < lines.length && lines[i].trim().startsWith('> ')) {
                        quoteLines.push(lines[i].trim().slice(2));
                        i++;
                    }
                    tokens.push({ type: 'blockquote', content: this._renderInline(quoteLines.join('\n')) });
                    continue;
                }

                if (/^- /.test(trimmed) || /^\* /.test(trimmed)) {
                    const items = [];
                    while (i < lines.length && (/^- /.test(lines[i].trim()) || /^\* /.test(lines[i].trim()))) {
                        items.push(this._renderInline(lines[i].trim().slice(2).trim()));
                        i++;
                    }
                    tokens.push({ type: 'ul', items });
                    continue;
                }

                if (/^\d+\.\s/.test(trimmed)) {
                    const items = [];
                    while (i < lines.length && /^\d+\.\s/.test(lines[i].trim())) {
                        items.push(this._renderInline(lines[i].trim().replace(/^\d+\.\s/, '')));
                        i++;
                    }
                    tokens.push({ type: 'ol', items });
                    continue;
                }

                if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
                    const rows = [];
                    while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
                        rows.push(lines[i]);
                        i++;
                    }
                    tokens.push({ type: 'table', rows });
                    continue;
                }

                if (trimmed === '') {
                    i++;
                    continue;
                }

                const paraLines = [];
                while (i < lines.length && lines[i].trim() !== '') {
                    paraLines.push(lines[i].trim());
                    i++;
                }
                tokens.push({ type: 'paragraph', content: this._renderInline(paraLines.join(' ')) });
            }

            return this._renderTokens(tokens);
        },

        // 圍欄規則見 docs/spec/04-features.md（RESPONSE fragments）
        _isClosingFence(trimmedLine, openingFence) {
            if (!/^(`+|~+)$/.test(trimmedLine)) return false;
            return trimmedLine[0] === openingFence[0] && trimmedLine.length >= openingFence.length;
        },

        _renderTokens(tokens) {
            let html = '';
            for (const t of tokens) {
                switch (t.type) {
                    case 'paragraph':
                        html += `<p class="ds-markdown-paragraph"><span>${t.content}</span></p>\n`;
                        break;
                    case 'heading':
                        html += `<h${t.level}><span>${t.content}</span></h${t.level}>\n`;
                        break;
                    case 'hr':
                        html += '<hr>\n';
                        break;
                    case 'blockquote':
                        html += `<blockquote><p class="ds-markdown-paragraph"><span>${t.content}</span></p></blockquote>\n`;
                        break;
                    case 'ul':
                        html += '<ul>\n';
                        for (const item of t.items) {
                            html += `  <li><p><span>${item}</span></p></li>\n`;
                        }
                        html += '</ul>\n';
                        break;
                    case 'ol':
                        html += '<ol start="1">\n';
                        for (const item of t.items) {
                            html += `  <li><p><span>${item}</span></p></li>\n`;
                        }
                        html += '</ol>\n';
                        break;
                    case 'code':
                        html += renderCodeBlock(t.code, t.lang) + '\n';
                        break;
                    case 'table':
                        html += this._renderTable(t.rows);
                        break;
                }
            }
            return html;
        },

        _renderTable(rows) {
            if (rows.length < 2) return '';
            const headerCells = rows[0].split('|').filter(c => c.trim() !== '');
            const bodyRows = rows.slice(2);
            let html = '<div class="ds-scroll-area"><table><thead><tr>';
            for (const cell of headerCells) {
                html += `<th><span>${this._renderInline(cell.trim())}</span></th>`;
            }
            html += '</tr></thead><tbody>';
            for (const row of bodyRows) {
                const cells = row.split('|').filter(c => c.trim() !== '');
                html += '<tr>';
                for (const cell of cells) {
                    html += `<td><span>${this._renderInline(cell.trim())}</span></td>`;
                }
                html += '</tr>';
            }
            html += '</tbody></table></div>\n';
            return html;
        },

        _escapeHtml(text) {
            return text
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;');
        },
    };

    root.__DS_CensorReplyRestore_markdown = bundle;
    if (typeof module !== 'undefined' && module.exports) module.exports = bundle;

})(globalThis);
