/**
 * Shared doubles for the temporary-chat scenario specs (test/unit/temporary-chat-delete.*.spec.js): the service-worker side of chrome.runtime.sendMessage, the reader of its track-for-deletion requests, and the absolute fake clock the scenarios step through.
 */
import { vi } from 'vitest';

/**
 * Replace chrome.runtime.sendMessage with the service-worker trust boundary: the settings route answers GET_SETTINGS with the requested keys present in the store that readSettingsStore() returns at the moment of the request, and every other message gets { ok: true }.
 * readSettingsStore is a function, so a spec that reassigns its store object keeps the double reading the current one.
 */
export function installBackground(readSettingsStore) {
    chrome.runtime.sendMessage = vi.fn(async (message) => {
        if (message?.type === globalThis.DSS_SETTINGS_MSG.GET_SETTINGS) {
            const settingsStore = readSettingsStore();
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
