/**
 * DS studio — XHR Hook (main world script)
 * Loaded by the manifest.json content_scripts entry with "world": "MAIN" and "run_at": "document_start", so it patches XMLHttpRequest and fetch before any page script runs.
 * Intercepts /api/v0/chat/completion, /api/v0/chat/edit_message and /api/v0/chat/regenerate XHR requests and parses SSE fragments.
 * A regenerate request body carries no prompt: its promptText comes from the earlier intercepted request on this page whose body carried a prompt and whose stream's ready event named the same (chat_session_id, request_message_id) pair, or is null when no such request exists.
 * Reads the /api/v0/chat_session/create response (XHR and fetch) and posts DSS_CHAT_CREATE_DETECTED { createdSessionId }.
 * Reads the /api/v0/chat/completion request body (XHR and fetch) and posts DSS_CHAT_COMPLETION_DETECTED { chatSessionId }.
 * Buffers every created session id (deduplicated) and the latest authorization token; when the isolated world posts the replay request at init, re-posts DSS_CHAT_CREATE_DETECTED for each buffered id and DSS_AUTH_CAPTURED for the latest token. Completions and fragment-complete messages are never buffered or replayed.
 * Depends on SseParser (sse-parser.js) loaded before it in the same manifest entry; the message type strings are inlined, see MESSAGE_TYPES below.
 */
