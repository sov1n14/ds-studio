/**
 * Shared doubles for the temporary-chat specs (test/unit/temporary-chat-*.spec.js): the service-worker side of chrome.runtime.sendMessage, the reader of its track-for-deletion requests, and the absolute fake clock the scenarios step through.
 */
import { vi } from 'vitest';

/**
 * Replace chrome.runtime.sendMessage with a service-worker double over the store that readSettingsStore() returns at the moment of each request: GET_SETTINGS answers { ok: true, values } with the requested keys present in that store; when writesSettings is true, SET_SETTINGS merges message.values into that store and answers { ok: true }; every other message gets a fresh otherReply().
 * readSettingsStore is a function, so a spec that reassigns its store object keeps the double reading and writing the current one.
 */
function installSettingsDouble(readSettingsStore, { writesSettings, otherReply }) {
    chrome.runtime.sendMessage = vi.fn(async (message) => {
        if (message?.type === globalThis.DSS_SETTINGS_MSG.GET_SETTINGS) {
            const settingsStore = readSettingsStore();
            const values = {};
            (message.keys || []).forEach((key) => {
                if (key in settingsStore) values[key] = settingsStore[key];
            });
            return { ok: true, values };
        }
        if (writesSettings && message?.type === globalThis.DSS_SETTINGS_MSG.SET_SETTINGS) {
            Object.assign(readSettingsStore(), message.values);
            return { ok: true };
        }
        return otherReply();
    });
}

/** Install the read-only service-worker double for the scenario specs: SET_SETTINGS leaves the store untouched, and every message other than GET_SETTINGS gets { ok: true }. */
export function installBackground(readSettingsStore) {
    installSettingsDouble(readSettingsStore, { writesSettings: false, otherReply: () => ({ ok: true }) });
}

/**
 * Install the read-write settings route the way background does: SET_SETTINGS writes into the store, and every message other than GET_SETTINGS and SET_SETTINGS gets { ok: true, values: {} }.
 * One implementation keyed on message.keys serves both readers: the feature-toggle pipeline asks for ['isEnabled'], the flag module asks for ['dss-temporary-chat-enabled'].
 */
export function installSettingsRoute(readSettingsStore) {
    installSettingsDouble(readSettingsStore, { writesSettings: true, otherReply: () => ({ ok: true, values: {} }) });
}

/** Every uuid the content side asked the service worker to track for deletion, in order. */
export function trackedUuids() {
    return chrome.runtime.sendMessage.mock.calls.map(([message]) => message).filter((message) => message?.type === globalThis.DSS_TEMP_CHAT.DSS_MSG_TRACK_FOR_DELETION).map((message) => message.uuid);
}

/**
 * A scenario clock over vitest fake timers. at(ms) advances the fake clock to absolute time ms, relative to the scenario start; nowMs is the absolute time reached so far; reset() returns to the scenario start without moving the timers.
 * at is a closure, so a spec may destructure it.
 */
export function createScenarioClock() {
    let nowMs = 0;
    return {
        get nowMs() { return nowMs; },
        reset() { nowMs = 0; },
        async at(ms) {
            await vi.advanceTimersByTimeAsync(ms - nowMs);
            nowMs = ms;
        },
    };
}
