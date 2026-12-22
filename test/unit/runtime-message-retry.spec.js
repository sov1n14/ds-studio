/**
 * utils/runtime-message-retry.js — transient SW cold-start retry for idempotent read messages.
 *
 * Contract:
 *   - DSSRuntimeMessageRetry.isTransientReadError(err) is true for Chrome/Edge's
 *     "Receiving end does not exist" and "The message port closed before" rejections
 *     (Error, string, or { message } object), and false for permanent errors such as
 *     "Extension context invalidated" or unrelated failures.
 *   - DSSRuntimeMessageRetry.sendWithRetry(message, options) sends message via
 *     chrome.runtime.sendMessage and retries only on transient read errors with
 *     exponential backoff (initialDelayMs * 2^attempt), up to maxRetries retries.
 *   - Synchronous throws from chrome.runtime.sendMessage follow the same classification.
 *   - manifest.json loads utils/runtime-message-retry.js after utils/runtime-message-errors.js
 *     and before content/feature-toggle.js.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const NO_RECEIVER_ERR = 'Could not establish connection. Receiving end does not exist.';
const PORT_CLOSED_ERR = 'The message port closed before a response was received.';
const INVALIDATED_ERR = 'Extension context invalidated.';

let retryMod;

beforeEach(async () => {
    vi.useFakeTimers();
    chrome.runtime.sendMessage = vi.fn();
    vi.resetModules();
    const loaded = await import('../../utils/runtime-message-retry.js');
    retryMod = loaded.default || globalThis.DSSRuntimeMessageRetry;
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe('DSSRuntimeMessageRetry.isTransientReadError', () => {
    it.each([
        ['Error with Receiving end does not exist', new Error(NO_RECEIVER_ERR)],
        ['plain string with Receiving end does not exist', NO_RECEIVER_ERR],
        ['Error with message port closed', new Error(PORT_CLOSED_ERR)],
        ['object with message port closed in different case', { message: 'THE MESSAGE PORT CLOSED BEFORE response' }],
    ])('returns true for %s', (_label, err) => {
        expect(retryMod.isTransientReadError(err)).toBe(true);
    });

    it.each([
        ['Extension context invalidated', new Error(INVALIDATED_ERR)],
        ['generic error', new Error('boom')],
        ['undefined', undefined],
        ['null', null],
        ['empty string', ''],
    ])('returns false for %s', (_label, err) => {
        expect(retryMod.isTransientReadError(err)).toBe(false);
    });
});

describe('DSSRuntimeMessageRetry.sendWithRetry', () => {
    it('resolves immediately on first success without waiting for timers', async () => {
        chrome.runtime.sendMessage.mockResolvedValueOnce({ ok: true, values: { isEnabled: true } });

        const result = await retryMod.sendWithRetry({ type: 'DSS_GET_SETTINGS', keys: ['isEnabled'] });

        expect(result).toEqual({ ok: true, values: { isEnabled: true } });
        expect(chrome.runtime.sendMessage).toHaveBeenCalledTimes(1);
    });

    it('retries on Receiving end does not exist with exponential backoff until SW responds', async () => {
        chrome.runtime.sendMessage
            .mockRejectedValueOnce(new Error(NO_RECEIVER_ERR))
            .mockRejectedValueOnce(new Error(PORT_CLOSED_ERR))
            .mockResolvedValueOnce({ ok: true, values: { isEnabled: true } });

        const promise = retryMod.sendWithRetry(
            { type: 'DSS_GET_SETTINGS', keys: ['isEnabled'] },
            { maxRetries: 4, initialDelayMs: 100 }
        );

        await Promise.resolve();
        expect(chrome.runtime.sendMessage).toHaveBeenCalledTimes(1);

        // First retry fires after 100ms
        await vi.advanceTimersByTimeAsync(99);
        expect(chrome.runtime.sendMessage).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(1);
        expect(chrome.runtime.sendMessage).toHaveBeenCalledTimes(2);

        // Second retry fires after 200ms
        await vi.advanceTimersByTimeAsync(199);
        expect(chrome.runtime.sendMessage).toHaveBeenCalledTimes(2);
        await vi.advanceTimersByTimeAsync(1);
        expect(chrome.runtime.sendMessage).toHaveBeenCalledTimes(3);

        await expect(promise).resolves.toEqual({ ok: true, values: { isEnabled: true } });
    });

    it('rejects with the last error once maxRetries are exhausted', async () => {
        chrome.runtime.sendMessage.mockRejectedValue(new Error(NO_RECEIVER_ERR));

        const promise = retryMod.sendWithRetry(
            { type: 'DSS_GET_SETTINGS', keys: ['isEnabled'] },
            { maxRetries: 2, initialDelayMs: 50 }
        );
        const caught = promise.catch((err) => err);

        await vi.advanceTimersByTimeAsync(50 + 100);

        const err = await caught;
        expect(err).toBeInstanceOf(Error);
        expect(err.message).toBe(NO_RECEIVER_ERR);
        expect(chrome.runtime.sendMessage).toHaveBeenCalledTimes(3);
    });

    it('does not retry on Extension context invalidated or unrelated errors', async () => {
        chrome.runtime.sendMessage.mockRejectedValueOnce(new Error(INVALIDATED_ERR));

        await expect(
            retryMod.sendWithRetry({ type: 'DSS_GET_SETTINGS', keys: ['isEnabled'] })
        ).rejects.toThrow(INVALIDATED_ERR);

        expect(chrome.runtime.sendMessage).toHaveBeenCalledTimes(1);
    });

    it('retries when chrome.runtime.sendMessage throws synchronously with a transient error', async () => {
        chrome.runtime.sendMessage
            .mockImplementationOnce(() => { throw new Error(NO_RECEIVER_ERR); })
            .mockResolvedValueOnce({ ok: true, uuids: [] });

        const promise = retryMod.sendWithRetry({ type: 'DSS_GET_PENDING_UUIDS' }, { maxRetries: 2, initialDelayMs: 50 });
        await vi.advanceTimersByTimeAsync(50);

        await expect(promise).resolves.toEqual({ ok: true, uuids: [] });
        expect(chrome.runtime.sendMessage).toHaveBeenCalledTimes(2);
    });

    it('fails immediately when chrome.runtime.sendMessage throws synchronously with a non-transient error', async () => {
        chrome.runtime.sendMessage.mockImplementationOnce(() => { throw new Error(INVALIDATED_ERR); });

        await expect(
            retryMod.sendWithRetry({ type: 'DSS_GET_SETTINGS', keys: ['isEnabled'] })
        ).rejects.toThrow(INVALIDATED_ERR);

        expect(chrome.runtime.sendMessage).toHaveBeenCalledTimes(1);
    });
});

describe('manifest.json load order for utils/runtime-message-retry.js', () => {
    it('loads utils/runtime-message-retry.js after runtime-message-errors.js and before feature-toggle.js', () => {
        const manifest = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../manifest.json'), 'utf8'));
        const jsList = manifest.content_scripts[0].js;
        const errorsIdx = jsList.indexOf('utils/runtime-message-errors.js');
        const retryIdx = jsList.indexOf('utils/runtime-message-retry.js');
        const toggleIdx = jsList.indexOf('content/feature-toggle.js');

        expect(errorsIdx).toBeGreaterThanOrEqual(0);
        expect(retryIdx).toBeGreaterThan(errorsIdx);
        expect(toggleIdx).toBeGreaterThan(retryIdx);
    });
});
