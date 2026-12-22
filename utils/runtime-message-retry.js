/**
 * DS studio — 唯讀 runtime 訊息重試（utils/runtime-message-retry.js）
 *
 * 單一職責：對冪等的唯讀 chrome.runtime.sendMessage 呼叫提供指數退避重試，
 * 涵蓋瀏覽器冷啟動還原釘選分頁時 Service Worker 尚未就緒的暫時性錯誤
 * （Receiving end does not exist、The message port closed before）。
 * 永久性錯誤（如 Extension context invalidated）與邏輯錯誤不重試，立即拋出。
 * 無載入期副作用：載入僅完成 globalThis 指派。
 */
(function (root) {
    'use strict';

    const DEFAULT_MAX_RETRIES = 5;
    const DEFAULT_INITIAL_DELAY_MS = 100;
    const PORT_CLOSED_PATTERN = /The message port closed before/i;

    /**
     * 判斷錯誤是否為 Service Worker 尚未就緒的暫時性讀取錯誤。
     * @param {unknown} err
     * @returns {boolean}
     */
    function isTransientReadError(err) {
        if (root.DSSRuntimeMessageErrors.isNoReceiverError(err)) return true;
        return PORT_CLOSED_PATTERN.test(String(err?.message ?? err));
    }

    /** 傳送一次訊息；同步拋出轉為 rejection。 */
    function sendOnce(message) {
        try {
            return Promise.resolve(chrome.runtime.sendMessage(message));
        } catch (err) {
            return Promise.reject(err);
        }
    }

    /**
     * 傳送唯讀訊息，遇暫時性 Service Worker 未就緒錯誤時以指數退避重試。
     * @param {Object} message
     * @param {{ maxRetries?: number, initialDelayMs?: number }} [options]
     * @returns {Promise<*>}
     */
    function sendWithRetry(message, options) {
        const maxRetries = options?.maxRetries ?? DEFAULT_MAX_RETRIES;
        const initialDelayMs = options?.initialDelayMs ?? DEFAULT_INITIAL_DELAY_MS;

        function attemptSend(attempt) {
            return sendOnce(message).catch((err) => {
                if (!isTransientReadError(err) || attempt >= maxRetries) throw err;
                const delayMs = initialDelayMs * Math.pow(2, attempt);
                return new Promise((resolve) => setTimeout(resolve, delayMs))
                    .then(() => attemptSend(attempt + 1));
            });
        }

        return attemptSend(0);
    }

    const api = { isTransientReadError, sendWithRetry };
    root.DSSRuntimeMessageRetry = api;

    // === 測試匯出（瀏覽器情境為 no-op） ===
    // Stryker disable next-line all: 等效突變 — Node 測試環境下 module.exports 恆存在
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
