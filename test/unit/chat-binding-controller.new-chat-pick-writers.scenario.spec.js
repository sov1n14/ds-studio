/**
 * 情境（content script 接線）：新對話頁的群組選取有兩個寫入者（浮動選單與 popup），選取可能落在新對話導覽流程的任一個非同步等待之中；導覽流程不得在使用者選取之後把畫面或 pending 改回釘選群組或空白。
 *
 * 需求：docs/FEATURES.md「Conversation-Bound Prompt Groups」（新對話頁送出第一則訊息時所選的群組綁定建立的對話）與釘選群組的新對話預選（使用者沒選時才預選釘選群組）。推得的規則：在新對話頁選的 G，不論經由浮動選單或 popup、不論落在導覽流程讀設定或寫入釘選預選期間，從選取那一刻起一直顯示，送出帶 G 的前綴，建立的對話 Z 綁定 G。
 *
 * 案例 1（popup 寫入者）：依 popup 在新對話頁的實際步驟（沒有對話 UUID 所以不綁定、儲存 activePresetId、再送 ACTIVE_PRESET_CHANGED 給分頁），訊息經 content script 自己註冊的 chrome.runtime.onMessage 監聽送達；選取發生在導覽流程讀設定、而讀取排在持住的 BIND 之後的期間。
 * 案例 2（選取落在釘選預選的寫入期間）：有釘選 A、讀設定期間沒有選取；導覽流程把 A 寫成 activePresetId 時，儲存區替身持住 chrome.storage.sync.set 的這筆寫入，期間在浮動選單選 G，再放行。
 *
 * 取樣（testing-pitfalls「Transient UI State」）：chrome.storage.local.get 與 chrome.storage.sync.get 每次讀取延遲固定時間交付，交付前記錄浮動選單顯示的群組與 location.pathname；取樣從選取 G 的那一刻開始。
 *
 * 支架：content script 載入、持住 BIND 的 SW chat-map writer 替身、storage 延遲與取樣、觀察器保留、每個案例的建立與清理，以及只模擬信任邊界的說明，都在共用的 test/helpers/chat-binding-scenario-harness.js；本檔另外模擬兩個信任邊界：可持住 activePresetId 寫入的 chrome.storage.sync.set，以及 popup 送往分頁的訊息。
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
    NEW_CHAT, chatPath, A, B, G, settleUntilQuiet, waitUntil, storedMap, heldBinds, holdNextBinds, releaseHeldBind, seedPresets, seedChatMap, appendHeader,
    cs, loadContentScript, navigate, shownValue, clickOption, pressEnter, samples, setSampling, takeSample, describeSamples, setUpCase, tearDownCase,
} from '../helpers/chat-binding-scenario-harness.js';

const Y = 'aaaaaaaa-1111-1111-1111-111111111111';
const Z = 'cccccccc-3333-3333-3333-333333333333';

let activeIdWriteToHold;
let heldActiveIdWrites;
/** 包裝 chrome.storage.sync.set：寫入的 activePresetId 等於 activeIdWriteToHold 時（只持一次），等 releaseHeldActiveIdWrite() 才交給原本的 set；回傳還原函式。 */
function installHoldableActiveIdWrite() {
    const area = chrome.storage.sync;
    const original = area.set;
    area.set = function holdableSet(items, callback) {
        const key = StorageManager.KEYS.ACTIVE_PRESET_ID;
        if (activeIdWriteToHold !== null && items?.[key] === activeIdWriteToHold) {
            activeIdWriteToHold = null;
            return new Promise((resolve) => heldActiveIdWrites.push(() => resolve(original.call(area, items, callback))));
        }
        return original.call(area, items, callback);
    };
    return () => { area.set = original; };
}
const releaseHeldActiveIdWrite = () => heldActiveIdWrites.shift()();

async function seed({ map = {}, pinned } = {}) {
    await seedPresets();
    if (pinned) await StorageManager.savePinnedPresetId(pinned.id);
    await seedChatMap(map);
}

/** popup 在新對話頁選取群組的步驟：沒有對話 UUID 所以不綁定，儲存 activePresetId，再把 ACTIVE_PRESET_CHANGED 送往分頁，由 content script 註冊的 onMessage 監聽接收。 */
async function pickInPopup(picked) {
    await StorageManager.saveActivePresetId(picked.id);
    chrome.runtime.onMessage.callListeners({ action: DSS_CONTENT_MSG.ACTIVE_PRESET_CHANGED, presetId: picked.id, presetContent: picked.content }, {}, () => {});
}

/** 從選取 G 那一刻起取樣到新對話頁安靜，送出第一則訊息，導覽到建立的 Z 並取樣到安靜；release 在選取後執行，放行持住的寫入。 */
async function sampleFromPickThroughCreatedChat(release) {
    setSampling(true);
    takeSample('after-pick');
    release();
    await settleUntilQuiet();
    takeSample('new-chat-settled');
    const onNewChat = samples.splice(0);
    const firstSend = pressEnter('first message');
    navigate(chatPath(Z));
    await settleUntilQuiet();
    takeSample('created-chat-settled');
    setSampling(false);
    return { onNewChat, onCreatedChat: samples.splice(0), firstSend };
}

