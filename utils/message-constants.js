/**
 * DS studio — 訊息與 URL 常數合併檔（utils/message-constants.js）
 *
 * 層級無關的 classic script：以顯式 globalThis 指派公開常數，避免多處硬編碼重複字串。除該指派外無任何載入期副作用。
 */
(function () {
    'use strict';

    // DeepSeek 分頁比對條件，與 manifest.json host_permissions 一致
    globalThis.DSS_TAB_URL = '*://chat.deepseek.com/*';

    // 編輯器視窗常數
    globalThis.DSS_EDITOR_WINDOW = {
        CLOSE_MESSAGE_TYPE: 'DSS_CLOSE_EDITOR_WINDOWS',
        // 關窗或導覽前請編輯視窗先存檔：請求 { type, slot }（slot 為 STORAGE_KEYS 的屬性名稱），回應 { status }
        FLUSH_MESSAGE_TYPE: 'DSS_FLUSH_EDITOR_WINDOW',
        // 存檔請求的回應狀態；只有 DUPLICATE（名稱重複）會讓呼叫端取消關窗或導覽
        FLUSH_STATUS: {
            CLEAN: 'clean',
            SAVED: 'saved',
            DUPLICATE: 'duplicate',
            FAILED: 'failed',
            TIMEOUT: 'timeout',
        },
        STORAGE_KEYS: {
            global: 'dss-editor-window-id-global',
            preset: 'dss-editor-window-id-preset',
        },
    };

    // 設定訊息型別常數
    globalThis.DSS_SETTINGS_MSG = {
        GET_SETTINGS: 'DSS_GET_SETTINGS',
        SET_SETTINGS: 'DSS_SET_SETTINGS',
        SETTINGS_CHANGED: 'DSS_SETTINGS_CHANGED',
    };

    // chat-map 單一寫入者訊息型別常數（凍結，避免消費端改寫）
    globalThis.DSS_CHAT_MAP_MSG = Object.freeze({
        BIND: 'DSS_CHAT_MAP_BIND',
        UNBIND: 'DSS_CHAT_MAP_UNBIND',
        UNBIND_PRESETS: 'DSS_CHAT_MAP_UNBIND_PRESETS',
        PRUNE_ORPHANS: 'DSS_CHAT_MAP_PRUNE_ORPHANS',
        MERGE: 'DSS_CHAT_MAP_MERGE',
        MIGRATE_LEGACY: 'DSS_CHAT_MAP_MIGRATE_LEGACY',
        REPUBLISH_PARKED: 'DSS_CHAT_MAP_REPUBLISH_PARKED',
    });

    // 跨層內容腳本訊息型別常數
    globalThis.DSS_CONTENT_MSG = {
        ACTIVE_PRESET_CHANGED: 'ACTIVE_PRESET_CHANGED',
        CLEAR_RESTORED_MESSAGES: 'clearRestoredMessages',
        GET_PENDING_PRESET: 'GET_PENDING_PRESET',
        EXPORT_MARKDOWN: 'EXPORT_MARKDOWN',
        PING: 'DSS_CONTENT_PING',
    };

    // 內容腳本請 background 顯示桌面通知的訊息型別
    globalThis.DSS_SHOW_NOTIFICATION = 'DSS_SHOW_NOTIFICATION';

    // 內容腳本請 background 寫入剪貼簿的訊息型別
    globalThis.DSS_COPY_TO_CLIPBOARD = 'DSS_COPY_TO_CLIPBOARD';

    // background 請 offscreen 文件寫入剪貼簿的訊息型別（offscreen/clipboard-offscreen.html 載入本檔，由 offscreen/clipboard-offscreen.js 讀取）
    globalThis.DSS_OFFSCREEN_WRITE_CLIPBOARD = 'DSS_OFFSCREEN_WRITE_CLIPBOARD';

    // === 測試匯出（瀏覽器情境為 no-op） ===
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = {
            DSS_TAB_URL: globalThis.DSS_TAB_URL,
            DSS_EDITOR_WINDOW: globalThis.DSS_EDITOR_WINDOW,
            DSS_SETTINGS_MSG: globalThis.DSS_SETTINGS_MSG,
            DSS_CHAT_MAP_MSG: globalThis.DSS_CHAT_MAP_MSG,
            DSS_CONTENT_MSG: globalThis.DSS_CONTENT_MSG,
            DSS_SHOW_NOTIFICATION: globalThis.DSS_SHOW_NOTIFICATION,
            DSS_COPY_TO_CLIPBOARD: globalThis.DSS_COPY_TO_CLIPBOARD,
            DSS_OFFSCREEN_WRITE_CLIPBOARD: globalThis.DSS_OFFSCREEN_WRITE_CLIPBOARD,
        };
    }
})();
