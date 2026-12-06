# Architecture

DS studio follows a standard Manifest V3 Chrome Extension architecture, focused on DOM interaction and content injection. The extension operates via content scripts injected into `chat.deepseek.com`, a popup UI, and a background service worker that handles periodic background tasks such as retrying failed temporary-chat deletions and cloud-sync scheduling.

## Directory Structure

```
ds-studio/
├── assets/icons/            ─  Extension icons (16px, 48px, 128px)
├── content/                 ─  Content scripts & web-accessible resources
│   ├── content-script.js    ─  Entry: event interception, init, prefix injection (v4.0.0 split)
│   ├── content-script.export.js       ─  Markdown export pipeline (HTML→MD, download)
│   ├── content-script.export.markdown.js ─  Export Markdown formatting bundle
│   ├── content-script.export.time.js  ─  Export timestamp formatting bundle
│   ├── ds-selectors.js      ─  Shared DeepSeek DOM selector constants, mainly `ds-*` semantic classes and structural `:has()` selectors, with a few hashed classes retained
│   ├── feature-toggle.js    ─  Shared master-switch + per-feature toggle pipeline (registerFeatureToggle)
│   ├── retry-until.js       ─  Polling-until-ready utility (fixed-interval retry with cap)
│   ├── mobile-device.js     ─  Mobile device detection shared utility
│   ├── width-feature.js     ─  Shared factory for vw-percentage CSS injection width features
│   ├── main-world-injector.js ─  One-shot `<script src>` injector, run from the isolated world at document_end, for the three temporary-conversation MAIN-world scripts (`utils/temporary-chat-message-types.js`, `content/temporary-chat-history-hook.js`, `content/temporary-chat-fiber-delete.js`) in that order
│   ├── prompt-injector.controller.js ─  Prefix assembly, textarea injection, Enter & send-button interception
│   ├── prompt-injector.send-button.js ─  Send-button identification, enabled-state check, textarea resolution, composer attachment detection
│   ├── chat-binding-controller.js ─  Current-conversation ↔ preset binding state machine, SPA navigation detection
│   ├── edit-message-cleanup.pure.js   ─  Pure logic for edit-message wrapper stripping
│   ├── edit-message-cleanup.js        ─  Strip injected wrapper from edit textarea (v3.2.1)
│   ├── preset-overlay.controller.js ─  PresetOverlay lifecycle, mount/unmount, observer setup, placement writes
│   ├── preset-overlay.resolvers.js  ─  Semantic DOM resolvers for title & new-chat button
│   ├── preset-overlay.styles.js     ─  Overlay CSS inject/remove
│   ├── preset-viewport-sync.js      ─  ResizeObserver / window-resize / settle-loop wiring (v4.18.1)
│   ├── preset-id.resolver.js        ─  Pure resolveOverlayPresetId(input) — which preset id to display (v4.18.1)
│   ├── preset-dropdown.component.js ─  Custom `<select>`-like dropdown component
│   ├── preset-dropdown.position.js  ─  Pure computePlacement / pickNaturalWidth — no DOM access
│   ├── preset-dropdown.menu-position.js ─  Open-menu placement (v4.18.1)
│   ├── preset-dropdown.width.js     ─  Per-instance natural-width measurer with cache (v4.18.1)
│   ├── preset-dropdown.options.js   ─  Option rendering, label & aria-selected sync (v4.18.1)
│   ├── preset-dropdown.keyboard.js  ─  Keyboard navigation for the dropdown (v4.18.1)
│   ├── preset-settle.scheduler.js   ─  Bounded settle retry loop (mobile position race condition)
│   ├── sidebar-auto-hide.js         ─  Entry: sidebar idle collapse / hover expand
│   ├── sidebar-auto-hide.observers.js ─  MutationObserver / ResizeObserver wiring for sidebar auto-hide
│   ├── sidebar-auto-hide.styles.js  ─  CSS inject/remove for sidebar auto-hide
│   ├── temporary-chat-toggle.js     ─  Homepage toggle UI for temporary chat (v4.5.0)
│   ├── temporary-chat-toggle.css    ─  Temporary chat toggle styles
│   ├── temporary-chat-toggle.ui.js  ─  Temporary chat toggle-row UI creation and visual state
│   ├── temporary-chat-delete.js     ─  Entry: delete logic for temporary conversations (v4.5.0)
│   ├── temporary-chat-delete.tracking.js   ─  Shared state, UUID sessionStorage persistence, session-id matching for temporary-conversation detection
│   ├── temporary-chat-delete.coordinator.js ─  Delete coordination (Fiber → API retry → SW alarm fallback)
│   ├── temporary-chat-delete.handlers.js    ─  Event handlers for temporary-chat deletion
│   ├── temporary-chat-delete-api.js ─  Delete API fetch wrapper for temporary chat
│   ├── temporary-chat-enabled-flag.js ─  Master-switch-independent temporary-chat enabled flag via settings pipeline
│   ├── temporary-chat-history-hook.js * ─  MAIN-world history navigation interception (v4.9.0)
│   ├── temporary-chat-fiber-delete.js * ─  React Fiber-based conversation deletion integration (web accessible)
│   ├── invalidation-toast.js    ─  Extension context invalidation toast with refresh button (v4.33.16)
│   ├── invalidation-watcher.js  ─  Periodic extension context validity check, shows refresh toast once on first failure (v4.34.0)
│   ├── temporary-chat-heartbeat.js      ─  Lease heartbeat for the tracked temporary conversation (v4.31.1)
│   ├── temporary-chat-sidebar-hide.js   ─  Hides queued temporary conversations from the DeepSeek sidebar (v4.31.1)
│   ├── chat-width.js        ─  Conversation area width via CSS injection
│   ├── input-width.js       ─  Input box width (independent toggle & clamping)
│   ├── hide-thinking.js     ─  Auto-collapse thinking blocks via MutationObserver
│   ├── websearch-toggle.js  ─  One-shot per-activation default for web-search button (v4.13.0; language-independent two-tier locator v4.20.1)
│   ├── quote-reply.js       ─  Entry: floating "Quote Reply" button on text selection
│   ├── quote-reply.geometry.js ─  Selection geometry calculation bundle
│   ├── quote-reply.button.js   ─  Quote-reply button rendering bundle
│   ├── quote-reply.css      ─  Quote-reply button styles
│   ├── censor-reply-restore.js  ─  Entry: SSE intercept, observer, detection (v4.0.0 split)
│   ├── censor-reply-restore.keymap.js    ─  Key mapping for censor-reply-restore
│   ├── censor-reply-restore.markdown.js  ─  Markdown → HTML renderer bundle
│   ├── censor-reply-restore.dom.resolve.js ─  DOM element resolution and fragment extraction for restored content
│   ├── censor-reply-restore.dom.inject.js  ─  Restored-content DOM injection
│   ├── censor-reply-restore.dom.scan.js    ─  DOM scanning for censor events
│   ├── censor-reply-restore.thinkblock.js  ─  Think-block handling for restored content
│   ├── censor-reply-restore.detection.js   ─  Censor event detection logic
│   ├── censor-reply-restore.observer.js    ─  MutationObserver wiring for censor detection
│   ├── censor-reply-restore.storage.js     ─  Restored-message persistence bundle
│   ├── censor-reply-restore.css ─  Restored-content display styles
│   ├── harvest.js           ─  Entry: scroll-and-harvest full-conversation Markdown export
│   ├── harvest.toast.js     ─  Export progress / cancel / incomplete-warning toast UI (v4.11.9 split)
│   ├── harvest.policy.js    ─  Pure loop-termination & scroll-step decisions, DOM-free (v4.19.0 split)
│   ├── harvest.dom.js       ─  DOM probing: container lookup, message harvest, stability observer, mount measurement (v4.19.1 split)
│   ├── harvest.think.js     ─  temporarily expands collapsed think blocks during export capture, then restores them
│   ├── go-top.js            ─  Entry: "Go to Top" button lifecycle (v4.0.0 split)
│   ├── go-top.locate.js     ─  DOM query / locator / visibility orchestration bundle
│   ├── go-top.render.button.js  ─  Button element creation bundle (stub, merged into go-top.render.combined.js)
│   ├── go-top.render.combined.js ─  Go-top button render combined module (button, inject, observer)
│   ├── go-top.render.inject.js  ─  Button DOM injection bundle (stub, merged into go-top.render.combined.js)
│   ├── go-top.render.observer.js ─  Render-related observer bundle (stub, merged into go-top.render.combined.js)
│   ├── go-top.scroll.js     ─  scrollToTopAndWait animation engine bundle
│   ├── go-top.observers.js  ─  GoToTop observer setup bundle
│   ├── go-top.lifecycle.js  ─  GoToTop enable/disable lifecycle bundle
│   ├── mobile-sidebar-swipe.js ─  Entry: mobile swipe gesture that opens and closes the sidebar
│   ├── mobile-sidebar-swipe.button.js    ─  Swipe-trigger button rendering
│   ├── mobile-sidebar-swipe.gesture.js   ─  Touch gesture recognition
│   ├── mobile-sidebar-swipe.bind.js      ─  Event binding for swipe gesture
│   ├── mobile-sidebar-swipe.lifecycle.js ─  Enable/disable lifecycle for mobile swipe
│   ├── auto-expand-messages.js ─  MutationObserver-based auto-click of collapsed expand buttons (v4.32.0)
│   ├── auto-open-sidebar.js   ─  MutationObserver-based detection of the collapsed sidebar's open button; dispatches a dss:react-click event on every appearance to keep the sidebar open (v4.36.0)
│   ├── auto-click.delay.js    ─  0–3 s random delay for auto-click rounds, in 0.1 s steps (v4.35.0)
│   ├── auto-retry.js          ─  Shared round loop for auto retry / auto continue: each gated by its own toggle, dispatches a dss:react-click event on the retry and continue buttons after a random delay per round (v4.11.0, reworked in v4.35.0, event-triggered since v4.35.4)
│   ├── react-click-bridge.main.js ‡ ─  MAIN-world bridge: on dss:react-click, calls the button's React onClick with a synthetic nativeEvent that passes the isTrusted check, falling back to click() when there is no onClick; also wraps navigator.clipboard.writeText and hands over the text through a dss:auto-copy-captured event when an auto copy write is rejected (v4.35.4, capture added in v4.39.0)
│   ├── react-click-bridge.shared.js ‡ ─  Bridge definitions for the isolated world: the dss:react-click and dss:auto-copy-captured event names, the auto-copy detail tag, the 1500 ms pending window, and createPendingQueue(); listed in the isolated `content_scripts` entry before its readers (v4.39.42)
│   ├── react-click-bridge.shared.main.js ‡ ─  Byte-identical copy of `react-click-bridge.shared.js` for the MAIN world: the `"world": "MAIN"` entry lists this copy before `react-click-bridge.main.js` instead of the original path, because no path appears in entries of two worlds (rule: `chrome-extension-coding-guidelines` skill, section 1 Runtime model); `test/unit/react-click-bridge.shared-main-copy.spec.js` keeps the two files identical (v4.39.44)
│   ├── runtime-send.js        ─  DSSRuntimeSend.sendAndLogFailure: the guarded fire-and-forget `chrome.runtime.sendMessage` shared by the auto copy relay and the reply notification (v4.39.42)
│   ├── reply-completion.js    ─  Pure decisions: finds newly appeared message toolbars from MutationRecords, tells whether a reply was stopped, and combines both into the completed-reply rule (`completedToolbarsFromRecords`) shared by auto copy and the reply-complete notification (v4.37.0)
│   ├── auto-copy.js           ─  When a reply finishes, dispatches dss:react-click on the copy buttons of that reply and its code blocks, per the two toggles (v4.37.0)
│   ├── auto-copy.relay.js     ─  Isolated-world relay: accepts the unfocused auto copy text captured by the MAIN world and sends a DSS_COPY_TO_CLIPBOARD message (v4.39.0)
│   ├── reply-notification.js  ─  When a new reply finishes and the tab is not in the foreground, sends a DSS_SHOW_NOTIFICATION message asking background to show a desktop notification (v4.38.0)
│   ├── editor-window-autoclose.js ─  window focus → DSS_CLOSE_EDITOR_WINDOWS message, closing any open editor window (v4.29.0)
│   ├── go-top.css           ─  GoToTop & export-toast styles
│   ├── prevent-auto-scroll-bridge.js  ─  Isolated-world bridge for auto-scroll suppression (+ persistent mode, v4.12.0)
│   ├── preset-dropdown.css  ─  Overlay dropdown component styles
│   ├── sse-parser.js ‡      ─  SSE stream parser; listed before the hook in the MAIN-world document_start entry
│   ├── censor-xhr-hook.js ‡ ─  XHR monkey-patch for SSE interception; MAIN-world document_start entry that buffers the created session ids and the latest auth token and re-posts them when the isolated world sends `DSS_MAIN_WORLD_REPLAY_REQUEST`
│   └── prevent-auto-scroll.js *       ─  Main-world auto-scroll patch (web accessible)
├── background/                 ─  Service worker
│   ├── service-worker.js       ─  Background service worker: startup remediation, alarm-based retry, sync scheduling (v4.9.0)
│   ├── service-worker-constants.js ─  Service worker shared constants
│   ├── pending-store.js        ─  Pending-delete queue storage layer (importScripts only, not a content script)
│   ├── route-dispatch.js       ─  DSSRouteDispatch.install(routes, label): the one chrome.runtime.onMessage dispatcher and { ok, error } reply format behind every *-routes.js file below (v4.39.42)
│   ├── deepseek-tabs.js        ─  DSSDeepSeekTabs: which conversation each open DeepSeek tab shows, shared by the pending-delete sweep and the unload grace timer (v4.39.42)
│   ├── settings-routes.js      ─  DSS_GET_SETTINGS / DSS_SET_SETTINGS routes + DSS_SETTINGS_CHANGED broadcast to DeepSeek tabs
│   ├── pending-store-routes.js ─  DSS_TRACK_FOR_DELETION / DSS_REMOVE_PENDING_DELETE / DSS_REMOVE_OPEN_UUID / DSS_SET_LAST_AUTH_TOKEN routes
│   ├── notification-routes.js  ─  DSS_SHOW_NOTIFICATION route: validates title/body and shows a basic notification with chrome.notifications.create (v4.38.0)
│   ├── clipboard-routes.js     ─  DSS_COPY_TO_CLIPBOARD route: queues writes, makes sure the offscreen document exists, then sends DSS_OFFSCREEN_WRITE_CLIPBOARD asking it to write the clipboard (v4.39.0)
│   ├── permission-intent-routes.js ─  chrome.permissions.onAdded listener: turns on the setting of each pending permission intent whose permissions are held, then clears the intent (v4.39.3)
│   ├── chat-map-routes.js      ─  DSS_CHAT_MAP_MSG routes: puts the service worker's StorageManager in chat-map writer mode, validates each op, applies it in one FIFO queue
│   ├── unload-grace.js         ─  DSS_TAB_UNLOADING route: grace period before an unloading temporary conversation is deleted (v4.39.21)
│   └── editor-window-routes.js ─  DSS_CLOSE_EDITOR_WINDOWS route: closes the tracked editor windows and clears their session keys (v4.29.0)
├── offscreen/                  ─  Offscreen document (reason CLIPBOARD, v4.39.0)
│   ├── clipboard-offscreen.html ─  Offscreen document shell that loads utils/message-constants.js and clipboard-offscreen.js
│   └── clipboard-offscreen.js   ─  On DSS_OFFSCREEN_WRITE_CLIPBOARD, writes the clipboard with a textarea + document.execCommand('copy') and replies { ok }
├── popup/                   ─  Extension action UI
│   ├── popup.html           ─  Two-column config UI (v3.0.0: header, presets, editor, etc.)
│   ├── popup-button.css     ─  Button component styles
│   ├── popup-card.css       ─  Card component styles
│   ├── popup-form.css       ─  Form element styles
│   ├── popup-layout.css     ─  Page layout styles
│   ├── popup-locale.css     ─  Locale switcher styles
│   ├── popup-modal.css      ─  Modal overlay styles
│   ├── popup-preset-controls.css ─  Preset control styles
│   ├── popup-select.css     ─  Custom select component styles
│   ├── popup-slider.css     ─  Slider component styles
│   ├── popup-status.css     ─  Status indicator styles
│   ├── popup-switch.css     ─  Switch toggle styles
│   ├── popup-theme.css      ─  Theme variable definitions
│   ├── popup-toast.css      ─  Toast notification styles
│   ├── popup.js             ─  Entry: UI init & inline event wiring (v4.0.0 split)
│   ├── popup.modal.js       ─  Modal + Toast components
│   ├── popup.toast.js       ─  Toast notification component
│   ├── popup.preset-manager.js  ─  Preset CRUD helpers (createPresetManager ctx factory)
│   ├── popup.pin-manager.js ─  Pinned default preset toggle / clear-on-delete (createPinManager ctx factory, v4.18.0)
│   ├── popup.backup-manager.js  ─  Backup / restore / sync UI (createBackupManager ctx factory)
│   ├── popup.live-sync.js   ─  chrome.storage.onChanged reactivity for the open popup (createLiveSyncListener ctx factory, v4.8.0)
│   ├── popup.toggles.js     ─  Feature-toggle change listeners, nine of them (createToggleManager ctx factory)
│   ├── popup.settings-view.js  ─  applySettingsToDom: one-way settings → control mapping, no storage access
│   ├── popup.preset-domain.js  ─  Pure preset rules: createPreset / validatePresetName (shared with the editor window)
│   ├── popup.i18n-apply.js     ─  data-i18n DOM applier (shared with the editor window)
│   ├── popup.editor-window.js  ─  Editor window lifecycle management
│   ├── popup.markdown-export.js ─  Markdown export trigger from popup
│   ├── popup.width-sliders.js  ─  Width slider UI controls
│   ├── popup.locale.js         ─  Language switcher UI (v4.3.3)
│   ├── custom-select.js        ─  Custom ARIA combobox component for preset selection (v1.9.0)
│   ├── custom-select.drag.js   ─  Pointer-Events drag-reorder subsystem: createDragReorder / reorderPresets
│   ├── preset-item-renderer.js ─  Preset list item rendering
│   └── editor/              ─  Standalone 1280×720 prompt editor (v3.0.0)
│       ├── editor.html      ─  Editor page markup
│       ├── editor.css       ─  Editor page styles
│       ├── editor.js        ─  Query-string target, auto-save wiring, Esc save-then-close
│       ├── editor.parse.js  ─  Prompt text parsing bundle
│       ├── editor.render.js ─  Editor UI rendering bundle
│       ├── editor.storage.js ─  Editor storage read/write bundle
│       └── editor.autosave.js ─  Auto-save controller bundle: dirty flag, debounce, in-flight save, flush
├── utils/                   ─  Shared utilities loaded by both popup and content scripts
│   ├── storage-manager.js   ─  Entry: StorageManager object, chat-map writer flag, per-context FIFO write queue, bundle mixin
│   ├── storage-manager.keys.js          ─  Storage key names, defaults, permission kinds and the permission-kind lookup builder (`PERMISSION_KINDS`, `buildHasPermissionOfKind`), ChatMapDispatchError, _buildNextMeta
│   ├── storage-manager.rw.js            ─  Safe wrappers, sync/local dual-layer read/write, remote-wins write-back to local after the first merge
│   ├── storage-manager.sync.js          ─  Sync conflict detection / resolveSyncConflict (skips chat-map keys), sync status, syncNow() entry point
│   ├── storage-manager.sync.retry.js    ─  retrySync(): per-key guarded re-push of dsLocalAuth; parked chat-map keys go to the service worker as one REPUBLISH_PARKED op
│   ├── storage-manager.restore.js       ─  Backup restore logic (extracted from sync.js)
│   ├── storage-manager.tombstone.js     ─  Deletion tombstone management bundle
│   ├── storage-manager.preset-merge.js  ─  Dual-side preset array merge logic bundle
│   ├── storage-manager.preset-recency.js ─  Preset recency determination, push guard, global prompt enabled resolution bundle
│   ├── storage-manager.presets.js       ─  Preset CRUD bundle: savePromptPresets / saveOnePromptPreset
│   ├── storage-manager.chatmap.diff.js  ─  ChatPresetMap pure diff computation & chunk placement bundle
│   ├── storage-manager.chatmap.ops.js   ─  DSSChatMapOps: pure validate / apply for DSS_CHAT_MAP_MSG ops
│   ├── storage-manager.chatmap.js       ─  Single-writer engine (service worker only): applyChatMapOp, mutateChatPresetMap, chunked commit; getChatPresetMap for every context
│   ├── storage-manager.chatmap.client.js ─  Public binding API + dispatch: direct engine call in the service worker, chrome.runtime.sendMessage to it elsewhere
│   ├── storage-manager.local.js         ─  Local-only device settings bundle: isEnabled, legacy globalPromptEnabled fallback, isReplyNotificationEnabled (v4.38.0), restored_messages (v4.7.3 split)
│   ├── storage-manager.init.js          ─  initialize(): defaults, migrations, first-sync conflict detection; dispatches legacy chat-map migration + orphan prune
│   ├── storage-manager.setters.js       ─  Single-key save<X> writer bundle: the 15 one-line setters split out of the entry file
│   ├── storage-manager.settings-read.js ─  Settings read bundle: allowlist-driven getSettings() + getActivePromptContent()
│   ├── message-constants.js          ─  Cross-layer message type and URL constants (merged)
│   ├── editor-flush-channel.js ─  DSSEditorFlushChannel: requestEditorFlush / listenForFlushRequests, the save-before-close and save-before-navigate message round trip (v4.39.12)
│   ├── temporary-chat-message-types.js ─  DSS_TEMP_CHAT_MESSAGE_TYPES: the seven window.postMessage types between the MAIN-world hooks and the isolated world, defined once; injected into the MAIN world before the history hook and the fiber-delete hook (web accessible) and read by `temporary-chat-constants.js` (v4.39.42); `censor-xhr-hook.js` runs where the table is absent and inlines the four types it posts, each equal to the table value
│   ├── temporary-chat-constants.js ─  Shared constants for the temporary-chat feature, loaded by content scripts and the service worker (moved from content/ in v4.29.2); republishes the postMessage types from `temporary-chat-message-types.js`
│   ├── deepseek-api.js         ─  DSSDeepSeekApi.performDeleteFetch: the single chat_session/delete fetch, shared by the service worker and content delete flow (v4.29.2 merge)
│   ├── debounce.js             ─  The single trailing-edge debounce (globalThis.DSSDebounce)
│   ├── tab-control.js          ─  DeepSeek tab query / send helpers, incl. ACTIVE_PRESET_CHANGED active-tab send (DSSTabControl)
│   ├── window-control.js       ─  openSingletonWindow: chrome.storage.session-backed single-window guarantee (DSSWindowControl)
│   ├── permission-request-errors.js ─  DSSPermissionRequestErrors: classifies the `chrome.permissions.request` rejection raised when no window can host the permission prompt; read by both permission wrappers below, loaded by `popup/popup.html` and by `background/service-worker.js` through `importScripts` (v4.39.22); the rule is in [Feature Spec §26](spec/04-features.md#26-auto-copy-reply-and-code-blocks-auto-copy--v4370)
│   ├── runtime-message-errors.js ─  DSSRuntimeMessageErrors.isNoReceiverError: the one "Receiving end does not exist" classifier, read by `background/clipboard-routes.js` and the chat-map client of `StorageManager` (v4.39.42)
│   ├── permission-module.js    ─  DSSPermissionModule.create: the chrome.permissions wrapper factory behind the two permission wrappers below (v4.39.42)
│   ├── notification-permission.js ─  DSSNotificationPermission: wraps the chrome.permissions check and request for the optional notifications permission into a non-throwing interface shared by the popup and `background/permission-intent-routes.js` (v4.38.0)
│   ├── clipboard-permission.js ─  DSSClipboardPermission: wraps the chrome.permissions check and request for the optional clipboardWrite and offscreen permissions into a non-throwing interface shared by the popup and `background/permission-intent-routes.js` (v4.39.0)
│   ├── chat-session-id.js      ─  Conversation session ID extraction shared utility
│   ├── i18n.js                 ─  Internationalization engine: setLocale / t / onLocaleChanged, DOM-free (v4.3.3)
│   ├── i18n.locales.zhTW.js    ─  zh_TW string dictionary, pure data
│   ├── i18n.locales.en.js      ─  en string dictionary, pure data
│   ├── i18n.locales.js         ─  Locale aggregator: imports and registers the per-language dictionaries (v4.11.14 split)
│   └── logger.js               ─  Diagnostic logger, .warn() only after v4.8.4 cleanup
└── test/                    ─  Unit tests (Vitest) and E2E tests (Playwright)
    ├── vitest.config.js     ─  Vitest configuration, default environment happy-dom; selector and DOM-structure specs opt into jsdom per file with `// @vitest-environment jsdom`
    ├── playwright.config.js ─  Playwright configuration of the live-profile specs (`*.e2e.js` except `@offline`, one worker)
    ├── playwright.offline.config.js ─  Playwright configuration of the offline lane (`@offline` tests, two workers, escaped-request reporter)
    ├── stryker.scoped.config.mjs ─  Stryker configuration for the scoped run: the full config with the mutate list, spec list, incremental file and reports overridden
    ├── stryker-vitest.scoped.config.js ─  Vitest configuration the scoped Stryker run uses, limited to the selected specs (all specs when a changed file is setup-loaded)
    ├── scripts/             ─  Mutation tooling: `mutation-scope.mjs` (changed-line ranges, spec selection (import graph, path literals, setup-loaded files), gate helpers), `stryker-preflight.mjs` (`checkTestNodeModules(root, { isLinkAllowed })`: reports whether `test/node_modules` is a real directory, or, when `isLinkAllowed` is true, a link whose target is an existing directory (a dangling link counts as missing), because Stryker 10 skips a junction or symlink and the sandbox then lacks the dependencies) and `stryker-scoped.mjs` (the runner behind `npm run test:mutation:scoped`; it stops with an `npm ci` remediation when the preflight fails; under `--plan` only a missing `test/node_modules` or a link whose target does not exist fails it)
    ├── setup/               ─  Test setup and preload
    ├── unit/                ─  Unit test specs
    ├── e2e/                 ─  Playwright specs: `@offline` tests run in a disposable offline Chromium that replays the recorded DeepSeek session; the other specs target `.browser-profile/` and stay unrun until migrated
    ├── fixtures/            ─  Test data fixtures, including `ds-snapshots/` live-page snapshots and `har/` synthetic HAR data for the HAR-replay unit specs
    └── helpers/             ─  Test helper utilities
