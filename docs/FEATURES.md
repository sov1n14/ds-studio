# DS studio Feature Guide

## Table of Contents

- [Managing Prompt Groups](#managing-prompt-groups)
- [Global Prompt](#global-prompt)
- [Using Prompt Injection](#using-prompt-injection)
- [Conversation-Bound Prompt Groups](#conversation-bound-prompt-groups)
- [In-Page Quick Switch Overlay](#in-page-quick-switch-overlay)
- [Temporary Conversation](#temporary-conversation)
- [UI Adjustment Features](#ui-adjustment-features)
- [Back to Top Button](#back-to-top-button)
- [Mobile Sidebar Swipe Gesture](#mobile-sidebar-swipe-gesture)
- [Auto Retry and Auto Continue](#auto-retry-and-auto-continue)
- [Auto Open Sidebar](#auto-open-sidebar)
- [Auto Copy Reply and Code Blocks](#auto-copy-reply-and-code-blocks)
- [Reply-Complete Notification](#reply-complete-notification)
- [Exporting Conversations](#exporting-conversations)
- [Quote Reply](#quote-reply)
- [Edit Message Cleanup](#edit-message-cleanup)
- [System Time Injection](#system-time-injection)
- [Restoring Censored Replies](#restoring-censored-replies)
- [Backup and Restore Settings](#backup-and-restore-settings)
- [Language Switcher](#language-switcher)
- [Cloud Sync Conflict Handling](#cloud-sync-conflict-handling)
- [Master Switch Linkage](#master-switch-linkage)
- [Legacy Data Migration](#legacy-data-migration)

---

## Managing Prompt Groups

Prompt Groups are the core feature of DS studio, allowing you to create multiple sets of prompts for different scenarios (code review, translation, writing, etc.) and switch between them quickly.

1. Click the extension icon in the top-right corner of your browser to open the popup menu.
2. In the **Prompt Group** dropdown, select the prompt group you want to use, or keep the blank option to use no prompt group.
3. The dropdown supports:
   - **Search Filtering**: Type keywords to filter prompt group names in real time.
   - **Drag-to-Reorder**: Drag the handle on the left side of a prompt group to adjust its order.
4. Action buttons to the right of the dropdown:
   - **+**: Add a new prompt group (a naming dialog appears; name is required).
   - **Pencil**: Edit the currently selected prompt group's content; disabled when no prompt group is selected.
   - When hovering over a prompt group, a **pin** (set as default) and a **✕** (delete, with confirmation, tooltip "Delete Prompt") button appear.
5. **Setting a default prompt group (pin, v4.18.0)**: Click a group's pin to make it the default. The pin lights up and stays visible without hovering. From then on, every **new conversation** (a new tab, or the new-chat button) opens with that group preselected.
   - New conversations only. Switching to a conversation that already exists (its chat id is in the URL) never changes its prompt group — whether it had one bound before or never had one.
   - Only one default at a time. Clicking another group's pin moves the default there; clicking the lit pin again removes the default, and new conversations go back to preselecting nothing.
   - Deleting the group that is currently the default also clears the default.
   - The default travels with the **Export Settings** backup file and is restored on import.
6. Click the pencil button to edit prompt content and name in a dedicated 1280×720 editor window, providing ample editing space with auto-save. The name input in the window header is auto-focused with its text left unselected (v4.18.2) — the caret sits at the end of the existing name, so typing appends instead of replacing it; repeatedly clicking the pencil button focuses the existing editor window, and switches it to the requested prompt group when that differs from the one shown. Press `Esc` to close the editor window: the editor saves unsaved content first and closes afterwards (a name that duplicates another group keeps the window open and shows the duplicate-name error; a save still unfinished after 1.5 s lets the window close anyway; `Esc` pressed while an input method is composing text only cancels the composition). Switching back to the DeepSeek tab also closes any open editor window automatically (v4.29.0), so editor windows never pile up in the background — `Esc` and the window's close button still work as before. Since v4.39.12 the switch back to the DeepSeek tab and the switch to another prompt group by the pencil button also save unsaved content first, waiting up to 1 s; a name that duplicates another group keeps the window open (behind the DeepSeek page, not raised) with the error shown. The close button flushes unsaved content on a best-effort basis, so text typed just before it may be lost.
7. The system allows deleting all custom prompt groups: the dropdown always retains a blank option as the default, and hovering over it reveals a **✕** (delete all prompt groups, with confirmation) button that clears every custom prompt group at once.

## Global Prompt

The Global Prompt is a piece of text that is automatically appended to every conversation, operating independently from per-conversation prompt groups.

- **How to Set**: In the popup menu's **Global Prompt** section, click the pencil button to open the dedicated editor window.
- **Per-Prompt-Group Toggle (v4.20.0)**: The switch on the right side of the card controls whether the global prompt is injected, and **each prompt group remembers its own switch state**. With prompt group A on and prompt group B off, messages sent under A carry the global prompt while messages under B do not. Switching prompt groups updates the switch to reflect that group's own setting. This setting syncs across devices along with the prompt group.
- **The Content Is Still Shared**: Only the toggle is per-group — the global prompt **content** remains a single shared string used by every prompt group.
- **When No Prompt Group Is Selected**: With the blank option selected, or in an unbound conversation, the device-level toggle state is used instead.
- **Existing Prompt Groups**: Prompt groups created before the upgrade are treated as enabled, matching the pre-upgrade behavior.
- **Priority**: The master switch (top-right) has the highest priority — when the master switch is off, no injection occurs regardless of the global switch state.
- **Live Update**: A Global Prompt edit made on this device takes effect immediately on already-open DeepSeek pages, without a reload. A change that arrives from another device through cloud sync does not update open pages live; it applies after the page reloads.

## Using Prompt Injection

1. Go to `chat.deepseek.com`, type your message normally, and send it.
2. The extension automatically prepends the currently selected prompt (and the global prompt, if enabled) to your message in the background.
3. You can switch prompt groups via the dropdown at any time without refreshing the page.
4. Different conversations can be independently bound to different prompt groups — the system automatically restores the prompt group you last set for a conversation based on its UUID.
5. Different browser tabs operate independently — each tab remembers its currently selected prompt group.
6. When you send the first message in a new conversation, the system automatically binds the currently selected prompt group to the newly generated conversation UUID.

### Using No Prompt Group

Select the blank option in the dropdown. The pencil button for editing the prompt group will be disabled, and the system will not inject any prompt group content.
If you have set a Global Prompt with its toggle enabled, that content will still be injected — with no prompt group selected, the toggle falls back to the device-level state.

## Conversation-Bound Prompt Groups

Each conversation can be independently bound to a different prompt group:

- When switching conversations, the dropdown automatically switches to the bound prompt group.
- After sending the first message in a new conversation, the system automatically binds the currently selected prompt group to the new conversation UUID.
- Different browser tabs are independent: each tab can set a different prompt group without affecting others.

## In-Page Quick Switch Overlay

A prompt group dropdown is displayed directly in the center of the title bar at the top of the DeepSeek conversation page, allowing quick switching without opening the popup menu:

- **Bidirectional Sync**: Changes made in either the overlay or the popup menu are immediately reflected in the other.
- **Group Order**: The overlay lists prompt groups in the same order as the popup menu; a drag reorder in the popup updates the overlay live, without a page reload.
- On mobile (< 768px), uses gap-mode positioning between buttons.
- Built-in auto-stabilization: continuously adjusts position on page load until the layout is fully settled, ensuring it does not get stuck at an incorrect early measurement after a refresh.

## Temporary Conversation

On the `chat.deepseek.com` homepage, a "toggle + Temporary Conversation" control appears 38px below the floating button bar (the div four levels above the main input, `FLOATING_BUTTON_BAR_SELECTOR`) (toggle on the left, label on the right):

- **Purpose**: When turned on, any **new conversation created from the homepage** is marked as temporary. When you leave that temporary conversation, the extension automatically calls the DeepSeek deletion API to remove it — ideal for one-off questions you do not want to keep.
- **Only newly created conversations are deleted**: A conversation is marked temporary only when it was created in the current page load and its first message was sent while the toggle was on. **Existing conversations opened from the history list are never marked and never deleted** — even with the toggle on, even if you send a message right after opening one, entering and leaving a history conversation does not delete it.
- **Started while the toggle is off**: A conversation whose first message was sent while the toggle was off is never marked, even if you turn the toggle on later in the same conversation.
- **Turned on after the page loaded**: Turning the toggle on in an already-open DeepSeek tab behaves the same as having it on at page load: after you open a new temporary conversation, closing the tab or navigating the page away deletes it.
- **Default off**: The toggle defaults to off. When off, no new conversations are marked.
- **Already-marked conversations after turning off**: If you created temporary conversations while the toggle was on and then turn it off, those conversations are still deleted when you leave them (the mark belongs to the conversation itself). Turning off the toggle only stops **future** new conversations from being marked.
- **Toggle exists only on the homepage**: When you leave the homepage (the URL is anything other than `chat.deepseek.com/`), the toggle is automatically removed from the page; returning to the homepage re-displays it. Removing the toggle does not change its on/off state.
- **State persistence**: The toggle state and the tracked conversation are stored in different scopes.
  - The **toggle state** is stored in `chrome.storage.local` (key `dss-temporary-chat-enabled`), so it **persists across tabs and browser restarts**: if you left it on last time, it is still on the next time you open the browser and visit DeepSeek. Multiple tabs open at the same time also sync to the same state in real time.
  - The **currently tracked temporary conversation** is stored in the tab's `sessionStorage` (key `dss-temporary-chat-uuid`), valid only for that tab's session (including in-page navigation and page refresh); it is lost when the tab is closed.
- **Scenarios that trigger deletion** (only for already-marked temporary conversations):
  - Navigating to another conversation, returning to the homepage, back/forward navigation, or any other navigation away from the temporary conversation.
  - Typing a different URL in the address bar, clicking an external link, closing the tab, or closing the browser.
  - These full-page departures do not delete at once (v4.39.21): the page cannot tell closing the tab from a reload with the browser toolbar button, so it only notifies the background service worker. The service worker waits 10 seconds and deletes the conversation only when no reloaded page claims it and no DeepSeek tab still shows it.
- **Scenarios that do NOT trigger deletion**:
  - Page refresh (F5, the refresh button, Ctrl+R / Cmd+R).
  - Switching to another browser tab (the conversation stays open in its own tab).
  - After the extension is updated or reloaded, clicking the "Refresh" button on the on-page "DS Studio has been updated" toast to reload the page (v4.34.2). Closing the tab after the reload does not hand the conversation to the background; the conversation is deleted later, when the pending-delete retry runs after its lease expires, not about 10 seconds after the close.
  - Navigating to the current URL (typing the current URL in the address bar and pressing Enter, which is equivalent to re-entering the page).
  - Entering or leaving a non-temporary history conversation.
- **Relation to the master switch**: The homepage toggle row follows the master switch; it is removed when the master switch is off and re-injected when it turns on. The toggle's enabled value and the leave-then-delete logic are not controlled by the master switch and keep their last value while the master switch is off.

### Cross-Device Protection (v4.31.1)

When a temporary conversation is being used in a tab, the extension automatically maintains a lease for that conversation, preventing remediation mechanisms on other devices from deleting it while it is still in use:

- **Heartbeat renewal**: An immediate heartbeat is sent when tracking begins, followed by automatic renewals every 1 minute. The heartbeat is sent from the content script to the background service worker, which updates the lease timestamp for that conversation in the pending-delete queue.
- **Lease TTL**: Any device's remediation deletion process checks whether the lease has expired before processing a pending-delete item, and the expiry threshold depends on the owner device. The device that created the pending-delete item applies 10 minutes: deletion is performed only when the lease has gone unrenewed for more than 10 minutes. The 10 minutes are set generously to absorb `chrome.storage.sync` propagation delay, background tab timer throttling, and cross-device clock skew.
- **Owner device rule (v4.34.2)**: Each device generates a random device ID the first time it registers a pending-delete item, stores it only in its own `chrome.storage.local` (never synced), and writes it to the item's `ownerDeviceId`. Other devices (and items with no recorded owner) delete the conversation only after the lease is explicitly released or has gone unrenewed for more than 24 hours. Reason: a device left idle elsewhere (for example an office computer on the same account) cannot know whether you still have the conversation open on this device, and must not delete it while you are using it.
- **Tab unfreeze catch-up**: When the tab transitions from background to foreground (`visibilitychange`, `pageshow`), an immediate heartbeat is sent to prevent the lease from expiring due to browser timer throttling.
- **Natural stop**: When the tab is closed, crashes, or is forcefully terminated, the heartbeat stops naturally and the lease expires on its own.
- **Tab guard**: During a remediation scan, if a local tab is still showing the conversation, the scan keeps the conversation and renews its lease regardless of lease expiry.
- **Restored tab hand-off (v4.33.2)**: When a tab restored by Chrome's "continue where you left off" navigates away from a tracked temporary conversation and no auth token was captured in this page session, the extension hands the deletion to the background service worker, which completes it within the next retry cycle.

### Privacy Guarantee

The Temporary Conversation feature automatically calls the deletion API to remove the conversation from the DeepSeek server after you leave it. The following scenarios describe the effective scope of this guarantee:

- **Guaranteed deletion scenarios**:
  - Normal in-page (SPA) navigation away to another page or conversation.
  - Closing the browser tab or window while the browser stays open: the conversation is deleted about 10 seconds after the tab closes.
- **Delayed deletion (on next browser launch) scenarios**:
  - Closing the entire browser within 10 seconds of closing the tab: the 10-second wait ends with the background service worker, and the next browser launch deletes the conversation.
  - Computer is forcefully shut down (holding the power button, power outage).
  - Browser crashes or is forcefully terminated by the operating system.

This extension is a browser extension only and has no system-level control outside the browser. If you require the highest level of privacy assurance, close the tab, wait 10 seconds, then close the browser normally before shutting down your computer.

### Known Limitations

| Scenario | Behavior |
|-|-|
| Forced shutdown (power button, power outage) | Conversation persists until the browser is next opened, at which point remediation deletion occurs |
| Browser crash / forcefully terminated by OS | Same as above |
| Entire browser closed within 10 seconds of closing the tab | The 10-second wait is lost with the service worker; the conversation persists until the browser is next opened, at which point remediation deletion occurs |
| Long idle without opening the browser | Conversation persists until the browser is opened |
| Auth token expires before remediation deletion | Remediation fails; conversation persists permanently |
| Remediation device has never logged into the same DeepSeek account | That device cannot remediate; must wait for a device with a valid token to start up |
| Chrome sync is off, or the device is not signed into the same Chrome account | Cross-device remediation does not occur; each device can only remediate conversations it marked itself |
| The same conversation is in use on another device under the same DeepSeek account | The heartbeat renewal mechanism maintains the lease; other devices do not delete while the lease is active (10-minute TTL) |
| Pending-delete item reaches the retry limit | The item is removed from the queue; the conversation persists permanently with no further notification |
| Browsing in incognito mode or a non-syncing profile | `chrome.storage.sync` may be unavailable or behave differently; cross-device remediation may fail |
| Rapid tracking/un-tracking of temporary conversations in a short period | May theoretically hit the `chrome.storage.sync` write-rate limit; a theoretical boundary scenario |

## UI Adjustment Features

The following settings are in the popup menu's **UI Adjustments** card; **Prevent Auto-Scroll** and **Web Search** are in the **Features** card and are listed here for reference:

| Feature | Description |
|-|-|
| **Auto-hide Sidebar** | Automatically collapses the sidebar to 60px width when the mouse leaves it, and expands on mouse hover, saving screen space |
| **Collapse Thinking Process** | Automatically collapses DeepSeek's thinking blocks (reasoning process) when they appear; manually expanded blocks are unaffected; collapsing does not affect exported content (see "Include Thinking Process in Export"). Located in the **UI Adjustments** card |
| **Auto Expand Messages** | Automatically clicks collapsed expand buttons so all messages are shown expanded by default. When disabled, all expanded messages on screen are collapsed back. Located in the **UI Adjustments** card, off by default |
| **Prevent Auto-Scroll** | Suppresses the page's downward auto-scroll at all times, instead of only during back-to-top and Markdown export. **Trade-off**: the view stays put instead of following a streaming AI reply downward, so you scroll yourself; native wheel/trackpad scrolling is unaffected, and pressing the page's own scroll-to-bottom button still scrolls to the bottom. Located in the **Features** card, off by default |
| **Web Search** | Sets the starting state of the page's smart-search toggle: `On` starts it at `aria-pressed="true"`, `Off` starts it at `"false"`. Applied exactly once per activation event — entering the page, changing this setting in the popup, or turning the master switch back on. After each application the extension releases control, so your own manual toggling sticks until the next activation event. Clicks only on state mismatch, so it never toggles the state away. Controlled by the master switch, located in the **Features** card |
| **Conversation Area Width** | After enabling the toggle, use the slider to adjust the conversation message display width (30%–100% viewport width) |
| **Input Box Width** | After enabling the toggle, use the slider to independently adjust the input box display width (30%–100% viewport width); the input box width is automatically constrained by the conversation area width and will not exceed it |

UI adjustment features are controlled by the master switch (top-right) — when the master switch is off, these adjustments are disabled.

## Back to Top Button

The **Back to Top** button is fully automatic and requires no configuration:

- **Appearance**: Visually identical to DeepSeek's native **Back to Bottom** button (circular, same color and border), with the arrow pointing upward.
- **Trigger**: When you scroll down past the first message, or at least one screen away from the top, the button appears above the native button in the bottom-right corner. It also appears after you jump to the bottom of a very long conversation.
- **Usage**: Click the button to automatically scroll to the top of the conversation; keyboard (Enter or Space) also works.
- **Stop Mechanism**: The button remains clickable during scrolling — clicking it again stops scrolling at the current position (without restarting). Clicking DeepSeek's native **Back to Bottom** button while a scroll started from this button is running also stops it, and the conversation stays at the bottom. Stopping this way produces no console error. The scroll to the top that Markdown export performs is not stopped by that click.
- **Auto-Hide**: When you are already at the top of the conversation, the button automatically hides and does not take up screen space.
- **No Configuration Needed**: This feature is automatically enabled/disabled with the extension's master switch.
- **Export Integration**: Automatically integrated into the Markdown export flow to ensure full conversation capture.

## Mobile Sidebar Swipe Gesture

This feature only works on mobile devices and requires no configuration:

- **Trigger Method**: Swipe horizontally with your finger within the central 80% area of the DeepSeek conversation page (excluding 10% margins on each side) to open or close the sidebar. Right-swipe (left→right) opens the sidebar; left-swipe (right→left) closes it. A left swipe does nothing while the sidebar is closed.
- **Accidental Trigger Prevention**: The system automatically detects swipe direction and distance — only a clear horizontal swipe (≥ 50px, predominantly horizontal, < 500ms) triggers the action; vertical scrolling or brief touches do not activate it.
- **Compatibility**: The trigger area deliberately avoids the screen edges to prevent conflicts with Chrome Android's system back gesture.
- **No Configuration Needed**: This feature is automatically enabled/disabled with the extension's master switch and has no independent toggle.

## Auto Retry and Auto Continue

The popup menu's **Features** card provides two independent toggles, both off by default:

| Toggle | Storage key | Description |
|-|-|-|
| **Auto retry** | `isAutoRetryEnabled` | When a DeepSeek response fails (e.g. "The server is busy. Please try again later.") and a retry button appears, the extension clicks it for you |
| **Auto continue generating** | `isAutoContinueEnabled` | When a DeepSeek reply stops and a **Continue** button appears, the extension clicks it for you |

- **Round Cadence**: While at least one toggle is on, the extension works in rounds — each round waits a random delay between 0 and 3 seconds in 0.1-second steps, then clicks each enabled button that is currently on the page once, and then schedules the next round with a fresh random delay.
- **Click Count**: Unlimited. As long as a button remains on screen, every round clicks it again until it disappears.
- **Button Location**: Buttons are located by CSS selectors only, never by button text, so the interface language does not matter. The retry button uses the semantic classes `.ds-button--warning.ds-button--circle.ds-button--xs`; the continue button uses `._8e85838 > .ds-button[role="button"]` with `._6eef0b0` as a fallback.
- **Master Switch Linkage**: Both toggles are controlled by the master switch. When the master switch is off, or both toggles are off, the round timer is stopped entirely and consumes no resources.
- **Sync and Backup**: Like the other feature toggles, both states sync to the cloud, are included in backup and restore, and reflect changes from other devices or tabs live while the popup is open.

## Auto Open Sidebar

The **Auto open sidebar** toggle in the popup menu's **UI Adjustments** card (storage key `isAutoOpenSidebarEnabled`, off by default) keeps DeepSeek's sidebar open:

- **How It Works**: While the toggle is on, every time the sidebar collapses, the extension immediately clicks the "open sidebar" button on the collapsed rail once.
- **Stays Open**: Every collapse is clicked, including after you collapse the sidebar manually, so enabling this feature effectively keeps the sidebar expanded; turn the toggle off first when you want the sidebar collapsed.
- **Button Location**: The button is located by CSS selector only, never by button text, so the interface language does not matter; each collapse is clicked only once, never repeatedly.
- **Narrow Window Guard**: When the window is too narrow, DeepSeek collapses the sidebar again right after it opens; if the sidebar collapses again within 1.5 seconds of a click with no window resize in between, the extension stops clicking until you next resize the window.
- **No Click in the Hamburger Layout**: When the window is narrow enough for DeepSeek to show the hamburger menu button in the header (about 768px and below), DeepSeek closes the sidebar again by itself about 0.5–1.2 seconds after it opens, so the extension does not click the open button while the hamburger menu button is visible, and the sidebar never pops open as a drawer on its own; once the window widens and the hamburger menu button hides, clicking resumes as usual.
- **Master Switch Linkage**: Controlled by the master switch; when the master switch is off, the toggle is disabled and no automatic click happens.
- **Sync and Backup**: Like the other feature toggles, the state syncs to the cloud, is included in backup and restore, and reflects changes from other devices or tabs live while the popup is open.

## Auto Copy Reply and Code Blocks

Two checkboxes in the popup menu's **Features** card (both off by default) press DeepSeek's own copy buttons automatically when a reply finishes:

| Toggle | Storage Key | What Is Copied |
|-|-|-|
| **Auto copy reply content** | `isAutoCopyReplyEnabled` | The first button of the reply message's toolbar (copies the whole reply) |
| **Auto copy code block content** | `isAutoCopyCodeEnabled` | The copy button of every code block in that reply, pressed one by one in order of appearance; blocks restored by the extension are skipped |

- **When It Triggers**: When a reply finishes and its message toolbar appears inside an already-shown message; code blocks are copied only when the reply finishes, never while it is streaming.
- **Both On**: Each code block is copied first, in order, and the full reply is copied last, so the clipboard ends up holding the full reply that you paste; both toggles stay on.
- **Never Copied**: Messages already on the page at load, old messages scrolled back into view, and stopped or aborted replies (the "Continue generating" button is present).
- **Fallback Write While Unfocused** (v4.39.0): The browser rejects the site's clipboard write while the DeepSeek tab is not focused (the console shows `NotAllowedError: Document is not focused`). When a reply finishes while the tab is in the background or the window is unfocused, the extension writes the same text to the clipboard itself after the site's write is rejected; while the tab is focused the site writes it, nothing is written twice, and your own clicks on a copy button are unaffected.
- **Optional Permissions** (v4.39.0): The fallback write needs the optional permissions `clipboardWrite` and `offscreen`, which are not requested at install. The first time you check either auto copy checkbox, the browser asks for both together and closes the popup while it asks. After you allow, the setting turns on by itself and the checkbox shows as checked when you reopen the popup; refusing leaves it unchecked. On a browser with no window to show the prompt, such as Kiwi Browser on Android, the checkbox stays checked without a prompt (see [Feature Spec §26](spec/04-features.md#26-auto-copy-reply-and-code-blocks-auto-copy--v4370)). Unchecking only stops auto copy and does not remove the granted permissions. On a device without the permissions, nothing is written while unfocused, and copying while the tab is focused works as before. Chrome shows the "Modify data you copy and paste" prompt when `clipboardWrite` is requested.
- **Privacy**: The copied text stays on your device and is never sent to any server; the extension only writes to the clipboard and never reads it. For the behavior specification see [Feature Spec §26](spec/04-features.md#26-auto-copy-reply-and-code-blocks-auto-copy--v4370).
- **Button Location**: Buttons are located by CSS selectors and structure only, never by button text, so the interface language does not matter.
- **Master Switch Linkage**: Both toggles are controlled by the master switch; when the master switch is off, they are disabled and nothing is copied.
- **Sync and Backup**: Like the other feature toggles, the states sync to the cloud, are included in backup and restore, and reflect changes from other devices or tabs live while the popup is open.

## Reply-Complete Notification

The on/off radio **Reply-complete notification** in the popup menu's **Features** card (storage key `isReplyNotificationEnabled`, off by default) shows a browser notification when a DeepSeek reply finishes while the tab is not in the foreground, so you do not have to keep checking back while you wait in another tab or window:

- **When It Triggers**: At the moment a new reply finishes (its message toolbar appears inside an already-shown message), the DeepSeek tab is hidden or its window has no focus; nothing is shown while the tab is in the foreground. Each finished reply notifies once.
- **Never Notified**: Messages already on the page at load, old messages scrolled back into view, and stopped or aborted replies (the "Continue generating" button is present).
- **Notification Content**: The title and body follow the interface language; in English they read "DeepSeek reply complete" and "The reply has finished generating". The text is generated locally, contains no conversation content, and is not sent to any server.
- **Notification Permission**: The notification permission is optional and is not requested at install. The first time you switch the toggle to "On", the browser asks whether to allow notifications and closes the popup while it asks. After you allow, the setting turns on by itself and shows as "On" when you reopen the popup; a refusal leaves it "Off". On a browser with no window to show the prompt, such as Kiwi Browser on Android, the toggle stays "On" without a prompt (see [Feature Spec §26](spec/04-features.md#26-auto-copy-reply-and-code-blocks-auto-copy--v4370)). Switching back to "Off" only stops notifications and does not remove the granted permission.
- **Master Switch Linkage**: This toggle is controlled by the master switch; when the master switch is off, it is disabled and nothing is shown.
- **Local Only**: The state lives only on the current device, is not synced to the cloud, is not included in backup and restore, and is not overwritten by cloud conflict resolution; while the popup is open it still reflects changes from other local tabs live. For the behavior specification see [Feature Spec §27](spec/04-features.md#27-reply-complete-notification-reply-notification--v4380).

## Exporting Conversations

You can export the conversation history from the current DeepSeek chat room as a Markdown (`.md`) file.

1. On the `chat.deepseek.com` page, click the extension icon.
2. Press the **Export current page conversation as Markdown** button.
3. The system automatically scrolls to the top of the conversation, then progressively captures the full conversation content from top to bottom (including messages not yet visible on screen in long conversations). The current progress and the number of messages captured so far are displayed on screen.
4. During capture, you can still type and send messages normally. However, do not manually scroll the conversation history, as this may interrupt the capture.
5. The progress toast carries a **Cancel** button, so you can stop a capture at any time (v4.19.0). Cancelling still exports whatever was collected — the work is not thrown away. The button switches to "Cancelling..." once clicked; the actual stop happens at the next capture step boundary.
6. Once capture is complete, the system automatically downloads the `.md` file and restores your original scroll position.
7. **A long conversation will not interrupt the export** (v4.19.0). As long as new messages keep being captured, the run is never cut short no matter how long it takes. The run stops only after 20 continuous seconds with no progress at all.
8. If the capture is interrupted — by a stall, by manual scrolling, or because you cancelled it — the system still exports the content collected so far, and:
   - appends a warning at the end of the file naming the **actual** cause and the number of messages captured;
   - shows a prominent warning toast on the page (v4.19.0). Earlier versions left only a single warning line at the end of the file, which in practice was invisible — in one reported case it landed on line 12209 of a 12209-line file, and the export looked like it had completed normally.

### Export Options

The following export behaviors can be controlled in the popup menu:

| Option | Description |
|-|-|
| **Include Thinking Process in Export** | Choose whether to include the AI's thinking process in the exported Markdown; it is exported whether or not the on-screen thinking blocks are collapsed |
| **Include Reference Links in Export** | Choose whether to include search reference links (e.g., `[link-1]`) in the exported Markdown |

## Quote Reply

After selecting text within the chat message list (user messages or AI replies), a **Quote Reply** floating button appears at the top of the page:

- **Trigger Scope**: Activates when the selection is non-empty and both of its ends lie within the chat message list; this includes text in the user's own messages as well as AI replies.
- **Injection Format**: Clicking the button appends the selected content to the input box as a Markdown blockquote (`> content`).
- **Multi-Line Support**: When multiple lines are selected, each line is prefixed with `> `.
- **Auto-Dismiss**: Automatically hides when the selection is cleared, when clicking outside the button area, or when the button scrolls out of the viewport.

## Edit Message Cleanup

When you click DeepSeek's edit message button (v3.2.1), the extension automatically cleans up wrapper tags in the edit box that were injected by prompt injection, so you see only your original input text:

- **Trigger**: Clicking the edit button, an icon button in a user message's toolbar (`EDIT_MESSAGE_BUTTON_SELECTOR`); the extension detects the click via event delegation and waits for DeepSeek to asynchronously render the edit textarea.
- **Cleanup Content**: If the textarea content matches the `<user-input>...</user-input>` wrapper format, the wrapper is stripped, keeping only the original input. Outer `<system-reminder>` and other injected content is also removed.
- **Height Adjustment**: After the edit box appears, the container's max-height restriction is automatically removed, and the max-height of related elements is dynamically calculated based on the viewport height, ensuring the edit area has sufficient visible space. The edit box is automatically scrolled into view.
- **Fully Automatic**: This feature is active as soon as the extension is injected; it has no independent toggle and is not gated by the master switch.

## System Time Injection

When enabled, the current system time and local timezone offset are automatically prepended to each sent message.

- **Format**: `Current Time: yyyy/mm/dd hh:mm:ss (UTC±hh:mm)`
- **Example**: `Current Time: 2026/06/14 20:19:32 (UTC+08:00)`
- **Duplicate Prevention**: If the text input area already starts with a `Current Time:` line, that line and the blank or whitespace-only lines after it are removed, and one fresh timestamp line is prepended, so the sent message carries a single time line. A `Current Time:` line elsewhere in the text is kept as user text. A text input that holds only a timestamp line is not sent and stays in the box; when an attachment or image is attached, the old line is replaced by a fresh one and the message is sent.
- **Settings Location**: First item in the **Features** card of the popup menu.
- **Master Switch Awareness**: This toggle is disabled when the master switch is turned off.

## Restoring Censored Replies

When DeepSeek replaces the original model reply with messages like "I'm sorry, I cannot answer this question" (content moderation), the extension automatically restores the original reply from the stream data:

- **Operation**: Fully automatic, no configuration required.
- **Display**: Restored replies are marked with a **⚠ Content Restored** badge. Links in restored replies open only when they point to an `http`, `https` or `mailto` address or a relative address; any other link shows as plain text.
- **Code Blocks**: Restored code blocks carry a title bar like DeepSeek's own: the language on the left, and **复制**/**下载** (Copy/Download, following the DeepSeek interface language) on the right. After a copy, the icon turns into a check mark for about 1 second. Download saves the code as `deepseek_<language>_<date>_<6 hex digits>.<extension>`, leaving out the `<language>_` part when the block has no language and the `_<6 hex digits>` part when it cannot be computed. On narrow widths the button text hides and only the icons stay. Auto-copy skips restored code blocks.
- **Thinking Process**: If the original reply contains a thinking process, it is reconstructed as a collapsible thinking block with the thinking time displayed.
- **Cross-Refresh Persistence**: Restored records are automatically saved locally (up to 200 entries). After refreshing the page or returning to the conversation later, censored messages will still be automatically restored.
- **Backup Management**: In the popup menu's **Backup & Restore** section, you can export/import restoration record backups or clear all restored records after a confirmation dialog.

## Backup and Restore Settings

In the popup menu's **Backup & Restore** section:

| Feature | Description |
|-|-|
| **Backup Settings (Export JSON)** | Download a JSON file containing all prompt groups and settings |
| **Restore Settings (Import JSON)** | Select a JSON backup file. UI settings are overwritten; prompt groups are merged by ID, keeping the newer version for the same ID; conversation bindings (chatPresetMap) are also merged |
| **Export Restore Records** | Independently backup the restoration records of censored replies |
| **Import Restore Records** | Independently restore restoration records of censored replies; a file that is not a valid record object or holds more than 200 records is rejected with an error dialog and changes nothing |
| **Clear All Restored Records** | Delete all restoration records of censored replies after you confirm in a dialog; the action cannot be undone |

## Language Switcher

The popup offers two interface languages: English and Traditional Chinese (繁體中文).

- **Operation**: In the popup's **Export** card, click the globe button and pick a language in the panel.
- **Popup**: The popup reloads after you pick, so every label appears in the new language.
- **DeepSeek pages**: Open DeepSeek tabs relabel the extension's in-page text live, with no page refresh.
- **Default**: Traditional Chinese applies until you pick a language.
- **Storage**: The choice is saved to cloud sync storage; see [Storage Structure](spec/05-data-storage.md#storage-structure).

## Cloud Sync Conflict Handling

All setting changes (switching prompt groups, editing content, toggling switches, UI adjustments) are instantly saved to both local browser storage and the cloud sync space (`chrome.storage.sync`).

The conflict dialog covers the first sync of a device: when this device first syncs (or syncs after an upgrade) and this device and the cloud hold different content for the same prompt group with the same `updatedAt` timestamp, the dialog appears; any other difference at that point merges automatically without a dialog, as [Specification §14](spec/05-data-storage.md#14-cloud-sync-and-conflict-handling) describes. After the first sync, edits from several devices follow the regular sync rule: each prompt group keeps the copy with the newer `updatedAt` timestamp, with no dialog; see [Specification §14](spec/05-data-storage.md#14-cloud-sync-and-conflict-handling).

1. The next time you open the popup menu after a detected conflict, a **Cloud Sync Conflict** dialog will appear.
2. Click **Merge Sync**, and the system will merge prompt groups from both sides by ID, retaining the latest modification (based on the `updatedAt` timestamp). When the cloud cannot be read, a sync-failed message appears, nothing changes, and the dialog returns the next time you open the popup.
3. Interface settings are overwritten by the cloud version (except device-local toggles like `isEnabled`, the legacy device-level `globalPromptEnabled` fallback, and `isReplyNotificationEnabled`, which are excluded from sync conflict resolution). Each prompt group's own `globalPromptEnabled` field (v4.20.0) lives on the prompt group data itself and therefore syncs and merges along with it.
4. The popup menu title bar displays real-time sync status (green **Cloud Synced**, red **Not Synced**, or **Too Large — Local Only** when a single prompt group exceeds the per-item sync limit given in [Storage Structure](spec/05-data-storage.md#storage-structure), in which case that prompt group is kept locally only and skips cloud sync).

## Master Switch Linkage

When the master switch (top-right) is turned off, all sub-features are disabled together:

- Auto-hide sidebar
- Collapse thinking process
- Auto expand messages
- Auto retry and auto continue generating
- Auto open sidebar
- Auto copy reply and code blocks
- Reply-complete notification
- Prevent auto-scroll
- Web search toggle
- System time injection
- Conversation area and input box width adjustment
- In-page overlay dropdown
- Back to top button
- Mobile sidebar swipe gesture

This ensures one-click disabling of all extension behaviors.

## Legacy Data Migration

When upgrading from v1.6.x, each existing prompt group is migrated automatically with its own name and content, and settings are kept, requiring no manual action. The migration runs when the popup menu or the prompt editor opens; see [Specification §8](spec/05-data-storage.md#8-data-migration). When old-format prompt groups show up again on a device that already uses the current format, the extension adds only the groups it lacks and never removes or re-adds a deleted group, so current prompt groups and their chat bindings stay intact on every device.

---

> [Back to README](../README.md) | [Specification](SPEC.md) | [Changelog](CHANGELOG.md)
