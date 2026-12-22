/**
 * background/tab-injection-recovery.js — programmatic fallback injection when Edge/Chromium
 * restores a pinned DeepSeek tab without running declarative content_scripts.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import '../../utils/message-constants.js';
import '../../utils/runtime-message-errors.js';
import { createWorld, settle } from '../helpers/unload-grace-harness.js';

const NO_RECEIVER_ERR = 'Could not establish connection. Receiving end does not exist.';

function createEventStub() {
    const listeners = new Set();
    return {
        addListener: (fn) => listeners.add(fn),
        removeListener: (fn) => listeners.delete(fn),
        callListeners: (...args) => [...listeners].forEach((fn) => fn(...args)),
        listenerCount: () => listeners.size,
    };
}

const SAMPLE_MANIFEST = {
    content_scripts: [
        { matches: ['*://chat.deepseek.com/*'], js: ['utils/a.js', 'content/b.js'], run_at: 'document_end' },
        { matches: ['*://chat.deepseek.com/*'], css: ['content/style.css'], run_at: 'document_start' },
        { matches: ['*://chat.deepseek.com/*'], js: ['content/main-hook.js'], world: 'MAIN', run_at: 'document_start' },
    ],
};

let recovery;

beforeEach(async () => {
    chrome.runtime.onStartup = createEventStub();
    chrome.runtime.onInstalled = createEventStub();
    chrome.runtime.getManifest = vi.fn(() => SAMPLE_MANIFEST);
    chrome.tabs.query = vi.fn(async () => []);
    chrome.tabs.get = vi.fn(async () => null);
    chrome.tabs.sendMessage = vi.fn();
    chrome.tabs.onUpdated = createEventStub();
    chrome.tabs.onActivated = createEventStub();
    chrome.scripting = {
        insertCSS: vi.fn(async () => {}),
        executeScript: vi.fn(async () => []),
    };

    vi.resetModules();
    const mod = await import('../../background/tab-injection-recovery.js');
    recovery = mod.default || globalThis.DSSTabInjectionRecovery;
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('DSSTabInjectionRecovery.isDeepSeekUrl', () => {
    it.each([
        'https://chat.deepseek.com/',
        'https://chat.deepseek.com/a/chat/s/123',
        'http://chat.deepseek.com',
        'HTTPS://CHAT.DEEPSEEK.COM/foo',
    ])('returns true for %s', (url) => {
        expect(recovery.isDeepSeekUrl(url)).toBe(true);
    });

    it.each([
        'https://example.com/',
        'https://chat.deepseek.com.evil.com/',
        'https://evil.com/https://chat.deepseek.com/',
        'https://chat.deepseek.com?foo=1',
        'edge://newtab/',
        '',
        null,
        undefined,
        { toString: () => 'https://chat.deepseek.com/' },
    ])('returns false for %s', (url) => {
        expect(recovery.isDeepSeekUrl(url)).toBe(false);
    });
});

describe('DSSTabInjectionRecovery.ensureTabInjected', () => {
    it('does not inject when the content script answers PING with alive: true', async () => {
        chrome.tabs.sendMessage.mockResolvedValueOnce({ alive: true });

        const injected = await recovery.ensureTabInjected(42);

        expect(injected).toBe(false);
        expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(42, { action: globalThis.DSS_CONTENT_MSG.PING });
        expect(chrome.scripting.insertCSS).not.toHaveBeenCalled();
        expect(chrome.scripting.executeScript).not.toHaveBeenCalled();
    });

    it('injects CSS, then MAIN world JS, then ISOLATED world JS when PING fails with Receiving end does not exist', async () => {
        chrome.tabs.sendMessage.mockRejectedValueOnce(new Error(NO_RECEIVER_ERR));
        const callOrder = [];
        chrome.scripting.insertCSS.mockImplementation(async (arg) => { callOrder.push(['css', arg]); });
        chrome.scripting.executeScript.mockImplementation(async (arg) => { callOrder.push(['js', arg]); return []; });

        const injected = await recovery.ensureTabInjected(7);

        expect(injected).toBe(true);
        expect(callOrder).toEqual([
            ['css', { target: { tabId: 7 }, files: ['content/style.css'] }],
            ['js', { target: { tabId: 7 }, files: ['content/main-hook.js'], world: 'MAIN' }],
            ['js', { target: { tabId: 7 }, files: ['utils/a.js', 'content/b.js'], world: 'ISOLATED' }],
        ]);
    });

    it('does not inject on non-no-receiver ping errors', async () => {
        chrome.tabs.sendMessage.mockRejectedValueOnce(new Error('Tab was closed'));

        const injected = await recovery.ensureTabInjected(9);

        expect(injected).toBe(false);
        expect(chrome.scripting.insertCSS).not.toHaveBeenCalled();
        expect(chrome.scripting.executeScript).not.toHaveBeenCalled();
    });

    it('deduplicates concurrent recovery attempts for the same tabId', async () => {
        let rejectPing;
        chrome.tabs.sendMessage.mockImplementationOnce(() => new Promise((_res, rej) => { rejectPing = rej; }));

        const first = recovery.ensureTabInjected(11);
        const second = recovery.ensureTabInjected(11);

        expect(await second).toBe(false);
        rejectPing(new Error(NO_RECEIVER_ERR));
        expect(await first).toBe(true);
        expect(chrome.scripting.executeScript).toHaveBeenCalledTimes(2);
    });

    it('catches scripting injection failures and returns false, then allows a subsequent retry', async () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        chrome.tabs.sendMessage.mockRejectedValue(new Error(NO_RECEIVER_ERR));
        chrome.scripting.insertCSS
            .mockRejectedValueOnce(new Error('Cannot access contents of url'))
            .mockResolvedValueOnce();

        expect(await recovery.ensureTabInjected(15)).toBe(false);
        expect(warnSpy).toHaveBeenCalledWith('[DSS] tab-injection-recovery:', expect.any(Error));

        // inFlightTabs must be cleared in finally so a later attempt for the same tabId proceeds
        expect(await recovery.ensureTabInjected(15)).toBe(true);
    });

    it('returns false without messaging when tabId is not a number or scripting/getManifest is unavailable', async () => {
        expect(await recovery.ensureTabInjected(undefined)).toBe(false);
        expect(chrome.tabs.sendMessage).not.toHaveBeenCalled();

        const origScripting = chrome.scripting;
        chrome.scripting = undefined;
        expect(await recovery.ensureTabInjected(5)).toBe(false);
        chrome.scripting = origScripting;

        chrome.runtime.getManifest = undefined;
        expect(await recovery.ensureTabInjected(5)).toBe(false);
        expect(chrome.tabs.sendMessage).not.toHaveBeenCalled();
    });

    it('proceeds with injection when PING resolves undefined or alive: false, handles null manifest, and skips empty css/js arrays', async () => {
        chrome.tabs.sendMessage.mockResolvedValueOnce(undefined);
        chrome.runtime.getManifest.mockReturnValueOnce(null);
        expect(await recovery.ensureTabInjected(17)).toBe(true);
        expect(chrome.scripting.insertCSS).not.toHaveBeenCalled();
        expect(chrome.scripting.executeScript).not.toHaveBeenCalled();

        chrome.tabs.sendMessage.mockResolvedValueOnce({ alive: false });
        chrome.runtime.getManifest.mockReturnValueOnce({
            content_scripts: [
                { matches: ['*://chat.deepseek.com/*'], css: [], js: [] },
                { matches: ['*://chat.deepseek.com/*'], world: 'MAIN', js: [] },
                { matches: ['*://chat.deepseek.com/*'], js: ['content/only.js'] },
            ],
        });

        const injected = await recovery.ensureTabInjected(18);

        expect(injected).toBe(true);
        expect(chrome.scripting.insertCSS).not.toHaveBeenCalled();
        expect(chrome.scripting.executeScript).toHaveBeenCalledTimes(1);
        expect(chrome.scripting.executeScript).toHaveBeenCalledWith({
            target: { tabId: 18 },
            files: ['content/only.js'],
            world: 'ISOLATED',
        });
    });
});

describe('DSSTabInjectionRecovery.recoverAllDeepSeekTabs & install()', () => {
    it('recovers only complete, non-discarded DeepSeek tabs with numeric ids', async () => {
        chrome.tabs.query.mockResolvedValueOnce([
            null,
            { id: 1, url: 'https://chat.deepseek.com/', status: 'complete', discarded: false },
            { id: 2, url: 'https://chat.deepseek.com/', status: 'loading', discarded: false },
            { id: 3, url: 'https://chat.deepseek.com/', status: 'complete', discarded: true },
            { id: 'bad', url: 'https://chat.deepseek.com/', status: 'complete', discarded: false },
        ]);
        chrome.tabs.sendMessage.mockRejectedValue(new Error(NO_RECEIVER_ERR));

        await recovery.recoverAllDeepSeekTabs();

        expect(chrome.tabs.sendMessage).toHaveBeenCalledTimes(1);
        expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(1, { action: 'DSS_CONTENT_PING' });
    });

    it('handles chrome.tabs.query rejection and non-array result gracefully', async () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        chrome.tabs.query.mockRejectedValueOnce(new Error('query failed'));
        await recovery.recoverAllDeepSeekTabs();
        expect(warnSpy).toHaveBeenCalledWith('[DSS] tab-injection-recovery query:', expect.any(Error));

        chrome.tabs.query.mockResolvedValueOnce(null);
        await recovery.recoverAllDeepSeekTabs();
        expect(chrome.tabs.sendMessage).not.toHaveBeenCalled();
    });

    it('install() wires onStartup, onInstalled, onUpdated, and onActivated independently and filters non-matching events', async () => {
        chrome.tabs.sendMessage.mockRejectedValue(new Error(NO_RECEIVER_ERR));
        chrome.tabs.query
            .mockResolvedValueOnce([{ id: 20, url: 'https://chat.deepseek.com/', status: 'complete', discarded: false }])
            .mockResolvedValueOnce([{ id: 21, url: 'https://chat.deepseek.com/', status: 'complete', discarded: false }]);
        chrome.tabs.get
            .mockResolvedValueOnce({ id: 22, url: 'https://chat.deepseek.com/', status: 'complete', discarded: false })
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce({ id: 29, url: 'https://chat.deepseek.com/', status: 'complete', discarded: true })
            .mockResolvedValueOnce({ id: 24, url: 'https://chat.deepseek.com/', status: 'loading', discarded: false })
            .mockResolvedValueOnce({ id: 25, url: 'https://example.com/', status: 'complete', discarded: false })
            .mockRejectedValueOnce(new Error('tab gone'));

        recovery.install();

        chrome.runtime.onStartup.callListeners();
        await new Promise((r) => setTimeout(r, 0));
        expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(20, { action: 'DSS_CONTENT_PING' });

        chrome.runtime.onInstalled.callListeners();
        await new Promise((r) => setTimeout(r, 0));
        expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(21, { action: 'DSS_CONTENT_PING' });

        chrome.tabs.onUpdated.callListeners(23, { status: 'complete' }, { id: 23, url: 'https://chat.deepseek.com/' });
        chrome.tabs.onUpdated.callListeners(26, { status: 'loading' }, { id: 26, url: 'https://chat.deepseek.com/' });
        chrome.tabs.onUpdated.callListeners(27, { status: 'complete' }, { id: 27, url: 'https://example.com/' });
        chrome.tabs.onActivated.callListeners({ tabId: 22 });
        chrome.tabs.onActivated.callListeners({ tabId: 30 });
        chrome.tabs.onActivated.callListeners({ tabId: 29 });
        chrome.tabs.onActivated.callListeners({ tabId: 24 });
        chrome.tabs.onActivated.callListeners({ tabId: 25 });
        chrome.tabs.onActivated.callListeners({ tabId: 28 });
        await new Promise((r) => setTimeout(r, 0));

        expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(22, { action: 'DSS_CONTENT_PING' });
        expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(23, { action: 'DSS_CONTENT_PING' });
        expect(chrome.tabs.sendMessage).not.toHaveBeenCalledWith(24, expect.anything());
        expect(chrome.tabs.sendMessage).not.toHaveBeenCalledWith(25, expect.anything());
        expect(chrome.tabs.sendMessage).not.toHaveBeenCalledWith(26, expect.anything());
        expect(chrome.tabs.sendMessage).not.toHaveBeenCalledWith(27, expect.anything());
        expect(chrome.tabs.sendMessage).not.toHaveBeenCalledWith(28, expect.anything());
        expect(chrome.tabs.sendMessage).not.toHaveBeenCalledWith(29, expect.anything());
        expect(chrome.tabs.sendMessage).not.toHaveBeenCalledWith(30, expect.anything());
    });

    it('install() tolerates missing chrome.tabs.onUpdated, onActivated, and tabs.get', () => {
        chrome.tabs.onUpdated = undefined;
        chrome.tabs.onActivated = undefined;
        expect(() => recovery.install()).not.toThrow();

        chrome.tabs.onActivated = createEventStub();
        chrome.tabs.get = undefined;
        recovery.install();
        expect(() => chrome.tabs.onActivated.callListeners({ tabId: 1 })).not.toThrow();
    });

    it('service-worker.js installs DSSTabInjectionRecovery at top level so onStartup queries DeepSeek tabs', async () => {
        const world = createWorld();
        const querySpy = vi.spyOn(world.chrome.tabs, 'query').mockResolvedValue([]);
        for (const fn of [...world.events.onStartup.listeners]) fn();
        await settle(world);
        expect(querySpy).toHaveBeenCalledWith({ url: world.worker.DSS_TAB_URL });
    });

    it('publishes DSS_CONTENT_MSG.PING and the recovery API on globalThis and module.exports', async () => {
        vi.resetModules();
        await import('../../utils/message-constants.js');
        const exported = require('../../background/tab-injection-recovery.js');
        expect(globalThis.DSS_CONTENT_MSG.PING).toBe('DSS_CONTENT_PING');
        expect(globalThis.DSSTabInjectionRecovery.install).toBeTypeOf('function');
        expect(exported.install).toBeTypeOf('function');
    });
});
