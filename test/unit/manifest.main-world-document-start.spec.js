/**
 * manifest.json wiring of the document_start MAIN-world hook entry.
 *
 * Requirement (approved fix for the fast-page-load bug, see test/unit/temporary-chat-delete.document-start-replay.scenario.spec.js): content/sse-parser.js then content/censor-xhr-hook.js run from a manifest content_scripts entry with "world": "MAIN" and "run_at": "document_start", so the hook is installed before DeepSeek sends its page-load chat_session/create. Chromium runs a script path once per page, so neither file may appear in any other content_scripts entry; neither is injected through a <script src> any more, so neither stays in web_accessible_resources. The injector side of the same contract (the srcs content/main-world-injector.js injects) is asserted in test/unit/main-world-injector.spec.js.
 */
import fs from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';

const MANIFEST = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../manifest.json'), 'utf8'));
const PARSER = 'content/sse-parser.js';
const HOOK = 'content/censor-xhr-hook.js';
const isDocumentStartMain = (entry) => entry.world === 'MAIN' && entry.run_at === 'document_start';

describe('document_start MAIN-world entry', () => {
    it('R5a: exactly one content_scripts entry runs in the MAIN world at document_start, listing exactly sse-parser then the hook on chat.deepseek.com', () => {
        const entries = MANIFEST.content_scripts.filter(isDocumentStartMain);

        expect(entries.map((entry) => entry.js), 'one MAIN-world document_start entry whose js is exactly [sse-parser, censor-xhr-hook]').toEqual([[PARSER, HOOK]]);
        expect(entries[0].matches).toEqual(['*://chat.deepseek.com/*']);
    });

    it('R5b: sse-parser and the hook are each listed by exactly one content_scripts entry, the document_start MAIN one', () => {
        const listingEntries = (file) => MANIFEST.content_scripts.filter((entry) => (entry.js || []).includes(file)).map((entry) => ({ world: entry.world ?? 'ISOLATED', run_at: entry.run_at }));
        const expected = [{ world: 'MAIN', run_at: 'document_start' }];

        expect({ [PARSER]: listingEntries(PARSER), [HOOK]: listingEntries(HOOK) }, 'a script path runs once per page, so only the document_start MAIN entry may list it').toEqual({ [PARSER]: expected, [HOOK]: expected });
    });

    it('R5c: neither sse-parser nor the hook is a web-accessible resource', () => {
        const resources = MANIFEST.web_accessible_resources.flatMap((entry) => entry.resources);

        expect(resources.filter((file) => file === PARSER || file === HOOK), 'files no longer injected by <script src> must not be web-accessible').toEqual([]);
    });
});
