/**
 * Harness of the chat-binding-controller content-script scenario specs that drive navigation the way the page does (blank-flash-mutant-killers.awaiting-bind, blank-flash-mutant-killers.failed-bind-flow, created-chat-left-before-bind, held-bind-global-prompt, held-write-prefix, late-auto-bind-scope, new-chat-pick-during-navigation, new-chat-pick-writers): the real content script on a happy-dom DeepSeek header, with the trust boundaries below under test control.
 *
 * Timing control: the SW chat-map writer double commits every write as background/chat-map-routes.js would; after holdNextBinds(n) the next n BINDs are recorded in heldMessages and wait for releaseHeldBind() before they commit. The content script serializes every chat-map read behind its pending chat-map writes, so a held BIND keeps any flow that reads settings in flight for as long as the test needs.
 *
 * Storage reads: chrome.storage.local.get and chrome.storage.sync.get deliver every read STORAGE_LATENCY_MS later. Each read is counted in total (storageReads, settleUntilQuiet) and per location.pathname at issue time (readsOnPath). While sampling is on (setSampling(true)), each delivery first records what the overlay shows and the prefix a send would carry (buildInjectionPrefix), with location.pathname, in samples (testing-pitfalls "Transient UI State"); a storage delivery is a macrotask boundary where the browser may paint.
 *
 * Read gate: after holdSettingsReads(pathname, count), every settings read (a storage read that requests pinnedPresetId) issued on that pathname is taken at once but delivered only after releaseHeldReads(), up to count reads (every one when count is left out); holdSettingsReads(null) stops the gate. Holding the settings read of a created chat stalls its bind flow after its chat-map read and before its BIND; chat-map reads stay ungated because the flow of another chat queues behind them.
 *
 * Failure injection: an entry { type, mode } pushed onto opsToFail makes the next dispatch of that chat-map message type fail at the trust boundary as Chrome reports it (FAILURE_MODES: sendMessage rejects, sendMessage throws synchronously, or the SW answers {ok:false}); failedOps records the failed message, which commits nothing. A chrome.storage read cannot fail a bind flow, because StorageManager resolves a failed read to an empty result, so a bind flow fails only through its chat-map write. The 10 s no-answer timeout mode is left out, because the client timeout runs on the real clock.
 *
 * Chat-map op log: the SW double records every message it commits, in commit order, and binds() lists the committed BINDs; a held BIND enters the log once released, and a failed dispatch never does.
 *
 * Test state: cs, storedMap, heldBinds, heldMessages, heldReads, opsToFail, failedOps, storageReads, readsOnPath and samples are live ES module bindings. setUpCase() resets all of them except storageReads, a running total, and storedMap; only seedChatMap() and the SW double set storedMap, so each spec calls seedChatMap() (directly or through seed()) before it loads the content script. A spec changes the hold, read-gate and sampling controls only through holdNextBinds(), holdSettingsReads() and setSampling(), because an ES module import cannot be assigned; it pushes onto opsToFail and may shift heldReads, arrays it holds by reference.
 *
 * Mocked trust boundaries only: in-memory chrome.storage with real Chrome onChanged semantics and a fixed read latency, the SW settings relay, the SW chat-map writer (promise-form sendMessage) and navigator (device profile). Every content module is real.
 */
import { expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import '../../utils/storage-manager.js';
import { setPathname } from './set-pathname.js';
import { writeChatMapLayout } from './chat-map-writer-harness.js';
import { relaySettingsChanged, silenceUnchangedWrites } from './chrome-storage-change-events.js';
import { waitForContentScriptInit } from './content-script-init-probe.js';

const HEADER_HTML = fs.readFileSync(path.resolve(__dirname, '../fixtures/ds-snapshots/conversation-header.html'), 'utf8');
export const NEW_CHAT = '/a/chat/s';
export const chatPath = (uuid) => `${NEW_CHAT}/${uuid}`;
// CREATED is the chat DeepSeek creates from the first send on the new-chat page; OTHER is another chat the user opens.
export const CREATED = 'cccccccc-3333-3333-3333-333333333333';
export const OTHER = 'dddddddd-4444-4444-4444-444444444444';
export const preset = (id, content) => ({ id, name: id, content, createdAt: 1, updatedAt: 1 });
export const A = preset('preset-A', 'PREFIX-A');
export const B = preset('preset-B', 'PREFIX-B');
export const G = preset('preset-G', 'PREFIX-G');
// G has no own globalPromptEnabled field, so it counts as on; G_GLOBAL_OFF turns the global prompt of the group itself off.
export const G_GLOBAL_OFF = { ...G, globalPromptEnabled: false };
export const GLOBAL_PROMPT = 'GLOBAL-INSTRUCTION';
// Real Edge install on a non-touch Windows desktop, so Enter takes the desktop send path.
const DESKTOP = { maxTouchPoints: 0, platform: 'Win32', userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36 Edg/154.0.0.0' };
// Fixed latency (ms) of every storage read, modelling the async chrome.storage round trip.
const STORAGE_LATENCY_MS = 5;
export const BLANK = '';
// settleUntilQuiet takes at least 250 ms a round and a case may run several, so the per-case timeout is widened; every spec of this harness passes CASE_OPTIONS to describe().
export const CASE_OPTIONS = { timeout: 30000 };

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const settle = async () => { await wait(250); for (let i = 0; i < 30; i++) await wait(0); };
export let storageReads = 0;
// Storage reads counted by the location.pathname at issue time.
export let readsOnPath;
/** Repeats settle until one whole round sees no storage read; at most 20 rounds. */
export async function settleUntilQuiet() {
    for (let round = 0; round < 20; round++) {
        const before = storageReads;
        await settle();
        if (storageReads === before) return;
    }
    throw new Error('settleUntilQuiet: storage reads kept arriving for 20 settle rounds; the content script never went quiet.');
}

/** Polls isReady until it holds; throws `message` when it never does. */
export async function waitUntil(isReady, message) {
    for (let i = 0; i < 3000 && !isReady(); i++) await wait(1);
    if (!isReady()) throw new Error(message);
}

export let storedMap;
let bindsToHold;
export let heldBinds;
export let heldMessages;
// The chat-map op log: every message the SW double committed, in commit order.
let chatMapOps;
export let opsToFail;
export let failedOps;
/** SW chat-map writer double: commits every write as background/chat-map-routes.js would and logs it in chatMapOps; while bindsToHold > 0 the next BIND is recorded in heldMessages and waits for releaseHeldBind() before it commits. */
async function serviceWorker(msg) {
    if (!Object.values(DSS_CHAT_MAP_MSG).includes(msg?.type)) return undefined;
    if (msg.type === DSS_CHAT_MAP_MSG.BIND && bindsToHold > 0) {
        bindsToHold -= 1;
        heldMessages.push(msg);
        await new Promise((resolve) => heldBinds.push(resolve));
    }
    chatMapOps.push(structuredClone(msg));
    const next = { ...storedMap };
    if (msg.type === DSS_CHAT_MAP_MSG.BIND) next[msg.uuid] = msg.presetId;
    if (msg.type === DSS_CHAT_MAP_MSG.UNBIND) delete next[msg.uuid];
    storedMap = next;
    await writeChatMapLayout([chrome.storage.sync, chrome.storage.local], StorageManager.KEYS, [next]);
    return { ok: true, map: { ...next } };
}
/** chrome.runtime.sendMessage double: the next dispatch whose type is listed in opsToFail fails in the mode of that entry and is recorded in failedOps; every other message reaches serviceWorker(). */
function sendToServiceWorker(msg) {
    const index = opsToFail.findIndex((f) => f.type === msg?.type);
    if (index < 0) return serviceWorker(msg);
    const [{ mode }] = opsToFail.splice(index, 1);
    failedOps.push(structuredClone(msg));
    if (mode === 'throw') throw new Error('Extension context invalidated.');
    if (mode === 'reject') return Promise.reject(new Error('The message port closed before a response was received.'));
    return Promise.resolve({ ok: false, error: 'QUOTA_BYTES_PER_ITEM quota exceeded' });
}
export const FAILURE_MODES = [
    { name: 'sendMessage rejects', mode: 'reject' },
    { name: 'sendMessage throws synchronously', mode: 'throw' },
    { name: 'the service worker answers ok:false', mode: 'not-ok' },
];
/** Settles a flow promise to its rejection reason, or null when it resolved. */
export const failureOf = (flow) => flow.then(() => null, (err) => err);
/** The BINDs of the op log as { uuid, presetId }, in commit order. */
export const binds = () => chatMapOps.filter((m) => m.type === DSS_CHAT_MAP_MSG.BIND).map(({ uuid, presetId }) => ({ uuid, presetId }));

/** Makes the SW double hold the next `count` BINDs it receives. */
export const holdNextBinds = (count) => { bindsToHold = count; };
export const releaseHeldBind = () => heldBinds.shift()();

/** Waits until the SW double holds a BIND; throws naming `what` when none arrives. */
export const waitForHeldBind = (what) => waitUntil(() => heldBinds.length > 0, `waitForHeldBind: ${what} never dispatched a BIND to the service worker.`);

/** Writes `presets` (by default the groups A, B and G, each with its own prefix) plus `settings` to both storage areas, with the master switch on and the global prompt off unless `settings` overrides them. */
export async function seedPresets(settings = {}, presets = [A, B, G]) {
    const items = { isEnabled: true, globalPromptEnabled: false, dsPresetIndex: presets.map((p) => p.id), ...settings };
    presets.forEach((p) => { items[`dsPreset_${p.id}`] = p; });
    await chrome.storage.local.set(items);
    await chrome.storage.sync.set(items);
}

/** Makes `map` the chat-map the SW double holds and writes its storage layout to both areas. */
export async function seedChatMap(map = {}) {
    storedMap = { ...map };
    await writeChatMapLayout([chrome.storage.sync, chrome.storage.local], StorageManager.KEYS, [storedMap]);
}

/** Seeds `presets` and `settings` as seedPresets does, then the chat-map `map` (empty by default) as seedChatMap does. */
export async function seed({ presets, settings, map } = {}) {
    await seedPresets(settings, presets);
    await seedChatMap(map);
}

export function appendHeader() {
    const holder = document.createElement('div');
    holder.innerHTML = HEADER_HTML;
    return document.body.appendChild(holder.firstElementChild);
}

export let cs;
let addedListeners;
let createdObservers;
const OriginalMutationObserver = globalThis.MutationObserver;
/** Strong reference that stands in for WeakRef only during observe(). */
class StrongRef { constructor(value) { this.value = value; } deref() { return this.value; } }
/** Records every observer so tearDownCase() can disconnect it, keeping an old instance from reacting to the DOM changes of the next case. happy-dom 16 wraps an otherwise unreferenced arrow function in a WeakRef inside observe(), so once GC runs the body observer stops firing (measured: about one navigation in six went undetected); a browser keeps an observer alive while its node is observed, so observe() uses a strong reference instead. */
class TrackedMutationObserver extends OriginalMutationObserver {
    constructor(callback) {
        super(callback);
        createdObservers.push(this);
    }

    observe(target, options) {
        const OriginalWeakRef = globalThis.WeakRef;
        globalThis.WeakRef = StrongRef;
        try { super.observe(target, options); } finally { globalThis.WeakRef = OriginalWeakRef; }
    }
}
/** Loads content-script.js on `pathname`, waits for initSettings() to finish, then for the page to go quiet; returns the overlay. */
export async function loadContentScript(pathname) {
    setPathname(pathname);
    const event = chrome.runtime.onMessage;
    const originalAdd = event.addListener;
    event.addListener = (fn) => { addedListeners.push(fn); originalAdd(fn); };
    try {
        vi.resetModules();
        cs = (await import('../../content/content-script.js')).default;
    } finally {
        event.addListener = originalAdd;
    }
    await waitForContentScriptInit(cs);
    await settleUntilQuiet();
    return cs.PresetOverlay;
}

/** Navigates as the page does: its own pushState (no popstate), then a body DOM mutation that lets the body observer see the new URL. */
export function navigate(pathname) {
    window.history.pushState({}, '', pathname);
    document.body.appendChild(document.createElement('div'));
}

export const shownValue = (overlay) => overlay.dropdown.menu.querySelector('[aria-selected="true"]')?.getAttribute('data-value') ?? BLANK;
export const clickOption = (overlay, id) => overlay.dropdown.menu.querySelector(`.dss-preset-option[data-value="${id}"]`).click();

/** Focuses a textarea holding `text`, presses Enter and removes it; the returned element keeps the sent value. */
export function pressEnter(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.focus();
    ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
    ta.remove();
    return ta;
}

/** What the user sees right now: the selected group id, BLANK for the blank option, or '<unmounted>' when no overlay is in the page. */
function currentDisplay() {
    const overlay = cs?.PresetOverlay;
    if (!overlay?.wrapperEl?.isConnected || !overlay.dropdown?.menu) return '<unmounted>';
    return shownValue(overlay);
}

export let samples;
let isSampling;
export const setSampling = (isOn) => { isSampling = isOn; };
export function takeSample(at) {
    if (isSampling) samples.push({ at, path: location.pathname, shown: currentDisplay(), prefix: cs?.buildInjectionPrefix() ?? '' });
}

export const label = (shown) => (shown === BLANK ? '(blank)' : shown);
/** Merges consecutive samples with the same page and shown value into "page:shown×count (from first sample point)", so a failure message shows where the display changed. */
export const describeSamples = (list) => list.reduce((runs, s) => {
    const key = `${s.path.slice(NEW_CHAT.length) || 'new'}:${label(s.shown)}`;
    const last = runs[runs.length - 1];
    if (last?.key === key) last.count += 1; else runs.push({ key, count: 1, from: s.at });
    return runs;
}, []).map((r) => `${r.key}×${r.count} (from ${r.from})`).join(', ');

let readGate;
export let heldReads;
/** Holds every settings read issued on `pathname` until releaseHeldReads(), at most `count` of them; holdSettingsReads(null) stops the gate. */
export const holdSettingsReads = (pathname, count = Infinity) => { readGate = pathname ? { pathname, holdsLeft: count } : null; };
/** Releases every settings read the read gate holds. */
export const releaseHeldReads = () => heldReads.splice(0).forEach((resolve) => resolve());
/** Waits until the read gate holds a settings read; throws when none arrives. */
export const waitForHeldRead = () => waitUntil(() => heldReads.length > 0, 'waitForHeldRead: no settings read was issued on the gated pathname.');
/** Takes one hold when a read of `keys` issued now is a settings read on the gated pathname; returns the promise its delivery waits for, or null. */
function takeReadHold(keys) {
    const isGated = readGate?.holdsLeft > 0 && location.pathname === readGate.pathname && Array.isArray(keys) && keys.includes(StorageManager.KEYS.PINNED_PRESET_ID);
    if (!isGated) return null;
    readGate.holdsLeft -= 1;
    return new Promise((resolve) => heldReads.push(resolve));
}

/** Wraps get on both storage areas: counts each read, holds a gated settings read until releaseHeldReads(), delivers each read STORAGE_LATENCY_MS later and samples the screen right before delivery; returns a restore function. */
function installStorageLatency() {
    const areas = [chrome.storage.local, chrome.storage.sync];
    const names = ['local', 'sync'];
    const originals = areas.map((area) => area.get);
    areas.forEach((area, i) => {
        area.get = function delayedGet(keys, callback) {
            if (typeof keys === 'function') { callback = keys; keys = null; }
            storageReads += 1;
            readsOnPath[location.pathname] = (readsOnPath[location.pathname] ?? 0) + 1;
            const gate = takeReadHold(keys);
            const read = originals[i].call(area, keys);
            const released = gate ? read.then((result) => gate.then(() => result)) : read;
            const delivered = released.then((result) => new Promise((resolve) => {
                setTimeout(() => { takeSample(`storage.${names[i]}.get`); resolve(result); }, STORAGE_LATENCY_MS);
            }));
            if (callback) { delivered.then(callback); return undefined; }
            return delivered;
        };
    });
    return () => areas.forEach((area, i) => { area.get = originals[i]; });
}

/** Another DeepSeek tab picks group `id`: the global activePresetId changes and this tab receives the settings broadcast. */
export async function otherTabPicks(id) {
    await chrome.storage.local.set({ [StorageManager.KEYS.ACTIVE_PRESET_ID]: id });
}

/** Loads the new-chat page, picks `picked`, sends the first message and lets the URL move to CREATED; returns the overlay and createdFlow once the SW double holds its BIND. `wrapCreatedFlow` receives the in-flight handleChatChange promise the moment it is created, before the wait for the held BIND, and returns the value used as createdFlow; when omitted, createdFlow is that promise. `afterFirstSend` receives the textarea of the first send, which keeps the sent value, right after the check that the send carries `picked` and before the URL moves to CREATED; when omitted, nothing runs there. */
export async function sendFirstMessageWithHeldBind(picked, wrapCreatedFlow = (flow) => flow, afterFirstSend = () => {}) {
    appendHeader();
    const overlay = await loadContentScript(NEW_CHAT);
    clickOption(overlay, picked.id);
    await settleUntilQuiet();
    expect(shownValue(overlay), `precondition: ${picked.id} is shown on the new chat before the send`).toBe(picked.id);
    holdNextBinds(1);
    const ta = pressEnter('first message');
    expect(ta.value, `precondition: the first send carries ${picked.id}`).toContain(picked.content);
    afterFirstSend(ta);
    setPathname(chatPath(CREATED));
    const createdFlow = wrapCreatedFlow(cs.handleChatChange());
    await waitForHeldBind('the created chat');
    return { overlay, createdFlow };
}

let restoreNotify;
let restoreLatency;
let originalSendMessage;
/** beforeEach body: installs the boundary doubles and resets the harness state. */
export function setUpCase() {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    Object.entries(DESKTOP).forEach(([key, value]) => Object.defineProperty(navigator, key, { configurable: true, get: () => value }));
    restoreNotify = silenceUnchangedWrites();
    chrome.storage.onChanged.addListener(relaySettingsChanged);
    originalSendMessage = chrome.runtime.sendMessage;
    chrome.runtime.sendMessage = vi.fn(sendToServiceWorker);
    restoreLatency = installStorageLatency();
    bindsToHold = 0;
    heldBinds = [];
    heldMessages = [];
    chatMapOps = [];
    opsToFail = [];
    failedOps = [];
    readGate = null;
    heldReads = [];
    readsOnPath = {};
    addedListeners = [];
    createdObservers = [];
    globalThis.MutationObserver = TrackedMutationObserver;
    samples = [];
    isSampling = false;
    cs = null;
}

/** afterEach body: stops sampling and the read gate, releases every held BIND and settings read, calls releaseHeldWrites for the holds the spec owns, tears down the content script and restores the boundaries. */
export async function tearDownCase({ releaseHeldWrites = () => {} } = {}) {
    isSampling = false;
    readGate = null;
    // A held write would stall the shared StorageManager queue for the next case.
    while (heldBinds.length > 0) releaseHeldBind();
    releaseHeldReads();
    releaseHeldWrites();
    await settle();
    if (cs) {
        // Disable the document-level injection listeners of this instance and remove its overlay; the remount its body observer calls becomes a no-op.
        Object.assign(cs.state, { isEnabled: false, isInjecting: true });
        clearTimeout(cs.state.awaitingNewChatUuidTimer);
        cs.PresetOverlay.unmount();
        cs.PresetOverlay.scheduleFindAndMount = () => {};
    }
    createdObservers.forEach((observer) => observer.disconnect());
    globalThis.MutationObserver = OriginalMutationObserver;
    addedListeners.forEach((fn) => chrome.runtime.onMessage.removeListener(fn));
    chrome.storage.onChanged.removeListener(relaySettingsChanged);
    restoreLatency();
    restoreNotify();
    chrome.runtime.sendMessage = originalSendMessage;
    Object.keys(DESKTOP).forEach((key) => delete navigator[key]);
    document.body.innerHTML = '';
    vi.restoreAllMocks();
    setPathname('/');
}
