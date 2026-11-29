/**
 * 情境（content script 接線）：使用者導覽到新對話頁、導覽流程仍在讀取設定時，使用者在新對話頁的浮動選單選了群組 G；導覽流程讀完設定後不得覆蓋這個選擇。
 *
 * 需求：docs/FEATURES.md「Conversation-Bound Prompt Groups」（新對話頁送出第一則訊息時所選的群組綁定建立的對話）與釘選群組的新對話預選（使用者沒選時才預選釘選群組）。推得的規則：(1) 在新對話頁選的 G 從選取那一刻起一直顯示，送出帶 G 的前綴，建立的對話 Z 綁定 G；(2) 有釘選群組時，使用者的選擇仍優先；(3) 防護：沒選任何群組時，釘選預選與空白選項照常。
 *
 * 時序控制：使用者先在對話 Y 選 B，SW chat-map writer 替身持住這個 BIND；content script 的 chat-map 讀取排在未完成的寫入之後，所以導覽到新對話頁的流程卡在讀設定，G 正好在這段期間被選。持有的 BIND 只是把時間窗撐開，讓競態可重現。導覽方式依頁面實際行為：頁面自己的 pushState（不送 popstate），再由 body DOM 變動讓 body 觀察器發現網址已換；不直接呼叫 handleChatChange，以免多跑一次流程。
 *
 * 取樣（testing-pitfalls「Transient UI State」）：chrome.storage.local.get 與 chrome.storage.sync.get 每次讀取延遲固定時間交付，交付前記錄浮動選單顯示的群組與 location.pathname；取樣從選取 G 的那一刻開始。
 *
 * 支架：content script 載入、持住 BIND 的 SW chat-map writer 替身、storage 延遲與取樣、觀察器保留、每個案例的建立與清理，以及只模擬信任邊界的說明，都在共用的 test/helpers/chat-binding-scenario-harness.js；本檔只保留本情境的對話 UUID、種子資料與步驟。
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
    NEW_CHAT, chatPath, A, B, G, BLANK, settleUntilQuiet, storedMap, heldBinds, holdNextBinds, releaseHeldBind, waitForHeldBind, seedPresets, seedChatMap,
    appendHeader, cs, loadContentScript, navigate, shownValue, clickOption, pressEnter, samples, setSampling, takeSample, describeSamples, setUpCase, tearDownCase,
} from '../helpers/chat-binding-scenario-harness.js';

const Y = 'aaaaaaaa-1111-1111-1111-111111111111';
const Z = 'cccccccc-3333-3333-3333-333333333333';

async function seed({ map = {}, pinned } = {}) {
    await seedPresets();
    if (pinned) await StorageManager.savePinnedPresetId(pinned.id);
    await seedChatMap(map);
}

/** 在 Y（綁 A）載入，選 B 並持住其 BIND，導覽到新對話頁，等導覽流程卡在讀設定；回傳浮動選單。 */
async function navigateToNewChatWhileBindHeld({ pinned } = {}) {
    await seed({ map: { [Y]: A.id }, pinned });
    appendHeader();
    const overlay = await loadContentScript(chatPath(Y));
    expect(shownValue(overlay), 'precondition: chat Y bound to A shows A on load').toBe(A.id);
    holdNextBinds(1);
    clickOption(overlay, B.id);
    await waitForHeldBind('picking B on chat Y');
    navigate(NEW_CHAT);
    await settleUntilQuiet();
    expect(heldBinds.length, 'precondition: the BIND of B on Y is still held after the move to the new-chat page').toBe(1);
    expect(cs.state.currentChatUuid, 'precondition: the body observer detected the move to the new-chat page').toBeFalsy();
    return overlay;
}

// settleUntilQuiet 每輪至少 250 ms，一個案例會跑好幾輪，所以放寬逾時。
describe('a group picked on the new-chat page while its navigation flow still reads settings is kept', { timeout: 30000 }, () => {
    beforeEach(() => setUpCase());
    afterEach(() => tearDownCase());

    // 案例 1、2：導覽流程卡在讀設定時選 G；不論有無釘選群組，G 從選取起一直顯示，送出帶 G，建立的 Z 綁定 G。
    it.each([
        { title: 'no pinned group', pinned: undefined },
        { title: 'pinned group A', pinned: A },
    ])('$title: G picked while the new-chat navigation flow waits behind a held BIND stays shown, is sent, and binds the created chat', async ({ pinned }) => {
        const overlay = await navigateToNewChatWhileBindHeld({ pinned });

        clickOption(overlay, G.id);
        setSampling(true);
        takeSample('after-pick');
        releaseHeldBind();
        await settleUntilQuiet();
        takeSample('new-chat-settled');
        const onNewChat = samples.splice(0);
        const firstSend = pressEnter('first message');
        navigate(chatPath(Z));
        await settleUntilQuiet();
        takeSample('created-chat-settled');
        setSampling(false);

        expect(storedMap[Y], 'the held BIND of B on Y still commits').toBe(B.id);
        expect(onNewChat.every((s) => s.path === NEW_CHAT), 'precondition: every new-chat sample was taken on the new-chat page').toBe(true);
        expect(onNewChat.filter((s) => s.shown !== G.id).length, `G was picked on the new-chat page, so from the pick until the page settles the overlay must show G at every step, even after the navigation flow finishes reading settings; samples: ${describeSamples(onNewChat)}`).toBe(0);
        expect(firstSend.value, 'the first send on the new-chat page carries the picked G').toContain(G.content);
        expect(firstSend.value, 'the first send on the new-chat page carries only the picked G').not.toContain(A.content);
        expect(storedMap[Z], 'the chat created by the first send binds to the picked G').toBe(G.id);
        expect(samples.filter((s) => s.shown !== G.id).length, `the created chat Z must show G at every step until it settles; samples: ${describeSamples(samples)}`).toBe(0);
        expect(shownValue(overlay), 'the created chat Z ends showing G').toBe(G.id);
    });

    // 防護（現行程式應為綠燈）：同樣步驟但不選群組；有釘選 A 時新對話頁預選 A，沒有釘選時顯示空白選項，送出與顯示一致。
    it.each([
        { title: 'pinned group A', pinned: A, expected: A.id, sent: A.content },
        { title: 'no pinned group', pinned: undefined, expected: BLANK, sent: undefined },
    ])('guard, $title, nothing picked: after the held BIND releases the new-chat page shows the pinned preselect or the blank option', async ({ pinned, expected, sent }) => {
        const overlay = await navigateToNewChatWhileBindHeld({ pinned });

        releaseHeldBind();
        await settleUntilQuiet();
        const firstSend = pressEnter('first message');

        expect(storedMap[Y], 'the held BIND of B on Y still commits').toBe(B.id);
        expect(shownValue(overlay), 'with nothing picked, the new-chat page shows the pinned group, or the blank option when none is pinned').toBe(expected);
        if (sent) expect(firstSend.value, 'the send carries the pinned group the overlay shows').toContain(sent);
        else expect(firstSend.value, 'with no group shown, the send carries no group').not.toContain('PREFIX-');
    });
});
