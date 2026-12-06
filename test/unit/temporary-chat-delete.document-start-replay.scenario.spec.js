/**
 * Scenario: the MAIN-world hook observes page traffic BEFORE the isolated content modules load (a fast page load).
 *
 * Bug (confirmed from a user HAR and console logs): content/censor-xhr-hook.js reached the page through content/main-world-injector.js, which runs at run_at document_end. On a fast load (a tab opened from a bookmark) DeepSeek sent its page-load POST /api/v0/chat_session/create before the hook was installed, so the created session U was never observed, content/temporary-chat-delete.tracking.js could not match the first send in U, and the temporary conversation was never tracked (no DSS_TRACK_FOR_DELETION): it was neither hidden nor deleted.
 *
 * Approved fix (user rulings): the hook runs from a manifest content_scripts entry with "world": "MAIN", "run_at": "document_start"; it buffers the create ids it observes and the latest auth token, and posts them again when the isolated side asks for a replay at init ("Resend creates + latest token"). Completions ("message sent" events) are never replayed.
 *
 * Live order encoded (user HAR): page-load create returns U, then the user sends the first message (completion body chat_session_id U, parent_message_id null), DeepSeek pushStates to /a/chat/s/U and pre-creates the next session U2.
 *
 * User path driven: the REAL hook and history hook through test/helpers/deepseek-page-harness.js booted with isolatedPostsReachPage, so the page traffic happens before the REAL isolated modules load (vi.resetModules() and a fresh import, whose auto-start init() is the content-script load), and whatever the isolated side posts on window reaches the hook the way the shared window carries it in Chrome. This spec never names the replay request message. Mocked trust boundaries only: chrome.runtime.sendMessage, fetch, window.navigation (an EventTarget), the XHR network (the harness FakeXHR).
 *
 * Observable outputs: DSS_TRACK_FOR_DELETION and DSS_SET_LAST_AUTH_TOKEN runtime messages.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { setPathname } from '../helpers/set-pathname.js';
import { bootDeepSeekPage, AUTH_TOKEN } from '../helpers/deepseek-page-harness.js';
import '../../utils/deepseek-api.js';
import RealDeleteApi from '../../content/temporary-chat-delete-api.js';

globalThis.TemporaryChatDeleteApi = RealDeleteApi;

const U = '26c81320-1ce0-4172-bd5e-cb5b7a55f332'; // new temporary conversation, created by the page-load create
const U2 = 'a596cafc-7297-48fb-bf19-f20747ce7d98'; // session DeepSeek pre-creates after pushState
const T = () => globalThis.DSS_TEMP_CHAT;

let settingsStore;
let instance;
let page;
let windowListeners;
let savedFlag;
let clockMs;

function installBackground() {
    chrome.runtime.sendMessage = vi.fn(async (message) => {
        if (message?.type === globalThis.DSS_SETTINGS_MSG.GET_SETTINGS) {
            const values = {};
            (message.keys || []).forEach((key) => {
                if (key in settingsStore) values[key] = settingsStore[key];
            });
            return { ok: true, values };
        }
        return { ok: true };
    });
}

/** Every uuid the content side asked the service worker to track for deletion, in order. */
function trackedUuids() {
    return chrome.runtime.sendMessage.mock.calls.map(([message]) => message).filter((message) => message?.type === T().DSS_MSG_TRACK_FOR_DELETION).map((message) => message.uuid);
}

/** DSS_SET_LAST_AUTH_TOKEN messages sent to the service worker, from runtime-message call index fromCall on. */
function tokenRelays(fromCall = 0) {
    return chrome.runtime.sendMessage.mock.calls.slice(fromCall).map(([message]) => message).filter((message) => message?.type === 'DSS_SET_LAST_AUTH_TOKEN');
}

async function at(ms) {
    await vi.advanceTimersByTimeAsync(ms - clockMs);
    clockMs = ms;
}

/** The user flips the in-page switch (content/temporary-chat-toggle.js dispatches this event). */
function flipSwitch(isOn) {
    window.dispatchEvent(new CustomEvent(T().DSS_TEMP_CHAT_CHANGED_EVENT, { detail: { isEnabled: isOn } }));
}

