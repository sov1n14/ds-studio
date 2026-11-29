/**
 * 情境（content script 接線）：一個 chat-map 寫入（BIND）仍被 SW 持住時，使用者切換顯示中的群組（在新對話頁選群組，或導覽到另一個對話）；按 Enter 送出的前綴必須是浮動選單此刻顯示的群組，不得沿用前一個群組的前綴。
 *
 * 需求：docs/FEATURES.md「Conversation-Bound Prompt Groups」（切換對話時下拉選單跟著切到綁定的群組；新對話送出第一則訊息後綁定所選群組）與「In-Page Quick Switch Overlay」（浮動選單選的群組就是使用中的群組）。推得的規則：浮動選單顯示的群組與送出的前綴一致；顯示空白選項時送出不帶任何群組；即使另一個對話的 BIND 仍在寫入中也一樣。
 *
 * 時序控制：SW chat-map writer 替身持住指定數量的 BIND，直到測試放行；content script 的 chat-map 讀取排在未完成的寫入之後，所以持有期間任何要讀設定的流程都會卡住。持有的 BIND 只是把時間窗撐開，讓競態可重現。導覽方式依頁面實際行為：頁面自己的 pushState（不送 popstate），再由 body DOM 變動讓 body 觀察器發現網址已換；不直接呼叫 handleChatChange。
 *
 * 只斷言持有期間的送出與顯示；放行後只斷言 SW 提交的對應表。對照組（不持住 BIND）證明持有是造成差異的原因。
 *
 * 支架：content script 載入、持住 BIND 的 SW chat-map writer 替身、storage 延遲、觀察器保留、每個案例的建立與清理，以及只模擬信任邊界的說明，都在共用的 test/helpers/chat-binding-scenario-harness.js；本檔只保留本情境的對話 UUID、種子資料與步驟。
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
    NEW_CHAT, chatPath, A, B, G, BLANK, settleUntilQuiet, storedMap, heldBinds, heldMessages, holdNextBinds, releaseHeldBind, waitForHeldBind,
    seedPresets, seedChatMap, appendHeader, cs, loadContentScript, navigate, shownValue, clickOption, pressEnter, setUpCase, tearDownCase,
} from '../helpers/chat-binding-scenario-harness.js';

const X = 'cccccccc-3333-3333-3333-333333333333';
const Y = 'dddddddd-4444-4444-4444-444444444444';

/** 寫入 A、B、G 三個各有前綴的群組，作用中群組為 A，全域提示關閉，以及初始 chat-map。 */
async function seed({ map = {} } = {}) {
    await seedPresets({ [StorageManager.KEYS.ACTIVE_PRESET_ID]: A.id });
    await seedChatMap(map);
}

/** 在新對話頁載入，選 G 並送出第一則訊息，導覽到建立的對話 X；hold 為 true 時 X 的自動綁定 BIND 被持住。map 是載入前的 chat-map；回傳浮動選單。 */
async function sendFromNewChatAndOpenCreatedChat({ hold, map } = {}) {
    await seed({ map });
    appendHeader();
    const overlay = await loadContentScript(NEW_CHAT);
    clickOption(overlay, G.id);
    await settleUntilQuiet();
    holdNextBinds(hold ? 1 : 0);
    const first = pressEnter('first message');
    expect(first.value, 'precondition: the first send on the new-chat page carries the picked G').toContain(G.content);
    navigate(chatPath(X));
    if (hold) {
        await waitForHeldBind('the created chat X');
        expect(heldMessages[0], 'precondition: the held BIND is the auto-bind of the created chat X to G').toMatchObject({ uuid: X, presetId: G.id });
    } else {
        await settleUntilQuiet();
        expect(storedMap[X], 'precondition (control): with no hold, the created chat X binds to G').toBe(G.id);
    }
    return overlay;
}

/** 回到新對話頁並選 B，等到頁面安靜；回傳 Enter 送出的元素。 */
async function pickBOnNewChatAndSend(overlay, { held }) {
    navigate(NEW_CHAT);
    await settleUntilQuiet();
    expect(cs.state.currentChatUuid, 'precondition: the body observer detected the move to the new-chat page').toBeFalsy();
    clickOption(overlay, B.id);
    await settleUntilQuiet();
    expect(heldBinds.length, held ? 'precondition: the BIND is still held when Enter is pressed' : 'precondition (control): no BIND is held').toBe(held ? 1 : 0);
    return pressEnter('message after picking B');
}

/** 從新對話頁送出後、X 的 BIND 持住時導覽到 Y，等到頁面安靜；回傳 Y 上 Enter 送出的元素。 */
async function openChatYAndSend() {
    navigate(chatPath(Y));
    await settleUntilQuiet();
    expect(cs.state.currentChatUuid, 'precondition: the body observer detected the move to chat Y').toBe(Y);
    expect(heldBinds.length, 'precondition: the BIND of X is still held when Enter is pressed on Y').toBe(1);
    return pressEnter('message on Y');
}

