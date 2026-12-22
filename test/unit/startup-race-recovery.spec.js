/**
 * Edge/Chromium pinned-tab startup race recovery tests:
 *   1. Content modules recover when SW cold-start initially rejects with
 *      "Receiving end does not exist" / "The message port closed before".
 *   2. Static manifest CSS is registered at document_start (not delayed to document_end).
 *   3. PresetOverlay re-positions when a background-restored tab becomes visible.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import '../../utils/message-constants.js';
import { forwardStrykerNamespace } from '../helpers/stryker-namespace.js';

const NO_RECEIVER_ERR = 'Could not establish connection. Receiving end does not exist.';
const PORT_CLOSED_ERR = 'The message port closed before a response was received.';

function createOnMessageStub() {
    const listeners = new Set();
    return {
        addListener: (fn) => listeners.add(fn),
        removeListener: (fn) => listeners.delete(fn),
        hasListener: (fn) => listeners.has(fn),
        callListeners: (...args) => [...listeners].forEach((fn) => fn(...args)),
        listenerCount: () => listeners.size,
    };
}

describe('SW cold-start recovery across content modules', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        chrome.runtime.onMessage = createOnMessageStub();
        chrome.runtime.sendMessage = vi.fn();
        document.head.innerHTML = '';
        document.body.innerHTML = '';
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('feature-toggle retries on Receiving end does not exist and enables the feature', async () => {
        vi.resetModules();
        await import('../../utils/runtime-message-retry.js');
        await import('../../content/feature-toggle.js');

        chrome.runtime.sendMessage
            .mockRejectedValueOnce(new Error(NO_RECEIVER_ERR))
            .mockRejectedValueOnce(new Error(PORT_CLOSED_ERR))
            .mockResolvedValueOnce({ ok: true, values: { isEnabled: true, isHideThinkingEnabled: true } });

        const onEnable = vi.fn();
        const unregister = globalThis.DSSFeatureToggle.registerFeatureToggle({
            ownKey: 'isHideThinkingEnabled',
            onEnable,
            onDisable: vi.fn(),
        });

        await vi.advanceTimersByTimeAsync(100 + 200);
        expect(onEnable).toHaveBeenCalledTimes(1);
        expect(chrome.runtime.sendMessage).toHaveBeenCalledTimes(3);
        unregister();
    });

    it('width-feature retries initial GET_SETTINGS and injects its <style> tag', async () => {
        vi.resetModules();
        await import('../../utils/runtime-message-retry.js');
        await import('../../content/ds-selectors.js');
        await import('../../content/feature-toggle.js');
        await import('../../content/width-feature.js');

        chrome.runtime.sendMessage
            .mockRejectedValueOnce(new Error(NO_RECEIVER_ERR))
            .mockResolvedValueOnce({ ok: true, values: { dsChatWidth: 85 } })
            .mockRejectedValueOnce(new Error(PORT_CLOSED_ERR))
            .mockResolvedValueOnce({ ok: true, values: { isEnabled: true, dsChatWidthEnabled: true } });

        const feature = globalThis.DSSWidthFeature.create({
            STYLE_ID: 'ds-test-width-style',
            ENABLED_KEY: 'dsChatWidthEnabled',
            PERCENT_KEY: 'dsChatWidth',
            getCSS: (pct) => `.test { max-width: ${pct}vw; }`,
        });

        const startPromise = feature.start();
        await vi.advanceTimersByTimeAsync(100 + 100);
        await startPromise;

        const style = document.getElementById('ds-test-width-style');
        expect(style).not.toBeNull();
        expect(style.textContent).toContain('85vw');
        feature.destroy();
    });

    it('temporary-chat-enabled-flag retries initFromStorage on transient SW error', async () => {
        vi.resetModules();
        await import('../../utils/runtime-message-retry.js');
        await import('../../content/temporary-chat-enabled-flag.js');

        chrome.runtime.sendMessage
            .mockRejectedValueOnce(new Error(NO_RECEIVER_ERR))
            .mockResolvedValueOnce({ ok: true, values: { [globalThis.DSS_TEMP_CHAT.DSS_TEMP_CHAT_STORAGE_KEY]: true } });

        const initPromise = globalThis.TemporaryChatEnabledFlag.initFromStorage();
        await vi.advanceTimersByTimeAsync(100);
        await initPromise;

        expect(globalThis.TemporaryChatEnabledFlag.isEnabled()).toBe(true);
    });

    it('temporary-chat-sidebar-hide retries snapshot fetch on transient SW error', async () => {
        vi.resetModules();
        await import('../../utils/runtime-message-retry.js');
        await import('../../content/ds-selectors.js');
        await import('../../content/temporary-chat-sidebar-hide.js');

        const link = document.createElement('a');
        link.setAttribute('href', '/a/chat/s/uuid-cold-start');
        document.body.appendChild(link);

        chrome.runtime.sendMessage
            .mockRejectedValueOnce(new Error(NO_RECEIVER_ERR))
            .mockResolvedValueOnce({ ok: true, uuids: ['uuid-cold-start'] });

        globalThis.TemporaryChatSidebarHide.init();
        await vi.advanceTimersByTimeAsync(150);

        expect(link.classList.contains('ds-temp-chat-hidden')).toBe(true);
        globalThis.TemporaryChatSidebarHide.stop();
    });

    it('websearch-toggle retries initial GET_SETTINGS on transient SW error and applies mode', async () => {
        vi.resetModules();
        await import('../../utils/runtime-message-retry.js');
        await import('../../utils/storage-manager.js');
        await import('../../content/ds-selectors.js');
        await import('../../content/feature-toggle.js');

        chrome.runtime.sendMessage
            .mockRejectedValueOnce(new Error(NO_RECEIVER_ERR))
            .mockResolvedValueOnce({ ok: true, values: { dsWebSearchToggle: 'off' } })
            .mockResolvedValueOnce({ ok: true, values: { isEnabled: true } });

        const loaded = await import('../../content/websearch-toggle.js');
        const toggle = loaded.default || loaded;

        await vi.advanceTimersByTimeAsync(100);
        expect(toggle.mode).toBe('off');
        expect(toggle.enabled).toBe(true);
        toggle.disable();
    });
});

describe('manifest.json static CSS document_start contract', () => {
    const STATIC_CSS_FILES = [
        'content/censor-reply-restore.css',
        'content/go-top.css',
        'content/preset-dropdown.css',
        'content/quote-reply.css',
        'content/temporary-chat-toggle.css',
    ];

    it('registers all 5 static CSS files in a document_start entry and removes them from document_end', () => {
        const manifest = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../manifest.json'), 'utf8'));
        const docEndEntries = manifest.content_scripts.filter((e) => e.run_at === 'document_end');
        const docStartCssEntries = manifest.content_scripts.filter(
            (e) => e.run_at === 'document_start' && Array.isArray(e.css) && e.css.length > 0
        );

        expect(docStartCssEntries).toHaveLength(1);
        expect(docStartCssEntries[0].css).toEqual(STATIC_CSS_FILES);
        expect(docStartCssEntries[0].matches).toEqual(['*://chat.deepseek.com/*']);

        for (const entry of docEndEntries) {
            expect(entry.css || []).toEqual([]);
        }
    });
});

describe('PresetViewportSync.setupVisibilityChangeListener & PresetOverlay visibility re-sync', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        document.body.innerHTML = '';
        Object.defineProperty(document, 'visibilityState', {
            configurable: true,
            get: () => 'visible',
        });
    });

    it('invokes onVisible via scheduleFrame only when visibilityState is visible', async () => {
        vi.resetModules();
        await import('../../content/preset-viewport-sync.js');
        const sync = globalThis.__DS_PresetViewportSync;

        let state = 'hidden';
        Object.defineProperty(document, 'visibilityState', {
            configurable: true,
            get: () => state,
        });

        const onVisible = vi.fn();
        const scheduleFrame = (fn) => fn();
        const handler = sync.setupVisibilityChangeListener(onVisible, scheduleFrame);

        document.dispatchEvent(new Event('visibilitychange'));
        expect(onVisible).not.toHaveBeenCalled();

        state = 'visible';
        document.dispatchEvent(new Event('visibilitychange'));
        expect(onVisible).toHaveBeenCalledTimes(1);

        document.removeEventListener('visibilitychange', handler);
        document.dispatchEvent(new Event('visibilitychange'));
        expect(onVisible).toHaveBeenCalledTimes(1);
    });

    it('validates onVisible and scheduleFrame arguments', async () => {
        vi.resetModules();
        const mod = await import('../../content/preset-viewport-sync.js');
        const { setupVisibilityChangeListener } = globalThis.__DS_PresetViewportSync;
        expect((mod.default || mod).setupVisibilityChangeListener).toBeTypeOf('function');

        expect(() => setupVisibilityChangeListener(null, () => {})).toThrow('setupVisibilityChangeListener: onVisible must be a function');
        expect(() => setupVisibilityChangeListener(() => {}, null)).toThrow('setupVisibilityChangeListener: scheduleFrame must be a function');
    });

    it('PresetOverlay repositions on visibilitychange, replaces previous listener on re-setup, and cleans up on unmount', async () => {
        vi.stubGlobal('requestAnimationFrame', (cb) => { cb(); return 1; });
        vi.resetModules();
        await import('../../content/preset-viewport-sync.js');
        await import('../../content/preset-overlay.controller.js');

        const target = document.createElement('div');
        document.body.appendChild(target);

        const overlay = globalThis.__DS_PresetOverlay.createPresetOverlay({
            storageManager: { getSettings: () => Promise.resolve({ promptPresets: [] }) },
            i18n: globalThis.dsI18n,
            getIsEnabled: () => true,
            getCurrentChatUuid: () => null,
            getChatPresetMap: () => ({}),
            setChatPresetMap: () => {},
            setPendingPresetId: () => {},
            getPendingPresetId: () => null,
            updatePromptPrefixFromBinding: () => Promise.resolve(),
            refreshGlobalPromptEnabled: () => Promise.resolve(),
            isExtensionContextValid: () => true,
        });

        overlay.mountTo(target);
        const repositionSpy = vi.spyOn(overlay, 'reposition');

        Object.defineProperty(document, 'visibilityState', {
            configurable: true,
            get: () => 'visible',
        });

        document.dispatchEvent(new Event('visibilitychange'));
        expect(repositionSpy).toHaveBeenCalledTimes(1);

        // Re-running setupVisibilityChangeListener must replace, not stack, listeners
        overlay.setupVisibilityChangeListener();
        document.dispatchEvent(new Event('visibilitychange'));
        expect(repositionSpy).toHaveBeenCalledTimes(2);

        // Unmounting must detach the listener completely
        overlay.unmount();
        document.dispatchEvent(new Event('visibilitychange'));
        expect(repositionSpy).toHaveBeenCalledTimes(2);
    });
});

describe('content/content-script.js PING responder', () => {
    it('replies { alive: true } to DSS_CONTENT_MSG.PING', async () => {
        const onMessage = createOnMessageStub();
        chrome.runtime.onMessage = onMessage;
        chrome.runtime.sendMessage = vi.fn(async () => ({ ok: true, values: {} }));

        vi.resetModules();
        await import('../../utils/storage-manager.js');
        await import('../../content/ds-selectors.js');
        await import('../../content/chat-binding-controller.js');
        await import('../../content/prompt-injector.send-button.js');
        await import('../../content/prompt-injector.controller.js');
        await import('../../content/content-script.js');

        const sendResponse = vi.fn();
        onMessage.callListeners({ action: globalThis.DSS_CONTENT_MSG.PING }, {}, sendResponse);

        expect(sendResponse).toHaveBeenCalledTimes(1);
        expect(sendResponse).toHaveBeenCalledWith({ alive: true });

        const unknownReply = vi.fn();
        onMessage.callListeners({ action: 'UNKNOWN_ACTION' }, {}, unknownReply);
        expect(unknownReply).not.toHaveBeenCalled();

        const exportReply = vi.fn();
        onMessage.callListeners({ action: globalThis.DSS_CONTENT_MSG.EXPORT_MARKDOWN }, {}, exportReply);
        expect(exportReply).toHaveBeenCalledWith({ received: true });
    });
});

describe('MAIN-world hook re-injection idempotency', () => {
    const vm = require('node:vm');

    function runInContext(relPath, ctx) {
        forwardStrykerNamespace(ctx);
        const src = fs.readFileSync(path.resolve(__dirname, '../..', relPath), 'utf8');
        vm.runInContext(src, ctx, { filename: relPath });
    }

    it('censor-xhr-hook.js does not double-wrap XMLHttpRequest or fetch when re-injected', () => {
        const origOpen = function open() {};
        const origSend = function send() {};
        const origSetHeader = function setRequestHeader() {};
        const origFetch = () => Promise.resolve();
        const listeners = [];
        const ctx = vm.createContext({
            XMLHttpRequest: { prototype: { open: origOpen, send: origSend, setRequestHeader: origSetHeader } },
            fetch: origFetch,
            SseParser: {},
            addEventListener: (type, fn) => listeners.push({ type, fn }),
            postMessage: () => {},
            console,
            Set,
            Map,
        });
        ctx.window = ctx;
        ctx.globalThis = ctx;

        runInContext('content/censor-xhr-hook.js', ctx);
        const wrappedOpen = ctx.XMLHttpRequest.prototype.open;
        const wrappedFetch = ctx.fetch;
        const listenerCount = listeners.length;

        runInContext('content/censor-xhr-hook.js', ctx);
        expect(ctx.XMLHttpRequest.prototype.open).toBe(wrappedOpen);
        expect(ctx.fetch).toBe(wrappedFetch);
        expect(listeners.length).toBe(listenerCount);
    });

    it('temporary-chat-history-hook.js does not double-wrap history.pushState/replaceState when re-injected', () => {
        const ctx = vm.createContext({
            DSS_TEMP_CHAT_MESSAGE_TYPES: { HISTORY_NAV: 'DSS_HISTORY_NAV' },
            history: { pushState: () => {}, replaceState: () => {} },
            location: { href: 'https://chat.deepseek.com/' },
            postMessage: () => {},
            URL,
        });
        ctx.window = ctx;
        ctx.globalThis = ctx;

        runInContext('content/temporary-chat-history-hook.js', ctx);
        const wrappedPush = ctx.history.pushState;
        const wrappedReplace = ctx.history.replaceState;

        runInContext('content/temporary-chat-history-hook.js', ctx);
        expect(ctx.history.pushState).toBe(wrappedPush);
        expect(ctx.history.replaceState).toBe(wrappedReplace);
    });

    it('temporary-chat-fiber-delete.js does not attach duplicate message listeners when re-injected', () => {
        const listeners = [];
        const ctx = vm.createContext({
            DSS_TEMP_CHAT_MESSAGE_TYPES: { FIBER_DELETE: 'DSS_FIBER_DELETE', FIBER_DELETE_RESULT: 'DSS_FIBER_DELETE_RESULT' },
            addEventListener: (type, fn) => listeners.push({ type, fn }),
            postMessage: () => {},
            document: { querySelector: () => null },
        });
        ctx.window = ctx;
        ctx.globalThis = ctx;

        runInContext('content/temporary-chat-fiber-delete.js', ctx);
        expect(listeners).toHaveLength(1);

        runInContext('content/temporary-chat-fiber-delete.js', ctx);
        expect(listeners).toHaveLength(1);
    });
});
