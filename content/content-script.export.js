/**
 * DS studio — Content Script Export 模組
 * 負責 Markdown 匯出管線：解析 HTML、組裝標頭、觸發下載、格式化時間。
 * 時間格式化由 content-script.export.time.js、Markdown 解析由 content-script.export.markdown.js 提供。
 */
(function (root) {
    'use strict';

    // 合併子包
    var timeBundle = root.__DS_ContentExport_time || {};
    var markdownBundle = root.__DS_ContentExport_markdown || {};
    var formatSystemTime = timeBundle.formatSystemTime;
    var formatTimezoneOffset = timeBundle.formatTimezoneOffset;
    var parseHtmlToMarkdown = markdownBundle.parseHtmlToMarkdown;

    // 共用 DOM 選擇器常數（瀏覽器：由 content/ds-selectors.js 於前載入設定 window.DSstudio；Node.js 測試：直接 require）
    var selectors = (globalThis).DSstudio && (globalThis).DSstudio.Selectors ||
        (typeof require !== 'undefined' ? require('./ds-selectors.js') : {});

    /**
     * 建立 Markdown 匯出的標頭字串.
     * @returns {string}
     */
    function _buildMarkdownHeader() {
        var exportedAt = new Date().toLocaleString();
        return '# DeepSeek Chat Export\n\n> Exported at: ' + exportedAt + '\n\n---\n\n';
    }

    /**
     * 自訊息根節點查詢 selector，只保留位於 container 內的結果：思考區塊的結構式選擇器以 .ds-message 為錨點，須從訊息根節點查詢；從子節點直接 querySelector 時，部分 DOM 實作（happy-dom）不比對範圍外的祖先。
     * @param {Element} msg - 訊息根節點
     * @param {Element} container - 限定範圍的子節點
     * @param {string} selector
     * @returns {Element[]}
     */
    function _queryAllWithin(msg, container, selector) {
        return Array.prototype.filter.call(msg.querySelectorAll(selector), function (el) {
            return container.contains(el);
        });
    }

    /**
     * 將單一訊息節點（.ds-message）轉換為 Markdown 字串。
     * 此函式為純查詢，不修改 DOM，不持有模組層級狀態。
     * @param {Element} msg - .ds-message 節點（可為克隆節點）
     * @param {boolean} includeThinking - 是否包含思考過程
     * @param {boolean} includeReferences - 是否包含引用連結
     * @returns {string} 該訊息的 Markdown 字串（含尾端分隔線）
     */
    function convertMessageNodeToMarkdown(msg, includeThinking, includeReferences) {
        // Guard: 空節點直接略過
        if (!msg) return '';

        var result = '';

        // AI 回覆：含 .ds-markdown 容器
        var markdownContainer = msg.querySelector(selectors.MARKDOWN_SELECTOR);

        if (markdownContainer) {
            result += '## DeepSeek\n\n';

            // 思考過程區塊
            var firstThinkBlock = msg.querySelector(selectors.THINK_CONTENT_SELECTOR);
            var thinkContainer = firstThinkBlock ? firstThinkBlock.parentNode : null;

            if (thinkContainer && includeThinking) {
                result += '> **Thinking Process:**\n';
                for (var i = 0; i < thinkContainer.children.length; i++) {
                    var child = thinkContainer.children[i];
                    if (child.classList.contains(selectors.THINK_CONTENT_CLASS)) {
                        var mdBlock = child.querySelector(selectors.MARKDOWN_SELECTOR);
                        if (mdBlock) {
                            var text = parseHtmlToMarkdown(mdBlock, { forceReferences: true });
                            var quoted = text.split('\n').map(function (line) { return '> ' + line; }).join('\n');
                            result += quoted + '\n';
                        }
                    } else {
                        var span = _queryAllWithin(msg, child, selectors.THINK_STATUS_SELECTOR)[0];
                        var labelDiv = span ? null : _queryAllWithin(msg, child, selectors.THINK_REFERENCE_LABEL_SELECTOR)[0];
                        if (span) {
                            result += '> ' + span.textContent.trim() + '\n';
                        } else if (labelDiv) {
                            var links = _queryAllWithin(msg, child, selectors.THINK_REFERENCE_LINK_SELECTOR);
                            var line = '> ' + labelDiv.textContent.trim();
                            links.forEach(function (link) {
                                line += ' [' + link.textContent.trim() + '](' + link.href + ')';
                            });
                            result += line + '\n';
                        }
                    }
                }
                result += '\n';
            }

            // 主回覆：最後一個位於思考容器之外的 .ds-markdown
            var allMarkdownBlocks = Array.from(msg.querySelectorAll(selectors.MARKDOWN_SELECTOR));
            var mainResponseItems = thinkContainer
                ? allMarkdownBlocks.filter(function (block) { return !thinkContainer.contains(block); })
                : allMarkdownBlocks;
            var mainResponse = mainResponseItems[mainResponseItems.length - 1];

            if (mainResponse) {
                result += parseHtmlToMarkdown(mainResponse, { forceReferences: includeReferences }) + '\n\n';
            }
        } else {
            // 使用者訊息：找不到使用者內容包裝層時退回整則訊息的 innerText；不取 firstElementChild，因為串流中尚無 .ds-markdown 的空白 AI 訊息會被誤判為使用者訊息
            var userContentWrapper = msg.querySelector(selectors.USER_CONTENT_SELECTOR);
            var text = userContentWrapper ? userContentWrapper.innerText : msg.innerText;
            text = (text || '').trim();
            if (text) {
                result += '## User\n\n';
                result += text + '\n\n';
            }
        }

        result += '---\n\n';
        return result;
    }

    /**
     * 安全取得「擷取不完整」原因描述子句，供頁尾與 toast 共用同一份文字。
     * 若 HarvestPolicy 模組不存在（content script 各檔案為獨立注入，可能缺席），
     * 回退為通用但可診斷的說明，不拋出例外。
     * @param {string} [reason] - Harvest 回傳的停止原因代碼
     * @returns {string} 不含結尾標點、開頭小寫的英文子句
     */
    function describeIncompleteReasonSafely(reason) {
        var HarvestPolicy = root.DSstudio && root.DSstudio.HarvestPolicy;
        // Guard: HarvestPolicy 模組缺席時提供通用回退說明，不中斷匯出流程
        if (!HarvestPolicy || typeof HarvestPolicy.describeIncompleteReason !== 'function') {
            return 'the export stopped early and the reason could not be determined (HarvestPolicy module unavailable)';
        }
        return HarvestPolicy.describeIncompleteReason(reason);
    }

    /**
     * 顯示「匯出不完整」頁內警示 toast。於呼叫當下才自 harvest.toast.js 發布的 globalThis.__DS_Harvest_toast 取得函式：content scripts 為各自獨立的 classic script，showHarvestToastIncomplete 從未成為頂層全域名稱，且單元測試會在 harvest.toast.js 之前預載本檔，故不可於載入時擷取。
     * toast 僅為附帶效果：bundle 或成員缺席時記錄警告並略過，不拋出例外，讓呼叫端照常下載含警告頁尾的檔案（與 Harvest、HarvestPolicy 缺席時的回退方式一致）。
     * @param {number} capturedCount - 已擷取的訊息數
     * @param {string} clause - 不完整原因子句
     */
    function showIncompleteToastSafely(capturedCount, clause) {
        var showHarvestToastIncomplete = root.__DS_Harvest_toast && root.__DS_Harvest_toast.showHarvestToastIncomplete;
        // Guard: toast bundle 缺席時僅警告，不中斷匯出下載
        if (typeof showHarvestToastIncomplete !== 'function') {
            console.warn('[DSS] Incomplete-export warning toast skipped: globalThis.__DS_Harvest_toast.showHarvestToastIncomplete is unavailable; load content/harvest.toast.js before content/content-script.export.js.');
            return;
        }
        showHarvestToastIncomplete(capturedCount, clause);
    }

    /**
     * 利用 Harvest 模組擷取完整對話，並匯出為 Markdown 檔案。
     * 若擷取未完整（超時），仍匯出已取得部分，並附加警告頁尾。
     * @param {boolean} includeThinking - 是否包含思考過程
     * @param {boolean} includeReferences - 是否包含引用連結
     * @returns {Promise<void>}
     */
    async function exportConversationToMarkdown(includeThinking, includeReferences) {
        if (includeThinking === undefined) includeThinking = true;
        if (includeReferences === undefined) includeReferences = true;

        // 取得 Harvest 模組（由 harvest.js 掛載在 window.DSstudio.Harvest）
        var Harvest = root.DSstudio && root.DSstudio.Harvest;
        if (!Harvest) {
            // Harvest 模組不存在（舊版相容回退：直接擷取目前可見訊息）
            var messages = document.querySelectorAll(selectors.VISIBLE_ITEMS_SELECTOR + ' ' + selectors.MESSAGE_SELECTOR);
            if (!messages || messages.length === 0) {
                alert(dsI18n.t('exportNoConversationAlert'));
                return;
            }
            var markdownContent = _buildMarkdownHeader();
            messages.forEach(function (msg) {
                markdownContent += convertMessageNodeToMarkdown(msg, includeThinking, includeReferences);
            });
            downloadMarkdown(markdownContent);
            return;
        }

        // 執行完整擷取（Harvest 內部顯示不阻擋操作的進度 toast）；含思考時請 Harvest 暫時展開已收合的思考區塊，收合僅屬顯示層，不得影響匯出內容
        var harvestResult = await Harvest.harvestAllMessages({ expandThinking: includeThinking });

        // Guard: 完全沒有訊息
        if (!harvestResult.items || harvestResult.items.length === 0) {
            alert(dsI18n.t('exportNoConversationAlert'));
            return;
        }

        // 組裝 Markdown
        var markdownContent = _buildMarkdownHeader();

        harvestResult.items.forEach(function (msg) {
            markdownContent += convertMessageNodeToMarkdown(msg, includeThinking, includeReferences);
        });

        // 若擷取不完整，附加警告頁尾並觸發頁內警告 toast
        if (!harvestResult.isComplete) {
            var capturedCount = harvestResult.items.length;
            var clause = describeIncompleteReasonSafely(harvestResult.reason);
            markdownContent += '\n> ⚠️ Export may be incomplete (' + capturedCount + ' messages captured): ' + clause + '.\n';
            showIncompleteToastSafely(capturedCount, clause);
        }

        downloadMarkdown(markdownContent);
    }

    /** 共用下載工具：manifest 中先於本檔載入，於呼叫時才取得（瀏覽器：全域；Node.js 測試：直接 require）。 */
    function resolveDownloadText() {
        var downloadBundle = root.__DS_DownloadText || ((
                // Stryker disable next-line ConditionalExpression,StringLiteral: 等價變異 — 守衛為真的替換只在沒有 require 的環境（載入順序錯誤的瀏覽器）才有差異，測試環境必有 require；typeof 永不回傳空字串
                typeof require !== 'undefined'
            ) && require('./download-text.js')) ||
            // Stryker disable next-line StringLiteral: 等價變異 — 缺件訊息只在載入順序錯誤時拋出，不會執行
            missingDependency('content/content-script.export.js 需要 content/download-text.js 先行載入');
        return downloadBundle.downloadText;
    }

    // Stryker disable next-line BlockStatement,CallExpression: 等價變異 — 缺少載入順序相依檔時拋錯，只在載入順序錯誤時被呼叫：manifest 先載入 content/download-text.js，Node.js 測試以 require 補上
    function missingDependency(message) { throw new Error(message); }

    /**
     * 觸發 Markdown 內容的下載。
     * @param {string} content
     */
    function downloadMarkdown(content) {
        // 產生含時間戳記的檔名
        var d = new Date();
        var pad = function (n) { return String(n).padStart(2, '0'); };
        var timestamp = d.getFullYear() + '' + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
        // Stryker disable next-line StringLiteral: 等價變異 — Blob 類型不影響存下的檔案：內容一律以 UTF-8 寫入，副檔名由檔名的 .md 決定
        var markdownMime = 'text/markdown;charset=utf-8';
        resolveDownloadText()(content, 'deepseek-chat-' + timestamp + '.md', markdownMime);
    }

    var api = {
        formatSystemTime: formatSystemTime,
        formatTimezoneOffset: formatTimezoneOffset,
        _buildMarkdownHeader: _buildMarkdownHeader,
        parseHtmlToMarkdown: parseHtmlToMarkdown,
        convertMessageNodeToMarkdown: convertMessageNodeToMarkdown,
        exportConversationToMarkdown: exportConversationToMarkdown,
        downloadMarkdown: downloadMarkdown
    };

    // 掛載至全域（瀏覽器）
    root.__DS_ContentExport = api;

    // Node.js require() 支援（供單元測試）
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
