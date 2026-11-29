/**
 * Scenario (content-script wiring): a late auto-bind flow of a created chat X writes only for X, never for the chat the user moved to before the flow resumed.
 *
 * Requirements: docs/FEATURES.md "Conversation-Bound Prompt Groups" (the group selected when the first message of a new chat is sent binds the created chat, and every chat keeps an independent binding) and docs/architecture/content-navigation.md "Navigation Detection" (step 5: a chat created by a send on the new-chat page is auto-bound to the pending group; an existing chat opened by hand is ordinary navigation and gets no binding). Derived rules: (1) X's bind flow, resuming after the user left X, still binds X to the group sent on the new-chat page; (2) it must not change what the chat the user is on now injects, shows or binds.
 *
 * Observed defect on the pre-fix tree (black-box probe, fake storage): while X's BIND is held and the user is on unbound chat Y, X's flow on release writes X's group G as the injection prefix of the page, so a send on Y in the window before Y's own flow settles carries G. The case holds X's BIND open with a deferred promise and settles it only after the context changed (testing-pitfalls "Overlapping Async Writes", late callback keyed by a captured chat).
 *
 * Why the group is edited in another tab: the send on X leaves G as the prefix of the page, and while X's BIND is held that leftover survives the switch to Y, so a send on Y carries G before and after the resume alike and the late write cannot be told apart from it. The settings broadcast of the edit clears that leftover on unbound Y (asserted as a precondition), so a G in a later send was written after the resume. With Y bound to another group the leftover survived the edit too (black-box probe on the pre-fix tree), so that variant cannot isolate the late write and is not tested here. A second new chat as the context change is not tested either: the same probe showed that the queued navigation flow of the new-chat page loses a group picked there while any chat-map write is held, even one that is not an auto-bind, so the loss cannot be attributed to X's flow.
 *
 * Stale settings snapshot (second case): the flow of X reads the settings before it dispatches its BIND, and after the BIND resumes it must not derive the global-prompt state of the chat the user moved to from that snapshot. The case turns the device-level global prompt off from the popup of another tab with no active group while the BIND is held, so the snapshot of X still has it on and unbound Y must inject no global prompt from then on. G has its own global prompt off, so the global-prompt state the new-chat page leaves on Y is already off when the user turns the flag off: with G on, the leftover would inject the global prompt on Y until the settings broadcast of the toggle resolves, and that broadcast waits behind the held BIND like the flow of Y, so a late write could not be told apart from the leftover.
 *
 * Timing control: the case holds the first BIND, the auto-bind of X, so the flow of the chat the user moved to stays in flight behind it and settles only after the flow of X resumes.
 *
 * Sampling (testing-pitfalls "Transient UI State"): the sampling mechanism is in the shared harness; a tracked flow also records one sample at the first microtask after it settles.
 *
 * The scaffold lives in the shared test/helpers/chat-binding-scenario-harness.js; this file keeps only the chat UUIDs, seed data and steps of this scenario.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { setPathname } from '../helpers/set-pathname.js';
import {
    NEW_CHAT, chatPath, A, B, G, BLANK, settleUntilQuiet, storedMap, heldBinds, holdNextBinds, releaseHeldBind, waitForHeldBind, seedPresets, seedChatMap,
    appendHeader, cs, loadContentScript, shownValue, clickOption, pressEnter, samples, setSampling, takeSample, describeSamples, setUpCase, tearDownCase,
} from '../helpers/chat-binding-scenario-harness.js';

const CREATED = 'cccccccc-3333-3333-3333-333333333333';
const OTHER = 'dddddddd-4444-4444-4444-444444444444';
// G after another tab edits its content while the auto-bind of X is held.
const EDITED_G = { ...G, content: 'EDITED-G', updatedAt: 2 };
// G with its own global prompt turned off (per-group flag), for the stale-settings case.
const G_GLOBAL_OFF = { ...G, globalPromptEnabled: false };
const GLOBAL_PROMPT = 'GLOBAL-INSTRUCTION';

async function seed({ presets, settings }) {
    await seedPresets(settings, presets);
    await seedChatMap();
}

const describePrefixSamples = (list) => list.map((s) => s.at + ':' + (s.prefix.includes(GLOBAL_PROMPT) ? 'global' : 'no-global')).join(', ');

/** Another tab saves `edited` over the stored group with the same id, in both storage areas as seed() stores groups; this tab receives the settings broadcast. */
async function editInAnotherTab(edited) {
    await chrome.storage.local.set({ [`dsPreset_${edited.id}`]: edited });
    await chrome.storage.sync.set({ [`dsPreset_${edited.id}`]: edited });
}

