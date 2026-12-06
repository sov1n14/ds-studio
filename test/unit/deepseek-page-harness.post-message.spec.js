/**
 * Fidelity of the cross-world postMessage bridge in test/helpers/deepseek-page-harness.js to the browser's window.postMessage.
 *
 * Requirement: the bridge is the only fake between the MAIN world and the isolated world, so it must accept and reject a targetOrigin the way Chrome does, or a production post with an invalid targetOrigin passes every scenario spec while it throws in the browser. The HTML spec "window post message steps" (https://html.spec.whatwg.org/multipage/web-messaging.html, steps 3 to 5 and 8.1) define it: "/" means the poster's own origin; "*" skips the origin check; any other value goes through the URL parser and "If parsedURL is failure, then throw a "SyntaxError" DOMException", synchronously, before anything is queued; the queued task returns without firing a message event when the receiving document is not same origin with the target origin. An omitted targetOrigin defaults to "/".
 *
 * Both posting worlds are covered: the isolated world's window.postMessage (booted with isolatedPostsReachPage) and the page's own window.postMessage in the MAIN world (page.postMessage). Delivery is observed on the isolated window, which both worlds' posts reach.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { bootDeepSeekPage } from '../helpers/deepseek-page-harness.js';

const MARKER = 'DSS_TEST_HARNESS_TARGET_ORIGIN_PROBE';

let page;
let received;
const onMessage = (event) => { if (event.data?.type === MARKER) received.push(event.data.seq); };

const POSTERS = [
    ['the isolated world window.postMessage', (data, ...rest) => window.postMessage(data, ...rest)],
    ['the page window.postMessage (MAIN world)', (data, ...rest) => page.postMessage(data, ...rest)],
];

/** Post one probe through post with the given trailing arguments; returns the thrown error or null, after every bridge task ran. */
async function probe(post, ...targetOriginArgs) {
    let error = null;
    try {
        post({ type: MARKER, seq: 1 }, ...targetOriginArgs);
    } catch (err) {
        error = err;
    }
    await vi.advanceTimersByTimeAsync(10);
    return error;
}

beforeEach(() => {
    vi.useFakeTimers();
    received = [];
    window.addEventListener('message', onMessage);
    page = bootDeepSeekPage(window, { isolatedPostsReachPage: true });
});

afterEach(() => {
    window.removeEventListener('message', onMessage);
    page?.dispose();
    page = null;
    vi.clearAllTimers();
    vi.useRealTimers();
});

describe.each(POSTERS)('targetOrigin through %s', (posterName, post) => {
    it.each([
        ['"*"', ['*']],
        ['"/"', ['/']],
        ['a URL of the document origin with a path', [() => window.location.origin + '/a/chat/s/x']],
        ['an omitted targetOrigin (defaults to "/")', []],
        ['an options object with targetOrigin "*"', [{ targetOrigin: '*' }]],
    ])('delivers the message once for %s', async (label, args) => {
        const resolved = args.map((arg) => (typeof arg === 'function' ? arg() : arg));
        const error = await probe(post, ...resolved);

        expect(error, `${label} is a valid targetOrigin: postMessage must not throw`).toBeNull();
        expect(received, `${label} matches the receiving document: the message must be delivered exactly once`).toEqual([1]);
    });

    it.each([
        ['an empty string', ''],
        ['a string that is not a URL', 'not a url'],
    ])('throws a SyntaxError DOMException synchronously and delivers nothing for %s', async (label, targetOrigin) => {
        const error = await probe(post, targetOrigin);

        expect(error, `${label} fails the URL parser: the browser throws from postMessage`).toBeInstanceOf(DOMException);
        expect(error?.name, `${label}: the thrown DOMException must be a SyntaxError`).toBe('SyntaxError');
        expect(received, `${label}: a post that threw must deliver nothing`).toEqual([]);
    });

    it('silently drops the message for a valid origin other than the document origin', async () => {
        const otherOrigin = window.location.origin === 'https://example.org' ? 'https://example.com' : 'https://example.org';
        const error = await probe(post, otherOrigin);

        expect(error, 'a parseable origin that does not match must not throw').toBeNull();
        expect(received, 'the receiving document is not same origin with the target origin: no message event fires').toEqual([]);
    });
});
