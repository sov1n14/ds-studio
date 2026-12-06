/**
 * DS studio — Main World Injector (Entry)
 *
 * 於 content script（isolated world）啟動時，將所有需要在頁面 MAIN world 執行的
 * 腳本一次注入完畢。這些腳本無法用 content script 載入，因為它們必須改寫頁面自身的
 * XMLHttpRequest / history / React fiber。
 *
 * 執行順序即 MAIN_WORLD_SCRIPTS 的陣列順序（injectScript 將 async 設為 false 以保證此順序）：utils/temporary-chat-message-types.js
 * 是各 hook 的相依，必須在其之前執行。
 *
 * content/sse-parser.js 與 content/censor-xhr-hook.js 不由本檔注入：它們由 manifest.json 中 "world": "MAIN"、"run_at": "document_start"
 * 的 content_scripts 項目載入，才能在頁面送出載入期的 chat_session/create 之前完成攔截。
 *
 * 每個腳本皆須列入 manifest.json 的 web_accessible_resources 才能取得 URL。
 */
(function (root) {
    'use strict';

    /** 依序注入的 MAIN world 腳本（前者為後者的相依） */
    const MAIN_WORLD_SCRIPTS = [
        'utils/temporary-chat-message-types.js',
        'content/temporary-chat-history-hook.js',
        'content/temporary-chat-fiber-delete.js',
    ];

    let isInjected = false;

    /**
     * 將單一腳本以 <script src> 注入 MAIN world，載入觸發後隨即移除標籤保持 DOM 乾淨。
     * 動態建立的 <script src> 預設為 async，會依下載完成順序而非插入順序執行；async 設為 false 才能保證依插入順序執行。
     * @param {string} resourcePath 相對於擴充功能根目錄的路徑
     */
    function injectScript(resourcePath) {
        const script = document.createElement('script');
        script.async = false;
        script.src = chrome.runtime.getURL(resourcePath);
        document.documentElement.appendChild(script);
        script.remove();
    }

    /**
     * 注入全部 MAIN world 腳本（冪等；重複呼叫不會二次注入）。
     * @returns {boolean} 是否完成注入
     */
    function inject() {
        if (isInjected) return false;
        if (typeof document === 'undefined' || !document.documentElement) return false;

        isInjected = true;
        try {
            MAIN_WORLD_SCRIPTS.forEach(injectScript);
        } catch (e) {
            // 擴充功能 context 失效等情況無法補救，僅記錄後放行讓其餘功能繼續運作
            console.error('[DSS] main-world-injector 注入失敗:', e);
            return false;
        }
        return true;
    }

    root.DSSMainWorldInjector = { inject, MAIN_WORLD_SCRIPTS };

    // Auto-start：入口檔的刻意啟動點（模組本身無其他載入期副作用）
    inject();

    // Test export（瀏覽器中為 no-op）
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = root.DSSMainWorldInjector;
    }
})(globalThis);
