/**
 * DS studio — 分頁補注入復原（background/tab-injection-recovery.js）
 *
 * 單一職責：當瀏覽器（特別是 Edge 啟用 Startup Boost 或冷啟動還原釘選分頁）
 * 未對 chat.deepseek.com 分頁執行 manifest 宣告式 content_scripts 注入時，
 * 透過 PING 偵測並以 chrome.scripting 補注入 manifest 宣告的 CSS 與 JS。
 * 無載入期副作用：由 service-worker.js 頂層呼叫 install()。
 */
(function () {
    'use strict';

    const DEEPSEEK_URL_PATTERN = /^https?:\/\/chat\.deepseek\.com(\/|$)/i;
    const inFlightTabs = new Set();

    /**
     * 判斷 URL 是否屬於 DeepSeek 對話站台。
     * @param {unknown} url
     * @returns {boolean}
     */
    function isDeepSeekUrl(url) {
        return typeof url === 'string' && DEEPSEEK_URL_PATTERN.test(url);
    }

    /**
     * 向指定分頁發送 PING；若無接收端則依 manifest.json 宣告順序補注入 CSS、MAIN world JS 與 ISOLATED world JS。
     * 同一 tabId 同時只允許一次檢查與補注入，避免 onStartup / onUpdated / onActivated 競爭重複注入。
     * @param {number} tabId
     * @returns {Promise<boolean>} 實際執行了補注入時回傳 true，已存活、進行中或略過／失敗時回傳 false
     */
    async function ensureTabInjected(tabId) {
        if (typeof tabId !== 'number' || inFlightTabs.has(tabId)) return false;
        if (!chrome.scripting || typeof chrome.runtime.getManifest !== 'function') return false;

        inFlightTabs.add(tabId);
        try {
            try {
                const res = await chrome.tabs.sendMessage(tabId, { action: DSS_CONTENT_MSG.PING });
                if (res?.alive) return false;
            } catch (err) {
                if (!DSSRuntimeMessageErrors.isNoReceiverError(err)) return false;
            }

            // Stryker disable next-line ArrayDeclaration: 等效突變 — 空 fallback 陣列改為非空字串陣列時，字串無 css/js 陣列，各迴圈皆略過
            const entries = chrome.runtime.getManifest()?.content_scripts || [];
            for (const entry of entries) {
                if (Array.isArray(entry.css) && entry.css.length > 0) {
                    await chrome.scripting.insertCSS({ target: { tabId }, files: entry.css });
                }
            }

            const mainEntries = entries.filter((e) => e.world === 'MAIN' && Array.isArray(e.js) && e.js.length > 0);
            const isolatedEntries = entries.filter((e) => e.world !== 'MAIN' && Array.isArray(e.js) && e.js.length > 0);

            for (const entry of mainEntries) {
                await chrome.scripting.executeScript({ target: { tabId }, files: entry.js, world: 'MAIN' });
            }
            for (const entry of isolatedEntries) {
                await chrome.scripting.executeScript({ target: { tabId }, files: entry.js, world: 'ISOLATED' });
            }
            return true;
        } catch (err) {
            console.warn('[DSS] tab-injection-recovery:', err);
            return false;
        } finally {
            inFlightTabs.delete(tabId);
        }
    }

    /** 掃描目前所有已載入完成且未休眠的 DeepSeek 分頁，必要時補注入。 */
    async function recoverAllDeepSeekTabs() {
        let tabs;
        try {
            tabs = await chrome.tabs.query({ url: DSS_TAB_URL });
        } catch (err) {
            console.warn('[DSS] tab-injection-recovery query:', err);
            return;
        }
        if (!Array.isArray(tabs)) return;
        for (const tab of tabs) {
            if (typeof tab?.id !== 'number' || tab.discarded || tab.status !== 'complete') continue;
            await ensureTabInjected(tab.id);
        }
    }

    /**
     * 於 service worker 頂層註冊啟動、更新、分頁載入完成與分頁切換監聽器。
     */
    function install() {
        chrome.runtime.onStartup.addListener(() => {
            recoverAllDeepSeekTabs();
        });

        chrome.runtime.onInstalled.addListener(() => {
            recoverAllDeepSeekTabs();
        });

        if (chrome.tabs.onUpdated) {
            chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
                if (changeInfo.status === 'complete' && isDeepSeekUrl(tab.url)) {
                    ensureTabInjected(tabId);
                }
            });
        }

        if (chrome.tabs.onActivated) {
            chrome.tabs.onActivated.addListener(({ tabId }) => {
                if (typeof chrome.tabs.get !== 'function') return;
                Promise.resolve(chrome.tabs.get(tabId))
                    .then((tab) => {
                        if (tab && !tab.discarded && tab.status === 'complete' && isDeepSeekUrl(tab.url)) {
                            return ensureTabInjected(tabId);
                        }
                    })
                    .catch(() => {});
            });
        }
    }

    const api = { isDeepSeekUrl, ensureTabInjected, recoverAllDeepSeekTabs, install };
    globalThis.DSSTabInjectionRecovery = api;

    // === 測試匯出（瀏覽器情境為 no-op） ===
    // Stryker disable next-line all: 等效突變 — Node 測試環境下 module.exports 恆存在
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