(function () {
    'use strict';

    if (window.__dssIsCensorXhrHookInstalled) return;
    window.__dssIsCensorXhrHookInstalled = true;

    // postMessage 型別：本檔於 document_start 載入，看不到型別表，故內嵌；每個值必須與 utils/temporary-chat-message-types.js 中同名鍵的值一致
    var MESSAGE_TYPES = {
        CHAT_CREATE: 'DSS_CHAT_CREATE_DETECTED',
        CHAT_COMPLETION: 'DSS_CHAT_COMPLETION_DETECTED',
        FRAGMENT_COMPLETE: 'DSS_FRAGMENT_COMPLETE',
        AUTH_CAPTURED: 'DSS_AUTH_CAPTURED',
    };

    // isolated world 初始化時發出的重播請求型別（必須與 content/temporary-chat-delete.js 的 REPLAY_REQUEST_TYPE 一致）
    var REPLAY_REQUEST_TYPE = 'DSS_MAIN_WORLD_REPLAY_REQUEST';

    var originalOpen = XMLHttpRequest.prototype.open;
    var originalSend = XMLHttpRequest.prototype.send;
    var originalSetRequestHeader = XMLHttpRequest.prototype.setRequestHeader;
    var lastCapturedAuth = null;
    // 本文件內觀察到的 create session id（去重、保留觀察順序），供 isolated world 載入較晚時重播
    var seenCreatedSessionIds = new Set();
    // 已完成請求的 prompt，以 buildPromptKey 的鍵記錄（找回規則見檔頭）
    var promptsByRequestKey = new Map();

    // 需攔截的端點路徑清單：一般補全、訊息編輯與重新產生回覆均使用相同的 SSE 回應格式
    var INTERCEPTED_ENDPOINTS = ['/api/v0/chat/completion', '/api/v0/chat/edit_message', '/api/v0/chat/regenerate'];

    // 新對話建立 API 端點（必須與 temporary-chat-constants.js 中的值一致）
    var CREATE_ENDPOINT = '/api/v0/chat_session/create';

    // 補全 API 端點：請求主體的 chat_session_id 標示訊息所屬的對話
    var COMPLETION_ENDPOINT = '/api/v0/chat/completion';

    /** 回傳 URL 所對應的端點名稱，若不在攔截清單中則回傳 null */
    function getMatchedEndpoint(url) {
        if (!url) { return null; }
        for (var i = 0; i < INTERCEPTED_ENDPOINTS.length; i++) {
            if (url.includes(INTERCEPTED_ENDPOINTS[i])) {
                return INTERCEPTED_ENDPOINTS[i];
            }
        }
        return null;
    }

    function isCreateUrl(url) { return !!url && url.includes(CREATE_ENDPOINT); }

    function isCompletionUrl(url) { return !!url && url.includes(COMPLETION_ENDPOINT); }

    /** 將字串請求主體剖析為物件；非字串或非 JSON 時回傳空物件 */
    function parseJsonBody(body) {
        try {
            var parsed = JSON.parse(typeof body === 'string' ? body : '{}');
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch (e) {
            return {};
        }
    }

    /** 由補全請求主體取出所屬對話 id；缺少時回傳 null */
    function readChatSessionId(body) {
        var id = parseJsonBody(body).chat_session_id;
        return typeof id === 'string' && id ? id : null;
    }

    /** 由 SSE 的 ready 事件資料行取出 request_message_id（回覆所回應的使用者訊息）；其他行或格式不符回傳 null */
    function readRequestMessageId(line) {
        if (!line || !line.startsWith('data: ')) { return null; }
        var id = parseJsonBody(line.slice(6)).request_message_id;
        return typeof id === 'number' ? id : null;
    }

    /** 組合 prompt 對照鍵；訊息 id 只在單一對話內唯一，故須帶對話 id，任一部分缺少時回傳 null */
    function buildPromptKey(chatSessionId, requestMessageId) {
        if (typeof chatSessionId !== 'string' || !chatSessionId || requestMessageId === null) { return null; }
        return chatSessionId + ':' + requestMessageId;
    }

    /** 記錄請求主體帶來的 prompt；鍵或 prompt 缺少時不記錄 */
    function rememberPrompt(promptKey, promptText) {
        if (promptKey === null || promptText === null) { return; }
        promptsByRequestKey.set(promptKey, promptText);
    }

    /** 以鍵找回先前記錄的 prompt（規則見檔頭） */
    function lookupPrompt(promptKey) {
        if (promptKey === null || !promptsByRequestKey.has(promptKey)) { return null; }
        return promptsByRequestKey.get(promptKey);
    }

    /** 由 create 回應物件取出新建立的 session id（data.biz_data.chat_session.id）；格式不符回傳 null */
    function extractCreatedSessionId(payload) {
        var session = payload && payload.data && payload.data.biz_data && payload.data.biz_data.chat_session;
        var id = session && session.id;
        return typeof id === 'string' && id ? id : null;
    }

    /** create 回應無法取得 session id：不通知（寧可漏標，也不可誤刪使用者資料） */
    function warnUnreadableCreate(err) {
        console.warn('[DSS] censor-xhr-hook: chat_session/create response carries no session id; the session will not be marked temporary', err === undefined ? '' : err);
    }

    /** 通知 isolated world 一個新建立的 session id（即時通知與重播共用同一訊息格式） */
    function postCreatedSession(createdSessionId) {
        window.postMessage({ type: MESSAGE_TYPES.CHAT_CREATE, createdSessionId: createdSessionId }, '*');
    }

    /** 通知 isolated world 擷取到的 authorization token（即時通知與重播共用同一訊息格式） */
    function postAuthCaptured(authorization) {
        window.postMessage({ type: MESSAGE_TYPES.AUTH_CAPTURED, authorization: authorization }, '*');
    }

    /** 以 create 回應物件記錄並通知 isolated world 新建立的 session id */
    function notifyCreatedSession(payload) {
        var createdSessionId = extractCreatedSessionId(payload);
        if (!createdSessionId) { warnUnreadableCreate(); return; }
        seenCreatedSessionIds.add(createdSessionId);
        postCreatedSession(createdSessionId);
    }

    /** 通知 isolated world 補全請求所屬的對話 id */
    function notifyCompletion(chatSessionId) {
        window.postMessage({ type: MESSAGE_TYPES.CHAT_COMPLETION, chatSessionId: chatSessionId }, '*');
    }

    /** 讀取 XHR 的 JSON 回應（依 responseType 取 response 或 responseText），不影響頁面自身的讀取 */
    function readXhrJson(xhr) {
        if (xhr.responseType === 'json') { return xhr.response; }
        return JSON.parse(xhr.responseText);
    }

    /** 於同一個 XHR 物件的 load 事件讀取 create 回應 */
    function observeXhrCreate(xhr) {
        xhr.addEventListener('load', function () {
            try {
                notifyCreatedSession(readXhrJson(xhr));
            } catch (err) {
                warnUnreadableCreate(err);
            }
        });
    }

    /** 以 response.clone() 讀取 fetch 的 create 回應，頁面拿到的原始 response 主體不被消耗 */
    function observeFetchCreate(responsePromise) {
        Promise.resolve(responsePromise)
            .then(function (response) { return response.clone().json(); })
            .then(notifyCreatedSession, warnUnreadableCreate);
    }

    /** 由 fetch 參數取出補全請求主體並通知；主體位於 Request 物件時以 clone() 非同步讀取 */
    function notifyFetchCompletion(resource, init) {
        if (init && init.body !== undefined) {
            notifyCompletion(readChatSessionId(init.body));
            return;
        }
        if (resource && typeof resource.clone === 'function') {
            resource.clone().text()
                .then(function (text) { notifyCompletion(readChatSessionId(text)); })
                .catch(function () { notifyCompletion(null); });
            return;
        }
        notifyCompletion(null);
    }

    XMLHttpRequest.prototype.open = function (method, url) {
        this._dssUrl = typeof url === 'string' ? url : (url ? url.toString() : '');
        return originalOpen.apply(this, arguments);
    };

    XMLHttpRequest.prototype.send = function (body) {
        var xhr = this;
        if (isCreateUrl(xhr._dssUrl)) { observeXhrCreate(xhr); }
        if (isCompletionUrl(xhr._dssUrl)) { notifyCompletion(readChatSessionId(body)); }

        // 僅攔截列於 INTERCEPTED_ENDPOINTS 的端點，其餘請求直接放行
        var matchedEndpoint = getMatchedEndpoint(xhr._dssUrl);
        if (!matchedEndpoint) {
            return originalSend.apply(xhr, arguments);
        }

        var state = SseParser.createState();
        var buffer = '';
        var requestMessageId = null;

        // 剖析請求主體以取得 chat_session_id 與 prompt，作為重新整理定位锚點
        var parsedBody = parseJsonBody(body);
        var reqChatSessionId = parsedBody.chat_session_id || null;
        var reqPromptText = typeof parsedBody.prompt === 'string' ? parsedBody.prompt : null;

        xhr.addEventListener('readystatechange', function () {
            if (xhr.readyState >= 3 && xhr.responseText) {
                var newData = xhr.responseText.substring(buffer.length);
                buffer = xhr.responseText;

                var lines = newData.split('\n');
                for (var i = 0; i < lines.length; i++) {
                    // ready 事件位於回覆開始之前，故只在回覆開始前讀取 request_message_id
                    if (requestMessageId === null && !state.started) { requestMessageId = readRequestMessageId(lines[i]); }
                    SseParser.parseLine(state, lines[i]);
                }

                var shouldDispatch =
                    xhr.readyState === 4 &&
                    state.messageId &&
                    state.fragments &&
                    state.started;

                if (shouldDispatch) {
                    var promptKey = buildPromptKey(reqChatSessionId, requestMessageId);
                    rememberPrompt(promptKey, reqPromptText);
                    window.postMessage({
                        type: MESSAGE_TYPES.FRAGMENT_COMPLETE,
                        messageId: state.messageId,
                        fragments: state.fragments,
                        thinkingElapsedSecs: state.thinkingElapsedSecs,
                        censored: state.censored,
                        aborted: !state.finished,
                        chatSessionId: reqChatSessionId,
                        promptText: reqPromptText !== null ? reqPromptText : lookupPrompt(promptKey),
                    }, '*');
                    state.messageId = null;
                }
            }
        });

        return originalSend.apply(xhr, arguments);
    };

    // 攔截 setRequestHeader 以擷取 authorization token（適用於所有 XHR 請求）
    XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
        if (name.toLowerCase() === 'authorization' && value !== lastCapturedAuth) {
            lastCapturedAuth = value;
            postAuthCaptured(value);
        }
        return originalSetRequestHeader.apply(this, arguments);
    };


    // 攔截 window.fetch 以讀取建立回應與補全請求（DeepSeek 可能使用 fetch 而非 XHR）
    var originalFetch = window.fetch;
    window.fetch = function (resource, init) {
        var url = typeof resource === 'string'
            ? resource
            : (resource && typeof resource.url === 'string' ? resource.url : '');
        if (isCompletionUrl(url)) { notifyFetchCompletion(resource, init); }
        var responsePromise = originalFetch.apply(this, arguments);
        if (isCreateUrl(url)) { observeFetchCreate(responsePromise); }
        return responsePromise;
    };

    /** 是否為同源、來自本視窗（isolated world 與頁面共用同一個 window）的重播請求 */
    function isReplayRequest(event) {
        return event.source === window &&
            event.origin === window.location.origin &&
            !!event.data && event.data.type === REPLAY_REQUEST_TYPE;
    }

    /** 重播已記錄的狀態（重播內容見檔頭） */
    function replayBufferedState() {
        seenCreatedSessionIds.forEach(postCreatedSession);
        if (lastCapturedAuth !== null) { postAuthCaptured(lastCapturedAuth); }
    }

    // isolated world 於 document_end 才載入，頁面載入初期已送出的訊息它收不到，故由其初始化時請求重播
    window.addEventListener('message', function (event) {
        if (!isReplayRequest(event)) { return; }
        try {
            replayBufferedState();
        } catch (err) {
            console.error('[DSS] censor-xhr-hook replay:', err);
        }
    });
})();
