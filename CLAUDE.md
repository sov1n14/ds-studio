# Project Standards

## Platform

Open-source MV3 Chrome Extension for DeepSeek web (`https://chat.deepseek.com/`, inferred React). **MUST** read the `chrome-extension-coding-guidelines` skill before any code work and again before declaring it complete — the skill owns MV3 rules, layer separation, and file-size limits.

## Layered TDD

DOM-adapter behavior is defined by the live page (selectors, React timing, class names), so test-first there encodes the same guess twice.

| Layer | Examples | TDD |
|-|-|-|
| Logic | State, settings, toggles, retry/timing, parsing, storage schema, pure helpers | **MUST** red-green: failing test first, then implement |
| DOM-adapter | Selectors, `MutationObserver`, injection timing, event binding | Implement first, then add tests |
| E2E | Playwright specs under `test/e2e/` driving the live page | Implement first, then add tests |

**MUST**: every bug fix, in any layer, starts with a test observed failing on pre-fix code — a reproduced bug is observed behavior, so the red test encodes a fact instead of a guess.

**MUST**: when the bug is confirmed real and existing tests missed it, the same change records a lesson (cause, solution, prevention) in the `testing-pitfalls` skill, following its entry format — so no future test repeats the same blind spot.

## Anti-Tautology

**CRITICAL**: assert observable behavior and return values, never internal call sequences or values transcribed from reading the implementation — this project shipped a real defect under 1,000+ green tests because every assertion mirrored the code. Stryker mutation testing enforces this: a survived mutant is code that can change without any test noticing.

## Testing Policy

- E2E tests use `@playwright/test`, live under `test/e2e/`, and run locally only in the offline lane (`npm run test:e2e:offline`, tests tagged `@offline`, no network); specs without `@offline` drive the live site and stay unrun until migrated.
- **MUST NOT** drive the live DeepSeek site from any automation (E2E spec, `tools/` script, `playwright-cli`); only the user checks the live site, by hand in their own browser before each release, as [Release HAR Freshness Check](.claude/skills/version-bump/SKILL.md#release-har-freshness-check) describes.
- E2E tests add to unit tests and never replace the unit tests a change requires; run the offline lane whenever it helps verify a change, without waiting for a request; Stryker mutation testing covers the unit suite.
- For a test-only commit (only test files changed, production code untouched), take the before and after evidence from the mutation status of the targeted mutants, Survived on the parent's tests and Killed on the commit's, quoted from a Stryker report in the session, by running the scoped run that [Pre-Bump Quality Gate](.claude/skills/version-bump/SKILL.md#pre-bump-quality-gate) describes; state that status as the done condition, not a test-pass rerun.
- Every code change **MUST** land with new or updated unit tests, and delete cases the change made obsolete.
- **ALL** test files (tests, fixtures, helpers, mocks) live under `test/`.
- Run scoped unit tests by default; run the full unit suite only when explicitly requested.

### Scenario Unit Tests

Any trigger below requires at least one scenario test; single-module state and pure functions need only isolated unit tests.

| Trigger | Description |
|-|-|
| Cross-module mutable state | One module writes state or a flag that another module reads to decide, or resets |
| Partial failure path | A function partially succeeds then fails, leaving inconsistent state |
| Destructive + constructive in one event | The same event deletes and creates/tracks |

Scenario rules:

- Mock only trust boundaries (`chrome.runtime`, `fetch`, external APIs); **MUST NOT** mock inter-module boundaries — the defect lives in how real modules share state.
- Use real module instances sharing a real state object.
- Write one scenario per trust-boundary failure mode: success, promise rejection, synchronous throw, timeout.

## Versioning, Commits, and Docs

- Behavior-affecting changes **MUST** bump the `manifest.json` version per the `version-bump` skill.
- Commits follow the `commit-standards` skill.
- `docs/` **MUST** stay synchronized with every code or feature change. Write all documentation in English, one copy per document; the sole exception is README, where root `README.md` (English) and `docs/README.md` (Chinese) both stay.
- `docs/CHANGELOG.md` and `docs/changelog/` hold a frozen archive outside that synchronization: add no entry and edit no existing entry; write the reason for a change in its commit message, and write a constraint that outlives the change in `docs/spec/`.

## PR Rules

### Intentional practices

- `content/censor-xhr-hook.js` deliberately inlines the message-type strings it posts and the replay request type that `content/temporary-chat-delete.js` also defines, because the hook loads at `document_start` in the MAIN world and cannot read `utils/temporary-chat-message-types.js`; the rule and its test guards live in the one-path-per-world rule of the `chrome-extension-coding-guidelines` skill.