```

> `*` = Marked entries are web_accessible_resources, injected into the page MAIN world, not subject to the content script's isolated world CSP restrictions.
>
> `†` = File is **not** in the `manifest.json` `content_scripts` list; loaded only by `background/service-worker.js` via `importScripts`, executing in the service worker context.
>
> `‡` = Statically loaded into the page MAIN world by a `manifest.json` `content_scripts` entry with `"world": "MAIN"` (unlike the web_accessible_resources scripts injected via `main-world-injector.js`). The click bridge entries run at `document_end`; the entry of `sse-parser.js` and `censor-xhr-hook.js` runs at `document_start`, so the hook patches `XMLHttpRequest` before any page script sends the page-load `chat_session/create`.

### E2E Specs

The E2E suite runs in two lanes. The offline lane, `npm run test:e2e:offline` (`test/playwright.offline.config.js`), sets `DSS_E2E_LANE=offline` and runs every test tagged `@offline` on two workers; `helpers/offline-lane.js` copies the extension with `helpers/offline-manifest.js` moving `optional_permissions` into `permissions`, then launches Playwright's bundled Chromium headless in a temporary user-data directory with `--host-resolver-rules=MAP * ~NOTFOUND`, so no host resolves; `helpers/request-guard.js` aborts and records every request that reaches the catch-all route, the automatic `escapedRequestGuard` fixture fails any test that recorded an escaped request, the resolver rule stays as the backstop behind the guard, and `helpers/offline-guard-reporter.js` prints the escaped-request total after the run, then a second line with the requests the HAR replay aborted, grouped by host; `offline-guard.e2e.js` holds the guard's own tests. The offline lane renders DeepSeek pages from a recorded session, as the replay paragraph below describes. The live-profile lane, `npm run test:e2e` (`test/playwright.config.js`), excludes `@offline` through `grepInvert` and holds no spec, because every spec under `test/e2e/` is tagged `@offline`; the lane targets the persistent `.browser-profile/` and the live DeepSeek site, and [Testing Policy](../CLAUDE.md#testing-policy) forbids running it, so the fixtures paragraph below describes its setup only.

The offline lane replays the main recording in the gitignored `tools/recordings/` folder, chosen by the naming rule in [Release HAR Freshness Check](../.claude/skills/version-bump/SKILL.md#release-har-freshness-check); `helpers/har-recording.js` finds that file and throws an error naming the folder and [Release HAR Freshness Check](../.claude/skills/version-bump/SKILL.md#release-har-freshness-check) when none exists, writes a temporary filtered copy without OPTIONS preflights, status-0 entries and entries lacking a response body, builds a settings responder that answers each settings `scope` with its first recorded body, reads the shell HTML, and picks one conversation per role: `withThinking`, `withSearch`, `withContentFilter` and `mostMessages`. `helpers/har-replay.js` installs the replay on the browser context in lookup order: a proof-of-work worker stub route serving `helpers/pow-worker-stub.js` (which answers each challenge at once, because the recording holds no worker body) for the bodiless recorded scripts, a settings route, a conversation-shell route serving the shell HTML for recorded conversation urls and for `/` with a query, `routeFromHAR` of the main recording with `notFound: 'fallback'` restricted to `^https?://`, one further `routeFromHAR` per purpose recording behind it, and a miss route that aborts every unanswered http(s) request and records it in `helpers/replay-misses.js`, except a top-level navigation to a non-DeepSeek host, which falls through to the request guard; an init script seeds a dummy `userToken` in DeepSeek's `localStorage`, and `requireConversation(role)` returns the picked conversation or throws naming the role. The worker fixture `deepseekReplay` in `fixtures.js` installs the replay on the first test that asks for it and is null in the live-profile lane, the offline lane's `page` fixture is served from it, and each test carries its replay misses as a report annotation that fails nothing. `helpers/reply-stub.js` passes requests on with `route.fallback()`, so a pass-through reaches the HAR replay in the offline lane and the network only in the live-profile lane.

