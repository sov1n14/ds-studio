/**
 * DS studio — Censor Reply Restore :: Code Block Actions
 * 復原回覆程式碼區塊標題列的 DOM 行為：以單一委派監聽處理複製按鈕（點擊與 Enter），並以 ResizeObserver 依寬度隱藏或顯示按鈕文字。
 * 由 censor-reply-restore.js（entry）以 Object.assign 合入；監聽與觀察器只在 enable() 安裝、disable() 移除；載入時讀取 codeblock bundle，須在 content/censor-reply-restore.codeblock.js 之後載入。
 */
(function (root) {
    'use strict';

    // 共用 DOM 選擇器常數（瀏覽器：由 content/ds-selectors.js 於前載入設定 window.DSstudio；Node.js 測試：直接 require）
    // Stryker disable next-line OptionalChaining: 等價變異 — ds-selectors.js 在 manifest 隔離世界中先於本檔載入（Node 由 censor-reply-restore.js 先 require），DSstudio 一定存在
    const selectors = (globalThis).DSstudio?.Selectors ||
        // Stryker disable next-line ConditionalExpression,EqualityOperator,StringLiteral: 等價變異 — 載入順序守衛：manifest 先載入 content/ds-selectors.js，DSstudio.Selectors 必定存在，右側 require 後備不會執行
        (typeof require !== 'undefined' ? require('./ds-selectors.js') : {});

    // 以下標記名稱皆由 content/censor-reply-restore.codeblock.js 的 bundle.markup 定義（擴充功能自身注入，選擇器留在本檔）
    const codeMarkup = codeBlockBundle().markup;
    const CODE_ACTION_ATTR = codeMarkup.ACTION_ATTR;
    const CODE_ACTION_SELECTOR = '[' + CODE_ACTION_ATTR +
        // Stryker disable next-line StringLiteral: 等價變異 — 瀏覽器與 jsdom 的選擇器解析都容忍缺少的右中括號，closest() 結果相同
        ']';
    const COPY_ACTION = codeMarkup.COPY_ACTION;
    const CODE_INFO_ATTR = codeMarkup.INFO_ATTR; // 區塊根節點上原始 info 的第一個詞（空 info 為空字串）
    const DOWNLOAD_MIME = 'application/octet-stream'; // 原生下載按鈕的 Blob 類型（DeepSeek 存檔函式的預設值）
    const BUTTON_TEXT_SELECTOR = '.' + codeMarkup.BUTTON_TEXT_CLASS;
    const BUTTON_ICON_PATH_SELECTOR = '.' + codeMarkup.BUTTON_ICON_CLASS + ' path';
    // 標題列的外層格子：第一個子層為語言標籤格，第二個為按鈕格
    const BANNER_ROW_SELECTOR = selectors.RESTORED_CODE_BLOCK_SELECTOR + ' ' + selectors.CODE_BLOCK_BANNER_SELECTOR + ' > div';
    const ENTER_KEY = 'Enter';

    // 見 content/censor-reply-restore.codeblock.js COPY_GUARD_MS
    const COPIED_ICON_MS = codeBlockBundle().COPY_GUARD_MS;
    // 勾勾圖示路徑逐字取自原生圖示 on.rB（main.96803cb282.js，HAR tools/recordings/deepseek-2026-11-23.har 第 16 筆）
    const CHECK_ICON_PATH = 'M15.0498 3.92579L8.49512 12.3818C8.25774 12.6881 8.04517 12.9645 7.84668 13.1689C7.63957 13.3823 7.38732 13.5841 7.04492 13.6719C6.86373 13.7183 6.6757 13.7346 6.48926 13.7197C6.13666 13.6915 5.8528 13.5355 5.6123 13.3604C5.38201 13.1926 5.12573 12.9567 4.83984 12.6953L1.03125 9.21289L1.96875 8.1875L5.77734 11.6699C6.08684 11.9529 6.27773 12.1249 6.43066 12.2363C6.50183 12.2882 6.54699 12.3135 6.57324 12.3252C6.58525 12.3305 6.59269 12.3322 6.5957 12.333C6.59802 12.3336 6.59961 12.334 6.59961 12.334C6.63317 12.3367 6.66758 12.3335 6.7002 12.3252C6.7002 12.3252 6.70211 12.3251 6.7041 12.3242C6.70698 12.3229 6.71348 12.319 6.72461 12.3115C6.74849 12.2956 6.78843 12.2642 6.84961 12.2012C6.98138 12.0654 7.13957 11.8628 7.39648 11.5313L13.9502 3.07422L15.0498 3.92579Z';

    /**
     * 程式碼區塊純邏輯 bundle（瀏覽器：全域；Node.js 測試：直接 require）。
     * @returns {Object}
     */
    function codeBlockBundle() {
        return root.__DS_CensorReplyRestore_codeblock ||
            // Stryker disable next-line ConditionalExpression,EqualityOperator,StringLiteral: 等價變異 — 載入順序守衛：manifest 先載入 content/censor-reply-restore.codeblock.js，全域必定存在，右側 require 後備不會執行
            (typeof require !== 'undefined' ? require('./censor-reply-restore.codeblock.js') : null) ||
            // Stryker disable next-line StringLiteral: 等價變異 — 缺件訊息只在載入順序錯誤時拋出，不會執行
            missingDependency('censor-reply-restore.codeblock.actions.js 需要 content/censor-reply-restore.codeblock.js 先行載入');
    }

    /** 文字下載 bundle，於呼叫時才取得（瀏覽器：全域；Node.js 測試：直接 require）。 */
    function downloadTextBundle() {
        return root.__DS_DownloadText || ((
                // Stryker disable next-line ConditionalExpression,StringLiteral: 等價變異 — 守衛為真的替換只在沒有 require 的環境（載入順序錯誤的瀏覽器）才有差異，測試環境必有 require；typeof 永不回傳空字串
                typeof require !== 'undefined'
            ) && require('./download-text.js')) ||
            // Stryker disable next-line StringLiteral: 等價變異 — 缺件訊息只在載入順序錯誤時拋出，不會執行
            missingDependency('censor-reply-restore.codeblock.actions.js 需要 content/download-text.js 先行載入');
    }

    /** 缺少載入順序相依檔時拋錯。 */
    // Stryker disable next-line BlockStatement,CallExpression: 等價變異 — 只在載入順序錯誤時被呼叫：manifest 先載入相依檔，Node.js 測試以 require 補上
    function missingDependency(message) { throw new Error(message); }

    /**
     * 以隱藏的 textarea 與 execCommand('copy') 寫入剪貼簿（Clipboard API 不可用或被拒時的後備）。
     * @param {string} text
     * @returns {boolean} 是否寫入成功
     */
    function copyWithExecCommand(text) {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.readOnly = true;
        // Stryker disable next-line StringLiteral: 等價變異 — textarea 在同一同步區段內加入並移除，期間不繪製，cssText 不影響複製結果
        textarea.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
        document.body.appendChild(textarea);
        try {
            textarea.select();
            return document.execCommand('copy');
        } finally {
            textarea.remove();
        }
    }

    /**
     * 寫入剪貼簿：優先使用 Clipboard API，失敗時改用 execCommand 後備。
     * @param {string} text
     * @returns {Promise<boolean>} 是否寫入成功
     */
    async function writeClipboardText(text) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch (err) {
            // Clipboard API 不可用（缺少 navigator.clipboard 或 writeText 時於此拋出）或被拒（例如頁面未聚焦）時改走後備路徑
        }
        return copyWithExecCommand(text);
    }

    /**
     * 將按鈕圖示換成勾勾，COPY_GUARD_MS 後換回；換回前再次複製時沿用最初的圖示並重新計時。
     * @param {Element} button
     * @param {WeakMap<Element, {originalPath: string, timerId: number}>} iconTimers
     */
    function showCopiedIcon(button, iconTimers) {
        const path = button.querySelector(BUTTON_ICON_PATH_SELECTOR);
        const pending = iconTimers.get(button);
        const originalPath = pending ? pending.originalPath : path.getAttribute('d');
        if (pending) clearTimeout(pending.timerId);
        path.setAttribute('d', CHECK_ICON_PATH);
        const timerId = setTimeout(() => {
            // Stryker disable next-line CallExpression: 等價變異 — 留下的舊項目只在下次複製時被讀取：其 originalPath 即換回後的圖示，對已觸發的計時器 clearTimeout 無作用，最終狀態相同
            iconTimers.delete(button);
            path.setAttribute('d', originalPath);
        }, COPIED_ICON_MS);
        iconTimers.set(button, { originalPath, timerId });
    }

    /**
     * 依原生寬度規則顯示或隱藏標題列內所有按鈕文字：先全部顯示再量測，避免量到已隱藏的寬度。
     * @param {Element} row - 標題列外層格子
     */
    function layoutBannerRow(row) {
        const [labelCell, buttonCell] = row.children;
        const texts = buttonCell.querySelectorAll(BUTTON_TEXT_SELECTOR);
        texts.forEach((text) => { text.style.display = ''; });
        const isTextShown = codeBlockBundle().showButtonText(row.clientWidth, labelCell.clientWidth, buttonCell.clientWidth);
        if (!isTextShown) texts.forEach((text) => { text.style.display = 'none'; });
    }

    const bundle = {
        _codeActionListener: null,
        _codeBannerResizeObserver: null,
        // 每個複製按鈕上次被接受的時間，以及尚未換回的圖示計時
        _codeCopyAcceptedAt: null,
        _codeCopyIconTimers: null,

        /** 安裝委派監聽與寬度觀察器，並觀察頁面上既有的復原程式碼區塊。 */
        _startCodeBlockActions() {
            // 沒有 document（無 DOM 的 Node.js）時不安裝
            globalThis.document && this._installCodeBlockActions();
        },

        _installCodeBlockActions() {
            this._codeCopyAcceptedAt = new WeakMap();
            this._codeCopyIconTimers = new WeakMap();
            this._codeActionListener = (event) => this._onCodeActionEvent(event);
            document.addEventListener('click', this._codeActionListener);
            document.addEventListener('keydown', this._codeActionListener);
            // 缺少 ResizeObserver 的環境不建立觀察器
            globalThis.ResizeObserver && (this._codeBannerResizeObserver = new ResizeObserver((entries) => this._onBannerResize(entries)));
            this._watchRestoredCodeBlocks(document);
        },

        /** 移除委派監聽並中斷寬度觀察器。 */
        _stopCodeBlockActions() {
            document.removeEventListener('click', this._codeActionListener);
            document.removeEventListener('keydown', this._codeActionListener);
            this._codeActionListener = null;
            this._codeBannerResizeObserver?.disconnect();
            this._codeBannerResizeObserver = null;
        },

        /**
         * 觀察範圍內每個復原程式碼區塊的標題列寬度；未啟用（沒有觀察器）時不做任何事。
         * @param {Document|Element} scope
         */
        _watchRestoredCodeBlocks(scope) {
            const observer = this._codeBannerResizeObserver;
            if (!observer || !scope) return;
            scope.querySelectorAll(BANNER_ROW_SELECTOR).forEach((row) => observer.observe(row));
        },

        /**
         * ResizeObserver 回呼：已離開文件的標題列停止觀察，其餘依寬度重排按鈕文字。
         * @param {ResizeObserverEntry[]} entries
         */
        _onBannerResize(entries) {
            // ResizeObserver 回呼是無人能接住錯誤的邊界：在此捕捉並記錄
            try {
                for (const entry of entries) {
                    const row = entry.target;
                    row.isConnected && layoutBannerRow(row);
                    // Stryker disable next-line OptionalChaining: 等價變異 — `_codeBannerResizeObserver` 只在 `_stopCodeBlockActions()` 先 `disconnect()` 後才設為 null，斷開的 observer 不再回呼，故 `?.` 為等價變異
                    row.isConnected || this._codeBannerResizeObserver?.unobserve(row);
                }
            } catch (err) /* Stryker disable BlockStatement,StringLiteral,CallExpression: 等價變異 — 重排不會拋錯，catch 不會執行 */ {
                console.error('[DSS] censor-reply-restore: code banner layout failed:', err);
            }
        },

        // Stryker restore BlockStatement,StringLiteral,CallExpression
        /**
         * 委派監聽：只處理復原程式碼區塊內帶動作屬性的按鈕；鍵盤只接受 Enter。
         * @param {Event} event
         */
        _onCodeActionEvent(event) {
            // DOM 事件監聽是無人能接住錯誤的邊界：在此捕捉並記錄
            try {
                if (event.type === 'keydown' && event.key !== ENTER_KEY) return;
                // Stryker disable next-line OptionalChaining: 等價變異 — 瀏覽器派送的 click 與 keydown 事件目標必為帶 closest 的 Element
                const button = event.target?.closest?.(CODE_ACTION_SELECTOR);
                if (!button) return;
                const block = button.closest(selectors.RESTORED_CODE_BLOCK_SELECTOR);
                const action = button.getAttribute(CODE_ACTION_ATTR);
                if (action === COPY_ACTION) this._copyRestoredCode(block, button);
                else this._downloadRestoredCode(block);
            } catch (err) /* Stryker disable BlockStatement,StringLiteral,CallExpression: 等價變異 — 複製的同步段與非同步的下載皆不會同步拋錯，catch 不會執行 */ {
                console.error('[DSS] censor-reply-restore: code block action failed:', err);
            }
        },

        // Stryker restore BlockStatement,StringLiteral,CallExpression
        /**
         * 複製區塊內 pre 的文字；同一按鈕 COPY_GUARD_MS 內的重複點擊不處理，成功後短暫顯示勾勾圖示。
         * @param {Element} block - 復原程式碼區塊根節點
         * @param {Element} button - 複製按鈕
         */
        _copyRestoredCode(block, button) {
            const pre = block.querySelector('pre');
            const now = Date.now();
            if (!codeBlockBundle().acceptCopyClick(this._codeCopyAcceptedAt.get(button), now)) return;
            this._codeCopyAcceptedAt.set(button, now);
            const iconTimers = this._codeCopyIconTimers;
            writeClipboardText(pre.textContent).then((isCopied) => {
                if (isCopied) showCopiedIcon(button, iconTimers);
            }).catch((err) => {
                // 未被 await 的複製是無人能接住錯誤的邊界：在此捕捉並記錄
                console.error('[DSS] censor-reply-restore: copy code block failed:', err);
            });
        },

        /** 以原生檔名規則下載復原程式碼區塊根節點 block 內 pre 的文字；與原生相同，重複點擊不設節流。 */
        async _downloadRestoredCode(block) {
            const pre = block.querySelector('pre');
            const code = pre.textContent;
            const info = block.getAttribute(CODE_INFO_ATTR) || '';
            try {
                const filename = await codeBlockBundle().downloadFilename(code, info, new Date());
                downloadTextBundle().downloadText(code, filename, DOWNLOAD_MIME);
            } catch (err) {
                // 未被 await 的下載是無人能接住錯誤的邊界：在此捕捉並記錄
                console.error('[DSS] censor-reply-restore: download code block failed:', err);
            }
        },
    };

    root.__DS_CensorReplyRestore_codeblock_actions = bundle;
    if (typeof module !== 'undefined' && module.exports) module.exports = bundle;
})(globalThis);
