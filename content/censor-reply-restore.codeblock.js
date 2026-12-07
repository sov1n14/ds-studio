/**
 * DS studio — Censor Reply Restore :: Code Block Bundle
 * 還原回覆中程式碼區塊的原生樣式橫幅純邏輯：標籤、HTML 建構、下載檔名、複製節流與按鈕文字顯示規則。
 * 不觸碰 DOM、載入時不執行任何工作；同時支援隔離世界 content script 與 Node require。
 */
(function (root) {
    'use strict';

    // 共用 DOM 選擇器常數（瀏覽器：由 content/ds-selectors.js 於前載入設定 window.DSstudio；Node.js 測試：直接 require）
    // Stryker disable next-line OptionalChaining: 等價變異 — ds-selectors.js 在 manifest 隔離世界中先於本檔載入（Node 由 censor-reply-restore.js 先 require），DSstudio 一定存在
    const selectors = (globalThis).DSstudio?.Selectors ||
        // Stryker disable next-line ConditionalExpression,EqualityOperator,StringLiteral: 等價變異 — 載入順序守衛：manifest 先載入 content/ds-selectors.js，DSstudio.Selectors 必定存在，右側 require 後備不會執行
        (typeof require !== 'undefined' ? require('./ds-selectors.js') : {});

    // DeepSeek 原生副檔名對照表（main.96803cb282.js 模組 30928 的表 `l`），查詢時只看自有屬性
    const EXTENSION_BY_LANGUAGE = Object.freeze({
        javascript: 'js', typescript: 'ts', javascriptreact: 'jsx', typescriptreact: 'tsx', html: 'html', css: 'css',
        less: 'less', scss: 'scss', svg: 'svg', dart: 'dart', vue: 'vue', svelte: 'svelte', python: 'py', java: 'java',
        csharp: 'cs', c: 'c', cpp: 'cpp', golang: 'go', ruby: 'rb', rust: 'rs', php: 'php', sql: 'sql', cmake: 'cmake',
        makefile: 'mk', scala: 'scala', haskell: 'hs', erlang: 'erl', clojure: 'clj', fsharp: 'fs', swift: 'swift',
        objectivec: 'm', kotlin: 'kt', json: 'json', yaml: 'yaml', bash: 'sh', shell: 'sh', xml: 'xml', powershell: 'ps1',
        dockerfile: 'dockerfile', lua: 'lua', diff: 'diff', ini: 'ini', nginx: 'nginx', batch: 'bat', markdown: 'md',
        latex: 'tex', r: 'r', julia: 'jl', matlab: 'm', jupyter: 'ipynb', mermaid: 'mermaid',
    });
    const KNOWN_EXTENSIONS = Object.freeze(Object.values(EXTENSION_BY_LANGUAGE));

    const FALLBACK_LABEL = 'text';
    const FALLBACK_EXTENSION = 'txt';
    const HASHED_CODE_UNIT_LIMIT = 2000;
    const SHORT_HASH_LENGTH = 6;
    // 複製節流期間，也是原生複製按鈕複製後顯示勾勾圖示的時間（匯出給 codeblock.actions.js 作圖示計時）
    const COPY_GUARD_MS = 1000;
    const BUTTON_TEXT_MIN_SPARE_WIDTH = 100;
    const ZH_CN_BODY_CLASS = 'zh_CN';
    const LABELS_ZH_CN = Object.freeze({ copy: '复制', download: '下载' });
    const LABELS_EN = Object.freeze({ copy: 'Copy', download: 'Download' });

    // 復原區塊的自有標記名稱（見 content/censor-reply-restore.css 標頭）
    const ACTION_ATTR = 'data-dss-code-action';
    const COPY_ACTION = 'copy';
    const DOWNLOAD_ACTION = 'download';
    const INFO_ATTR = 'data-dss-code-info';
    const BUTTON_ICON_CLASS = 'ds-button__icon';
    const BUTTON_TEXT_CLASS = 'code-info-button-text';

    // 原生按鈕的 ds-button 類別（省略 DeepSeek 的雜湊類別）
    const BUTTON_CLASS = 'ds-button ds-button--borderlessNeutral ds-button--borderless ds-button--capsule ds-button--xs ds-button--icon-relative-m ds-button--min-width';
    // 圖示路徑逐字取自原生程式碼區塊（to-do/samples/markdown.html）
    const COPY_ICON_PATH = 'M6.14929 4.02032C7.11197 4.02032 7.87983 4.02016 8.49597 4.07598C9.12128 4.13269 9.65792 4.25188 10.1415 4.53106C10.7202 4.8653 11.2008 5.3459 11.535 5.92462C11.8142 6.40818 11.9334 6.94481 11.9901 7.57012C12.0459 8.18625 12.0458 8.95419 12.0458 9.9168C12.0458 10.8795 12.0459 11.6473 11.9901 12.2635C11.9334 12.8888 11.8142 13.4254 11.535 13.909C11.2008 14.4877 10.7202 14.9683 10.1415 15.3025C9.65792 15.5817 9.12128 15.7009 8.49597 15.7576C7.87984 15.8134 7.11196 15.8133 6.14929 15.8133C5.18667 15.8133 4.41874 15.8134 3.80261 15.7576C3.1773 15.7009 2.64067 15.5817 2.1571 15.3025C1.5784 14.9683 1.09778 14.4877 0.76355 13.909C0.484366 13.4254 0.365184 12.8888 0.308472 12.2635C0.252649 11.6473 0.252808 10.8795 0.252808 9.9168C0.252808 8.95418 0.252664 8.18625 0.308472 7.57012C0.365184 6.94481 0.484366 6.40818 0.76355 5.92462C1.09777 5.34589 1.57839 4.86529 2.1571 4.53106C2.64067 4.25188 3.1773 4.13269 3.80261 4.07598C4.41874 4.02017 5.18666 4.02032 6.14929 4.02032ZM6.14929 5.37774C5.16181 5.37774 4.46634 5.37761 3.92566 5.42657C3.39434 5.47472 3.07859 5.56574 2.83582 5.70587C2.4632 5.92106 2.15354 6.2307 1.93835 6.60333C1.79823 6.8461 1.70721 7.16185 1.65906 7.69317C1.6101 8.23385 1.61023 8.92933 1.61023 9.9168C1.61023 10.9043 1.61009 11.5998 1.65906 12.1404C1.70721 12.6717 1.79823 12.9875 1.93835 13.2303C2.15356 13.6029 2.46321 13.9126 2.83582 14.1277C3.07859 14.2679 3.39434 14.3589 3.92566 14.407C4.46634 14.456 5.16182 14.4559 6.14929 14.4559C7.13682 14.4559 7.83224 14.456 8.37292 14.407C8.90425 14.3589 9.21999 14.2679 9.46277 14.1277C9.83535 13.9126 10.145 13.6029 10.3602 13.2303C10.5004 12.9875 10.5914 12.6717 10.6395 12.1404C10.6885 11.5998 10.6884 10.9043 10.6884 9.9168C10.6884 8.92934 10.6885 8.23384 10.6395 7.69317C10.5914 7.16185 10.5004 6.8461 10.3602 6.60333C10.1451 6.23071 9.83536 5.92107 9.46277 5.70587C9.21999 5.56574 8.90424 5.47472 8.37292 5.42657C7.83224 5.3776 7.13682 5.37774 6.14929 5.37774ZM9.80164 0.367975C10.7638 0.367975 11.5314 0.36788 12.1473 0.423639C12.7726 0.480307 13.3093 0.598759 13.7928 0.877741C14.3717 1.21192 14.8521 1.69355 15.1864 2.27227C15.4655 2.75574 15.5857 3.29164 15.6425 3.9168C15.6983 4.53301 15.6971 5.3016 15.6971 6.26446V7.82989C15.6971 8.29264 15.6989 8.58993 15.6649 8.84844C15.4668 10.3525 14.401 11.5738 12.9833 11.9988V10.5467C13.6973 10.1903 14.2105 9.49662 14.3192 8.67169C14.3387 8.52347 14.3407 8.3358 14.3407 7.82989V6.26446C14.3407 5.27706 14.3398 4.58149 14.2909 4.04083C14.2428 3.50968 14.1526 3.19372 14.0126 2.95098C13.7974 2.57849 13.4876 2.26869 13.1151 2.05352C12.8724 1.91347 12.5564 1.82237 12.0253 1.77423C11.4847 1.72528 10.7888 1.7254 9.80164 1.7254H7.71472C6.7562 1.72558 5.92665 2.27697 5.52332 3.07891H4.07019C4.54221 1.51132 5.9932 0.368186 7.71472 0.367975H9.80164Z';
    const DOWNLOAD_ICON_PATH = 'M15.3695 11.411L15.1234 12.8866C14.8869 14.3042 13.6603 15.3436 12.223 15.3436H3.77673C2.33958 15.3434 1.1128 14.3042 0.876343 12.8866L0.630249 11.411L2.05408 11.1747L2.29919 12.6493C2.41973 13.3713 3.04475 13.9001 3.77673 13.9003H12.223C12.9551 13.9002 13.58 13.3713 13.7006 12.6493L13.9457 11.1747L15.3695 11.411ZM8.72205 8.994C8.77717 8.93934 8.83792 8.88106 8.90271 8.81627L12.4828 5.23424L13.5043 6.25572L9.92224 9.8358C9.6395 10.1185 9.38763 10.3732 9.15857 10.5575C8.91892 10.7503 8.63953 10.9224 8.2865 10.9784C8.09711 11.0083 7.90363 11.0083 7.71423 10.9784C7.36106 10.9224 7.0809 10.7503 6.84119 10.5575C6.61215 10.3732 6.36022 10.1185 6.07751 9.8358L2.49646 6.25572L3.51697 5.23424L7.09705 8.81627C7.16219 8.88142 7.22331 8.94006 7.27869 8.99498V1.3065H8.72205V8.994Z';

    /** 跳脫所有插入 HTML 的文字，含雙引號與單引號，避免跳出元素或屬性。 */
    function escapeHtml(text) {
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    /** 取 info string 的第一個以空白分隔的詞；非字串或空白時回傳空字串。 */
    function firstWord(info) {
        if (typeof info !== 'string') return '';
        return info.trim().split(/\s/)[0];
    }

    /** 橫幅顯示的語言標籤：info string 的第一個詞，保留原大小寫；沒有則為 "text"。 */
    function labelFromInfo(info) {
        return firstWord(info) || FALLBACK_LABEL;
    }

    /** 依 body 類別判斷 DeepSeek 介面語系：含 zh_CN 用簡體中文標籤，否則用英文。 */
    function buttonLabels(bodyClassList) {
        // Stryker disable next-line OptionalChaining: 等價變異 — 唯一呼叫端只在沒有 document.body（Node.js）時傳入 undefined，content script 必定有 body
        const isZhCn = !!bodyClassList?.contains(ZH_CN_BODY_CLASS);
        return isZhCn ? LABELS_ZH_CN : LABELS_EN;
    }

    function buildButtonHtml(action, iconPath, label) {
        return `<div role="button" class="${BUTTON_CLASS}" tabindex="0" ${ACTION_ATTR}="${action}">`
            + '<div class="ds-button__background"></div>'
            + `<div class="${BUTTON_ICON_CLASS}"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">`
            + `<path d="${iconPath}" fill="currentColor"></path></svg></div>`
            + `<span class="ds-button__content"><span class="${BUTTON_TEXT_CLASS}">${escapeHtml(label)}</span></span>`
            + '</div>';
    }

    /**
     * 建構與原生結構一致的程式碼區塊 HTML（單一根元素）。
     * @param {{ code: string, info?: string, dark: boolean, labels: { copy: string, download: string } }} options
     */
    function buildCodeBlockHtml(options) {
        const { code, info, dark, labels } = options;
        const themeClass = dark ? 'md-code-block-dark' : 'md-code-block-light';
        // INFO_ATTR 保存原始第一個詞（無則空字串），供下載檔名使用；標籤無法區分空 info 與字面 "text"
        return `<div class="md-code-block ${themeClass}" ${selectors.RESTORED_CODE_BLOCK_ATTR}="" ${INFO_ATTR}="${escapeHtml(firstWord(info))}">`
            + '<div class="md-code-block-banner-wrap"><div class="md-code-block-banner md-code-block-banner-lite"><div>'
            + `<div><span>${escapeHtml(labelFromInfo(info))}</span></div>`
            + '<div><div>'
            + buildButtonHtml(COPY_ACTION, COPY_ICON_PATH, labels.copy)
            + buildButtonHtml(DOWNLOAD_ACTION, DOWNLOAD_ICON_PATH, labels.download)
            + '</div></div></div></div></div>'
            // 程式碼包在 span 內，避免 HTML 解析器吃掉 <pre> 後的第一個換行
            + `<pre><span>${escapeHtml(code)}</span></pre>`
            + '</div>';
    }

    function lookupExtension(name) {
        if (Object.prototype.hasOwnProperty.call(EXTENSION_BY_LANGUAGE, name)) return EXTENSION_BY_LANGUAGE[name];
        return KNOWN_EXTENSIONS.includes(name) ? name : null;
    }

    /** 原生副檔名規則：小寫後先試 "+" 分段，再試去掉尾端數字，再試原詞，最後為 txt。 */
    function extensionFromWord(word) {
        const lowered = word.toLowerCase();
        // 不含 "+" 時分段即原詞；表中帶尾端數字的副檔名只有 ps1，去掉數字後的 ps 不在表中，所以先試原詞不改變結果
        for (const part of lowered.split('+')) {
            const extension = lookupExtension(part);
            if (extension) return extension;
        }
        return lookupExtension(lowered.replace(/\d+$/, '')) || lookupExtension(lowered) || FALLBACK_EXTENSION;
    }

    /** 前 2000 個 UTF-16 code unit 的 UTF-8 位元組之 SHA-1 前 6 碼；雜湊失敗時回傳 null（同原生）。 */
    async function shortSha1(code) {
        try {
            const bytes = new TextEncoder().encode(code.slice(0, HASHED_CODE_UNIT_LIMIT));
            const digest = await root.crypto.subtle.digest('SHA-1', bytes);
            // Stryker disable BlockStatement: 等價變異 — 下方 catch：清空後回傳 undefined，與 null 同為假值，呼叫端只以真假判斷
            return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, SHORT_HASH_LENGTH);
        } catch (err) {
            return null;
        }
    }

    // Stryker restore BlockStatement
    /** 原生下載檔名：deepseek_<第一個詞>_<UTC yyyymmdd>_<sha1 前 6 碼>.<副檔名>。 */
    async function downloadFilename(code, info, now = new Date()) {
        const word = firstWord(info);
        let filename = 'deepseek_';
        if (word) filename += word + '_';
        filename += now.toISOString().replace(/-/g, '').slice(0, 8);
        const hash = await shortSha1(code);
        if (hash) filename += '_' + hash;
        return filename + '.' + extensionFromWord(word);
    }

    /** 複製點擊節流：首次點擊一律接受；之後須距上次接受至少 COPY_GUARD_MS。0 是有效時間，不視為缺值。 */
    function acceptCopyClick(lastAcceptedAt, now) {
        if (lastAcceptedAt === null || lastAcceptedAt === undefined) return true;
        return now - lastAcceptedAt >= COPY_GUARD_MS;
    }

    /** 原生橫幅寬度規則：容器寬度 ≥ 左側 + 右側 + 100 時顯示按鈕文字。 */
    function showButtonText(containerWidth, leftWidth, rightWidth) {
        return containerWidth >= leftWidth + rightWidth + BUTTON_TEXT_MIN_SPARE_WIDTH;
    }

    const bundle = {
        labelFromInfo,
        buttonLabels,
        buildCodeBlockHtml,
        downloadFilename,
        acceptCopyClick,
        showButtonText,
        COPY_GUARD_MS,
        markup: Object.freeze({ ACTION_ATTR, COPY_ACTION, INFO_ATTR, BUTTON_ICON_CLASS, BUTTON_TEXT_CLASS }),
    };

    root.__DS_CensorReplyRestore_codeblock = bundle;
    if (typeof module !== 'undefined' && module.exports) module.exports = bundle;

})(globalThis);
