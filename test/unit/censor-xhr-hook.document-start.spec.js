/**
 * content/censor-xhr-hook.js runs from the document_start MAIN-world content_scripts entry, without the message type table.
 *
 * Requirement (approved fix, user ruling "Inline 4 constants"): manifest.json declares content/sse-parser.js then content/censor-xhr-hook.js in a "world": "MAIN", "run_at": "document_start" entry, so the hook runs before any page script and without globalThis.DSS_TEMP_CHAT_MESSAGE_TYPES (utils/temporary-chat-message-types.js is not in that entry). The hook therefore carries the four type strings it posts itself, and each must equal the table entry the isolated world listens for: CHAT_CREATE, CHAT_COMPLETION, FRAGMENT_COMPLETE, AUTH_CAPTURED.
 *
 * The hook runs through test/helpers/deepseek-page-harness.js with isXhrHookOnly: a vm sandbox holding only the two files of that entry, the FakeXHR network and the cross-world bridge. The harness forwards globalThis.__stryker__ into the sandbox. The expected strings come from the real table, loaded separately in the test realm. Each posted message is identified by its payload, not its type: create by createdSessionId, completion by chatSessionId, fragment complete by the SSE response messageId, auth capture by the authorization value.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { bootDeepSeekPage, AUTH_TOKEN } from '../helpers/deepseek-page-harness.js';
import types from '../../utils/temporary-chat-message-types.js';

const U = '26c81320-1ce0-4172-bd5e-cb5b7a55f332';
const RESPONSE_MESSAGE_ID = 2; // response_message_id of the harness completion SSE stream

const MESSAGES = [
    ['create', 'CHAT_CREATE', (m) => m?.createdSessionId === U],
    ['completion', 'CHAT_COMPLETION', (m) => m?.chatSessionId === U && !Array.isArray(m?.fragments)], // the fragment-complete message carries chatSessionId too
    ['fragment complete', 'FRAGMENT_COMPLETE', (m) => m?.messageId === RESPONSE_MESSAGE_ID && Array.isArray(m?.fragments)],
    ['auth capture', 'AUTH_CAPTURED', (m) => m?.authorization === AUTH_TOKEN],
];

let received;
const onMessage = (event) => { received.push(event.data); };

/** Boot the hook alone; returns { page, error } so a load failure is an assertion, not a crash. */
function bootHookAlone(options = {}) {
    try {
        return { page: bootDeepSeekPage(window, { isXhrHookOnly: true, ...options }), error: null };
    } catch (error) {
        return { page: null, error };
    }
}

/** Let the bridge tasks deliver every post. */
async function settle() {
    for (let i = 0; i < 10; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

/** DeepSeek page traffic: page-load create returning U, then the first send in U with its finished SSE reply. */
async function drivePageTraffic(page) {
    page.createSession(U).respond();
    page.sendCompletion(U).respond();
    await settle();
}

beforeEach(() => {
    received = [];
    window.addEventListener('message', onMessage);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
    window.removeEventListener('message', onMessage);
    vi.restoreAllMocks();
});

describe('censor-xhr-hook without globalThis.DSS_TEMP_CHAT_MESSAGE_TYPES', () => {
    it('R4a: loads without throwing in a MAIN world holding only content/sse-parser.js and the hook', () => {
        const { error } = bootHookAlone();

        expect(error?.message ?? null, 'the hook must load without the message type table').toBeNull();
    });

    it.each(MESSAGES)('R4b: posts the %s message with the table value of %s', async (_label, key, isThatMessage) => {
        const { page, error } = bootHookAlone();
        expect(error?.message ?? null, 'precondition: the hook loads without the message type table').toBeNull();

        await drivePageTraffic(page);

        const types_ = received.filter(isThatMessage).map((m) => m.type);
        expect(types_, `exactly one ${key} message must be posted, typed ${types[key]}`).toEqual([types[key]]);
    });

    // Control for the payload identification above: with the table loaded (the injector-era MAIN world) the same traffic posts each message once, so R4b fails only on the missing table.
    it.each(MESSAGES)('control: with the table loaded, the same traffic posts the %s message (%s) once', async (_label, key, isThatMessage) => {
        const page = bootDeepSeekPage(window);

        await drivePageTraffic(page);

        expect(received.filter(isThatMessage).map((m) => m.type)).toEqual([types[key]]);
    });
});