/** Page load at path: the document_start hook is installed before any page request. */
function bootPage(path, isSwitchOn) {
    setPathname(path);
    settingsStore[T().DSS_TEMP_CHAT_STORAGE_KEY] = isSwitchOn;
    page = bootDeepSeekPage(window, { isolatedPostsReachPage: true });
}

/** The isolated content scripts load (document_end): a fresh instance whose auto-start init() runs here. */
async function loadIsolatedModules() {
    vi.resetModules();
    await import('../../content/temporary-chat-enabled-flag.js');
    instance = (await import('../../content/temporary-chat-delete.js')).default;
}

/** Toolbar reload to path: the old document goes away with both worlds' listeners, and a new document boots its document_start hook. */
function reloadPage(path) {
    instance.detachListeners();
    windowListeners.forEach(([type, listener, options]) => window.removeEventListener(type, listener, options));
    windowListeners.length = 0;
    page.dispose();
    bootPage(path, true);
}

/** Every DSS_AUTH_CAPTURED message carrying AUTH_TOKEN that reaches the isolated window from now on; observation only, it posts nothing. */
function watchTokenPosts() {
    const seen = [];
    window.addEventListener('message', (event) => {
        if (event.data?.type === T().DSS_AUTH_CAPTURED_TYPE && event.data.authorization === AUTH_TOKEN) seen.push(event.data.authorization);
    });
    return seen;
}

/** The page-load create returns U before the isolated modules load (the fast-load order of the bug). */
async function pageLoadCreateBeforeInit() {
    const create = page.createSession(U);
    await at(150);
    create.respond();
    await at(400);
}

/** First send in U, pushState to /a/chat/s/U, route create U2 (live order), starting at startMs. */
async function firstSendInU(startMs) {
    const completion = page.sendCompletion(U);
    await at(startMs + 100);
    page.pushState('/a/chat/s/' + U);
    await at(startMs + 130);
    const routeCreate = page.createSession(U2);
    await at(startMs + 200);
    completion.respond();
    await at(startMs + 300);
    routeCreate.respond();
    await at(startMs + 1800);
}

beforeEach(() => {
    vi.useFakeTimers();
    clockMs = 0;
    settingsStore = {};
    sessionStorage.clear();
    installBackground();
    window.navigation = new EventTarget();
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    savedFlag = globalThis.TemporaryChatEnabledFlag;
    // Record every window listener attached during the case, so afterEach can remove the resident ones the entry never detaches
    windowListeners = [];
    const addListener = window.addEventListener;
    vi.spyOn(window, 'addEventListener').mockImplementation(function (type, listener, options) {
        windowListeners.push([type, listener, options]);
        return addListener.call(this, type, listener, options);
    });
});

afterEach(() => {
    instance?.detachListeners();
    windowListeners.forEach(([type, listener, options]) => window.removeEventListener(type, listener, options));
    instance = null;
    page?.dispose();
    page = null;
    globalThis.TemporaryChatEnabledFlag = savedFlag;
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete window.navigation;
    sessionStorage.clear();
    setPathname('/');
    chrome.runtime.sendMessage = vi.fn();
});

describe('page traffic before the isolated modules load (document_start hook)', () => {
    it('R1: tracks U exactly once when the page-load create of U returned before the isolated modules loaded', async () => {
        bootPage('/', true);
        await pageLoadCreateBeforeInit();
        await loadIsolatedModules();
        await at(1200);
        expect(instance.readEnabledFlag(), 'precondition: the fresh instance read the switch as on').toBe(true);

        await firstSendInU(1300);

        expect(trackedUuids(), 'the first send in U, whose create the hook saw before the isolated modules loaded, must track U exactly once').toEqual([U]);
    });

    it('R2a: relays the token the hook captured before the isolated modules loaded, once, via DSS_SET_LAST_AUTH_TOKEN (switch on at load)', async () => {
        bootPage('/', true);
        await pageLoadCreateBeforeInit();
        await loadIsolatedModules();
        await at(1200);

        expect(tokenRelays(), 'the page token captured before init must reach the service worker exactly once, as it does when captured after init').toEqual([{ type: 'DSS_SET_LAST_AUTH_TOKEN', token: AUTH_TOKEN }]);
    });

    it('R2b: relays the token captured before the isolated modules loaded, once, when the switch is turned on later', async () => {
        bootPage('/', false);
        await pageLoadCreateBeforeInit();
        await loadIsolatedModules();
        await at(1200);
        expect(tokenRelays(), 'precondition: with the switch off, the token stays in the tab').toEqual([]);
        const callsBeforeSwitchOn = chrome.runtime.sendMessage.mock.calls.length;

        flipSwitch(true);
        await at(1300);

        expect(tokenRelays(callsBeforeSwitchOn), 'turning the switch on must hand the token captured before init to the service worker exactly once').toEqual([{ type: 'DSS_SET_LAST_AUTH_TOKEN', token: AUTH_TOKEN }]);
    });
});

