/**
 * Harness of the chat-binding-controller content-script scenario specs that drive navigation the way the page does (created-chat-left-before-bind, held-bind-global-prompt, held-write-prefix, late-auto-bind-scope, new-chat-pick-during-navigation, new-chat-pick-writers): the real content script on a happy-dom DeepSeek header, with the trust boundaries below under test control.
 *
 * Timing control: the SW chat-map writer double commits every write as background/chat-map-routes.js would; after holdNextBinds(n) the next n BINDs are recorded in heldMessages and wait for releaseHeldBind() before they commit. The content script serializes every chat-map read behind its pending chat-map writes, so a held BIND keeps any flow that reads settings in flight for as long as the test needs.
 *
 * Storage reads: chrome.storage.local.get and chrome.storage.sync.get deliver every read STORAGE_LATENCY_MS later. Each read is counted in total (settleUntilQuiet) and per location.pathname at issue time (readsOnPath). While sampling is on (setSampling(true)), each delivery first records what the overlay shows and the prefix a send would carry (buildInjectionPrefix), with location.pathname, in samples (testing-pitfalls "Transient UI State"); a storage delivery is a macrotask boundary where the browser may paint.
 *
 * Test state: cs, storedMap, heldBinds, heldMessages, readsOnPath and samples are live ES module bindings. setUpCase() resets cs, heldBinds, heldMessages, readsOnPath and samples; only seedChatMap() and the SW double set storedMap, so each spec calls seedChatMap() (directly or through seed()) before it loads the content script. A spec reads them and changes the hold and sampling controls only through holdNextBinds() and setSampling(), because an ES module import cannot be assigned.
 *
 * Mocked trust boundaries only: in-memory chrome.storage with real Chrome onChanged semantics and a fixed read latency, the SW settings relay, the SW chat-map writer (promise-form sendMessage) and navigator (device profile). Every content module is real.
 */
import { vi } from 'vitest';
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
const preset = (id, content) => ({ id, name: id, content, createdAt: 1, updatedAt: 1 });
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

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const settle = async () => { await wait(250); for (let i = 0; i < 30; i++) await wait(0); };
let storageReads = 0;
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
/** SW chat-map writer double: commits every write as background/chat-map-routes.js would; while bindsToHold > 0 the next BIND is recorded in heldMessages and waits for releaseHeldBind() before it commits. */
async function serviceWorker(msg) {
    if (!Object.values(DSS_CHAT_MAP_MSG).includes(msg?.type)) return undefined;
    if (msg.type === DSS_CHAT_MAP_MSG.BIND && bindsToHold > 0) {
        bindsToHold -= 1;
        heldMessages.push(msg);
        await new Promise((resolve) => heldBinds.push(resolve));
    }
    const next = { ...storedMap };
    if (msg.type === DSS_CHAT_MAP_MSG.BIND) next[msg.uuid] = msg.presetId;
    if (msg.type === DSS_CHAT_MAP_MSG.UNBIND) delete next[msg.uuid];
    storedMap = next;
    await writeChatMapLayout([chrome.storage.sync, chrome.storage.local], StorageManager.KEYS, [next]);
    return { ok: true, map: { ...next } };
}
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

/** Seeds `presets` and `settings` as seedPresets does, then an empty chat-map as seedChatMap does. */
export async function seed({ presets, settings }) {
    await seedPresets(settings, presets);
    await seedChatMap();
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

const label = (shown) => (shown === BLANK ? '(blank)' : shown);
/** Merges consecutive samples with the same page and shown value into "page:shown×count (from first sample point)", so a failure message shows where the display changed. */
export const describeSamples = (list) => list.reduce((runs, s) => {
    const key = `${s.path.slice(NEW_CHAT.length) || 'new'}:${label(s.shown)}`;
    const last = runs[runs.length - 1];
    if (last?.key === key) last.count += 1; else runs.push({ key, count: 1, from: s.at });
    return runs;
}, []).map((r) => `${r.key}×${r.count} (from ${r.from})`).join(', ');

/** Wraps get on both storage areas: counts each read, delivers it STORAGE_LATENCY_MS later and samples the screen right before delivery; returns a restore function. */
function installStorageLatency() {
    const areas = [chrome.storage.local, chrome.storage.sync];
    const names = ['local', 'sync'];
    const originals = areas.map((area) => area.get);
    areas.forEach((area, i) => {
        area.get = function delayedGet(keys, callback) {
            if (typeof keys === 'function') { callback = keys; keys = null; }
            storageReads += 1;
            readsOnPath[location.pathname] = (readsOnPath[location.pathname] ?? 0) + 1;
            const delivered = originals[i].call(area, keys).then((result) => new Promise((resolve) => {
                setTimeout(() => { takeSample(`storage.${names[i]}.get`); resolve(result); }, STORAGE_LATENCY_MS);
            }));
            if (callback) { delivered.then(callback); return undefined; }
            return delivered;
        };
    });
    return () => areas.forEach((area, i) => { area.get = originals[i]; });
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
    chrome.runtime.sendMessage = vi.fn(serviceWorker);
    restoreLatency = installStorageLatency();
    bindsToHold = 0;
    heldBinds = [];
    heldMessages = [];
    readsOnPath = {};
    addedListeners = [];
    createdObservers = [];
    globalThis.MutationObserver = TrackedMutationObserver;
    samples = [];
    isSampling = false;
    cs = null;
}

/** afterEach body: stops sampling, releases every held BIND, calls releaseHeldWrites for the holds the spec owns, tears down the content script and restores the boundaries. */
export async function tearDownCase({ releaseHeldWrites = () => {} } = {}) {
    isSampling = false;
    // A held write would stall the shared StorageManager queue for the next case.
    while (heldBinds.length > 0) releaseHeldBind();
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