Purpose recordings `deepseek-YYYY-MM-DD-<purpose>.har` in the same folder, the newest date per purpose as `locatePurposeHars` in `helpers/har-recording.js` finds them, supply only what the main recording lacks: their conversations' history, lazy chunks and images, because the main recording's route answers first on identical URLs. Boot, account, settings and the default sidebar list come from the main recording. Purpose conversations stay out of the main picks; `requirePurposeConversation(role)` returns the one filling `longThread` or `withCodeBlocks`, or throws naming the role. `useSidebarOf(page, purpose)` serves a purpose recording's sidebar list from the next page load on, `historyOf(id)` returns a conversation's recorded history, and `serveConversationAs` answers one conversation id with another conversation's history. The replay strips `cache_version` and `cache_reset_at` from history requests, so a revisited conversation still matches its recorded request.

`fixtures.js` adds two options and two opening fixtures to the offline lane. The worker option `offlineHeadless` (default headless) chooses the browser mode, and the option `replayLatency` adds a server delay to the replayed history and session-create answers; it defaults to no delay, and a spec opts in through `test.use`. `openRecorded(role)` opens the main-recording conversation filling `role`, and `openPurpose(role)` opens the purpose-recording conversation filling `role`. `offline-replay.e2e.js` holds the replay's own tests: a conversation picked by role renders, each purpose role renders, a purpose sidebar list is served, and a request outside the recording lands in the replay misses, not in the escaped requests.

The shared fixtures of `test/e2e/` live in `fixtures.js` and the helpers in `test/e2e/helpers/`; `helpers/popup.js` opens and drives the extension popup, and `helpers/prompt-capture.js` captures the outgoing prompt by aborting the send in the browser; `test/helpers/pacing.js` holds the pacing logic and `helpers/human.js` wires it to Playwright, as the pacing paragraph below describes; settings are written through the extension service worker and restored after each test, and keys a test cannot name in advance are tracked with `trackNewKeys` and removed afterwards; sends never reach DeepSeek: they are either aborted or, in the auto-copy, auto-expand, censor-restore, chat-binding, edit-cleanup, reply-notification and temp-chat specs, answered in the browser by a stubbed completion (`helpers/reply-stub.js`: a streaming completion followed by a stubbed `resume_stream`), so a reply renders without any request reaching DeepSeek's chat history; in the live-profile lane only one browser may hold `.browser-profile/` at a time; before any page opens, the live-profile lane calls `reloadExtension` once to reload the unpacked extension, because the persistent `.browser-profile/` can keep running a cached older service worker; the offline lane builds its extension copy from disk just before launch and skips the reload; both lanes then fail the run when the service worker's manifest version differs from `manifest.json` on disk.

