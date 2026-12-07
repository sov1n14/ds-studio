/**
 * DS studio — Download Text
 * 以 Blob 與隱藏的 <a download> 觸發瀏覽器下載一段文字；匯出 Markdown 與復原回覆程式碼區塊共用。
 * 載入時不執行任何工作；同時支援隔離世界 content script 與 Node require。
 */
(function (root) {
    'use strict';

    // 點擊後保留連結與物件 URL 的時間，讓瀏覽器先開始下載再清理
    const CLEANUP_DELAY_MS = 100;

    /**
     * 觸發一段文字的下載。
     * @param {string} content - 檔案內容
     * @param {string} filename - 下載檔名
     * @param {string} mime - Blob 的 MIME 類型
     */
    function downloadText(content, filename, mime) {
        if (typeof content !== 'string') {
            // Stryker disable next-line StringLiteral: 等價變異 — 呼叫端只依 TypeError 類型處理，訊息文字不影響任何行為
            throw new TypeError('downloadText: content must be a string');
        }
        // Stryker disable next-line StringLiteral: 等價變異 — 呼叫端只依 TypeError 類型處理，訊息文字不影響任何行為
        if (!filename) throw new TypeError('downloadText: filename is required');
        const blob = new Blob([content], { type: mime });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = filename;
        // Stryker disable next-line StringLiteral: 等價變異 — 沒有內容的連結為 0x0 行內元素，隱藏與否不改變版面
        anchor.style.display = 'none';
        document.body.appendChild(anchor);
        anchor.click();

        // 清理資源
        setTimeout(function () {
            anchor.remove();
            URL.revokeObjectURL(url);
        }, CLEANUP_DELAY_MS);
    }

    const bundle = { downloadText };

    root.__DS_DownloadText = bundle;
    if (typeof module !== 'undefined' && module.exports) module.exports = bundle;
})(globalThis);
