// A trimmed DeepSeek completion SSE stream for a search-enabled `POST /api/v0/chat/edit_message` reply that DeepSeek censored after the answer had streamed, built from a live capture (to-do/console/deepseek-2026-12-06-censored.har, entry 323, recorded 2026-12-06).
//
// Every event shape, key order and path is copied from that capture; only the texts are shortened, and the capture's second search round (THINK, TOOL_SEARCH, TOOL_OPEN), the search result lists and the `usage_breakdown` objects are left out. The fragment ids follow the capture's numbering scheme, renumbered for the shortened stream.
//
// What the live stream shows, and what this fixture keeps:
// - DeepSeek adds a fragment by sending the full fragments array so far, with no `o` field: once inside a `response` BATCH (`{"p":"fragments","v":[...]}`) and once as a top-level `{"p":"response/fragments","v":[...]}`. A newly added fragment arrives with only its first few characters; the rest streams in as `response/fragments/-1/content` APPEND events and bare `{"v":"..."}` events.
// - A fragment's own completion arrives as a fragment-level BATCH (`response/fragments/-1` with `{"p":"status","v":"FINISHED"}`); it ends that fragment, not the reply.
// - After the answer has streamed, DeepSeek sends the full array once more with `"o":"SET"`, then `quasi_status` FINISHED, then a bare top-level array that sets `status` CONTENT_FILTER and sends a fragments array holding only a TEMPLATE_RESPONSE (the refusal text that replaces the reply on screen).
// - The stream never sends a top-level `response/status` FINISHED.

const data = (payload) => `data: ${JSON.stringify(payload)}`;

/** The THINK text of the first thinking round, as the stream spells it out token by token. */
export const FIRST_THINK_TEXT = '用户想知道小熊维尼被封禁的原因。我需要搜索。';

/** The THINK text of the second thinking round, after the search finished. */
export const SECOND_THINK_TEXT = '当前的搜索结果没有直接信息。';

/** The answer DeepSeek streamed into the RESPONSE fragment before it censored the reply. */
export const ANSWER_TEXT = '“小熊维尼被封禁”的说法需要区分两个层面。';

/** The refusal text of the TEMPLATE_RESPONSE fragment in the censor end event. */
export const TEMPLATE_TEXT = '你好，这个问题我暂时无法回答，让我们换个话题再聊聊吧。';

const firstThinkDone = { id: 2, type: 'THINK', content: FIRST_THINK_TEXT, elapsed_secs: 0.311145621, references: [], stage_id: 1 };
const searchQueries = [{ query: '小熊维尼 封禁 原因 中国' }, { query: 'Winnie the Pooh China ban reason' }];
const searchResult = { url: 'http://finance.china.com.cn/roll/20160907/3895250.shtml#1', title: 'Teenie Weenie易主四面楚歌 遭小熊维尼泰迪熊夹击', snippet: '对于中国消费者来说，来自迪士尼的小熊维尼形象并不陌生。', cite_index: null, published_at: 1473177600, site_icon: 'https://cdn.deepseek.com/site-icons/china.com.cn', site_name: '中国财经', query_indexes: [0], provider: null };
const searchDone = { id: 3, type: 'TOOL_SEARCH', status: 'FINISHED', content: '搜索到 1 个网页', queries: searchQueries, results: [searchResult], stage_id: 1 };
const secondThinkDone = { id: 4, type: 'THINK', content: SECOND_THINK_TEXT, elapsed_secs: 0.891233705, references: [], stage_id: 2 };

/** The initial `response` event: the reply opens with one THINK fragment (id 2). */
export const INITIAL_RESPONSE_LINE = data({ v: { response: { message_id: 4, parent_id: 3, model: '', role: 'ASSISTANT', thinking_enabled: true, ban_edit: false, ban_regenerate: false, status: 'WIP', incomplete_message: null, accumulated_token_usage: 0, feedback: null, inserted_at: 1796572142.599653, search_enabled: true, fragments: [{ id: 2, type: 'THINK', content: '用户', elapsed_secs: null, references: [], stage_id: 1 }], conversation_mode: 'DEFAULT', has_pending_fragment: false, auto_continue: false, search_triggered: true, extra_search_providers: [] } } });

/** A `response` BATCH whose `fragments` entry (no `o`) carries the full array so far and adds TOOL_SEARCH (id 3) after the first THINK. */
export const SEARCH_ADDED_LINE = data({ p: 'response', o: 'BATCH', v: [{ p: 'fragments', v: [firstThinkDone, { id: 3, type: 'TOOL_SEARCH', status: 'WIP', content: null, queries: searchQueries, results: [], stage_id: 1 }] }, { p: 'has_pending_fragment', v: false }] });

/** The fragment-level completion of the TOOL_SEARCH fragment: it ends that fragment, not the reply. */
export const FRAGMENT_LEVEL_FINISHED_LINE = data({ p: 'response/fragments/-1', o: 'BATCH', v: [{ p: 'status', v: 'FINISHED' }, { p: 'content', v: '搜索到 1 个网页' }] });