/** 斷言選取 G 之後：新對話頁每個樣本都顯示 G、送出只帶 G、建立的 Z 綁定 G 並一直顯示 G。 */
function expectPickedGKept(overlay, { onNewChat, onCreatedChat, firstSend }, how) {
    expect(onNewChat.every((s) => s.path === NEW_CHAT), 'precondition: every new-chat sample was taken on the new-chat page').toBe(true);
    expect(onNewChat.filter((s) => s.shown !== G.id).length, `G was picked ${how}, so from the pick until the page settles the overlay must show G at every step and never fall back to the pinned group or the blank option; samples: ${describeSamples(onNewChat)}`).toBe(0);
    expect(firstSend.value, 'the first send on the new-chat page carries the picked G').toContain(G.content);
    expect(firstSend.value, 'the first send on the new-chat page carries only the picked G').not.toContain(A.content);
    expect(storedMap[Z], 'the chat created by the first send binds to the picked G').toBe(G.id);
    expect(onCreatedChat.filter((s) => s.shown !== G.id).length, `the created chat Z must show G at every step until it settles; samples: ${describeSamples(onCreatedChat)}`).toBe(0);
    expect(shownValue(overlay), 'the created chat Z ends showing G').toBe(G.id);
}

// settleUntilQuiet 每輪至少 250 ms，一個案例會跑好幾輪，所以放寬逾時。
describe('a group picked on the new-chat page by either writer during the navigation flow is kept', { timeout: 30000 }, () => {
    let restoreActiveIdWrite;

    beforeEach(() => {
        setUpCase();
        restoreActiveIdWrite = installHoldableActiveIdWrite();
        activeIdWriteToHold = null;
        heldActiveIdWrites = [];
    });

    afterEach(async () => {
        await tearDownCase({ releaseHeldWrites: () => { while (heldActiveIdWrites.length > 0) releaseHeldActiveIdWrite(); } });
        restoreActiveIdWrite();
    });

    // 案例 1：在 Y 選 B 並持住其 BIND，導覽到新對話頁，流程卡在讀設定時由 popup 選 G。
    it.each([
        { title: 'no pinned group', pinned: undefined },
        { title: 'pinned group A', pinned: A },
    ])('$title: G picked in the popup while the new-chat navigation flow waits behind a held BIND stays shown, is sent, and binds the created chat', async ({ pinned }) => {
        await seed({ map: { [Y]: A.id }, pinned });
        appendHeader();
        const overlay = await loadContentScript(chatPath(Y));
        expect(shownValue(overlay), 'precondition: chat Y bound to A shows A on load').toBe(A.id);
        holdNextBinds(1);
        clickOption(overlay, B.id);
        await waitUntil(() => heldBinds.length > 0, 'picking B on chat Y never dispatched a BIND to the service worker.');
        navigate(NEW_CHAT);
        await settleUntilQuiet();
        expect(heldBinds.length, 'precondition: the BIND of B on Y is still held after the move to the new-chat page').toBe(1);
        expect(cs.state.currentChatUuid, 'precondition: the body observer detected the move to the new-chat page').toBeFalsy();

        await pickInPopup(G);
        const observed = await sampleFromPickThroughCreatedChat(releaseHeldBind);

        expect(storedMap[Y], 'the held BIND of B on Y still commits').toBe(B.id);
        expectPickedGKept(overlay, observed, 'in the popup while the navigation flow read settings');
    });

    // 案例 2：有釘選 A，從 Y（綁 B）導覽到新對話頁；流程把 A 寫成 activePresetId 時持住該寫入，期間在浮動選單選 G。
    it('pinned group A: G picked in the overlay while the pinned preselect write is held stays shown, is sent, and binds the created chat', async () => {
        await seed({ map: { [Y]: B.id }, pinned: A });
        appendHeader();
        const overlay = await loadContentScript(chatPath(Y));
        expect(shownValue(overlay), 'precondition: chat Y bound to B shows B on load').toBe(B.id);
        activeIdWriteToHold = A.id;
        navigate(NEW_CHAT);
        await waitUntil(() => heldActiveIdWrites.length > 0, 'the new-chat navigation flow never wrote the pinned A as the active group.');
        expect(cs.state.currentChatUuid, 'precondition: the body observer detected the move to the new-chat page').toBeFalsy();

        clickOption(overlay, G.id);
        const observed = await sampleFromPickThroughCreatedChat(releaseHeldActiveIdWrite);

        expect(storedMap[Y], 'chat Y keeps its binding to B').toBe(B.id);
        expectPickedGKept(overlay, observed, 'in the overlay while the pinned preselect write was held');
    });
});