E2E runs are paced like a person, so a run takes much longer than the bare test time: a pause of 5–20 s before each test except the first of the worker, a pause of 0.3–1.5 s before each Page and Locator action (click, fill, press, hover, check, select, file upload, goto, reload and similar), each Keyboard call (press, type, down, up, insertText), each Mouse call (click, dblclick, down, up, move, wheel) and each Touchscreen tap, and once before each CDP touch swipe gesture; the typing helpers `humanType` and `humanTypeAtFocus` make one 0.3–1.5 s pause before the first key, then only the key gaps and think pauses below, and evaluate, route and CDP stubs run unpaced; typed text is entered one key at a time with 60–220 ms between keys, a think pause of 0.3–0.7 s after every 5–12 keys and a line break typed as Shift+Enter; text over 200 characters, empty text and range, color and date inputs are filled in one step, as a paste; every wait extends the running test's time budget, retry budgets around paced actions use `pacedTimeout` (60 s per unit of scale added), and a step whose timing is under test runs inside `runUnpaced`; the `DSS_E2E_PACE` environment variable sets the pacing: unset gives full pacing in the live-profile lane and no pacing in the offline lane (`DSS_E2E_LANE=offline`), `off` disables it, a positive number such as `0.5` scales every wait, and any other value is rejected with an error; set `off` or a scale only while debugging a single spec locally, for example `DSS_E2E_PACE=off npm run test:e2e -- <spec>`. The action lists `PAGE_ACTIONS` and `LOCATOR_ACTIONS` and the shared typing primitive `typeIntoLocator` live in `test/helpers/pacing.js`.

- `attachment-only.e2e.js`: an attachment-only send, by Enter or the send button, carries the group content in a system-reminder block with no user-input wrapper, a stale time line plus an attachment becomes one fresh time line, and a stale time line or an empty composer with no attachment sends nothing.
- `auto-click.e2e.js`: with each auto-click switch off its button is never clicked and switching it on gets it clicked; with the master switch off auto retry never clicks.
- `auto-copy.e2e.js`: a newly finished reply is copied per the reply and code-block toggles, code block first and whole reply last, and nothing is copied with both toggles off or the master switch off.
- `auto-expand.e2e.js`: with Auto Expand Messages on, a collapsed long user message is expanded, both one already on the page and one mounted after the setting is on, and switching the setting off collapses it again; with the setting or the master switch off it stays collapsed.
- `backup-restore.e2e.js`: Export Settings downloads `ds-studio-backup-YYYYMMDD.json` with the documented settings fields, the prompt groups and the pinned default; a confirmed Import Settings merges new groups, overwrites the UI settings and the pin, keeps the device-local toggles and reloads the popup; a cancelled import and a malformed or wrong-shape file leave both storage areas unchanged; Export Restore Records, Clear All Restored Records and Import Restore Records round-trip `restored_messages` through local storage.
- `censor-restore.e2e.js`: a censored completion stream saves a restore record and the reply shows the original text with a badge, including a think-only censor rebuilt as a think block; a stored record keyed by the first mounted prompt of a recorded conversation restores its censored reply only for that conversation; the record store keeps at most 200 records by evicting the oldest.
- `chat-binding.e2e.js`: a group picked in the overlay of a conversation is bound to that conversation and comes back when it is reopened, stays out of other conversations, and the blank option unbinds it; a popup opened on a bound conversation shows its group, and picking the blank option there unbinds the conversation.
- `cross-device.e2e.js`: the Cross-Device Protection of [FEATURES](FEATURES.md) with every delete request intercepted by `helpers/temp-chat-delete.js`: the first temporary conversation generates a device id kept in local storage only and records it as the queue entry's owner; an entry created on this device is deleted once and dequeued after its lease went unrenewed for more than 10 minutes and kept at 9 minutes; an entry owned by another device is kept at 11 minutes; entries owned by another device or by no device are deleted after more than 24 hours; a released lease of another device is deleted at once; a tab on this device showing an expired entry keeps it and renews its lease. Every test except the first starts the cleanup run by writing the seeded queue to `chrome.storage.sync`, the same sync-change path a write from another device takes; the first test sends a first message and reads the queue entry the product writes.
- `edit-cleanup.e2e.js`: a message sent with a group, the global prompt and the system time opens in the edit box holding only the typed text, also with the master switch off (the cleanup has no toggle of its own); the edit box is closed with Cancel and never submitted.
- `edit-message.e2e.js`: with the edit box open, the quote reply and preset prefix land in the main composer and the edit box keeps only the original text (v4.36.8 regression).
- `editor-window-lifecycle.e2e.js`: the editor window opened from the pencil focuses the name field with the caret at the end, so typing appends to the name; clicking the pencil again refocuses the one open editor window, and picking another group navigates that same window to it; focusing a DeepSeek tab closes the editor window and the edit typed just before is saved by the time it closes; a duplicate group name keeps the editor window open when a DeepSeek tab gets focus, and the duplicate is not saved. The spec runs `@offline` in a headed browser, selected by `test.use({ offlineHeadless: false })` from `test/e2e/fixtures.js`, because headless Chromium reports every window as focused, so it needs a desktop session.
- `export-cancel.e2e.js`: on a long kept chat, the export progress toast shows a Cancel button and a captured count that grows while the export runs; cancelling mid-run disables the button, still downloads the captured turns ending with the cancelled incomplete-export footer, shows the incomplete warning toast and restores the scroll position.
- `export.e2e.js`: Markdown export file name timestamp, thinking sections, cite links, collapsed-thinking parity, and fenced code blocks matching the recorded replies of the `withCodeBlocks` conversation in language and code, run `@offline` on the HAR replay; the expected thinking-reply count comes from the recorded conversation through `deepseekReplay.requireConversation(role)`.
- `global-prompt.e2e.js`: the global prompt written in the popup editor window is sent before the picked group content and the typed text; each group keeps its own global-prompt switch, off sending only the group content and on adding the global prompt; with no group picked the device-level switch in the popup decides whether the global prompt is sent; picking the last-picked group again on a new conversation still sends the global prompt when that group's switch is on.
- `go-top-native.e2e.js`: on the recorded conversation with the most messages, opened by `openPurpose('longThread')`, a trusted native scroll-to-bottom click during Go Top leaves the list at the bottom; a native scroll-to-bottom click from the top shows the Go Top button at the bottom; a native click during the export's scroll-to-top does not stop the export, and its output equals an undisturbed export.
- `go-top.e2e.js`: clicking, or pressing Enter on, the button scrolls the message list to the very top.
- `hide-thinking.e2e.js`: "Hide Thinking Process" on collapses every thinking block and off expands them.
- `legacy-migration.e2e.js`: an upgrade from the v1.6.x `promptPresets` list shows every group in the popup in the stored order with its content, keeps the settings stored beside the list, and a second popup opening, also after an older device writes the same legacy list to sync again, never duplicates a group.
- `master-off-injection.e2e.js`: with the master switch off the sent prompt is exactly the typed text although a group is picked and the global prompt and system time are on; switching it back on restores injection.
- `master-switch.e2e.js`: master switch off removes go-top and hides the preset overlay; on brings both back.
- `mobile-sidebar-swipe.e2e.js`: on an emulated phone, a right swipe in the central area opens the sidebar and a left swipe closes it; short, slow, mostly vertical or edge swipes, a left swipe on a closed sidebar, a desktop browser and the master switch off change nothing.
- `offline-guard.e2e.js`: a page request to a network host is aborted by the request guard and recorded as escaped, not left to DNS; the extension popup loads with no request recorded as escaped.
- `offline-replay.e2e.js`: a recorded conversation chosen by role renders its messages, with a thinking block for the `withThinking` role; a request the recording cannot answer is aborted in the browser and recorded as a replay miss, not as an escaped request; the `longThread` purpose conversation renders with its page and history answered by the replay; the `withCodeBlocks` purpose conversation renders a code block; the chat list of a purpose recording shows its own sessions in the sidebar.
- `popup-export-button.e2e.js`: the popup Export button over a DeepSeek chat downloads `deepseek-chat-YYYYMMDD-HHmmss.md` with one User/DeepSeek turn per recorded turn and, for each reply that has thinking, its thinking blockquote before its answer; with Include Thinking Process off the file has no thinking section; with no DeepSeek tab open the popup shows the notice to use the feature on chat.deepseek.com and downloads nothing. The spec runs `@offline` on the HAR replay and takes the reply count and the thinking and answer shape of each reply from the recorded conversation through `deepseekReplay.historyOf` in `test/e2e/helpers/har-replay.js`.
- `popup-live-sync.e2e.js`: writing the auto-retry, web-search or reply-notification setting to storage while the popup is open flips the matching control without reloading the popup.
- `popup-locale.e2e.js`: picking a language in the popup language panel reloads the popup in that language and stores it in sync and the extension localStorage, and a reopened popup keeps it; switching the popup language relabels the Quote Reply button on an open DeepSeek chat without a page reload.
- `popup-master-switch.e2e.js`: master switch off in the popup disables every sub-control except the global prompt toggle and hides the preset overlay; on restores them.
- `popup-order.e2e.js`: opens `popup/popup.html` and checks that the Features and UI Adjustments cards render their controls in the order set by `test/unit/popup-card-order.spec.js`, both in DOM order and top to bottom on screen, and attaches a screenshot.
- `popup-prompt-group-list.e2e.js`: the search filter narrows the group list, shows a no-match hint and restores every group when cleared while keeping the picked group; deleting one group asks for confirmation (cancel keeps it, confirm removes it, also after reopening the popup); deleting the picked group leaves the blank option picked with the pencil disabled; delete all asks for confirmation (cancel keeps every group, confirm empties the list and picks the blank option); deleting the pinned group or running delete all clears the pinned default, while deleting another group keeps it; with the blank option picked the pencil is disabled, opens no editor, and is disabled again after picking the blank row.
- `popup-toggles.e2e.js`: each popup checkbox, the web-search radios, the chat and input width sliders, the auto-copy toggles and the reply-notification radio save their value to the documented storage area (sync and local, or local only) and a reopened popup shows it; permission-gated controls skip when the profile has not granted the permission.
- `preset-overlay.e2e.js`: a picked preset makes the composer carry its content at send time; the empty option drops it.
- `prevent-auto-scroll.e2e.js`: on, page scripts cannot scroll the list down while the wheel and upward scrolls still work; off restores it.
- `prompt-groups.e2e.js`: a group added with + in the popup and edited in its editor window appears in the in-page overlay and its content is sent; pinning preselects a group on new conversations only, one at a time, and unpinning restores the blank option; dragging a group by its handle reorders the popup list, and the order survives reopening the popup; Esc pressed right after typing saves the typed name and content before the editor window closes.
- `prompt-injection.e2e.js`: the sent prompt carries only the typed text with no preset, and the preset content before the typed text once picked.
- `quote-reply.e2e.js`: a reply selection quoted into the composer becomes a blockquote, appended after any draft with exactly one newline between them; a selection within one line quotes as `> ` plus that text; with the master switch off no quote button shows, and the button hides when the selection is cleared or collapsed, on a click outside it, when the selection is scrolled out of view, or when a window resize moves the selection out of the viewport.
- `reply-notification.e2e.js`: a reply that finishes while the DeepSeek window is unfocused shows exactly one notification with the documented text, one that finishes in the foreground shows none, and none appears while the toggle is off.
- `selector-health.e2e.js`: with the master switch off, one test per page state (home, a conversation with a thinking block, the edit box open, a code block in view, a long thread scrolled away from the bottom, the sidebar collapsed with the pointer on its open button, the home page on an emulated phone, a long prompt with an incomplete reply, a failed reply) soft-checks that every `content/ds-selectors.js` key declared for that state matches at least one element, and a failing key reports its name and selector; a final test asserts every exported selector key is checked in some state; `helpers/selector-normalizer.js` turns each exported value into a `querySelectorAll` argument, so a bare class name becomes a class selector.
- `sidebar.e2e.js`: auto-hide shrinks the sidebar to 60px and widens it on hover; auto-open shows a collapsed sidebar again.
- `smoke.e2e.js`: the extension service worker runs as DS studio and reports the `manifest.json` version on disk.
- `sync-conflict.e2e.js`: simultaneous edits on two devices show the Cloud Sync Conflict dialog and Merge Sync keeps every group of both sides by id with the newer `updatedAt` in both areas; Merge Sync while the cloud cannot be read changes nothing and the dialog returns on the next popup open; the title bar shows Cloud Synced, Not Synced, or Too Large — Local Only per the pending sync state.
- `system-time.e2e.js`: with the system-time toggle on, the outgoing prompt opens with `Current Time: yyyy/mm/dd hh:mm:ss (UTC±hh:mm)` ahead of the system-reminder block of a picked group or of the user-input block; switching the toggle off in the popup sends the prompt with no time line.
- `temp-chat-toggle.e2e.js`: the temporary-chat row shows on the home page while the master switch is on and is removed when it turns off.
- `temp-chat.e2e.js`: with every delete request intercepted and answered only for conversations the test created, the temporary-chat switch state shows and syncs across tabs; the first send marks a new conversation as temporary and queues it with a lease; leaving it (home or another conversation) deletes exactly that conversation and dequeues it; a history conversation is never marked or deleted; F5 keeps it, its history served for an id the recording never held by `serveConversationAs` in `helpers/har-replay.js`; the browser refresh button keeping it is asserted too; closing the tab of a temporary conversation deletes exactly that conversation about 10 seconds later and dequeues it, closing one of two tabs showing it deletes nothing and keeps it queued, and closing the tab of a history conversation deletes nothing. The delete interception, owning a seeded id through `own(id)` and the shared queue and send helpers live in `helpers/temp-chat-delete.js`.
- `websearch-toggle.e2e.js`: web-search start state off releases DeepSeek's Search toggle and on presses it; it applies once, so a manual flip is not undone.
- `width.e2e.js`: chat width and input width apply and restore; input width is clamped to an enabled chat width.