/** Tracks whether a flow promise has settled, without letting its rejection escape; with `at`, records a sample at the first microtask after it settles. */
function track(flow, at) {
    const tracked = { done: false };
    const onSettled = () => { if (at) takeSample(at); tracked.done = true; };
    tracked.promise = flow.then(onSettled, onSettled);
    return tracked;
}

/** Loads the new-chat page, picks `picked`, sends the first message and lets the URL move to the created chat X; returns X's in-flight bind flow once the SW double holds its BIND. */
async function sendFirstMessageWithHeldBind(picked) {
    appendHeader();
    const overlay = await loadContentScript(NEW_CHAT);
    clickOption(overlay, picked.id);
    await settleUntilQuiet();
    expect(shownValue(overlay), `precondition: ${picked.id} is shown on the new chat before the send`).toBe(picked.id);
    holdNextBinds(1);
    const ta = pressEnter('first message');
    expect(ta.value, `precondition: the first send carries ${picked.id}`).toContain(picked.content);
    setPathname(chatPath(CREATED));
    const createdFlow = track(cs.handleChatChange(), 'flow-of-X-ended');
    await waitForHeldBind('the created chat');
    return { overlay, createdFlow };
}

// settleUntilQuiet takes at least 250 ms a round and a case may run several, so the per-case timeout is widened.
describe('a late auto-bind flow of created chat X writes only for X, not for the chat the user moved to', { timeout: 30000 }, () => {
    beforeEach(() => setUpCase());
    afterEach(() => tearDownCase());

    // Context change, another existing chat: the user opens unbound chat Y by hand while the auto-bind of X to G is held, and edits the content of G in another tab. Y has no binding, so a send on Y carries no group: before the flow of X resumes (the precondition that the settings broadcast of the edit has cleared the prefix left over from the send on X), right after it resumes, and once Y settles. Y stays unbound and shows the blank option, and X still ends bound to G.
    it('unbound chat Y opened while the auto-bind of X to G is held, G edited in another tab: right after the flow of X resumes, a send on Y still carries no group, Y stays unbound and blank, and X is bound to G', async () => {
        await seed({ settings: { [StorageManager.KEYS.ACTIVE_PRESET_ID]: A.id } });
        const { overlay, createdFlow } = await sendFirstMessageWithHeldBind(G);

        setSampling(true);
        setPathname(chatPath(OTHER));
        const otherFlow = track(cs.handleChatChange());
        takeSample('after-switch');
        await settleUntilQuiet();
        await editInAnotherTab(EDITED_G);
        await settleUntilQuiet();
        expect(heldBinds.length, 'precondition: the BIND of X is still held after the switch to Y and the edit of G').toBe(1);
        expect(otherFlow.done, 'precondition: the flow of Y waits behind the held BIND of X').toBe(false);
        const beforeRelease = pressEnter('message on Y before X resumes');
        expect(beforeRelease.value, 'precondition: before the flow of X resumes, a send on unbound Y carries no group, so a group in a later send was written after the resume').not.toContain('PREFIX-');
        expect(beforeRelease.value, 'precondition: before the flow of X resumes, a send on unbound Y carries no group, so a group in a later send was written after the resume').not.toContain(EDITED_G.content);

        releaseHeldBind();
        await createdFlow.promise;
        expect(otherFlow.done, 'precondition: the flow of Y is still in flight when the flow of X has ended, so the next send lands inside the window').toBe(false);
        const inWindow = pressEnter('message on Y right after X resumes');
        await otherFlow.promise;
        await settleUntilQuiet();
        takeSample('after-settle');
        setSampling(false);
        const afterSettle = pressEnter('message on Y after it settles');

        expect(storedMap[CREATED], 'the late flow of X still binds X to the G sent on the new-chat page').toBe(G.id);
        expect(inWindow.value, 'the late flow of X must not write its group G as the prefix of unbound chat Y: a send on Y right after the flow of X resumes carries no group').not.toContain(G.content);
        expect(inWindow.value, 'the late flow of X must not write its group G as the prefix of unbound chat Y: a send on Y right after the flow of X resumes carries no group').not.toContain(EDITED_G.content);
        expect(storedMap[OTHER], 'Y was opened by hand, so the late flow of X must not bind Y').toBeUndefined();
        expect(samples.every((s) => s.path === chatPath(OTHER)), 'precondition: every sample was taken on Y').toBe(true);
        expect(samples.filter((s) => s.shown !== BLANK), `Y is unbound, so from the switch until it settles Y must show the blank option, never the G of X; samples: ${describeSamples(samples)}`).toEqual([]);
        expect(afterSettle.value, 'once Y settles, a send on unbound Y carries no group').not.toContain('PREFIX-');
        expect(afterSettle.value, 'once Y settles, a send on unbound Y carries no group').not.toContain(EDITED_G.content);
        expect(shownValue(overlay), 'Y ends on the blank option').toBe(BLANK);
    });

    // Stale settings snapshot: the device-level global prompt is on when the flow of X reads the settings, and the user turns it off from the popup of another tab with no active group while the auto-bind of X is held and the user is on unbound chat Y. Y has no group, so the device-level flag decides its global prompt, which is now off: from the toggle until Y settles, including right after the flow of X resumes, the prefix a send on Y carries never holds the global prompt and the overlay shows the blank option.
    it('global prompt turned off while the auto-bind of X is held and the user is on unbound chat Y: from the toggle until Y settles, Y never injects the global prompt that the settings read by X still had on, and Y stays blank', async () => {
        await seed({
            presets: [A, B, G_GLOBAL_OFF],
            settings: { [StorageManager.KEYS.ACTIVE_PRESET_ID]: A.id, globalPromptEnabled: true, [StorageManager.KEYS.GLOBAL_DEFAULT_PROMPT]: GLOBAL_PROMPT },
        });
        const { overlay, createdFlow } = await sendFirstMessageWithHeldBind(G_GLOBAL_OFF);

        setSampling(true);
        setPathname(chatPath(OTHER));
        const otherFlow = track(cs.handleChatChange(), 'flow-of-Y-ended');
        takeSample('after-switch');
        await settleUntilQuiet();
        const fromToggle = samples.length;
        // The popup of another tab with no active group writes the device-level flag, as popup.toggles.js does.
        await StorageManager.saveGlobalPromptEnabled(false);
        takeSample('after-toggle');
        await settleUntilQuiet();
        expect(heldBinds.length, 'precondition: the BIND of X is still held after the switch to Y and the toggle').toBe(1);
        expect(otherFlow.done, 'precondition: the flow of Y waits behind the held BIND of X').toBe(false);
        const beforeRelease = pressEnter('message on Y before X resumes');
        expect(beforeRelease.value, 'precondition: before the flow of X resumes, a send on Y carries no global prompt, so a global prompt in a later send was written after the resume').not.toContain(GLOBAL_PROMPT);

        releaseHeldBind();
        await createdFlow.promise;
        expect(otherFlow.done, 'precondition: the flow of Y is still in flight when the flow of X has ended, so the next send lands inside the window').toBe(false);
        const inWindow = pressEnter('message on Y right after X resumes');
        await otherFlow.promise;
        await settleUntilQuiet();
        takeSample('after-settle');
        setSampling(false);
        const afterSettle = pressEnter('message on Y after it settles');

        const afterToggle = samples.slice(fromToggle);
        expect(storedMap[CREATED], 'the late flow of X still binds X to the G sent on the new-chat page').toBe(G.id);
        expect(afterToggle.some((s) => s.at === 'flow-of-X-ended'), 'precondition: a sample was taken right after the flow of X ended').toBe(true);
        expect(samples.every((s) => s.path === chatPath(OTHER)), 'precondition: every sample was taken on Y').toBe(true);
        expect(afterToggle.filter((s) => s.prefix.includes(GLOBAL_PROMPT)), `the global prompt is off and unbound Y follows the device-level flag, so from the toggle until Y settles a send on Y must never carry the global prompt that the settings read by X still had on; samples: ${describePrefixSamples(afterToggle)}`).toEqual([]);
        expect(inWindow.value, 'a send on Y right after the flow of X resumes carries no global prompt').not.toContain(GLOBAL_PROMPT);
        expect(afterSettle.value, 'once Y settles, a send on Y carries no global prompt').not.toContain(GLOBAL_PROMPT);
        expect(samples.filter((s) => s.shown !== BLANK), `Y is unbound, so from the switch until it settles Y must show the blank option; samples: ${describeSamples(samples)}`).toEqual([]);
        expect(shownValue(overlay), 'Y ends on the blank option').toBe(BLANK);
    });
});