// settleUntilQuiet 每輪至少 250 ms，一個案例會跑好幾輪，所以放寬逾時。
describe('the sent prefix follows the shown group while a chat-map BIND is held', { timeout: 30000 }, () => {
    beforeEach(() => setUpCase());
    afterEach(() => tearDownCase());

    // 案例 1：建立的 X 的自動綁定 BIND 被持住時，回到新對話頁選 B；送出必須帶 B，不得帶上一個群組 G。
    it('auto-bind BIND of created chat X held: B picked on the new-chat page is shown and sent', async () => {
        const overlay = await sendFromNewChatAndOpenCreatedChat({ hold: true });

        const sent = await pickBOnNewChatAndSend(overlay, { held: true });

        expect.soft(sent.value, 'the overlay shows B on the new-chat page, so the send must carry B even while the BIND of X is held').toContain(B.content);
        expect.soft(sent.value, 'the overlay shows B on the new-chat page, so the send must not carry the previous group G').not.toContain(G.content);
        expect.soft(shownValue(overlay), 'the overlay shows the picked B while the BIND of X is held').toBe(B.id);
    });

    // 案例 2：在綁 A 的 X 上手動改選 G（BIND 被持住），到新對話頁選 B；送出必須帶 B，不得帶 X 原本的 A。
    it('manual BIND on chat X held: B picked on the new-chat page is shown and sent', async () => {
        await seed({ map: { [X]: A.id } });
        appendHeader();
        const overlay = await loadContentScript(chatPath(X));
        expect(shownValue(overlay), 'precondition: chat X bound to A shows A on load').toBe(A.id);
        holdNextBinds(1);
        clickOption(overlay, G.id);
        await waitForHeldBind('picking G on chat X');
        expect(heldMessages[0], 'precondition: the held BIND is the manual bind of X to G').toMatchObject({ uuid: X, presetId: G.id });

        const sent = await pickBOnNewChatAndSend(overlay, { held: true });

        expect.soft(sent.value, 'the overlay shows B on the new-chat page, so the send must carry B even while the BIND of X is held').toContain(B.content);
        expect.soft(sent.value, 'the overlay shows B on the new-chat page, so the send must not carry the group A that X showed on load').not.toContain(A.content);
        expect.soft(shownValue(overlay), 'the overlay shows the picked B while the BIND of X is held').toBe(B.id);
    });

    // 案例 3：X 的自動綁定 BIND 被持住時，使用者打開未綁定的 Y；Y 顯示空白選項，送出不得帶新對話頁的 G。放行後 X 綁 G、Y 仍未綁定。
    it('auto-bind BIND of created chat X held: a send on unbound chat Y carries no group', async () => {
        const overlay = await sendFromNewChatAndOpenCreatedChat({ hold: true });

        const sent = await openChatYAndSend();

        expect.soft(sent.value, 'unbound Y shows no group, so a send on Y must carry no group even while the BIND of X is held').not.toContain('PREFIX-');
        expect.soft(shownValue(overlay), 'unbound Y shows the blank option while the BIND of X is held').toBe(BLANK);
        releaseHeldBind();
        await settleUntilQuiet();
        expect(storedMap[X], 'the held BIND commits X to G').toBe(G.id);
        expect(storedMap[Y], 'Y was opened by hand and stays unbound').toBeUndefined();
    });

    // 案例 4：同上，但 Y 已綁定 B；送出必須帶 B，不得帶新對話頁的 G。
    it('auto-bind BIND of created chat X held: a send on chat Y bound to B carries B', async () => {
        const overlay = await sendFromNewChatAndOpenCreatedChat({ hold: true, map: { [Y]: B.id } });

        const sent = await openChatYAndSend();

        expect.soft(sent.value, 'Y is bound to B, so a send on Y must carry B even while the BIND of X is held').toContain(B.content);
        expect.soft(sent.value, 'Y is bound to B, so a send on Y must not carry the new-chat page group G').not.toContain(G.content);
        expect.soft(shownValue(overlay), 'Y bound to B shows B while the BIND of X is held').toBe(B.id);
    });

    // 案例 5（對照組，現行程式應為綠燈）：與案例 1 相同步驟但不持住 BIND；送出帶 B，證明持有是造成差異的原因。
    it('control, no BIND held: B picked on the new-chat page after the created chat X is shown and sent', async () => {
        const overlay = await sendFromNewChatAndOpenCreatedChat({ hold: false });

        const sent = await pickBOnNewChatAndSend(overlay, { held: false });

        expect.soft(sent.value, 'the overlay shows B on the new-chat page, so the send carries B').toContain(B.content);
        expect.soft(sent.value, 'the send does not carry the previous group G').not.toContain(G.content);
        expect.soft(shownValue(overlay), 'the overlay shows the picked B').toBe(B.id);
    });
});