### Modular Load Order (v4.0.0)

Several large files were split into smaller modules using a **dual-load pattern** that works for both classic-script production loading and the Vitest test runner:

- **Bundle files** define a method group / helper and attach it to a global key (e.g., `globalThis.__DS_GoToTop_render`), guarded by `if (typeof module !== 'undefined' && module.exports)` for the test runner.
- **Entry files** (keeping the original filename) declare the state-bearing singleton, then run `Object.assign(Singleton, globalThis.__DS_* )` to merge the bundles before attaching to `window` / `module.exports`. Helpers that close over mutable state (`popup.preset-manager.js`, `popup.backup-manager.js`, and the overlay modules via `preset-overlay.controller.js`) use a `createX(ctx)` factory with live getter/setter callbacks instead.
- **Load order is mandatory**: every bundle MUST load before its entry file. Five loaders must stay in agreement: `manifest.json` (`content_scripts[0].js`), `popup/popup.html`, `popup/editor/editor.html`, `background/service-worker.js` (`importScripts`), and — replicated for tests via preload imports — `test/setup/vitest.setup.js`. `test/unit/storage-manager.loader-contract.spec.js` enforces this for the storage-manager bundle set automatically.
- Runtime behavior and public APIs are **unchanged**; the split is purely structural.

## Key Mechanisms

### Event Interception Strategy
DeepSeek's chat interface relies on a frontend framework (likely React) which tracks state internally rather than just reading from the DOM. To inject text, the content script must not only alter `textarea.value` but also dispatch a bubbling `input` event so the framework recognizes the change before it processes the final `Enter` keystroke or mouse click.

