/**
 * 情境（content script 接線）：使用者在新對話頁選群組 G 並送出第一則訊息，網址移到 DeepSeek 建立的對話 X；X 的綁定流程才剛發出第一個 storage 讀取，使用者就點回新對話頁。
 *
 * 需求：docs/FEATURES.md「Conversation-Bound Prompt Groups」（新對話送出第一則訊息後，自動把當時選的群組綁到新對話 UUID；切換對話時下拉選單切到綁定的群組）與 docs/spec/01-prompt-system.md「UUID Conversation-Bound Prompt Groups」（Auto-binding on first message：送出時在無 UUID 頁面所選的群組綁到新 UUID；New tab isolation：新對話頁顯示空白，或仍存在的釘選群組）。推得的規則：送出當下所選的 G 屬於 X，使用者離開 X 的時機不得讓 X 失去綁定；回到的新對話頁是另一個新對話，顯示空白（或釘選群組），送出不帶 G；重新打開 X 時顯示 G，送出帶 G。
 *
 * 時序控制：storage 替身讓每次讀取延遲固定時間才交付，並依發出讀取時的 pathname 計數；測試等到 X 的路徑上出現第一個讀取（X 的綁定流程已開始、尚未讀完）就導覽回新對話頁。導覽方式依頁面實際行為：頁面自己的 pushState（不送 popstate），再由 body DOM 變動讓 body 觀察器發現網址已換；不直接呼叫 handleChatChange。
 *
 * 回到新對話頁後的送出會讓 DeepSeek 建立另一個對話 Z，所以測試接著導覽到 Z，再重新打開 X；否則重新打開 X 會被當成第二次送出建立的對話。
 *
 * 支架：content script 載入、SW chat-map writer 替身、依路徑計數的 storage 延遲、觀察器保留、每個案例的建立與清理，以及只模擬信任邊界的說明，都在共用的 test/helpers/chat-binding-scenario-harness.js；本檔只保留本情境的對話 UUID、種子資料與步驟。
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
    NEW_CHAT, chatPath, A, G, BLANK, wait, settleUntilQuiet, storedMap, readsOnPath, seedPresets, seedChatMap,
    appendHeader, cs, loadContentScript, navigate, shownValue, clickOption, pressEnter, setUpCase, tearDownCase,
} from '../helpers/chat-binding-scenario-harness.js';

const X = 'cccccccc-3333-3333-3333-333333333333';
const Z = 'eeeeeeee-5555-5555-5555-555555555555';

/** 寫入 A、B、G 三個各有前綴的群組，作用中群組為 A，全域提示關閉，chat-map 為空；pinned 為釘選群組 id 或空字串。 */
async function seed({ pinned = '' } = {}) {
    await seedPresets({ [StorageManager.KEYS.ACTIVE_PRESET_ID]: A.id, [StorageManager.KEYS.PINNED_PRESET_ID]: pinned });
    await seedChatMap();
}

/** 等到 pathname 上出現第一個 storage 讀取；逾時則拋錯。 */
async function waitForFirstReadOn(pathname) {
    for (let i = 0; i < 3000 && !readsOnPath[pathname]; i++) await wait(0);
    if (!readsOnPath[pathname]) throw new Error(`waitForFirstReadOn: the content script issued no storage read on ${pathname}.`);
}

/** 在新對話頁選 G 並送出，導覽到建立的 X，等 X 的綁定流程發出第一個讀取就導覽回新對話頁，等到頁面安靜；回傳浮動選單。 */
async function sendWithGThenLeaveCreatedChatEarly({ pinned }) {
    await seed({ pinned });
    appendHeader();
    const overlay = await loadContentScript(NEW_CHAT);
    expect(shownValue(overlay), 'precondition: the new-chat page shows the pinned group, or the blank option with no pin, on load').toBe(pinned || BLANK);
    clickOption(overlay, G.id);
    await settleUntilQuiet();
    expect(shownValue(overlay), 'precondition: G is shown on the new-chat page before the send').toBe(G.id);
    const first = pressEnter('first message');
    expect(first.value, 'precondition: the first send on the new-chat page carries the picked G').toContain(G.content);

    navigate(chatPath(X));
    await waitForFirstReadOn(chatPath(X));
    expect(storedMap[X], 'precondition: X is not bound yet when the user leaves it').toBeUndefined();
    navigate(NEW_CHAT);
    await settleUntilQuiet();
    expect(cs.state.currentChatUuid, 'precondition: the body observer detected the move back to the new-chat page').toBeFalsy();
    return overlay;
}

/** 在回到的新對話頁送出，DeepSeek 建立 Z；導覽到 Z，再重新打開 X，等到頁面安靜。回傳新對話頁上 Enter 送出的元素。 */
async function sendOnNewChatThenReopenX() {
    const sentOnNewChat = pressEnter('second new chat');
    navigate(chatPath(Z));
    await settleUntilQuiet();
    expect(cs.state.currentChatUuid, 'precondition: the body observer detected the move to the second created chat Z').toBe(Z);
    navigate(chatPath(X));
    await settleUntilQuiet();
    expect(cs.state.currentChatUuid, 'precondition: the body observer detected the reopening of X').toBe(X);
    return sentOnNewChat;
}

// settleUntilQuiet 每輪至少 250 ms，一個案例會跑好幾輪，所以放寬逾時。
describe('a created chat the user leaves before its bind flow binds it still binds to the group picked at the send', { timeout: 30000 }, () => {
    beforeEach(() => setUpCase());
    afterEach(() => tearDownCase());

    // 無釘選群組：回到的新對話頁顯示空白、送出不帶群組；釘選 A：回到的新對話頁顯示 A、送出帶 A。兩者 X 都綁到 G，重新打開 X 顯示 G、送出帶 G。
    it.each([
        { name: 'no pinned group, the new-chat page shows the blank option', pinned: '', newChatShown: BLANK },
        { name: 'A pinned, the new-chat page shows the pinned A', pinned: A.id, newChatShown: A.id },
    ])('user returns to the new-chat page right after the bind flow of created chat X issued its first read ($name): X still binds to the picked G', async ({ pinned, newChatShown }) => {
        const overlay = await sendWithGThenLeaveCreatedChatEarly({ pinned });

        expect.soft(storedMap[X], 'G was picked when the first message was sent, so the created chat X must be bound to G even though the user left X before its bind flow finished').toBe(G.id);
        expect.soft(shownValue(overlay), 'the new-chat page the user returned to is another new chat, so it shows the pinned group or the blank option, never the G of X').toBe(newChatShown);
        const sentOnNewChat = await sendOnNewChatThenReopenX();
        expect.soft(sentOnNewChat.value, 'a send on the new-chat page the user returned to must not carry the G of X').not.toContain(G.content);
        if (pinned) expect.soft(sentOnNewChat.value, 'the new-chat page shows the pinned A, so its send carries A').toContain(A.content);
        else expect.soft(sentOnNewChat.value, 'the new-chat page shows the blank option, so its send carries no group').not.toContain('PREFIX-');

        expect.soft(storedMap[X], 'after reopening, the stored binding of X is G').toBe(G.id);
        expect.soft(shownValue(overlay), 'X is bound to G, so reopening X shows G').toBe(G.id);
        const sentOnX = pressEnter('message on reopened X');
        expect.soft(sentOnX.value, 'X shows G, so a send on the reopened X carries G').toContain(G.content);
    });
});
