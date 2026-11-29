/**
 * 情境（content script 接線）：建立聊天 X 的自動綁定 BIND 仍被持有、使用者已手動開啟未綁定聊天 Y 時，使用者從另一個分頁的 popup 切換裝置層級的全域提示開關；Y 上的送出要立刻依新開關決定是否帶全域提示，不得沿用新對話頁留下的舊值。
 *
 * 需求：docs/ARCHITECTURE.md「Global prompt toggle subordination」（沒有顯示中的群組時，由裝置層級 globalPromptEnabled 決定；該鍵變更時重算，使顯示與注入結果一致）與 docs/FEATURES.md「Global Prompt」（未選群組時開關回退到裝置層級狀態）。Y 未綁定且浮動選單顯示空白選項（前置條件），所以裝置層級開關決定 Y 的全域提示。
 *
 * 為何要切換開關：切換前新對話頁留下的狀態與 Y 應有的狀態一致，送出看不出差別；切換後兩者分歧，Y 的送出才能分辨是依新開關還是沿用舊值。兩個方向都測：只把旗標強制關掉的修正無法通過「開」的案例。
 *
 * 時序控制：案例持住第一個 BIND，也就是 X 的自動綁定；持有期間 Y 的流程排在它之後，維持進行中。
 *
 * 支架在共用的 test/helpers/chat-binding-scenario-harness.js；本檔只保留本情境的對話 UUID、種子資料與步驟。
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { setPathname } from '../helpers/set-pathname.js';
import {
    NEW_CHAT, chatPath, A, G, BLANK, settleUntilQuiet, storedMap, heldBinds, holdNextBinds, releaseHeldBind, waitForHeldBind, seedPresets, seedChatMap,
    appendHeader, cs, loadContentScript, shownValue, clickOption, pressEnter, setUpCase, tearDownCase,
} from '../helpers/chat-binding-scenario-harness.js';

const CREATED = 'cccccccc-3333-3333-3333-333333333333';
const OTHER = 'dddddddd-4444-4444-4444-444444444444';
// 共用 harness 的 G 沒有自己的 globalPromptEnabled 欄位，視為開啟；G_GLOBAL_OFF 關閉自己的全域提示開關。
const G_GLOBAL_OFF = { ...G, globalPromptEnabled: false };
const GLOBAL_PROMPT = 'GLOBAL-INSTRUCTION';

async function seed({ presets, settings }) {
    await seedPresets(settings, presets);
    await seedChatMap();
}

/** 追蹤流程 promise 是否已結束，不讓它的 rejection 外洩。 */
function track(flow) {
    const tracked = { done: false };
    tracked.promise = flow.then(() => { tracked.done = true; }, () => { tracked.done = true; });
    return tracked;
}

/** 依 isExpected 斷言送出的訊息帶或不帶全域提示。 */
const expectGlobalPrompt = (sent, isExpected, message) => (isExpected ? expect(sent.value, message).toContain(GLOBAL_PROMPT) : expect(sent.value, message).not.toContain(GLOBAL_PROMPT));

// settleUntilQuiet 每輪至少 250 ms，一個案例會跑好幾輪，所以放寬單一案例逾時。
describe('a device-level global prompt toggle reaches unbound chat Y while the auto-bind BIND of another chat is held', { timeout: 30000 }, () => {
    beforeEach(() => setUpCase());
    afterEach(() => tearDownCase());

    // 新對話頁選的群組 G 與裝置層級開關一開始一致（同為開或同為關）；使用者在未綁定的 Y 上、X 的 BIND 仍被持有時，從另一個分頁沒有作用中群組的 popup 把裝置層級開關切到相反值。
    it.each([
        { direction: 'off', picked: G, isOnBefore: true, isOnAfter: false },
        { direction: 'on', picked: G_GLOBAL_OFF, isOnBefore: false, isOnAfter: true },
    ])('device-level global prompt turned $direction on unbound Y while the BIND of X is held: a send on Y follows the new flag before the BIND is released and after Y settles', async ({ picked, isOnBefore, isOnAfter }) => {
        await seed({ presets: [A, picked], settings: { [StorageManager.KEYS.ACTIVE_PRESET_ID]: A.id, globalPromptEnabled: isOnBefore, [StorageManager.KEYS.GLOBAL_DEFAULT_PROMPT]: GLOBAL_PROMPT } });
        appendHeader();
        const overlay = await loadContentScript(NEW_CHAT);
        clickOption(overlay, picked.id);
        await settleUntilQuiet();
        holdNextBinds(1);
        const first = pressEnter('first message');
        expect(first.value, `precondition: the first send on the new chat carries ${picked.id}`).toContain(picked.content);
        expectGlobalPrompt(first, isOnBefore, `precondition: the global prompt of ${picked.id} matches the device-level flag before the toggle`);
        setPathname(chatPath(CREATED));
        const createdFlow = track(cs.handleChatChange());
        await waitForHeldBind('the created chat');

        // 使用者手動開啟未綁定的 Y。
        setPathname(chatPath(OTHER));
        const otherFlow = track(cs.handleChatChange());
        await settleUntilQuiet();
        expect(shownValue(overlay), 'precondition: unbound Y shows the blank option, so the device-level flag decides its global prompt').toBe(BLANK);
        expectGlobalPrompt(pressEnter('message on Y before the toggle'), isOnBefore, 'precondition: before the toggle, a send on unbound Y follows the device-level flag');

        // 另一個分頁沒有作用中群組的 popup 寫入裝置層級開關，如 popup.toggles.js 所做。
        await StorageManager.saveGlobalPromptEnabled(isOnAfter);
        await settleUntilQuiet();
        expect(heldBinds.length, 'precondition: the BIND of X is still held after the toggle').toBe(1);
        expect(otherFlow.done, 'precondition: the flow of Y waits behind the held BIND of X').toBe(false);
        expect(shownValue(overlay), 'precondition: Y still shows the blank option after the toggle').toBe(BLANK);
        expectGlobalPrompt(pressEnter('message on Y while the BIND of X is held'), isOnAfter, `the device-level global prompt was turned ${isOnAfter ? 'on' : 'off'} and unbound Y shows no group, so a send on Y must follow the new flag at once, even while the BIND of another chat is held`);

        releaseHeldBind();
        await createdFlow.promise;
        await otherFlow.promise;
        await settleUntilQuiet();
        expect(storedMap[CREATED], 'X ends bound to the group sent on the new-chat page').toBe(picked.id);
        expect(storedMap[OTHER], 'Y was opened by hand and stays unbound').toBeUndefined();
        expectGlobalPrompt(pressEnter('message on Y after it settles'), isOnAfter, 'once Y settles, a send on unbound Y follows the new device-level flag');
        expect(shownValue(overlay), 'Y ends on the blank option').toBe(BLANK);
    });
});