- **Keyboard interception**: Listens for `keydown` at capture phase. When `Enter` (without Shift) is detected on a textarea, the prefix is injected via the native HTMLTextAreaElement value setter (bypassing React's overridden setter), then an `input` event is dispatched. The original event is suppressed, and a programmatic `Enter` is re-dispatched inside a `requestAnimationFrame` callback to allow React state to commit.
- **Send button interception**: Listens for `pointerdown`, `mousedown`, and `click` at capture phase. The send button is identified by a two-tier strategy in `isSendButtonCandidate`:
  1. **Primary — SVG path prefix**: `svg path[d^="M8.3125"]` (constant `SEND_BUTTON_ICON_SELECTOR`) — fastest and most specific, covering both desktop and mobile layouts.
  2. **Edit-window**: `isEditWindowSendButton` — the button carries both `ds-button--primary` + `ds-button--filled` variant classes (constant `EDIT_SEND_BUTTON_VARIANT_CLASSES`) AND a non-empty `span.ds-button__content` text label (no SVG).
  DeepSeek's "Stop Generating" button carries exactly the same classes as the send button and differs only in its SVG path (the stop icon path starts with `M2 4.88`), so the main composer send button is recognized by its icon path alone; the Stop button has no text label and does not match the edit-window tier either. The attachment button is excluded by both tiers: its classes are `ds-button--iconLabelPrimary` + `ds-button--capsule`, not `--primary`/`--filled`. After injection, the user's intended click is programmatically re-triggered via `requestAnimationFrame`.
- **Attachment-only sends (v4.21.1)**: `injectPrefix(textarea, isSendableWithoutText = false)` takes a second parameter so injection can proceed when the textarea is empty/whitespace-only but the message is still sendable (attachment or image only, no text). When `isSendableWithoutText` is true, the output contains the timestamp line (if the system-time toggle is on) plus the prompt-group / global-prompt prefix, deliberately omitting the `<user-input>` wrapper — there is no user text to wrap. Empty textarea with the flag false/omitted still returns false, and the extension-disabled early return still takes priority.
  - **Send-button-state signal**: whether "empty is still sendable" is derived from DeepSeek's own send button rather than any text heuristic. Helpers in `content/prompt-injector.send-button.js`: `isSendButtonCandidate`, `isSendButtonEnabled(button)` (disabled when the button carries `ds-button--disabled`, `aria-disabled="true"`, or a truthy `disabled` property), and `findSendButtonForTextarea(textarea)`. `ds-button--disabled` is a semantic BEM class rather than a build-hashed CSS-module class name, so it is preferred as a locator.
  - **Click path**: injects whenever the clicked send button is not disabled, even when the resolved textarea is empty, keeping the existing `preventDefault` / `stopPropagation` / `requestAnimationFrame` synthetic re-click flow. The `isInjecting` re-entrancy guard is set synchronously immediately after injection (before `redispatchClick`), so that subsequent event phases (`mousedown` / `click`) from the same physical click are suppressed without waiting for the `requestAnimationFrame` callback.
  - **Textarea-resolution priority (click path, revised in the v4.21.1 follow-up fix)**: resolution is a strict three-tier order, not a plain empty-textarea fallback:
    1. A **non-empty** textarea found while walking up the DOM from the clicked send button wins.
    2. Otherwise, the global `document.querySelector(ANY_TEXTAREA_SELECTOR)` fallback is used when it is **non-empty**.
    3. Only when no non-empty textarea exists anywhere is an **empty** textarea selected: the nearest one found during the walk-up takes priority, falling back to the global query's result otherwise. This order applies to the edit-window send button only; the composer send button resolves directly to `textarea[name="search"]`, which serves the attachment-only send case.
  - **Enter-keydown path**: locates the send button for the active textarea via `findSendButtonForTextarea` and passes the resulting flag into `injectPrefix()`; no button found → flag is false, identical to pre-v4.21.1 behavior.
  - **Timestamp-only input**: with the extension enabled and the system-time toggle on, a text input holding only a leading `Current Time:` line is detected by `isStaleTimeLineOnly(textarea)` in `content/prompt-injector.controller.js`. The send button is enabled whenever the text input has any text, so the Enter and click handlers pass `hasComposerAttachment(textarea)` (`content/prompt-injector.send-button.js`) as `isSendableWithoutText` instead of the button state. With an attachment the stale line is replaced by one fresh time line plus the prefix and no `<user-input>` wrapper; without one `injectPrefix()` returns false, the handler calls `suppressEvent(e)`, nothing is sent and the text stays unchanged. `hasComposerAttachment` is true only for the composer `textarea[name="search"]` whose own wrapper has an attachment card as a sibling; DeepSeek renders the card there. The own-wrapper rule and the ignored extension-injected siblings are defined once under "Attachment signal" in [Prompt Injection Logic](spec/01-prompt-system.md#2-prompt-injection-logic).
  - `markChatCreationAttempt()` also fires for an attachment-only send that actually got injected.

### Master Switch (`isEnabled`)

The `isEnabled` key acts as a master switch for all extension features:

- **Popup UI**: When the master toggle is turned off, `applyMasterSwitchUI()` disables all sub-controls (sidebar auto-hide checkbox, hide-thinking checkbox, system time toggle, chat width toggle + slider, input width toggle + slider) via `el.disabled = true`.
- **Content modules**: All modules (SidebarAutoHide, ChatWidth, InputWidth, HideThinking, AutoExpandMessages, WebSearchToggle, GoToTop, MobileSidebarSwipe) listen for `isEnabled` changes. When set to false, each module calls its `disable()` method. When set back to true, each module re-reads its own toggle from storage and enables if true. **Exception — WebSearchToggle (v4.17.0, revised in v4.17.1)**: its setting is a per-activation-event default rather than an enforced state. Turning the master switch back on IS an activation event and does re-apply the default exactly once, as is a change to `dsWebSearchToggle` itself. After each application the module releases control via its `_isSpent` flag, so the user's own manual toggling of the page button is never overridden until the next activation event.
- **System time injection**: When `isEnabled` is false, `isShowSystemTime` is ignored and no timestamp is prepended (`injectPrefix()` returns false before reaching the system-time logic).
- **Overlay preset selector**: The `PresetOverlay` module hides its wrapper (`display: none`) and removes injected CSS (`removeOverlayStyles()`) when `isEnabled` is false. When re-enabled, CSS is re-injected and the overlay is shown.
- **Prompt injection**: When `isEnabled` is false, `injectPrefix()` returns false immediately — no injection occurs.
- **Global prompt toggle subordination** (v3.0.0): The dedicated `globalPromptEnabled` toggle only takes effect when the master switch is on. With the master off, the global prompt is never injected regardless of the toggle; with the master on, `buildInjectionPrefix()` includes the global prompt only when `isGlobalPromptEnabled` is true. (v4.20.0; displayed-preset rule v4.34.3) `isGlobalPromptEnabled` follows the preset the floating overlay displays: `ChatBinding.resolveDisplayedGlobalPromptEnabled(settings)` resolves that preset with `resolveActivePresetIdFrom()` (chat binding in `chatPresetMap` → `pendingPresetId` → `pinnedPresetId`) and reads its own `globalPromptEnabled` field; with no displayed preset, the legacy device-level `globalPromptEnabled` key decides. It is recomputed on navigation, on preset, `activePresetId`, chat-map chunk, or legacy-key storage changes, on `ACTIVE_PRESET_CHANGED`, and on an overlay pick on a new conversation (v4.39.8), so the display matches the result that will be injected. (v4.39.33) When the device-level `globalPromptEnabled` key changes and no preset is displayed, `applySettingsChanged` calls `ChatBinding.applyDeviceGlobalPromptEnabled` before any await, which applies the new value at once from the last-read settings; `refreshGlobalPromptEnabled()` then re-reads settings and corrects it, because that re-read goes through `StorageManager.getSettings()` → `getChatPresetMap()` and waits in the FIFO chat-map write queue behind any held auto-bind write of another chat. It stays subordinate to the master switch.

### WebSearch Toggle Locator (v4.20.1)

`content/websearch-toggle.js` locates the web-search button with a two-tier, language-independent locator — label text is deliberately not consulted, because the extension must work on every DeepSeek UI language:

- **Tier 1 — icon geometry**: the first candidate whose descendant `path[d]`, trimmed, starts with `M7.9995999336` (named constant `SEARCH_ICON_PATH_PREFIX`). Verified identical across zh-CN / zh-TW / en DOM snapshots and across toggle states. Candidates come from `.ds-toggle-button[aria-pressed]` plus the generic `[aria-pressed="true"], [aria-pressed="false"]` selector, merged and deduped — the icon check alone disambiguates against the deep-thinking toggle, so the generic selector is safe here.
- **Tier 2 — positional fallback**: the second `.ds-toggle-button[aria-pressed]` candidate (index 1; search sits after deep-thinking in the toggle group). Restricted to the toggle group — positional guessing among generic candidates is forbidden.
- **Total failure**: `null` plus exactly one `console.warn('[DSS] websearch-toggle: failed to locate the web-search button')`, so a future DeepSeek redesign is diagnosable from a user's console paste. No warning on success.

The two tiers have mutually exclusive failure modes (icon redesign vs. toolbar reorder); both would have to change in one release for the feature to fail. Recovery procedure: capture fresh `input-bar-*.html` DOM snapshots from the updated DeepSeek build and update the icon-path constant accordingly.

**Rejected signals — do NOT reintroduce:** label text (`智能搜索` / `智慧搜尋` / `Search`) — the original bug, and a multi-language keyword list is unbounded; hashed classes (`f79352dc`, `_58b31c9`, `_46d2264`, `_6dbc175`, `ec4f5d61`) — CSS-module build hashes that rotate on every DeepSeek redeploy; `clipPath id="__lottie_element_*"` — assigned sequentially by the lottie-web runtime at parse time, so it shifts if any other animation renders first.

### Overlay Settlement Mechanism (v4.2.2)

On mobile viewports (< 768 px), the preset-overlay dropdown is positioned in "gap mode" — centered between the chat title and the new-chat/share buttons. However, these buttons are rendered asynchronously by DeepSeek's framework during page load: their `getBoundingClientRect().left` starts at ~160 px (before sibling elements finish layout) and shifts right to ~189 px once settled. Since the button's border-box width (84 px) never changes, neither `ResizeObserver` (watching the container) nor `MutationObserver` fires when the button moves — the button's *position* changes without its *size* changing.

**Solution — bounded settle loop**: The `preset-settle.scheduler.js` module implements a generic settlement detection loop:

```
per-frame: apply(reposition) → measure(buttonRect.left) → compare(epsilon) → stop | schedule next
```

- **Triggered once at mount time** in `preset-overlay.controller.js` (`startSettle('initial-settle')`), called from `mountTo()` after all observers are set up.
- **Convergence**: When the measured metric stays within `epsilon` (0.5 px) for `stableK` (3) consecutive frames, the loop stops with reason `'converged'`.
- **Safety valve**: A `maxFrames` (30) hard limit prevents infinite loops. Stops with `'maxFrames'`.
- **Detach detection**: If `measure()` returns `null` after having returned a non-null value, the target element was removed mid-settle — stops with `'detached'`.
- **Cancellation**: `unmount()` calls `cancel()` on the handle; the `_cancelled` guard prevents any already-scheduled frames from executing.
- **Design**: Pure control logic — no DOM access. All interaction is injected via callbacks (`measure`, `apply`, `schedule`), keeping the module testable with a controlled frame queue.

### Temporary Chat Deletion Architecture (v4.9.0)

Temporary conversation deletion uses a two-layer architecture for reliability:

- **Layer 1 (real-time, content script)**: SPA navigation uses Fiber/API deletion; `beforeunload` hands the conversation to the service worker (see Tab-Close Grace Period below). A resident listener in `content/temporary-chat-delete.js` captures the auth token on every page load, so turning the toggle on after the page loaded still lets the worker delete after a tab close. The XHR hook loads at `document_start` and the content scripts at `document_end`, so `init()` posts `DSS_MAIN_WORLD_REPLAY_REQUEST` once after attaching its listeners and the hook re-posts the created session ids and the latest token it buffered (see [Creation Detection and Auth Capture](spec/04-features.md#21-temporary-conversation)).
- **Layer 2 (remediation, Service Worker)**: `chrome.runtime.onStartup`, `chrome.runtime.onInstalled`, the `dss-delete-retry` alarm, and the sync-area `chrome.storage.onChanged` listener each call `remediatePendingDeletes()`, which reads the shared pending-delete queue from `chrome.storage.sync` and retries every lease-expired entry with the device's own locally-cached auth token. The function takes no argument and applies the same lease gate on all four paths. All four triggers start their sweep through `runQueuedSweep`, which appends each sweep to one promise chain so queue jobs run one at a time, and the sync-change listener starts no sweep while a job, its nested jobs or its closing broadcast rounds are in flight, so a queued uuid receives one delete request; a queue addition seen in that window makes the job re-arm the retry alarm and broadcast again before it ends, and each delete request first confirms that the uuid is still queued (rules in [Feature Spec Single In-Flight Sweep](spec/04-features.md#21-temporary-conversation)).
- **Cross-device source of truth**: The pending-delete queue (`dss-pending-deletes-sync`, containing `{ chatUuid, attemptCount, lastActiveAt, ownerDeviceId }`) lives only in `chrome.storage.sync`. Any device signed into the same Chrome account can remediate any expired queue entry.
- **Owning device**: `ownerDeviceId` is the id stored under the `chrome.storage.local` key `dss-device-id`, never synced. `addPendingDelete()` creates it once per device with `crypto.randomUUID()` inside the store mutex; when that local write fails the entry is stored with a `null` owner, so every device treats it as foreign.
- **Privacy**: `authToken` (`dss-last-auth-token`) is stored in `chrome.storage.local` only — never synced.
- **Storage ownership sits in the service worker**: `background/pending-store.js` sits outside `manifest.json`'s `content_scripts` list and is pulled in only by `background/service-worker.js` via `importScripts`, so `TemporaryChatPendingStore` — and every `chrome.storage.*` call it makes — exists solely in the worker. Content modules request writes by message instead. The four request types are declared in `utils/temporary-chat-constants.js` (also re-exported on `DSS_TEMP_CHAT_CONSTANTS` and assigned onto `globalThis`):

| Message type | Payload | Effect in the service worker |
|-|-|-|
| `DSS_TRACK_FOR_DELETION` | `{ uuid }` | `trackForDeletion(uuid)` — enqueue for deletion and add to the local open-UUID set |
| `DSS_REMOVE_PENDING_DELETE` | `{ uuid }` | `removePendingDelete(uuid)` — drop from the cross-device queue |
| `DSS_REMOVE_OPEN_UUID` | `{ uuid }` | `removeOpenUuid(uuid)` — drop from the local open-UUID set |
| `DSS_SET_LAST_AUTH_TOKEN` | `{ token }` | `setLastAuthToken(token)` — refresh the local bearer-token cache |
| `DSS_HEARTBEAT` | `{ uuid }` | `refreshLease(uuid)` — stamp `lastActiveAt` with the current epoch ms |
| `DSS_RELEASE_LEASE` | `{ uuid }` | `releaseLease(uuid)` — zero `lastActiveAt` so any device may take the entry immediately |
| `DSS_GET_PENDING_UUIDS` | none | Replies with the uuids currently in the sync queue, used to seed a tab's sidebar-hide set |
| `DSS_PENDING_UUIDS_CHANGED` | `{ uuids }` | Pushed *to* tabs after each outermost guarded queue job (sync-queue change or sweep, see [Features](spec/04-features.md)) so their sidebar-hide set stays current |
| `DSS_TAB_UNLOADING` | `{ uuid }` | Handled by `background/unload-grace.js`, not by the `pending-store-routes.js` table: starts the unload grace period for the uuid |

  `background/pending-store-routes.js` owns this side. Its `install()` — called at service-worker top level so it survives worker restarts — registers one `chrome.runtime.onMessage` listener holding a `type` → store-operation table. Unknown types return `false` without responding, leaving the worker's other `onMessage` listeners free to handle them; known types return `true` and reply `{ ok: true }` or `{ ok: false, error }` once the awaited operation settles. Senders: `temporary-chat-delete.tracking.js` (track), `temporary-chat-delete.coordinator.js` (both removals), `temporary-chat-delete.handlers.js` (token).

#### Delete Lease & Heartbeat (v4.31.1)

Ownership of a queued conversation is expressed as a lease that lives in the synced queue itself, so every device sees it. `lastActiveAt` is an epoch-ms timestamp on the entry, and `utils/temporary-chat-constants.js` publishes three knobs: `LEASE_TTL_MS = 600000` (10 minutes), `FOREIGN_LEASE_TTL_MS` (24 hours), and `HEARTBEAT_INTERVAL_MS = 60000` (1 minute). The TTL is deliberately generous — it has to absorb `chrome.storage.sync` propagation delay, background-tab timer throttling, and cross-device clock skew all at once.

- **`background/pending-store.js`** exposes `refreshLease(chatUuid)`, `releaseLease(chatUuid)` (which zeroes `lastActiveAt`), and the pure predicates `resolveLeaseTtl(entry, localDeviceId)` and `isLeaseExpired(entry, now, lastSeenChange, ttlMs)`. `resolveLeaseTtl` returns `LEASE_TTL_MS` (10 minutes) when the entry's `ownerDeviceId` equals this device's `dss-device-id`, and `FOREIGN_LEASE_TTL_MS` (24 hours) for entries owned by another device or with no owner. An entry counts as expired when `lastActiveAt` is `0` (explicitly released), when the locally observed change time `lastSeenChange` is not a finite number, or when `now - lastSeenChange > ttlMs`; a value exactly at the TTL is still live. So the owning device remediates its own entry after 10 minutes without renewal, while other devices wait for an explicit release or 24 hours.
- **Sweep write-back**: `remediatePendingDeletes()` collects per-entry outcomes and hands them to `applySweepResult({ deletedUuids, failedUuids })`, which re-reads the latest queue under the store mutex, drops the confirmed-deleted entries, increments `attemptCount` on the failed ones, and leaves every other entry — including ones added or renewed during the sweep — untouched. Every read-modify-write over the sync queue runs through a promise-chain mutex, so messages arriving concurrently from several tabs cannot interleave their `get`/`set` pairs and lose an update.
- **`content/temporary-chat-heartbeat.js`** publishes `{ start, stop }`. While a tab is tracking a temporary conversation it sends `{ type: 'DSS_HEARTBEAT', uuid }` once immediately and then every `HEARTBEAT_INTERVAL_MS`. It starts from `trackUuid()` and from the restore-from-`sessionStorage` path, and stops when tracking ends or the listeners detach. Being bound to the content-script/tab lifecycle is the whole design: a crashed or force-killed tab simply stops renewing, and the lease expires on its own — after `LEASE_TTL_MS` on the device that queued it, after `FOREIGN_LEASE_TTL_MS` on every other device.
- **Fast-restart recovery**: on `chrome.runtime.onStartup` the worker first releases the lease of every locally-open uuid that is also queued, then clears the local open set, then runs remediation, all inside the single in-flight sweep. A conversation this device had open at shutdown is therefore deleted immediately on the next start rather than waiting out the TTL.
- **Explicit release**: when the leave flow's immediate delete fails outright — the Fiber delete fails *and* the API fallback exhausts its retries — the coordinator sends `DSS_RELEASE_LEASE`, zeroing the lease so another device can take over instantly.
- **Persisted observation records (v4.33.2)**: `recordLeaseObservation` writes each UUID's observation as `{ lastActiveAt, observedAt }` to `chrome.storage.local` (key `dss-last-seen-change:<uuid>`); the remediation pass compares the stored `lastActiveAt` against the queue entry's current value to decide whether to reuse the stored `observedAt`, so lease expiry survives service worker cold starts. A `lastActiveAt` of 0 is immediately expired. After saving the queue, orphan `dss-last-seen-change:` keys for UUIDs outside the queue are removed.
- **No-token hand-off (v4.33.2)**: When a Chrome-restored tab navigates away from a tracked temporary conversation and no auth token was captured in this page session, the content script calls `handOffToServiceWorker` — stops the heartbeat, sends `DSS_REMOVE_OPEN_UUID` / `DSS_SCHEDULE_DELETE_RETRY` / `DSS_RELEASE_LEASE` — and the service worker deletes the conversation on the next alarm remediation pass.
- **Retry alarm armed whenever the queue is non-empty (v4.33.3)**: `remediatePendingDeletes()` calls `scheduleRetryAlarm(pending)` after confirming the queue is non-empty and before the auth-token gate, so the no-token path and `onInstalled` (Chrome clears all alarms on reload/update) both keep the `dss-delete-retry` alarm armed. `onInstalled` is the fourth remediation path.

#### Tab-Close Grace Period (v4.39.21)

The content script's `beforeunload` handler sends `DSS_TAB_UNLOADING { uuid }` to `background/unload-grace.js`, which keeps the conversation when a reloaded page or an open tab claims it and otherwise deletes it through the pending-store and remediation delete path.

The grace-period rules (timer, cancel, expiry, outcome, worker restart) live in [Feature Spec §21 Unload Grace](spec/04-features.md#21-temporary-conversation).

#### Sidebar Hiding of Queued Conversations (v4.31.1)

A conversation sitting in the pending-delete queue is hidden from the DeepSeek sidebar on every device, including the one that queued it and still has it open. That last part is a deliberate product decision: in a live chat, letting the sidebar navigate to a conversation that is being torn down is not useful.

- `background/service-worker.js` broadcasts the queue's uuids to all DeepSeek tabs after each queued job, whether a sync-queue change, a sweep or an unload-grace delete started it, and broadcasts again after any nested unload-grace delete that joined, or any queue addition that arrived, during the closing round, as the "Single In-Flight Sweep" bullet in [Features](spec/04-features.md) describes. `content/temporary-chat-sidebar-hide.js` publishes `{ init, stop }` and is bootstrapped from `content/content-script.js`; it holds an in-memory uuid set seeded via `DSS_GET_PENDING_UUIDS` and refreshed by `DSS_PENDING_UUIDS_CHANGED` pushes.
- **Group-collapse rule**: the sidebar nests conversation anchors inside date-group containers, each holding a date label plus one or more row anchors. Evaluation is per container — if *every* anchor inside is queued, the container itself is hidden so the date label disappears with it; if at least one anchor is not queued, only the individual queued anchors are hidden. A single-anchor group whose one anchor is queued counts as fully queued.
- **Hiding mechanism**: the `ds-` prefixed class `ds-temp-chat-hidden` plus an injected `display: none !important` rule. Nodes stay in the page. Each application clears the class everywhere and re-derives it from the current set, so a group reappears — and an individual anchor unhides — as soon as its entry leaves the queue.
- A `MutationObserver` on the sidebar wrapper coalesces bursts into a single application per animation frame.
- **Selectors** live in `content/ds-selectors.js`: `SIDEBAR_DATE_GROUP_SELECTOR` (the structural selector `div:has(> a[href*="/a/chat/s/"])`, a div directly wrapping chat links) and `SIDEBAR_CHAT_LINK_SELECTOR` (anchors matched by their `/a/chat/s/` href). If a DeepSeek markup change breaks the group selector, the feature degrades to individual-anchor hiding, which locates anchors by href and is independent of obfuscated class names.

### Content Settings Access (content → background)

Most content modules obtain settings by messaging background/. Three files — `chat-binding-controller.js`, `content-script.js`, `preset-overlay.controller.js` — retain direct `StorageManager` access because the manifest loads the storage-manager bundle into their content_scripts group (guarded by `test/unit/storage-manager.loader-contract.spec.js`). `utils/message-constants.js` publishes `globalThis.DSS_SETTINGS_MSG` with three types — `DSS_GET_SETTINGS`, `DSS_SET_SETTINGS`, `DSS_SETTINGS_CHANGED` — and both the content scripts and the service worker load that same file, so neither side hardcodes the strings.

- **`background/route-dispatch.js`**: every `background/*-routes.js` file builds a `message.type` → handler table and passes it to `DSSRouteDispatch.install(routes, label)`, which registers the one `chrome.runtime.onMessage` listener. A type in the table is awaited and answered `{ ok: true, ...result }` (a returned object is merged, any other value counts as `{ ok: true }`) or `{ ok: false, error }`; a type outside the table returns `false` without replying. Each routes file throws a named load-order error from `install()` when the dispatcher is absent.
- **`background/settings-routes.js`** installs the counterpart at worker top level. `DSS_GET_SETTINGS` takes `{ keys: string[] }`, reads them from `chrome.storage.local`, fills gaps from `StorageManager.DEFAULTS`, routes `dsWebSearchToggle` through the shared `normalizeWebsearchToggle()`, and replies `{ ok: true, values }`. `DSS_SET_SETTINGS` takes `{ values: object }` and writes it to `chrome.storage.local`. Both reject empty or malformed payloads with `{ ok: false, error }`.
- **Change broadcast**: the same `install()` registers `chrome.storage.onChanged` and forwards watched changes to every `*://chat.deepseek.com/*` tab as `{ type: DSS_SETTINGS_CHANGED, area, changes }`, preserving the original `changes` shape. Watched = any `StorageManager.KEYS` value in the `local` area, plus the extra local key `dss-temporary-chat-enabled`, plus anything under the `dsPreset_` / `chatPresetMap_` prefixes in either area. Per-tab send failures are swallowed so one unloaded tab cannot starve the rest.
- **`content/feature-toggle.js`** is the shared consumer. `registerFeatureToggle({ ownKey, onEnable, onDisable })` records a feature, asks background for `isEnabled` plus the feature's own key, and computes effective state as "master is not `false` AND own key is not `false`" — an unset key counts as on. All registered features share **one** `chrome.runtime.onMessage` listener, attached on first registration. Callbacks fire only on an actual state transition, and a throwing callback is caught so it cannot block the other features. A failed initial read pins `masterValue` to `false`, leaving the feature dormant rather than enabling it under unknown settings. The returned `unregister()` is idempotent. Current registrants with `ownKey: null` (master-switch-only) include `content/go-top.js` and `content/quote-reply.js`.
- **`content/temporary-chat-enabled-flag.js`** uses the same pipeline directly rather than through `registerFeatureToggle`, since its flag is independent of the master switch: `initFromStorage()` fetches `dss-temporary-chat-enabled` via `DSS_GET_SETTINGS`, `write()` persists via `DSS_SET_SETTINGS` (updating the in-memory cache first, so callers read the new value before the await resolves), and `startSync()` converges on `DSS_SETTINGS_CHANGED`. Only a boolean `true` counts as enabled; truthy strings such as `'true'` are coerced to disabled.

### Editor Window Auto-Close (v4.29.0)

The standalone prompt editor opens as its own OS window, so it can end up buried behind the DeepSeek tab the user just went back to. Returning focus to `chat.deepseek.com` is treated as "done editing" and closes it.

| Message type | Payload | Effect in the service worker |
|-|-|-|
| `DSS_CLOSE_EDITOR_WINDOWS` | none | Reads both editor-window ids from `chrome.storage.session`; for each one that is present, first sends `DSS_FLUSH_EDITOR_WINDOW` and waits up to 1 s, then `chrome.windows.remove()` it and removes its key (a `duplicate` reply keeps the window and its key); replies `{ ok: true }` |
| `DSS_FLUSH_EDITOR_WINDOW` (v4.39.12) | `{ slot }` (`'global'` or `'preset'`) | Sent by the service worker before closing and by `utils/window-control.js` before navigating an editor window; the editor whose target matches `slot` saves pending edits and replies `{ status }` with `clean`, `saved`, `duplicate`, `failed` or `timeout` |

- **`utils/message-constants.js`** publishes `globalThis.DSS_EDITOR_WINDOW` with `CLOSE_MESSAGE_TYPE` (`'DSS_CLOSE_EDITOR_WINDOWS'`) and `FLUSH_MESSAGE_TYPE` (`'DSS_FLUSH_EDITOR_WINDOW'`, v4.39.12), `FLUSH_STATUS` (`clean`, `saved`, `duplicate`, `failed`, `timeout`, v4.39.12) and `STORAGE_KEYS` (`global: 'dss-editor-window-id-global'`, `preset: 'dss-editor-window-id-preset'`). It is a plain `globalThis` assignment rather than a top-level `const`, because a top-level `const` does not become a `globalThis` property. All three consumers — `content/editor-window-autoclose.js`, `background/editor-window-routes.js`, `popup/popup.editor-window.js` — read the same file, so the storage keys have one definition; each throws a named load-order error when the constants file is absent.
- **`content/editor-window-autoclose.js`** is the sender: a `focus` listener on `window` posts `{ type: CLOSE_MESSAGE_TYPE }` and swallows the rejection, since a sleeping service worker with no receiver is expected rather than exceptional. It forwards the event and nothing more — window removal and session-storage access both belong to the background layer.
- **`background/editor-window-routes.js`** owns that side. `DSSEditorWindowRoutes.install()` — called at service-worker top level so it survives worker restarts — registers one `chrome.runtime.onMessage` listener; unknown types return `false` without responding, leaving the worker's other listeners free to handle them. Each id is handled independently and in parallel, flush request first (v4.39.12): a `chrome.windows.remove()` rejection (the user already closed that window) is logged via `console.error` and the storage key is removed in a `finally` regardless, so one stale id cannot leave the other tracked window open or its key behind.
- **`utils/editor-flush-channel.js` (v4.39.12)** publishes `globalThis.DSSEditorFlushChannel`. `requestEditorFlush(slot)` is the one request side, shared by `background/editor-window-routes.js` and `utils/window-control.js`: it sends `{ type: FLUSH_MESSAGE_TYPE, slot }` and waits at most 1000 ms, returning the replied status or `undefined` for a rejection, a synchronous throw, a missing reply or a timeout. `listenForFlushRequests(slot, answerFlush)` is the editor side, called from `popup/editor/editor.js`; the editor waits at most 800 ms for its save. The service worker imports the file before `editor-window-routes.js`; `popup/popup.html` and `popup/editor/editor.html` load it after `message-constants.js`.
- **Save before close**: the editor window closes only after the save request settles. Only a `duplicate` reply (the name duplicates another group) cancels the close: the window and its session key stay and the window is not focused. A missing reply, a timeout or any other failed save still closes it. The window's own close button has no background step and relies on the fire-and-forget flush of `blur` / `visibilitychange` / `pagehide` (see [Auto-save pipeline](architecture/POPUP.md#auto-save-pipeline-editor-side) and [Flush requests](architecture/POPUP.md#flush-requests-v43912)).

### Reply Notification Message Route (Reply Notification, v4.38.0)

The background layer is the only place that calls `chrome.notifications`; the content script only sends a message. For the behavior specification see [Feature Spec §27](spec/04-features.md#27-reply-complete-notification-reply-notification--v4380).

| Message type | Payload | Effect in the service worker |
|-|-|-|
| `DSS_SHOW_NOTIFICATION` | `{ title, body }` (both strings) | Verifies `chrome.notifications` is available and that `title` / `body` are strings, then shows a basic notification with `chrome.notifications.create`; replies `{ ok: true }` on success, and on failure logs and replies `{ ok: false, error }` |

- **`utils/message-constants.js`** publishes `globalThis.DSS_SHOW_NOTIFICATION` (`'DSS_SHOW_NOTIFICATION'`) as a plain `globalThis` assignment, shared by the sender `content/reply-notification.js` and the receiver `background/notification-routes.js`; when the constants file is absent, the receiver throws a named load-order error.
- **`background/notification-routes.js`**: `DSSNotificationRoutes.install()` is called at service-worker top level so it survives worker restarts; it registers its route table through `DSSRouteDispatch`, and an unknown type returns `false` without replying, leaving it to the other listeners.
- **Optional `notifications` permission**: while it is not granted, `chrome.notifications` does not exist and the route replies `{ ok: false, error }`. Only the popup requests the permission, through `utils/notification-permission.js`; background and the content script never request it.

### Clipboard Write Message Route (Clipboard Write, v4.39.0)

The background layer is the only place that calls `chrome.offscreen`; the content script only sends a message, and the offscreen document only answers messages from background. For the behavior specification see [Feature Spec §26](spec/04-features.md#26-auto-copy-reply-and-code-blocks-auto-copy--v4370).

| Message type | Sender → receiver | Payload | Effect |
|-|-|-|-|
| `DSS_COPY_TO_CLIPBOARD` | `content/auto-copy.relay.js` → `background/clipboard-routes.js` | `{ text }` (string) | Verifies `text` is a string, queues the write in arrival order, makes sure the offscreen document exists, then sends `DSS_OFFSCREEN_WRITE_CLIPBOARD`; replies `{ ok: true }` when the offscreen document replies `{ ok: true }`, and otherwise logs and replies `{ ok: false, error }` |
| `DSS_OFFSCREEN_WRITE_CLIPBOARD` | `background/clipboard-routes.js` → `offscreen/clipboard-offscreen.js` | `{ text }` (string) | Writes the clipboard with a textarea, `select()`, and `document.execCommand('copy')` and replies `{ ok }`; replies `{ ok: false }` when `text` is not a string |

- **`utils/message-constants.js`** publishes `globalThis.DSS_COPY_TO_CLIPBOARD` and `globalThis.DSS_OFFSCREEN_WRITE_CLIPBOARD` as plain `globalThis` assignments; `content/auto-copy.relay.js` and `background/clipboard-routes.js` share the former, and both throw a named load-order error when the constants file is absent. `offscreen/clipboard-offscreen.html` loads the constants file before `offscreen/clipboard-offscreen.js`, which reads the latter from it.
- **`background/clipboard-routes.js`**: `DSSClipboardRoutes.install()` is called at service-worker top level so it survives worker restarts; it registers its route table through `DSSRouteDispatch`, and an unknown type returns `false` without replying, leaving it to the other listeners. Writes are queued in order, and a failed write does not block the next one. `utils/runtime-message-errors.js` supplies the "Receiving end does not exist" classifier for the retry.
- **Offscreen document lifecycle**: the document is tracked with a "pending creation promise plus created flag" and does not use `chrome.runtime.getContexts` or `chrome.offscreen.hasDocument` (not supported at the minimum version 111). `createDocument` creates `offscreen/clipboard-offscreen.html` with reason `CLIPBOARD`, and a report of "Only a single offscreen document" counts as the document already existing; when sending reports "Receiving end does not exist", the flag is cleared, the document is recreated, and the send is retried once.
- **Optional `clipboardWrite` and `offscreen` permissions**: while `offscreen` is not granted, `chrome.offscreen` does not exist and the route replies `{ ok: false, error }`. Only the popup requests the permissions, through `utils/clipboard-permission.js`; background and the content script never request them.

### Permission Intent Route (Permission Intent, v4.39.3)

Chrome closes the action popup when it shows an optional-permission prompt, so the popup cannot finish its own write after `chrome.permissions.request`; the popup records a pending intent first and the service worker completes it. For the behavior specification see [Feature Spec §26](spec/04-features.md#26-auto-copy-reply-and-code-blocks-auto-copy--v4370).

| Event | Listener | Effect in the service worker |
|-|-|-|
| `chrome.permissions.onAdded` | `background/permission-intent-routes.js` | Reads the pending intents with `StorageManager.getPendingPermissionIntents()`; for each one whose permissions are all held (`StorageManager.PERMISSION_INTENT_PERMISSIONS` maps the intent to a permission kind of `StorageManager.PERMISSION_KINDS`, and the lookup `StorageManager.buildHasPermissionOfKind({ clipboardPermission, notificationPermission })` maps the kind to the check: `DSSClipboardPermission.hasClipboardPermission()` for `clipboard` (`autoCopyReply`, `autoCopyCode`) and `DSSNotificationPermission.hasNotificationPermission()` for `notification` (`replyNotification`); the popup builds its lookup with the same function and reads it both in `ensurePermission()` before it requests a permission and in the open-time cleanup of refused intents; each check asks its wrapper on every call, counts only `true` as granted, and answers `false` when its wrapper is missing), saves the setting `true` through `StorageManager` and then clears the intent; an intent whose permissions are missing stays pending |

- **`background/permission-intent-routes.js`**: `DSSPermissionIntentRoutes.install()` is called at service-worker top level so it survives worker restarts; it registers one `chrome.permissions.onAdded` listener, and an error thrown while completing intents is logged as `console.error('[DSS] permission-intent-routes onAdded:', err)`. `install()` throws a named load-order error when `StorageManager.PERMISSION_INTENTS`, `StorageManager.PERMISSION_INTENT_PERMISSIONS`, `StorageManager.buildHasPermissionOfKind`, `DSSClipboardPermission`, or `DSSNotificationPermission` is absent; the service worker loads `utils/clipboard-permission.js` and `utils/notification-permission.js` through `importScripts` before this file.
- **Write order**: the setting is saved before the intent is cleared, so a failure in between keeps the intent and the next grant retries.
- **Popup side**: records the intent before the request; clears it on a refusal or failure while the popup is open and before each save of the toggle; on opening, clears intents whose permissions are still not held, skipping intents recorded since that opening. See [POPUP.md](architecture/POPUP.md).
- **Storage**: one `chrome.storage.local` key per intent (`dsPermissionIntent_<name>`); see [STORAGE.md](architecture/STORAGE.md).

### Data Flow

```mermaid
sequenceDiagram
    participant Popup as Popup UI
    participant Storage as chrome.storage local+sync
    participant Content as Content Script (chat.deepseek.com)

    Note over Popup,Content: Initial Load & Conflict Detection
    Popup->>Storage: StorageManager.initialize()
    Storage-->>Popup: Check syncInitialized / syncConflictPending
    Popup->>Storage: Compare promptPresets (local vs sync)
    Storage-->>Popup: If mismatch → syncConflictPending=true
    Popup->>Popup: Show "Cloud Sync Conflict" Modal
    Popup->>Storage: resolveSyncConflict() → mergePresets()
    Storage-->>Popup: Write merged result (chat-map keys skipped, written only by the service worker), clear conflict flag

    Note over Popup,Content: Normal Flow — Prompt Operations
    Popup->>Popup: Modal.prompt/confirm for prompt CRUD
    Popup->>Storage: Save promptPresets / activePresetId
    Popup->>Content: sendActivePresetToActiveTab ACTIVE_PRESET_CHANGED (active chat.deepseek.com tab of the current window only)
    Content->>Content: updatePromptPrefixFromBinding()
    Storage-->>Content: onChanged (PROMPT_PRESETS / CHAT_PRESET_MAP)

    Note over Content: Overlay In-Page Prompt Group Switching
    Content->>Content: PresetOverlay.onSelectChange(newId)
    Content->>Storage: saveActivePresetId / bindChatToPreset (via the service worker single writer)
    Storage-->>Popup: (read on next open)
    Storage-->>Content: onChanged (ACTIVE_PRESET_ID / PRESET_INDEX)
    Content->>Content: PresetOverlay.render() / updateActiveId()

    Note over Popup,Content: Normal Flow — UI Adjustments
    Popup->>Storage: Save dsSidebarAutoHide / dsChatWidth / dsInputWidth / dsHideThinking / dsAutoExpandMessages / dsPreventAutoScroll
    Storage-->>Content: onChanged
    Content->>Content: SidebarAutoHide / ChatWidth / InputWidth / HideThinking / AutoExpandMessages / PreventAutoScroll enable/disable in real time

    Note over Popup,Content: Normal Flow — Markdown Export
    Popup->>Content: sendMessage EXPORT_MARKDOWN
    Content->>Content: Scroll to top → step-by-step scroll-and-harvest (each step adjudicated by HarvestPolicy to continue or stop)
    Content->>Content: Generate Markdown → trigger download (incomplete exports include reason footer + warning toast)

    Note over Popup,Content: Backup & Restore
    Popup->>Storage: getSettings() → serialize JSON → download
    Popup->>Popup: Read JSON file → parse
    Popup->>Storage: restoreSettings() → mergePresets() + overwrite UI settings
    Storage-->>Content: onChanged fires
```

## Module Reference Index

| Module | Coverage | Detailed Architecture Document |
|-|-|-|
| **Storage & State Management** | Storage schema, dual-storage, ChatPresetMap chunking, concurrency control, sync conflict | [→ architecture/STORAGE.md](architecture/STORAGE.md) |
| **Content Script Modules** | Sidebar auto-hide, chat/input width, SPA navigation, GoToTop, mobile sidebar swipe, quote reply, hide thinking, censor restore, etc. | [→ architecture/CONTENT_SCRIPTS.md](architecture/CONTENT_SCRIPTS.md) |
| **Popup & Editor** | Popup UI, custom dropdown component, modal system, standalone editor window | [→ architecture/POPUP.md](architecture/POPUP.md) |
| **Export Architecture** | Markdown export strategy, JSON backup & restore, harvest module | [→ architecture/EXPORT.md](architecture/EXPORT.md) |

## Related Documents

- Feature Specification: [SPEC.md](SPEC.md)
- Changelog: [CHANGELOG.md](CHANGELOG.md)