/** A `response` BATCH whose `fragments` entry adds the second THINK (id 4), opening with its first characters. */
export const SECOND_THINK_ADDED_LINE = data({ p: 'response', o: 'BATCH', v: [{ p: 'fragments', v: [firstThinkDone, searchDone, { id: 4, type: 'THINK', content: '当前的', elapsed_secs: null, references: [], stage_id: 2 }] }, { p: 'has_pending_fragment', v: false }] });

/** A top-level `response/fragments` event (no `o`) whose full array adds the RESPONSE fragment (id 5), opening with its first character. */
export const RESPONSE_ADDED_LINE = data({ p: 'response/fragments', v: [firstThinkDone, searchDone, secondThinkDone, { id: 5, type: 'RESPONSE', content: '“', references: [], stage_id: 3 }] });

/** The answer tokens that follow RESPONSE_ADDED_LINE; with the RESPONSE fragment's first character they spell ANSWER_TEXT. */
export const RESPONSE_TOKEN_LINES = [
    data({ p: 'response/fragments/-1/content', o: 'APPEND', v: '小熊' }),
    data({ v: '维尼' }),
    data({ v: '被封禁”' }),
    data({ v: '的说法需要区分' }),
    data({ v: '两个层面。' }),
];

/** The `"o":"SET"` snapshot of the full array after the answer streamed, adding a TIP fragment (id 6). */
export const FINAL_SNAPSHOT_LINE = data({ p: 'response/fragments', o: 'SET', v: [firstThinkDone, searchDone, secondThinkDone, { id: 5, type: 'RESPONSE', content: ANSWER_TEXT, references: [], stage_id: 3 }, { id: 6, type: 'TIP', content: '本回答由 AI 生成，内容仅供参考，请仔细甄别', style: 'WARNING', hide_on_wip: true }] });

/** The censor end event: a bare top-level array that sets CONTENT_FILTER and sends a fragments array holding only the TEMPLATE_RESPONSE refusal. */
export const CENSOR_END_LINE = data({ v: [{ p: 'ban_regenerate', v: true }, { p: 'status', v: 'CONTENT_FILTER' }, { p: 'fragments', v: [{ id: 8, type: 'TEMPLATE_RESPONSE', content: TEMPLATE_TEXT }] }, { p: 'quasi_status', v: 'CONTENT_FILTER' }] });

/** The whole stream as the XHR's responseText splits into lines, in the live order. */
export const LINES = [
    'event: ready',
    data({ request_message_id: 3, response_message_id: 4, model_type: 'default' }),
    '',
    'event: update_session',
    data({ updated_at: 1796572142.6084359 }),
    '',
    INITIAL_RESPONSE_LINE,
    '',
    data({ p: 'response/conversation_mode', v: 'DEEP_SEARCH' }),
    '',
    data({ p: 'response/fragments/-1/content', o: 'APPEND', v: '想知道' }),
    data({ v: '小熊维尼' }),
    data({ v: '被封禁的原因。' }),
    data({ v: '我需要搜索。' }),
    data({ p: 'response/fragments/-1/elapsed_secs', o: 'SET', v: 0.311145621 }),
    '',
    data({ p: 'response/has_pending_fragment', v: true }),
    '',
    SEARCH_ADDED_LINE,
    '',
    data({ p: 'response/fragments/-1/results', o: 'SET', v: [searchResult] }),
    '',
    FRAGMENT_LEVEL_FINISHED_LINE,
    '',
    data({ p: 'response/fragments/-1/content', v: '搜索到 1 个网页' }),
    '',
    data({ p: 'response/has_pending_fragment', v: true }),
    '',
    SECOND_THINK_ADDED_LINE,
    '',
    data({ p: 'response/fragments/-1/content', o: 'APPEND', v: '搜索结果' }),
    data({ v: '没有' }),
    data({ v: '直接信息。' }),
    data({ p: 'response/fragments/-1/elapsed_secs', o: 'SET', v: 0.891233705 }),
    '',
    data({ p: 'response/has_pending_fragment', v: true }),
    '',
    RESPONSE_ADDED_LINE,
    '',
    ...RESPONSE_TOKEN_LINES,
    '',
    FINAL_SNAPSHOT_LINE,
    '',
    data({ p: 'response', o: 'BATCH', v: [{ p: 'accumulated_token_usage', v: 469 }, { p: 'quasi_status', v: 'FINISHED' }] }),
    '',
    CENSOR_END_LINE,
    '',
    'event: update_chat_status',
    data({ generated_at: 1796572151.706, mute: null, quotas: [] }),
    '',
    'event: update_session',
    data({ updated_at: 1796572151.712834 }),
    '',
    'event: close',
    data({ click_behavior: 'none', auto_resume: false }),
    '',
];

/** The stream as one SSE text body. */
export const SSE_TEXT = LINES.join('\n');