describe('replay guards', () => {
    it('R3a: a create observed after the isolated modules loaded is tracked exactly once, and its token relayed once (no duplicate from a replay)', async () => {
        bootPage('/', true);
        await loadIsolatedModules();
        await at(400);
        const create = page.createSession(U);
        await at(550);
        create.respond();
        await at(800);

        await firstSendInU(1300);

        expect(trackedUuids(), 'U must be tracked exactly once').toEqual([U]);
        expect(tokenRelays(), 'the token captured after init must be relayed exactly once').toEqual([{ type: 'DSS_SET_LAST_AUTH_TOKEN', token: AUTH_TOKEN }]);
    });

    it('R3b: a create whose live post is still in flight when the isolated modules load is tracked exactly once', async () => {
        bootPage('/', true);
        const create = page.createSession(U);
        await at(150);
        create.respond(); // the live create post is queued, not yet delivered
        await loadIsolatedModules();
        await at(1200);

        await firstSendInU(1300);

        expect(trackedUuids(), 'U seen both live and in the replay must be tracked exactly once').toEqual([U]);
    });

    it('R3d: a token whose live post is still in flight when the isolated modules load reaches the service worker once, though it arrives live and again in the replay (switch on at load)', async () => {
        bootPage('/', true);
        const tokenPosts = watchTokenPosts();
        const create = page.createSession(U); // the page-load create sets the authorization header: the live token post is queued, not yet delivered
        await loadIsolatedModules();
        await at(150);
        create.respond();
        await at(1200);

        expect(tokenPosts, 'precondition: the token reached the isolated window twice, the live post and the replayed copy').toEqual([AUTH_TOKEN, AUTH_TOKEN]);
        expect(tokenRelays(), 'the same token delivered live and replayed must reach the service worker exactly once').toEqual([{ type: 'DSS_SET_LAST_AUTH_TOKEN', token: AUTH_TOKEN }]);
    });

    it('R3e: after a reload of the tracked temporary conversation, a token in flight at load reaches the service worker once, though it arrives live and again in the replay', async () => {
        bootPage('/', true);
        await loadIsolatedModules();
        await at(400);
        const create = page.createSession(U);
        await at(550);
        create.respond();
        await at(800);
        await firstSendInU(1300);
        expect(trackedUuids(), 'precondition: U is tracked before the reload').toEqual([U]);

        reloadPage('/a/chat/s/' + U);
        const callsBeforeReload = chrome.runtime.sendMessage.mock.calls.length;
        const tokenPosts = watchTokenPosts();
        const reloadCreate = page.createSession(U2); // the reloaded page's load create: its live token post is queued when the isolated modules load
        await loadIsolatedModules();
        await at(3250);
        reloadCreate.respond();
        await at(4500);

        expect(tokenPosts, 'precondition: the token reached the reloaded isolated window twice, the live post and the replayed copy').toEqual([AUTH_TOKEN, AUTH_TOKEN]);
        expect(tokenRelays(callsBeforeReload), 'the same token delivered live and replayed after the reload must reach the service worker exactly once').toEqual([{ type: 'DSS_SET_LAST_AUTH_TOKEN', token: AUTH_TOKEN }]);
    });

    it('R3c: a first send that went out before the isolated modules loaded is not replayed, so nothing is tracked from it', async () => {
        bootPage('/', true);
        await pageLoadCreateBeforeInit();
        await firstSendInU(500);
        await loadIsolatedModules();

        await at(4000);

        expect(trackedUuids(), 'completions are never replayed: a send the isolated side never saw must not track any session').toEqual([]);
    });
});
