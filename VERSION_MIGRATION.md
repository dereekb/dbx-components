<!-- migration-notes:14.38.0 -->

## Migration to v14.38.0 — OIDC token storage

### Check

- OIDC tokens, codes, sessions and interactions are now stored under a SHA-256 hash, and the payload no longer shows their value. Logins keep working: an entry from an earlier version moves to its hashed id when it is next used. Until then it stays readable, and a token that was already copied stays valid until it expires. To end both at once, delete every `oidc_e` document whose `type` is not `Client` or `Grant` after the deploy; everybody then logs in again. Going back to an earlier version also logs everybody out. A script that loads a token's entry by the token must use `oidcEntryDocumentId()`. (`@dereekb/firebase-server`)
  - Applies to: apps that run the OIDC provider

## Migration to v14.38.0 — push recovery

### Check

- A fake DbxFirebaseMessagingApi now needs deleteInstallation(app). A fake service worker container needs getRegistrations(), and its registration needs scope (the full URL of the push scope), active, and a pushManager with getSubscription() and subscribe(). (`@dereekb/dbx-firebase`)
  - Applies to: apps whose specs provide a fake DBX_FIREBASE_MESSAGING_API_LOADER or a fake navigator.serviceWorker
  - Why: The push services create the browser subscription themselves and replace the Firebase installation when push starts over.

## Migration to v14.38.0 — Typeform answer readers

### Check

- `valueString` of a multi-select Typeform answer now has the selected labels, then the text typed for "Other", joined with commas. An answer with "Other" text used to have only that text. `expandTypeformWebhookFormResponse` also puts `valueString` into question titles that refer to the answer. Check code that stores, compares or sends these strings. (`@dereekb/nestjs`)
  - Applies to: apps that use expandTypeformWebhookFormResponse or makeTypeformFormResponseAnswerValuePair
  - Why: Typeform sends the labels and the "Other" text together, so the selected choices were lost.

### New

- `typeformFormResponseAnswerReader(answers)` in `@dereekb/nestjs/typeform` reads the answers of a form response by field id, with `stringFor`, `stringsFor`, `booleanFor`, `numberFor` and `dayFor`. Each returns undefined when the question was not answered. `readTypeformFormResponseAnswerString` and its `Strings`, `Boolean`, `Number` and `Day` variants read one answer. `TypeformFormBooleanAnswer` allows the `legal` field type, so a consent answer needs no cast. (`@dereekb/nestjs`)

## Migration to v14.38.0 — text editor empty value

### Check

- An emptied `dbxForgeTextEditorField` now writes an empty string instead of `<p></p>`. `required` now applies to it, and an emptied optional editor is left out of the form's value like any other blank field. An update form that lets a user clear stored rich text has to send the clearing value itself. (`@dereekb/dbx-form`)

<!-- /migration-notes:14.38.0 -->

<!-- migration-notes:14.37.0 -->

## Migration to v14.37.0 — shared converter fields in manifests

### Adopt

- The model extractor now resolves a converter's `fields` when it is a const in the same file, and expands `...spread` entries. Regenerate the app's CLI API manifest to pick up nested fields that were missing before; expect a larger diff for models that share field objects. (`@dereekb/dbx-cli`)

## Migration to v14.37.0 — Calendar index exemptions

### Adopt

- Apps that use the Calendar model may add empty-index `fieldOverrides` for `cal.e` and `cal.r` to firestore.indexes.json, so the embedded event arrays do not use index entries. Skip this if the app queries on either field. (`@dereekb/firebase`)

## Migration to v14.37.0 — manifest-extract shared converter fields

### Adopt

- The generated CLI model manifest now includes fields declared through a same-file const or a spread in a converter's `fields`. Regenerate the app's API manifest to pick up nested fields that were missing before. (`@dereekb/dbx-cli`)

## Migration to v14.37.0 — layout boxes canvas entry

### Check

- The canvas styles now come with the dbx-web extension styles instead of the dbx-form styles. An app that includes only the dbx-form styles has to include the dbx-web ones too. Escape during a drag and an interrupted drag now put the box back; an interrupted drag used to be kept. (`@dereekb/dbx-web`, `@dereekb/dbx-form`)

### Adopt

- Give layout box items an `id` and bind `selectedId` when the list can change while the canvas is open. Listen to `boxMove` to follow a drag while it runs, and to `boxCancel` to drop that preview. (`@dereekb/dbx-web`)
- dbx-layout-boxes-canvas has new outputs boxMove and boxCancel to preview a drag while it runs, and a selectedId model. Give items an optional id to keep the selection and a drag on their box when the list changes. (`@dereekb/dbx-web`)

### New

- dbx-layout-boxes-canvas and its geometry functions can be used without a form, from @dereekb/dbx-web/layout-boxes. @dereekb/dbx-form still exports the same names, so existing imports keep working. The canvas styles are now part of dbx-web's extension styles. (`@dereekb/dbx-web`, `@dereekb/dbx-form`)
- The layout boxes canvas, its geometry and its value types can be imported from @dereekb/dbx-web/layout-boxes. The old imports from @dereekb/dbx-form are still exported. (`@dereekb/dbx-web`, `@dereekb/dbx-form`)
- `dbx-layout-boxes-canvas` and its geometry can be imported from `@dereekb/dbx-web/layout-boxes` without dbx-form. The old imports from `@dereekb/dbx-form` keep working. (`@dereekb/dbx-web`, `@dereekb/dbx-form`)

## Migration to v14.37.0 — document editor

### Required

- Renamed since the first unreleased version: `DbxEditorArrangerRefusal` is `DbxEditorCanvasRefusal`, the class `dbx-editor-move-refusal` is `dbx-editor-refusal`, `refusalSignal` of `dbx-editor-marks` is `refusalsSignal`, and `replacedTextsSignal` of `dbx-editor-bar` is `replacedMessagesSignal`. (`@dereekb/dbx-web`)

### Check

- Only for an app that already uses an unreleased build of `@dereekb/dbx-web/editor`: `DbxEditorStatus.backup` is a `DbxEditorBackupOffer` (`at`, `visits`, `changes`) for all earlier visits together, without `visit`, `baseRevision` and `sent`. A fake `DbxEditorSession` needs `news$`. (`@dereekb/dbx-web`)
- Only for an app that already uses an unreleased build of `@dereekb/dbx-web/editor`: `DbxEditorDraft.update()` returns whether the draft took the edits, so a fake draft has to return a boolean. `refusal$` completes as soon as the draft is over, before a slow save has answered, and its last value is the refusal of its change. Closing a document commits the open draft. `.dbx-layout-boxes-box` no longer sets `outline: none`. (`@dereekb/dbx-web`)
- The messages of `dbx-editor-bar` are a layer below the bar, over the panel or over the top of the page when the panel is under it. Remove own styles that placed them, limited the height of the panel, or worked out when it goes under the page: use the class `dbx-editor-frame-stacked` and `--dbx-editor-view-height-current`. (`@dereekb/dbx-web`)
- The page and the panel of the editor have `tabindex="-1"`, and the editor gives the focus back when what had it goes. Remove own code that did that. A refused text or box on the page shows its reason there by itself. (`@dereekb/dbx-web`)
- On a touch screen, a finger that moves at once on a layout box now scrolls the page. A tap selects the box, and a finger held for 300 ms drags it. This is also so in the layout boxes form field. A test that drags a box with pointerType 'touch' has to hold first. (`@dereekb/dbx-web`, `@dereekb/dbx-form`)
- The boxes of dbx-layout-boxes-canvas lie inside of .dbx-layout-boxes-canvas-view and .dbx-layout-boxes-canvas-stage now, no longer directly in the canvas. A style with a child selector (.dbx-layout-boxes-canvas > .dbx-layout-boxes-box) needs a descendant selector. A resize no longer makes a side that is under 2 % larger by itself. (`@dereekb/dbx-web`)
- apply of the document source now also runs for each pending entry when the document changes, one at a time, to know what accepting it would do. documentSignal and document$ of the session are the proposed document while a proposal is on show. A fake DbxEditorSession needs proposals$, proposalsSignal, differences$, differencesSignal and showProposal(). (`@dereekb/dbx-web`)

### Adopt

- The styles of the editor are on by default. An app that does not use it can set 'editor': 0 in the extension part of its dbx theme config. (`@dereekb/dbx-web`)
- Set [dbxEditorLabel] to the name of the document. The bar, the panel and the question before unsaved changes are lost then name it. (`@dereekb/dbx-web`)
- dbx-editor-change-list lists what the unsaved changes make different from the saved document. It needs the diff of the document source, and takes differenceText. (`@dereekb/dbx-web`)

### New

- New secondary entry `@dereekb/dbx-web/editor`: write a `DbxEditorDocumentSource` for a document, and `DbxEditorStore` / `DbxEditorSession` hold its unsaved changes, drafts, undo and redo, proposals and selection, saving each change or on demand. The components around it follow in the same entry. (`@dereekb/dbx-web`)
- The parts of @dereekb/dbx-web/editor: [dbxEditor], [dbxEditorSelectable], [dbxEditorPage], [dbxEditorKeys], dbx-editor-frame, dbx-editor-bar, dbx-editor-tool-panel, dbx-editor-entry-list and dbx-editor-problem-list. Unsaved changes are kept in the browser when the app has provideDbxStorage(); [dbxEditorBackup]="false" turns that off. (`@dereekb/dbx-web`)
- Sections of a page can be arranged: put `[dbxEditorSection]="address"` on each section and `[dbxEditorContainer]` on what holds them (no address = the document itself), and answer `editsForMove` in the document source. `dbx-editor-frame` brings the grip and the drop line; an app with a frame of its own adds `<dbx-editor-marks>`. Add `<dbx-editor-move-buttons>` to the panel for people who can neither drag nor use a keyboard. (`@dereekb/dbx-web`)
- [dbxEditorOwnSelection] marks a part of the page that decides itself what a click selects, such as dbx-layout-boxes-canvas. It calls setSelection of the DbxEditorSession. (`@dereekb/dbx-web`)
- `DbxEditorDocumentSource.changeForRedo` (optional): answer it when the document names what an edit creates, so Redo brings it back with the same id. `DbxEditorSaved.replaced` (optional): a server that accepts a save made on an older revision says what each change went over. `DbxEditorRefusal.isAlreadyDone` (optional): the document is already as the change would make it. `DbxEditorSession.news$` tells what somebody else changed, `DbxEditorCanvas.newsSignal` holds it for a moment, and the page marks it with the class `dbx-editor-selectable-news` (`--dbx-editor-news-color`). (`@dereekb/dbx-web`)
- `[dbxEditorText]` with a constant `DbxEditorTextConfig` makes a text on the page, an `input` or a `textarea` one that is typed in as a draft. `dbxEditorDragDraft()` makes any drag, and a held key, one change. `[dbxEditorBoxes]` with a constant `DbxEditorBoxesConfig` joins `dbx-layout-boxes-canvas` with the editor around it: selection, drag and the classes `dbx-editor-selectable-hovered`, `-touched`, `-news` and `-selected` on a box. Without an editor around, all three only show the document. `DbxLayoutBoxesCanvasComponent` has `setOverlay()` and `boxElementsSignal`. (`@dereekb/dbx-web`)
- `DbxEditorCanvas` has `focusOn`, `focusOnPanel`, `hasNoFocus`, `sectionOf`, `isInPanel`, `registerRefusal` and `refusalsSignal`. `dbx-editor-frame` is exported as `dbxEditorFrame` with `isStackedSignal` and `showInPanel`. (`@dereekb/dbx-web`)
- Several [dbxEditor] can be open on one screen. Put [dbxEditorKeys] on each: the keys go to the one that was pressed or had the focus last. DbxEditorRegistry (root) has editorsSignal and activeSignal. Style the classes dbx-editor-active and dbx-editor-inactive, which are set only while several are open. (`@dereekb/dbx-web`)
- dbx-layout-boxes-canvas takes nested (with parentId on the items), multiple (with selectedIds), zoomable (with zoom and dbx-layout-boxes-zoom-buttons) and minSide. All are off unless asked for. [dbxEditorBoxes] turns nested and multiple on; set [nested]="false" or [multiple]="false" on the canvas to keep the old press. (`@dereekb/dbx-web`)
- Pending proposals are marked on the page by dbx-editor-marks (dbx-editor-frame brings it), with Show on the page, Accept and Decline. Answer the optional placeOf(document, address) on the document source, so that a proposal that moves or adds something is marked where that would land. dbx-editor-frame and dbx-editor-marks take changeText to say what a proposal holds. (`@dereekb/dbx-web`)

## Migration to v14.37.0 — layout boxes focus

### Check

- When something else selects another box while one has the focus, `dbx-layout-boxes-canvas` moves the focus to that box, or to the canvas when none is selected. (`@dereekb/dbx-web`)

## Migration to v14.37.0 — action transition safety prompt

### New

- [dbxActionTransitionSafety] takes dbxActionTransitionSafetyPrompt, the sentence its dialog shows in place of "You have unsaved changes on this page." (`@dereekb/dbx-web`)

## Migration to v14.37.0 — release migration notes

### Adopt

- `@dereekb/util` now ships the migration notes of every release from 14.31.0. After an upgrade, run `dbx-claude migration-notes check` to list what the app still has to do. Add `"upstreamMigrations": {}` to `.dbx-claude/dbx-claude.json` to get a reminder when the version changes. (`@dereekb/util`)

## Migration to v14.37.0 — editor connection for an agent

### Check

- `DbxEditorRegistry.register()` takes a second, optional argument with the element, the label and the canvas. An app that registers a session itself should pass it, or an agent's selection is not brought into view and typing in its fields is not noticed. (`@dereekb/dbx-web`)

### New

- A command can read the selection and the unsaved changes of an open editor page, set the selection and show a proposal. Put `<dbx-editor-tab-switch>` where the editors are, and provide a way in with `provideDbxEditorTab((tab) => dbxEditorTabHostLink({ tab }))` or a link of your own. The host uses `DbxEditorTabDesk` of `@dereekb/dbx-web/editor-tab`, which needs no Angular. It is off until a person turns it on. (`@dereekb/dbx-web`)

## Migration to v14.37.0 — shared editor: where a section can go

### Check

- A drop where no container takes the section now shows a sentence: the one of the refusal that editsForMove answers, or "It cannot go there." It used to end without a word. An empty [dbxEditorContainer] of 10 px or more leaves its rim to what is around it. (`@dereekb/dbx-web`)

### New

- [dbxEditorContainer] has the input dbxEditorContainerPointerOnly, for a container that the arrow keys and the move buttons go past. DbxEditorDocumentSource.editsForMove may answer dbxEditorRefused(...) in place of nothing, to say why a section cannot go to a place. (`@dereekb/dbx-web`)

## Migration to v14.37.0 — shared editor: lists and sections drawn twice

### Check

- During a drag, everything that scrolls around a [dbxEditorContainer] scrolls while the pointer is near its edge, a container that scrolls itself too. An app that scrolled its own list during a drag can remove that. (`@dereekb/dbx-web`)
- DbxEditorCanvas.focusOn(address) has no second parameter any more: of a thing that is drawn more than once, the one nearest to what was used last has the focus. An app that moved the focus to the row of its list after a drag or a key can remove that. (`@dereekb/dbx-web`)

### New

- DbxEditorDocumentSource.nodeOf() may answer a node with another address than the one asked for, such as of a section that was moved when the address names its holder too. The editor goes on with that. DbxEditorCanvas has setUsed(), hoveredSection(), scrollers() and setBarElement(). An app with a frame of its own calls setBarElement() for a bar that stays in sight. (`@dereekb/dbx-web`)

## Migration to v14.37.0 — editor shelf

### Check

- Cmd or Ctrl with X on a section, and with V while something is held, belong to `[dbxEditor]` now. A key press that the app prevented before is left alone, and both stay the browser's while somebody types or has text selected. (`@dereekb/dbx-web`)
  - Applies to: apps that use `[dbxEditor]` with keys of their own for X or V
- The messages of the bar are in `.dbx-editor-bar-messages-list` now, inside of `.dbx-editor-bar-messages`. It has the `role="status"` and the scrolling. (`@dereekb/dbx-web`)
  - Applies to: apps with styles or specs for `.dbx-editor-bar-messages`

### New

- `dbx-editor-bar` brings `dbx-editor-shelf`: during a drag its end is a place to hold a section, which is dragged or put down from there later. An app with a bar of its own puts `<dbx-editor-shelf>` in a layer below that bar. (`@dereekb/dbx-web`)

## Migration to v14.37.0 — editor flash on pictures

### Check

- What a change reached flashes in a layer of `dbx-editor-marks` over the page now, no longer as the background of the element. Remove a flash of your own over a picture, or it shows twice. The classes `dbx-editor-selectable-touched` and `-news` and `--dbx-editor-touched-color-current` are on the elements as before. (`@dereekb/dbx-web`)
  - Applies to: apps that style `.dbx-editor-selectable-touched` or `-news`, or that use `[dbxEditor]` without `dbx-editor-marks`

## Migration to v14.37.0 — editor leave guard

### Check

- `dbx-editor-bar` lets a page change pass that stays on the same state and only changes dynamic params. When a dynamic param names the document itself, set `isLeaving` on the bar, or another document opens without a question while something is unsaved. (`@dereekb/dbx-web`)
  - Applies to: apps with `dbx-editor-bar` on a state whose document is named by a dynamic param

## Migration to v14.37.0 — transition safety: which transitions leave

### New

- `[dbxActionTransitionSafety]` takes `[dbxActionTransitionSafetyIsLeaving]`, a function that says which transitions leave what is unsaved. Without it every transition is held, as before. (`@dereekb/dbx-web`)

## Migration to v14.37.0 — makeTimer without unhandled rejections

### New

- Destroying a timer of `makeTimer()` whose promise nobody waits for no longer ends in an unhandled rejection. Whoever waits for it is still told with a `TimerCancelledError`. (`@dereekb/util`)

## Migration to v14.37.0 — agent looks into an open editor page

### Check

- A page that is asked by its name and leaves while it is asked now answers EDITOR_TAB_GONE, no longer EDITOR_TAB_NONE. Check code that compares the refusal code. (`@dereekb/util`)
  - Why: The named page is gone, while others may still be open.
- The default restTime of the EditorTab server actions is 2 seconds, no longer 1. An app that wants the old time sets restTime in its config. (`@dereekb/firebase-server`)
  - Why: A browser runs the timers of a page in the background once a second, so its answer could come too late for 1 second.

### Adopt

- Add the two collections (`editorTabUserFirestoreCollection`, `editorTabAskFirestoreCollection`) and `editorTabFunctionMap`; the two model service factories, with a role only for the person on `editorTabUser` and `serverOnly: true` with no role on `editorTabAsk`; the `match /etu/{editorTabUser}` block in firestore.rules (get for the person only) and NO block for `/eta`; the three index exemptions `eta.a`, `etu.p` and `etu.q` in firestore.indexes.json; a module with `appEditorTabModuleMetadata`; the invoke functions `tell` and `ask`, both with `mcp: { visibility: false }`; and `deleteAllEditorTabsThatAreOver()` in the hourly schedule. Deploy rules and API before the web app. (`@dereekb/firebase`, `@dereekb/firebase-server`)
  - Applies to: apps that use the document editor and want an agent to look into an open page
  - Why: Without the rules the page cannot listen. Without the sweep, what a crashed page or server left is never deleted.

### New

- The messages, `DbxEditorTabDesk` and `dbxEditorTabReplyText()` live in `@dereekb/util/editor-tab`, so a host, a server and a CLI can import them without @dereekb/dbx-web. `@dereekb/dbx-web/editor-tab` exports the same names. For a server that keeps nothing in memory, the desk takes `name`, `leftAt` and `isSureOpen`. (`@dereekb/util`, `@dereekb/dbx-web`)
- `EditorTabUser` (`etu`) and `EditorTabAsk` (`eta`) with `EditorTabServerActions` and `appEditorTabModuleMetadata` let an agent read, select and show in the open editor pages of the person it is signed in as. Page and command talk through the app's own functions, and everything they leave is deleted or expires. (`@dereekb/firebase`, `@dereekb/firebase-server`)
- New entry `@dereekb/dbx-firebase/editor`: `provideDbxEditorTab((tab) => dbxFirebaseEditorTabLink({ tab }))` lets an agent look into an open editor page through the app's own server. It needs the EditorTab models and functions on the server, and `provideEditorTabFirestoreCollections: true` in the Firestore collection config of the web app. (`@dereekb/dbx-firebase`)
  - Applies to: web apps with a document editor of `@dereekb/dbx-web/editor` that want an agent to look into an open page
- `dbxFirebaseFunctionUrl()` returns the address the Firebase SDK calls a function at, for a request that has to outlive its page. `DbxFirebaseEmulatorService.functionsEmulatorOrigin` is the origin of the functions emulator. (`@dereekb/dbx-firebase`)
- Set `editorTab: true` in `runCli` to add the `editor-tab read | select | show` commands. The CLI's env scopes need `model.invoke`, and a login from before that has to log in again. (`@dereekb/dbx-cli`)
- `restTime` of `EditorTabServerActionsConfig` defaults to 2 seconds: once one page has answered, the server waits that long for the others. Set it with `editorTabServerActionsConfig({ restTime })`. (`@dereekb/firebase-server`)
  - Why: A browser runs the timers of a page in the background only once a second, so 1 second was too short now and then.
- `DbxEditorTabDesk` waits for a page to come back, and asks once more, when all pages leave while they are asked. A page that was asked by its name and leaves meanwhile answers with `EDITOR_TAB_GONE`, no longer `EDITOR_TAB_NONE`. A host of your own that knows a page was switched off has to pass `isOff: true` in its `bye`, otherwise the ask waits out `returnTime`. (`@dereekb/util`)
  - Why: A goodbye that crosses a network arrives late, so a page that is only loading again looked like no page at all.

## Migration to v14.37.0 — read-only CLI login drops model.invoke

### Check

- `auth login --read-only-scopes` now also drops `model.invoke` (`MODEL_WRITE_OIDC_SCOPES`, `filterReadOnlyModelScopes()`). A read-only login that has to call an invoke function needs its scopes set by hand. (`@dereekb/dbx-cli`)
  - Why: An invoke function may change anything, and the flag promises a login that only reads.

## Migration to v14.37.0 — shared document editor

### Adopt

- Remove an app's own listener that prevents `dragstart` around the editor, and its own style that hides a `.dbx-editor-tool-component` with nothing in it. The editor does both now. (`@dereekb/dbx-web`)
  - Applies to: apps that use a local build of @dereekb/dbx-web/editor from before part 4

### New

- A document source of `@dereekb/dbx-web/editor` may answer `labelForMove(document, move)`: what a move is called in Undo and in the lists. Without it a move is called "Move" and the label of the thing, as before. (`@dereekb/dbx-web`)
  - Applies to: apps that use @dereekb/dbx-web/editor and drag a thing from outside of the document into it
- A backup tells which of the sent changes were taken back while their save was out (`DbxEditorBackupSent.takenBack`). An app's own `DbxEditorBackupKeeper` has to keep the whole `sent` object, which it does when it stores the backup as it is. (`@dereekb/dbx-web`)
  - Why: Without it a restored Undo names a step of the closed editor, and the server refuses it. A backup without it is restored as before.

## Migration to v14.37.0 — document editor: typed text that is not applied

### Check

- An agent's select and show are refused while a tool of dbx-editor-tool-panel holds a typed text that is not applied. A dbxAction with a field inside of its element counts for the fields inside of it. One with none, such as on an ng-container, counts for the fields that are in no other action's element. So put each field inside of the element of its own dbxAction in a tool with several fields and several buttons. A tool that applies its text with no dbxAction holds a select back until the text is typed back or the person selects something else. (`@dereekb/dbx-web`)
  - Why: The tools are made anew with the selection, so the typed text was gone.

### New

- DbxEditorCanvas.registerUnapplied() and unapplied(), DbxEditorToolFieldsDirective, the class dbx-editor-text-refused on a dbxEditorText whose text is refused, and DbxEditorTabEditor.unapplied in the report of an open tab. (`@dereekb/dbx-web`, `@dereekb/util`)

## Migration to v14.37.0 — DbxActionContextObserver

### New

- Provide a DbxActionContextObserver on an element to be told of every dbxAction below it, with its source and its place. It is optional, and an action works the same with none. (`@dereekb/dbx-core`)

## Migration to v14.37.0 — editor drag to the top

### New

- Nothing to do. A drag in @dereekb/dbx-web/editor scrolls up while the pointer is on the app's own bars above the editor, up to the edge of the window, when what scrolls begins at most 128 px below that edge. (`@dereekb/dbx-web`)

## Migration to v14.37.0 — dbx-components-mcp catalog outcome and shell commands

### Check

- The classes `.dbx-mt0` to `.dbx-mt5` and `.dbx-text-hint` do not exist in dbx-web, though the token catalog recommended `.dbx-mt3` and `.dbx-text-hint` until now. Templates that use them get no style. Use `.dbx-hint` for hint text, and `var(--dbx-padding-N)` or a bottom margin class (`.dbx-mb3`) for spacing. (`@dereekb/dbx-web`)

### New

- Catalog tools end their result with a text block of its own: `served: <catalog>/<name>, …` (at most 50 ids, then `+N`) or `missed: <query>`. Nothing to do; a script that reads a result should take the first text block as the answer. (`@dereekb/dbx-components-mcp`)
  - Why: Tools such as dbx-claude can record which catalog entries a session looked up.
- Every MCP tool also runs from a shell: `npx dbx-components-mcp css token "muted text"`, `css class <name>`, `ui smell-check <files>`, `color smell-check <files>`, and `tools list` / `tools call <tool>` for all others (`--help` after a tool shows its flags). The answer goes to stdout and the `served:` / `missed:` line to stderr. Exit code 0 when the tool answered, 1 when it reports an error or violations, 2 for wrong usage. (`@dereekb/dbx-components-mcp`)
- Replaces what the earlier notes of this feature say about a `served:` / `missed:` line: there is no such line, in MCP results or from the shell. An MCP result of a catalog tool names the entries it served in `_meta["com.dereekb/catalog"]`, as `{ served: [ids] }` or `{ missed: query }`. Nothing to do. (`@dereekb/dbx-components-mcp`)
  - Why: The line is for session recorders. As text it cost the model context in every lookup.
- `dbx_css_class_lookup` (and `npx dbx-components-mcp css class`) finds the dbx-web classes made in SCSS loops: spacing (`dbx-pt2`, `dbx-mb3`), theme colors (`dbx-ok`, `dbx-warn-bg`) and `dbx-flex-1` to `dbx-flex-6`. An intent is matched by its words, so "muted text" finds `.dbx-hint`. Nothing to do. (`@dereekb/dbx-components-mcp`, `@dereekb/dbx-cli`)
  - Why: The lookup answered "no match" for valid classes that apps use.
- `dbx_css_token_lookup` lists every token of a category, role or component, and finds a token by its name (`--dbx-padding-3`, `var(--dbx-padding-3)`, `$padding-3`). `dbx_explain_rule` explains the ids that `dbx_ui_smell_check` and `dbx_color_smell_check` report, for example `npx dbx-components-mcp tools call explain-rule hardcoded-radius`. (`@dereekb/dbx-components-mcp`)

## Migration to v14.37.0 — package refs in ng-packagr packages

### Check

- validatePackageRefs checks ng-package.json instead of rollup.config.cjs when the package has one. A package with both files that copied its refs only through the rollup config now gets ROLLUP_ASSET_MISSING with path ng-package.json; add { "glob": "**/*.md", "input": "refs", "output": "refs" } to its assets. (`@dereekb/dbx-cli`)

## Migration to v14.37.0 — dbx-components search and get

### New

- Two new MCP tools: `dbx_search { query, areas? }` searches every catalog in one call and returns ids, and `dbx_get { id }` returns the entry behind an id. From a shell: `npx dbx-components-mcp search encoded array field` and `npx dbx-components-mcp get form/text`. All existing tools stay as they are. (`@dereekb/dbx-components-mcp`)
  - Why: An agent can ask once, without knowing which of the other tools has the answer.

## Migration to v14.37.0 — snapshot field catalog

### New

- The snapshot-field tools now also know 31 factories that were missing, such as `firestoreEncodedArray`, `firestoreDencoderArray`, `firestoreUniqueArray`, `firestoreBitwiseSet` and `firestoreDateCellRange`. The factories themselves did not change. (`@dereekb/firebase`, `@dereekb/dbx-components-mcp`)

## Migration to v14.37.0 — package guides in dbx_search and dbx_get

### New

- The dbx-components MCP server serves the docs that installed @dereekb/* packages ship as the `guide` catalog. Search them with `dbx_search areas=["guide"]` and read one with `dbx_get id="guide/<name>"`. Nothing to set up. (`@dereekb/dbx-components-mcp`)
- A workspace that has packages with a refs/ folder as source can serve them too: set `"guides": { "workspace": ["packages/*"] }` in dbx-mcp.config.json. `loadPackageRefs` and `sliceDocsSections` are exported for other tools. (`@dereekb/dbx-cli`, `@dereekb/dbx-components-mcp`)

## Migration to v14.37.0 — guides in dbx-components-mcp

### New

- `dbx_search` and `dbx_get` serve the docs that the installed `@dereekb/*` packages ship in `refs/`: `areas: ["guide"]`, `guide/<name>`, `guide/<name>/<sub-doc>`, and either with `#<section>`. Nothing to configure for installed packages. A workspace that has such packages as source names their folders with `"guides": { "workspace": ["packages/*"] }` in `dbx-mcp.config.json`. (`@dereekb/dbx-components-mcp`)
- `loadPackageRefs({ cwd, workspace?, workspaceRoot? })` reads the refs of the installed and workspace packages and returns `{ refs, warnings }`. `sliceDocsSections(body)` splits a doc into its intro and its H2 / H3 sections. (`@dereekb/dbx-cli`)
- `@dereekb/dbx-web` ships the guides `dbx-web-styling` (style an app with existing building blocks, utility classes and tokens) and `component-token` (the `--dbx-*` token convention). Read them with `dbx_get id="guide/dbx-web-styling"`, or find them with `dbx_search`. (`@dereekb/dbx-web`)

## Migration to v14.37.0 — guides as package refs

### Check

- The old security rules guide showed collection group rules (`match /{path=**}/...`) with `allow get` only, which denies every collection group query, and did not say that such a rule also covers direct reads of the collection. If an app's `firestore.rules` was written from it, check that each `{path=**}` rule allows `list` where it is needed and is at least as strict as the nested rule. (`@dereekb/firebase`)

### New

- `@dereekb/dbx-form` ships the `dbx-form-component` guide: base classes, fields file, hiding fields, and wiring a form to an action. Read it with `dbx_get id="guide/dbx-form-component"` or as a dbx-claude ref. It replaces `dbx__guide__form-component`. (`@dereekb/dbx-form`)
- `@dereekb/firebase` ships the `dbx-new-model` and `dbx-firestore-rules` guides. Read them with `dbx_get id="guide/dbx-new-model"` or as dbx-claude refs. They replace `dbx__guide__new-model`, `dbx__guide__new-model-checklist` and `dbx__guide__firestore-rules`. (`@dereekb/firebase`)
- The `dbx-design-models` guide (designing Firestore models, common shapes, archetype recommender, design template) ships in `@dereekb/firebase`. Read it with `dbx_get id="guide/dbx-design-models"` or `npx dbx-components-mcp get guide/dbx-design-models`. (`@dereekb/firebase`)

## Migration to v14.37.0 — editor refused text

### Check

- A text typed with [dbxEditorText] that is refused is now listed in statusSignal().problems when its field goes, for example when somebody else removed the thing. A spec that expects no problems there has to change (dbx-chara: source-whole-editor.spec.ts, 'says what becomes of a text whose thing somebody else took away while it was typed'). A custom DbxEditorDraft or fake needs letGo(). (`@dereekb/dbx-web`)

## Migration to v14.37.0 — editor select scrolls after the page is drawn

### Adopt

- An agent's select and 'Select' in dbx-editor-change-list wait for the next render before they scroll, so an app that turns its page to the selection needs no effect of its own for that. dbx-chara can drop the ones in comic-page-ui.directive.ts and source-whole-ui.directive.ts. (`@dereekb/dbx-web`)

## Migration to v14.37.0 — editor panel row drag

### New

- In the panel of dbx-editor-frame, a [dbxEditorSection] row can be dragged with the mouse anywhere on it, and its text can no longer be selected there. Nothing to change in the app. (`@dereekb/dbx-web`)

<!-- /migration-notes:14.37.0 -->

<!-- migration-notes:14.36.0 -->

## Migration to v14.36.0 — NoteTree

### New

- New generic NoteTree model for sparse, access-controlled notes on arbitrary subjects under an owner: nt/ntp/ntn collections, NoteTreeConfig registry (appNoteTreeConfigService), period codec and expandNoteTreePeriod decoder, query factories, and noteTreeNote CRUD params. Apps add NoteTreeFirestoreCollections and roleMapForModel factories for noteTree/noteTreePeriod/noteTreeNote to adopt it. (`@dereekb/firebase`)
- NoteTreeServerActions + appNoteTreeModuleMetadata({ dependencyModule, noteTreeConfigs, noteTreeServerConfigsFactory }); bind BASE_NOTE_TREE_SERVER_ACTION_CONTEXT_TOKEN and supply loadOwner/loadSubject hooks per tree. prepareNoteTreeNoteWriteInTransaction composes a note write into an app transaction (run initializeNoteTree first). (`@dereekb/firebase-server`)
- describeNoteTreeFirestoreRulesTests({ f, readableOwnerKey, unreadableOwnerKey, subjectKeyForOwner, seedAccessDocuments, groupKeyForOwner?, rejectedNoteTreeIds?, adminToken? }) checks an app's nt/ntp/ntn rules inside a firestoreRulesTestBuilder suite. (`@dereekb/firebase`)

## Migration to v14.36.0 — NoteTree sparse access-controlled notes

### New

- Apps can add a NoteTree: define a NoteTreeConfig in their -firebase component, add the three @dbxModelServiceFactory factories, register appNoteTreeModuleMetadata in the api, add noteTreeNote create/update/delete callables, copy the NoteTree firestore.rules block and the ntn.b / ntp.g / ntp.k index exemptions into firestore.indexes.json. See the demo-api / demo-firebase notetree folders. (`@dereekb/firebase`, `@dereekb/firebase-server`)

## Migration to v14.36.0 — openrouter template scripts with await

### Adopt

- Template scripts and accessors that `await` now compile in the published build. Apps that avoided accessors because of the `await is only valid in async functions` error can move async data loading behind accessors. They should also flip any spec that pinned that error. (`@dereekb/openrouter`)
  - Applies to: apps that compile openrouter template scripts

## Migration to v14.36.0 — NoteTree client module

### New

- @dereekb/dbx-firebase now exports NoteTreeDocumentStore, NoteTreePeriodDocumentStore, NoteTreePeriodCollectionStore, NoteTreeNoteDocumentStore, NoteTreeNoteCollectionStore and their directives, provideDbxFirebaseNoteTreeConfigService({ service | configs }), and a provideNoteTreeFirestoreCollections flag on provideDbxFirestoreCollection (false by default). Apps using NoteTree set the flag and implement NoteTreeFirestoreCollections on their collections class. (`@dereekb/dbx-firebase`)

## Migration to v14.36.0 — lint-cache inferred lint targets

### Check

- On Nx 24, `dbx-cli-lint-cache build-many` now also lints projects whose `lint` target is only inferred (no `lint` key in `project.json`). Projects that were silently skipped can report errors for the first time, so run it once after upgrading and fix what it finds. (`@dereekb/dbx-cli`)

## Migration to v14.36.0 — authRoles plain string roles

### Adopt

- A state's authRoles can now be a plain role string or an array of them (authRoles: ['onboarded']), as documented. Apps that wrapped a single role as [{ authRoles: [ROLE], authRolesMode: 'all' }] to work around the bug can go back to the plain string form. Guards that use config objects with arrays behave as before. (`@dereekb/dbx-core`)

## Migration to v14.36.0 — app CLI startup time

### Adopt

- Set `thirdParty: true` on an app CLI's @nx/esbuild:esbuild target if it is still false and the CLI reaches date-fns (through @dereekb/date or @dereekb/firebase). Left external, date-fns costs about 2 s of CPU on every command under Node 24. If esbuild reports unresolved optional oxfmt plugins, copy the `external` list from apps/demo-cli/project.json. No export or runtime behaviour changed. (`@dereekb/dbx-cli`)
  - Applies to: apps with a CLI built by @nx/esbuild:esbuild
  - Why: date-fns left external costs about 2 s of CPU on every command

## Migration to v14.36.0 — Vapi webhook verification

### Check

- An app that sets VAPI_AI_WEBHOOK_SECRET_VERIFICATION_TYPE to anything but hmac, secret or none, or sets secret without VAPI_AI_WEBHOOK_SECRET_TOKEN, no longer starts. (`@dereekb/nestjs`)

## Migration to v14.36.0 — setup CLI env keys

### Adopt

- A project scaffolded with the CLI up to v14.35.1 has placeholder keys in .env for services it does not use, and make-env.js rejects each one on a staging or prod build. Delete the keys no module in the project reads. (`@dereekb/dbx-components-cli`)

## Migration to v14.36.0 — setup CLI services.json

### Adopt

- A project that already has the dbx-claude add-on can get .dbx-claude/services.json with `dbx-components-cli setup addon dbx-claude --skip-scaffold`. An existing file is left as it is. (`@dereekb/dbx-components-cli`)
  - Applies to: projects with the dbx-claude add-on

## Migration to v14.36.0 — setup CLI keeps env files

### New

- Re-running `setup root` keeps an existing .env, .env.local, .env.prod and .env.staging. To get the template version of one, delete the file first. (`@dereekb/dbx-components-cli`)

## Migration to v14.36.0 — service definition missing-value fields

### Adopt

- With a dbx-claude that has `services status`, run it to see which missing keys stop the app and the value that starts it. Older versions ignore the new fields with an info finding. An app that reads a package's key with its own factory should override that item in its .dbx-claude/services.json.

## Migration to v14.36.0 — dev function off in production

### Check

- provideDbxFirebaseDevelopment() starts the development scheduler only when `enabled` is true. An app that omitted `enabled` and relied on the scheduler must now pass `enabled: true` for local builds. (`@dereekb/dbx-firebase`)
- `disableDevelopmentScheduleFunction` on firebaseServerDevFunctions() was inverted. `true` now removes the schedule runner and `false` keeps it; swap the value if an app worked around the old behavior. (`@dereekb/firebase-server`)

### Adopt

- Pass `enabled: !environment.production` to firebaseServerDevFunctions() in the API's main.ts. An enabled `dev` accepts any signed-in user and can run the scheduled functions. Apps scaffolded before this change have `enabled: true`. (`@dereekb/firebase-server`)

## Migration to v14.36.0 — signed upload size limit

### Required

- createStorageFileSignedUploadUrl now signs `x-goog-content-length-range` as well as `content-type`. A client that PUTs with only the Content-Type header is refused: send every entry of the result's `requiredHeaders` with its exact value. Update any app text that tells callers to send only the content type, or that does not mention the headers. (`@dereekb/firebase`, `@dereekb/firebase-server`)
  - Applies to: apps that call createStorageFileSignedUploadUrl

### Check

- If a browser PUTs to a signed upload URL, the bucket's CORS configuration must allow the PUT method and list `content-type` and `x-goog-content-length-range` under `responseHeader`, or the preflight request fails. Server, CLI and MCP callers are not affected. (`@dereekb/firebase-server`)

### Adopt

- Set `uploadPolicy: <the purpose's StorageFilePurposeUploadPolicy>` on each StorageFileInitializeFromUploadServiceInitializer that loads the file. The upload service then compares the stored file's size with `maxFileSizeBytes` first, and refuses and DELETES a larger upload without loading it. Before turning it on, check that storage.rules does not allow a larger size than the policy for the same path. (`@dereekb/firebase-server`)
  - Applies to: apps with a StorageFile upload initializer
  - Why: without a policy, a file of any size is loaded

## Migration to v14.36.0 — upload initializer uploadPolicy lint rule

### Check

- `dbx_storagefile_m_validate_app` now warns with `STORAGEFILE_UPLOAD_INITIALIZER_POLICY_MISSING` for an initializer with no `uploadPolicy`. It is a warning, so `dbx_app_validate` does not fail on it. (`@dereekb/dbx-cli`, `@dereekb/dbx-components-mcp`)

### Adopt

- Add `'dereekb-firebase/require-upload-policy-for-storagefile-initializer': 'error'` to the app's `eslint.config.mjs`, then set `uploadPolicy` on each `StorageFileInitializeFromUploadServiceInitializer` it reports: the purpose's `<NAME>_UPLOAD_POLICY`, or `null` when no limit is wanted or `initialize()` checks the size itself. Without a policy the upload service passes a file of any size to `initialize()`. (`@dereekb/firebase`, `@dereekb/firebase-server`)
  - Applies to: apps with a StorageFile upload initializer

## Migration to v14.36.0 — make-env.js generated secrets

### Adopt

- An app with its own make-env.js can copy the new one, which takes the random secrets (OIDC_JWKS_ENCRYPTION_SECRET, USER_EXTERNAL_CONNECTION_ENCRYPTION_SECRET, USER_EXTERNAL_CONNECTION_STATE_SECRET, ZOHO_ACCESS_TOKEN_ENCRYPTION_SECRET, OPENROUTER_TEMPLATE_APPROVAL_SECRET) only from the suffixed key in a staging or prod build. First set each of the five keys its .env lists as KEY_STAGING / KEY_PROD in CI, with the value that environment runs on now: a new value cannot read data stored with the old one. (`@dereekb/dbx-components-cli`)
  - Applies to: apps with their own make-env.js
  - Why: the old file fell back to the plain key, so a deploy could take a secret from .env.local or the committed .env

## Migration to v14.36.0 — @dereekb/comfyui

### New

- New package: a ComfyUI client (`makeComfyClient`), graph fill by node title (`fillComfyGraph`), the laid-out workflow carry (`comfyUiWorkflowOf`), and a fake ComfyUI for specs in `@dereekb/comfyui/test`. It has no peer dependencies and installs next to any @dereekb/* version. (`@dereekb/comfyui`)

## Migration to v14.36.0 — npm trusted publishing

### Check

- Only for a project that publishes its own packages to npm with the scaffolded CircleCI publish-to-npm job: that job uses NPM_TOKEN, and npm plans to stop accepting tokens that publish directly on 2027-02-28. Make the CircleCI project the trusted publisher of each package on npmjs.com and pass NPM_ID_TOKEN as the updated template .circleci/config.yml does. Projects that do not publish to npm need nothing. (`@dereekb/dbx-components-cli`)

## Migration to v14.36.0 — npm trusted publishing command

### Adopt

- Apps that publish packages to npm can replace `npx nx run-many -t ci-publish-npmjs` in their CircleCI publish job with `npx --no -- dbx-cli-publish-npm --packages-dir=components` (default: packages). Install @dereekb/dbx-cli, create the CircleCI context `npm-publish` restricted to main, attach it to the job, and follow node_modules/@dereekb/dbx-cli/refs/npm-publish/REF.md. (`@dereekb/dbx-cli`)

## Migration to v14.36.0 — Node 24.15

### Required

- Run Node 24.15 or newer. Change an older 24.x in `.nvmrc`, in the `cimg/node` image of `.circleci/config.yml` and in the `node` image of `Dockerfile`.
  - Applies to: apps that pin Node 24.0 to 24.14
  - Why: Angular 22.3 needs Node ^22.22.3, ^24.15.0 or >=26.0.0

## Migration to v14.36.0 — Vapi webhook key name

### Check

- Rename `VAPI_AI_WEBHOOK_VERIFICATION_TYPE` to `VAPI_AI_WEBHOOK_SECRET_VERIFICATION_TYPE` in every env file and in CI, or delete the line.
  - Applies to: apps that set the old key
  - Why: the code only ever read the new name, so the old line has no effect

## Migration to v14.36.0 — regenerate CLI manifests

### Check

- Regenerate the app CLI's manifests (`*manifest.generated.ts`) after the upgrade. Each file is stamped with the version of its generator. (`@dereekb/dbx-cli`)
  - Applies to: apps with a CLI that has generated manifests
  - Why: the CLI's doctor reports a stale build while the stamp differs from the installed @dereekb/dbx-cli

## Migration to v14.36.0 — no Nest boot during function discovery

### Check

- `nestServerInstance` no longer creates the Nest app while the Firebase CLI only lists the functions (`FUNCTIONS_CONTROL_API=true`, on a deploy and on every emulator load). A missing env value no longer fails or prints an error at that point, so check env values before the deploy if you relied on it. (`@dereekb/firebase-server`)
  - Applies to: apps that serve their API with nestServerInstance
  - Why: that process usually runs without the env values, so its config errors were not real

## Migration to v14.36.0 — thinking-disabled reasoning off

### New

- `reasoningOff` accepts `'thinking-disabled'`, which sends DeepSeek's own `thinking: { type: 'disabled' }`. Use it for a route that accepts `reasoning_effort: 'none'` and reasons anyway. A `Record<LlmReasoningOffEncoding, …>` in an app needs the new key. (`@dereekb/llm`)

## Migration to v14.36.0 — @dereekb/twitch

### New

- New package: Twitch polls, predictions, clips and live chat on top of Twurple, with NestJS modules in `@dereekb/twitch/nestjs` and a `twitch-cli` that logs a user in. Not yet tested against a real Twitch account. (`@dereekb/twitch`)

## Migration to v14.36.0 — lint targets on Nx 24

### Check

- Nx 24 removed the ESLint executor. Delete the `executor`, `outputs` and `lintFilePatterns` of each `lint` target, and register `@nx/eslint/plugin` in `nx.json` so the targets are inferred. (`@dereekb/dbx-components-cli`)
  - Applies to: apps on Nx 24
  - Why: a target that still names the executor cannot lint

## Migration to v14.36.0 — scaffolded API as ESM

### Check

- Build the API with `"format": ["esm"]` in its `project.json`. A CommonJS bundle fails on load with firebase-admin 14, which has no default export. (`@dereekb/dbx-components-cli`)
  - Applies to: apps that still build the API as CommonJS

## Migration to v14.36.0 — storage.rules upload limit

### Check

- Add parentheses to storage.rules lines of the form `allow write: if isUploadUser() || isAdmin() && isAllowedSize()`: write `(isUploadUser() || isAdmin()) && isAllowedSize()`. (`@dereekb/dbx-components-cli`)
  - Applies to: apps whose storage.rules came from the scaffold
  - Why: `&&` binds first, so the size and type check never applied to a user's own upload

## Migration to v14.36.0 — scaffolded rules and index deploys

### Check

- Copy the four `ci-deploy-firebase-rules-staging`, `-indexes-staging`, `-rules-prod` and `-indexes-prod` targets from the template's root `project.json`. (`@dereekb/dbx-components-cli`)
  - Applies to: apps with the scaffolded CircleCI deploy jobs
  - Why: those jobs call targets that older scaffolds do not have

## Migration to v14.36.0 — temporary password at onboarding

### Check

- When a user created with `newUser().initializeNewUser()` finishes onboarding, require a new password, set it, and call `markUserSetupAsComplete(uid)` last. The template's `profileUpdateOnboard` shows the order. (`@dereekb/dbx-components-cli`)
  - Applies to: apps that create accounts for other people
  - Why: the account otherwise keeps its 6-digit password, which its setupPassword claim also shows

<!-- /migration-notes:14.36.0 -->

<!-- migration-notes:14.35.1 -->

## Migration to v14.35.1 — firebase-admin 14 / firebase 13 upgrade

### Required

- Apps must use firebase-admin 14: the admin.auth.*, admin.app.App, admin.firestore.* namespaces and App.auth()/firestore()/storage()/appCheck()/delete() were removed. Use subpath imports (firebase-admin/auth, /app, /firestore, /storage, /app-check) with getAuth(app), getFirestore(app), getStorage(app), getAppCheck(app), deleteApp(app). @google-cloud/storage must be ^8.4.0 and @google-cloud/firestore ^9.1.0 to match firebase-admin 14. (`firebase-admin`, `@dereekb/firebase-server`)

## Migration to v14.35.1 — Timestamp.toInstant

### Check

- The platform-neutral Timestamp interface now requires toInstant(): TimestampInstant (mirrors the Firestore SDKs). Any custom or fake Timestamp implementation must add it. (`@dereekb/firebase`)

## Migration to v14.35.1 — firebase-tools 16 requires Java 25 (CircleCI + Docker)

### Required

- Install Java 25 or newer wherever the firebase emulators run. firebase-tools 16 refuses to start on older Java ('firebase-tools no longer supports Java version before 25'), so a CI job running emulators:exec on openjdk-21-jre-headless fails before any test runs. In .circleci/config.yml, in every job that runs the emulators (test-with-node-firebase, the setup test job), replace `- run: sudo apt-get update -y && sudo apt-get install -y curl openjdk-21-jre-headless` with a run step that does `sudo apt-get update -y; sudo apt-get install -y curl;` then `if ! sudo apt-get install -y openjdk-25-jre-headless; then curl -fsSL https://api.adoptium.net/v3/binary/latest/25/ga/linux/x64/jre/hotspot/normal/eclipse -o /tmp/jre25.tar.gz; sudo mkdir -p /opt/jre25; sudo tar -xzf /tmp/jre25.tar.gz -C /opt/jre25 --strip-components=1; sudo ln -sf /opt/jre25/bin/java /usr/local/bin/java; fi; java -version` (the Temurin fallback covers base images whose apt repos lack openjdk-25). With several emulator jobs, define it once under a top-level `commands:` entry (install-jdk) and call `- install-jdk` in each job, as this repo's .circleci/config.yml does. New apps get the step from the dbx-components-cli CircleCI template. In your Dockerfile install openjdk-25-jre-headless instead of openjdk-21-jre-headless, and on local machines install a JDK 25+ before running firebase emulators. (`@dereekb/dbx-components-cli`)
  - Applies to: apps that install a JDK older than 25 in CI or Docker

### Check

- Any other CI config, dev container or script that installs openjdk-21 / openjdk-17 for the emulators.

<!-- /migration-notes:14.35.1 -->

<!-- migration-notes:14.35.0 -->

## Migration to v14.35.0 — openrouter agent 1.x migration

### Required

- @dereekb/openrouter no longer re-exports convertToolsToAPIFormat (it is not public in @openrouter/agent 1.x). Pass hosted tools through config.tools; they are wrapped with serverTool() and sent through callModel. Apps must install the @openrouter/agent ^1.3.2 peer next to @openrouter/sdk ^1.5.225. (`@dereekb/openrouter`)

### Check

- A manual tool (execute: false) without requireApproval now parks the run at AWAITING_ASYNC_TOOLS with its call in ptc, instead of completing without the tool result. Check run tasks that relied on the old behaviour. (`@dereekb/openrouter`, `@dereekb/openrouter/firebase-server`)
- Apps that install @dereekb/openrouter must now also install the @openrouter/agent ^1.3.2 peer, and need @openrouter/sdk ^1.5.225. Agent-loop runs now cap at 5 steps by default (DEFAULT_OPENROUTER_MAX_STEPS) unless the config sets maxSteps; check that multi-step tool runs still finish within the cap. (`@dereekb/openrouter`)

### New

- New exports: DEFAULT_OPENROUTER_MAX_STEPS (5, applied when maxSteps is unset), serverTool, and the ServerToolConfig type. (`@dereekb/openrouter`)

## Migration to v14.35.0 — package service definitions

### New

- @dereekb packages now ship services/<id>.json and declare them in package.json dbxClaude.services. A dbx-claude project that installs them gets the service registry (`dbx-claude services`) with no copy, and can add consumers in its own .dbx-claude/services.json. (`@dereekb/nestjs`, `@dereekb/analytics`, `@dereekb/dbx-analytics`, `@dereekb/dbx-web`, `@dereekb/dbx-firebase`, `@dereekb/firebase-server`, `@dereekb/zoho`, `@dereekb/zoom`, `@dereekb/calcom`, `@dereekb/trello`, `@dereekb/microsoft`, `@dereekb/discord`, `@dereekb/openrouter`, `@dereekb/llm`)

## Migration to v14.35.0 — setup-zoho env keys

### Check

- A project that already ran scripts/zoho/setup-zoho.mjs from an older CLI should delete the "# === Zoho ===" block it appended to .env.prod and .env.staging (those placeholder ZOHO_API_URL / ZOHO_<PRODUCT>_ACCOUNTS_* values shadow the CI credentials in deployed functions). New scaffolds get the fixed script, which writes only to .env. (`@dereekb/dbx-components-cli`)

## Migration to v14.35.0 — notification short links

### Check

- sendNotification now sets inputContext.recipient.uid on email, text and notification summary messages for user recipients (previously push only). A message function that used recipient.uid to mean "this is a push message" must stop doing so. Entries created earlier without an owner (o: null) stay unowned until they expire (60 days by default); there is no data migration. (`@dereekb/firebase-server/model`)
- The short link page's snackbar now always shows a dismiss button (snackbarDismissLabel, default 'Close'). (`@dereekb/dbx-firebase`)

### Adopt

- Custom short domain (e.g. https://go.example.com/j-a8Kd02Lm): build the factory base with notificationShortLinkBaseUrl({ shortLinkUrl: process.env[NOTIFICATION_SHORT_LINK_URL_ENV_KEY], clientUrl, path }) and set NOTIFICATION_SHORT_LINK_URL only where the domain exists (usually .env.prod). Add a redirect-only hosting target (no public): { "target": "shortlink-prod", "redirects": [ { "source": "/:key", "destination": "https://app.example.com/s/:key", "type": 302 }, { "source": "**", "destination": "https://app.example.com", "type": 302 } ] } — use 302, Hosting defaults to 301 which browsers cache permanently. Add the .firebaserc target, run firebase hosting:sites:create <site>, connect the custom domain in the console, and deploy with firebase deploy --only hosting:shortlink-prod. CLIENT_APP_URL must be the URL people open (locally the Angular dev server). (`@dereekb/firebase-server/model`)
- Add describeNotificationRedirectEntryFirestoreRulesTests({ f }) to your firestore rules spec (apps that limit unowned entries to admins pass unownedEntriesReadableBySignedInUsers: false, adminToken: <admin claims>). Without a rules spec, check by hand against the emulator: curl -H "Authorization: Bearer <unsigned JWT with user_id>" "http://localhost:<firestorePort>/v1/projects/<id>/databases/(default)/documents/nre/<id>" — expected owner 200, other user 403, no auth 403, missing id + signed in 404, missing id + no auth 403. If you passed an explicit owner as a stopgap because recipient.uid was missing on texts, you can return to uid: inputContext.recipient.uid (keep o for contact-only recipients). (`@dereekb/firebase/test`)
- Set snackbarPersistent: true in the redirect config (provideDbxFirebaseNotifications({ redirect })) to keep the expired / not-yours message until the person closes it; snackbarDuration <= 0 also means persistent. The default still closes after 6 seconds. (`@dereekb/dbx-firebase`)

### New

- notificationMessageInputContextForDeliveryMethod({ method, uid, name, emailAddress, phoneNumber, notificationSummaryId }) builds exactly the NotificationMessageInputContext the sender passes: uid + n + only the method's own address (e for email, t for text, s for summary, none for push). Use it in message-function specs instead of hand-written contexts. (`@dereekb/firebase`)
- ExpandedNotificationRecipientBase.uid (set on email/text/summary entries of user recipients). NOTIFICATION_SHORT_LINK_URL_ENV_KEY ('NOTIFICATION_SHORT_LINK_URL'), DEFAULT_NOTIFICATION_SHORT_LINK_PATH ('/s') and notificationShortLinkBaseUrl({ shortLinkUrl, clientUrl, path }), which returns the short domain when set, else <clientUrl><path>. (`@dereekb/firebase-server/model`)
- describeNotificationRedirectEntryFirestoreRulesTests({ f, ownerUid?, otherUid?, ownershipKeyForUid?, unownedEntriesReadableBySignedInUsers?, adminToken? }) registers a reusable nre rules spec inside a firestoreRulesTestBuilder() suite. memoryNotificationTextSendService() / memoryNotificationEmailSendService() record every message for specs that go through sendNotification. (`@dereekb/firebase/test`, `@dereekb/firebase-server/test`)
- dbx_notification_m_validate_app warning NOTIF_REDIRECT_ENTRY_RULE_DENIES_MISSING_ENTRY: the match /nre/{...} block grants reads but has no resource == null, so the short link page shows the not-owner message for every expired link. DbxFirebaseNotificationRedirectComponent is now in the UI catalog (firebase-notification-redirect). The dbx-components-cli OIDC/MCP add-ons no longer add API rewrites to redirect-only hosting targets. (`@dereekb/dbx-cli`)

## Migration to v14.35.0 — post-login return URL

### Check

- On by default for every app using provideDbxAppAuth / provideDbxAppAuthRouter: the built-in auth guards (enableHasAuthStateHook, enableHasAuthRoleHook, enableIsLoggedInHook) store the requested URL in sessionStorage under 'dbx.auth.returnUrl', and the loggedIn effect now calls goToReturnUrlOrApp() instead of goToApp(). Opt out with returnUrl: false. Give each app a distinct returnUrl.storageKey when several dbx apps share one origin. (`@dereekb/dbx-core`)
- DbxAppAuthRouterService now injects DbxAuthService and DbxAppAuthReturnUrlService. Tests that construct DbxAppAuthRouterService must provide a DbxAuthService (with authUserState$ and onLogOut$) and a DbxRouterService with transitions$ and params$. (`@dereekb/dbx-core`)
- DbxUIRouterService.go() now treats a string ref that starts with '/' as an in-app URL and navigates it with urlService.url() (resolving once handed off), instead of passing it to StateService.go() where it silently failed. Auth hook redirectTo SegueRefs now also pass their refOptions to $state.target. (`@dereekb/dbx-core`)

### Adopt

- Declare the return param (?target) on the login state, on any alias state the defaultRedirectTarget goes through, and on the onboarding state, so the target shows in the URL and survives a new tab. Replace hard-coded post-onboarding navigation (go('app')) with DbxAppAuthRouterService.goToReturnUrlOrApp(). (`@dereekb/dbx-core`)

### New

- New API: toSafeAuthReturnUrl, DbxAppAuthReturnUrl, DbxAppAuthReturnUrlConfig, DBX_APP_AUTH_RETURN_URL_CONFIG_TOKEN, DbxAppAuthReturnUrlService, defaultDbxAppAuthReturnUrlStorage, DbxAppAuthRouterService.goToReturnUrlOrApp(), AuthTransitionHookConfig.shouldCaptureReturnUrl, authTransitionRequestedUrl, readAuthTransitionReturnUrlParam, isUrlSourcedAuthTransition, and the returnUrl option on ProvideDbxAppAuthRouterConfig. (`@dereekb/dbx-core`)

## Migration to v14.35.0 — auth emulator through localhost

### Check

- The web app now reaches the Auth emulator at `localhost` when the configured emulator host is `0.0.0.0`. Change a Content-Security-Policy or a test that names `http://0.0.0.0:<auth port>`, or set `allow0000ToLocalhost: false` in the emulators config to keep the old address. (`@dereekb/dbx-firebase`)
  - Applies to: apps whose emulators config uses the host 0.0.0.0
  - Why: browsers partition the emulator iframe's storage when it is not same-site with the app, and getRedirectResult() then returns null

## Migration to v14.35.0 — .env.prod overrides CI values

### Check

- Delete every secret and placeholder secret from `.env.prod` and `.env.staging`, and keep only plain values there. The deploy copies the file beside the generated `.env` and the Firebase CLI loads it last, so any key in it replaces the value CI set. (`@dereekb/dbx-components-cli`)
  - Applies to: apps that keep a .env.prod or .env.staging with a secret, token or API key in it

### Adopt

- Copy `assertHasNoShadowedEnvironmentValues` and its call from the new `make-env.js` template. The build then stops when a key in `.env.<specifier>` contradicts the environment's `KEY_PROD` or `KEY_prod` value. (`@dereekb/dbx-components-cli`)
  - Applies to: apps with their own make-env.js

<!-- /migration-notes:14.35.0 -->

<!-- migration-notes:14.34.0 -->

## Migration to v14.34.0 — notification settings card grid

### Check

- The notification settings list grid layout now renders labelled On/Off/Default buttons in 112px columns inside outlined group cards (was icon-only 56px). Apps that set --dbx-firebase-notification-settings-cell-width or style the old icon-only cells should re-check the layout. (`@dereekb/dbx-firebase`)
- The notification settings list grid layout no longer has column headers or fixed 56px icon-button columns: each row shows an even grid of labelled method buttons (method + state) inside outlined group cards. --dbx-firebase-notification-settings-cell-width is gone; use --dbx-firebase-notification-settings-cell-min-width (96px) for the minimum button width. Apps styling the old icon cells or .dbx-firebase-notification-settings-column-header should re-check. (`@dereekb/dbx-firebase`)

### Adopt

- DBX_FIREBASE_NOTIFICATION_SETTINGS_FORCED_CELL_ICON, DbxFirebaseNotificationSettingsListColumn and dbxFirebaseNotificationSettingsListColumns are deprecated (no longer used by the list); stop importing them. (`@dereekb/dbx-firebase`)

### New

- New exports DBX_FIREBASE_NOTIFICATION_SETTINGS_GRID_ON_ICON, _GRID_ON_STYLE, _GRID_OFF_STYLE, _GRID_FORCED_TEXT; dbxFirebaseNotificationSettingsListGroupDelegate() now sets appearance 'card'. (`@dereekb/dbx-firebase`)
- New exports DBX_FIREBASE_NOTIFICATION_SETTINGS_GRID_ON_STYLE, _GRID_OFF_STYLE, _GRID_FORCED_TEXT, _GRID_UNAVAILABLE_TEXT and DbxFirebaseNotificationSettingsListViewItemCell.stateLabel; dbxFirebaseNotificationSettingsListGroupDelegate() now sets appearance 'card'. (`@dereekb/dbx-firebase`)

## Migration to v14.34.0 — notification delivery settings pits

### Check

- dbx-firebase-notification-user-settings-delivery now wraps each delivery method's switch and its panel (phone number for texts, push devices) in a dbx-content-pit, with the panel directly under its switch. Apps that styled or positioned these panels around the old flat layout should re-check. (`@dereekb/dbx-firebase`)

### New

- New exported types DbxFirebaseNotificationUserSettingsDeliveryMethodSwitchView and DbxFirebaseNotificationUserSettingsDeliverySection. (`@dereekb/dbx-firebase`)

## Migration to v14.34.0 — notification settings card chips

### Check

- dbx-firebase-notification-settings-list now draws each group as an outlined card with a tinted all-caps header band and dividers between rows in both layouts; dbxFirebaseNotificationSettingsListGroupDelegate() defaults to the 'card' appearance (pass 'default' as the second argument for plain headers). The chips layout is now an even grid of method buttons (method + state). Apps that styled the list groups, headers or chips should re-check. (`@dereekb/dbx-firebase`)

### Adopt

- The chips layout of dbx-firebase-notification-settings-list now draws outlined card groups and an even grid of method buttons (method + state). When building your own group delegate for it, pass dbxFirebaseNotificationSettingsListGroupAppearance(layout) as the second argument of dbxFirebaseNotificationSettingsListGroupDelegate() so chips groups get the 'card' header band; dbx-firebase-notification-user-settings does this already. (`@dereekb/dbx-firebase`)

### New

- New exports dbxFirebaseNotificationSettingsListGroupAppearance(), DBX_FIREBASE_NOTIFICATION_SETTINGS_CHIP_FORCED_TEXT, DBX_FIREBASE_NOTIFICATION_SETTINGS_CHIP_UNAVAILABLE_TEXT, DbxFirebaseNotificationSettingsListViewItemCell.stateLabel, and an optional appearance parameter on dbxFirebaseNotificationSettingsListGroupDelegate(). (`@dereekb/dbx-firebase`)

## Migration to v14.34.0 — notification settings list layout and cell mode

### Check

- A custom `DbxFirebaseNotificationSettingsListDelegate` keeps rendering grid/tristate unless it implements the new optional `layoutSignal` / `cellModeSignal`; verify that is what you want. (`@dereekb/dbx-firebase`)

### Adopt

- For labelled on/off toggle chips with no selectable Default state, set `userSettings: { listLayout: 'chips', cellMode: 'onOff' }` in the app's dbx-firebase config (or the same two fields on the page's `[config]`). In `onOff` every toggle saves an explicit value. (`@dereekb/dbx-firebase`)

### New

- `DbxFirebaseNotificationUserSettingsConfig` gains `listLayout?: 'grid' | 'chips'` and `cellMode?: 'tristate' | 'onOff'`; `DbxFirebaseNotificationSettingsListDelegate` gains optional `layoutSignal` / `cellModeSignal`. Also new: `dbxFirebaseNotificationSettingsCellEffectiveValue()`, `dbxFirebaseNotificationSettingsCellRotatingButtonConfig()`, and the exported hint-part constants. (`@dereekb/dbx-firebase`)

## Migration to v14.34.0 — notification settings texting number prefill

### Adopt

- Apps with a phone number on the user's profile can set prefillTextPhoneNumber: true in their notification user settings config and pass the profile phone as textPhoneNumberPrefill so the texting number is pre-filled instead of only shown as a placeholder. (`@dereekb/dbx-firebase`)

### New

- DbxFirebaseNotificationUserSettingsConfig gains prefillTextPhoneNumber (default false) and textPhoneNumberPrefillHint; the store config accepts a textPhoneNumberPrefill observable. With the flag on and no saved texting number, the phone field starts filled in (prefill observable, else the auth phone number) and shows a hint; nothing is saved until the user presses Save. (`@dereekb/dbx-firebase`)

## Migration to v14.34.0 — notification settings copy options

### Check

- DbxFirebaseNotificationUserSettingsStore.hint$ is now Observable<Maybe<string>> (undefined when settingsHint is false). Code that reads it as a string must handle undefined. (`@dereekb/dbx-firebase`)
- dbx-firebase-notification-healthcheck-view no longer renders a separate 'Push notification devices' block below the report; the device list now renders inside the report's push section under a 'Devices' label. Check any styling or tests that targeted the old block. (`@dereekb/dbx-firebase`)

### Adopt

- Set the copy fields app-wide on provideDbxFirebaseNotifications({ userSettings }) or per view on the dbx-firebase-notification-user-settings [config], e.g. { textMessagesHeader: true, textPhoneNumberLabel: 'Mobile number', textPhoneNumberSaveText: 'Save number', settingsHint: false, noUnsavedChangesStatus: true, deliveryCheckDescription: true }. (`@dereekb/dbx-firebase`)

### New

- DbxFirebaseNotificationUserSettingsConfig gains textMessagesHeader, textPhoneNumberLabel, textPhoneNumberSaveText, settingsHint, noUnsavedChangesStatus, unsavedChangesStatus, deliveryCheckButtonText and deliveryCheckDescription. The opt-in ones take DbxFirebaseNotificationUserSettingsOptionalText (string | boolean): a string is the text (empty hides it), true uses the dbx-firebase default wording, false hides it. Also new: the DEFAULT_DBX_FIREBASE_NOTIFICATION_* copy constants, DEFAULT_NOTIFICATION_HEALTH_CHECK_DIALOG_BUTTON_TEXT, dbxFirebaseNotificationUserSettingsOptionalText(), dbxFirebaseNotificationUserSettingsPhoneForgeField(), label on DbxFirebaseNotificationUserSettingsPhoneFormConfig, the store's textMessagesHeader$ / textPhoneNumberLabel$ / textPhoneNumberSaveText$ / deliveryCheckButtonText$ / deliveryCheckDescription$ / saveStatus$ selectors, and methodFooterTemplates on dbx-firebase-notification-healthcheck. (`@dereekb/dbx-firebase`)

<!-- /migration-notes:14.34.0 -->

<!-- migration-notes:14.33.0 -->

## Migration to v14.33.0 — loading timeout reload widget

### Check

- To keep a custom view for the code, register it as before: `register({ code: DBX_LOADING_TIMEOUT_ERROR_CODE, errorComponentClass })` replaces the default because `override` defaults to `true`. Register `errorComponentClass: null` to fall back to the plain `dbx-error` view. (`@dereekb/dbx-web`)
- `DbxErrorWidgetService.getErrorWidgetIdentifiers()` now also returns `DBX_LOADING_TIMEOUT_ERROR_CODE`. (`@dereekb/dbx-web`)

### Adopt

- If your app registered its own inline widget for a loading-timeout code, emit `DBX_LOADING_TIMEOUT_ERROR_CODE` instead (for example `loadingTimeoutError()`), then delete your widget and its `DbxErrorWidgetService.register()` call. (`@dereekb/dbx-web`, `@dereekb/rxjs`)

### New

- `DBX_LOADING_TIMEOUT_ERROR_CODE`, `DBX_LOADING_TIMEOUT_ERROR_MESSAGE` and `loadingTimeoutError(message?)`: a generic error code for a loading state that stayed loading too long, and a factory for its `ReadableErrorWithCode`. Emit it with `errorResult(loadingTimeoutError())`; spread it to attach `data`. (`@dereekb/rxjs`)
- `<dbx-error-reload>` (`DbxErrorReloadComponent`): an error message with a stroked Reload button below it. Inputs: `message`, `icon`, `buttonText`, `buttonIcon`, `config`, and `reloadHandler`, a `Work` the button runs through a `dbxAction` so it shows its working state. Without `reloadHandler` the button reloads the page. Put it in a `dbx-loading` `[error]` slot (`<dbx-error-reload error …>`) to retry one gate. (`@dereekb/dbx-web`)
- `DbxLoadingTimeoutErrorWidgetComponent` is registered by default in `DbxErrorWidgetService` for `DBX_LOADING_TIMEOUT_ERROR_CODE`. Every `dbx-error` / `dbx-loading` that shows that code renders the message with an `hourglass_disabled` icon and a Reload button (full page reload). (`@dereekb/dbx-web`)

## Migration to v14.33.0 — Firestore persistence default

### Check

- Firestore no longer turns on IndexedDB persistence by default. An app that set none of `firestorePersistence`, `enableIndexedDbPersistence` or `enableMultiTabIndexedDbPersistence` got the IndexedDB cache with the multi-tab manager; it now gets the memory cache. Effect: a fresh tab's first read no longer waits on another tab's lease, but reloads read from the server and offline reads are limited to the session. To keep the old behaviour, set `firestorePersistence: 'multi-tab'`. Apps already on `enableIndexedDbPersistence: false` see no change. (`@dereekb/dbx-firebase`)

## Migration to v14.33.0 — firestorePersistence

### Adopt

- Replace `enableIndexedDbPersistence` / `enableMultiTabIndexedDbPersistence` with `firestorePersistence: 'off' | 'single-tab' | 'multi-tab'`. The `enableIndexedDbPersistence: false` + `enableMultiTabIndexedDbPersistence: true` pair is `'off'`; the multi-tab flag never did anything there. (`@dereekb/dbx-firebase`)

## Migration to v14.33.0 — Document store loading states

### Check

- A store whose input cannot resolve (for example a parent-linked store whose parent has no key) now emits `hasRef$` `false`, `currentExists$` `false`, and loading states; before, it emitted nothing. On a re-key or `clearRefs()`, the loading states go to loading at once instead of replaying the previous document's snapshot; during that time `exists$` / `currentExists$` are `false`, and `data$` no longer replays the previous document's data. A cleared parent now clears the child's document. (`@dereekb/dbx-firebase`)

## Migration to v14.33.0 — LockSetComponentStore destroy

### Check

- Once the lock set releases after `ngOnDestroy()`, the store now also completes as a ComponentStore: `state$` completes, `destroy$` emits, and effects and updaters stop. Document stores release their Firestore listener, and collection stores destroy their loader. Check any subclass that keeps using the store after destroy. (`@dereekb/dbx-core`)
- Once the lock set releases after ngOnDestroy(), the store now also completes as a ComponentStore: state$ completes, destroy$ emits, and effects and updaters stop. Document stores release their Firestore listener and collection stores destroy their loader. Subclasses overriding _destroyNow() should still call super._destroyNow(). (`@dereekb/dbx-core`)

## Migration to v14.33.0 — waitForServerSnapshot

### New

- Document stores accept waitForServerSnapshot: 'missing' | 'all' | { hold, timeout } (state or setWaitForServerSnapshot). It holds cached snapshots as loading until the server answers; the default timeout is 10 s counted from the first cached snapshot. DocumentSnapshot gains an optional metadata field (fromCache, hasPendingWrites), and snapshotStream(mode, options?) / accessor.stream(options?) accept includeMetadataChanges. The waitForServerSnapshot() rxjs operator is exported from @dereekb/firebase. (`@dereekb/firebase`, `@dereekb/dbx-firebase`)

## Migration to v14.33.0 — external connections auth-role connect rule

### Check

- If the app overrode `isAdminInAuthRoleSet` to show `adminOnly` rows to more users, set `adminRule` instead. If the app's external-connection admin is not `AUTH_ADMIN_ROLE`, set `adminRule` on both configs in the same change that moves handlers to `authRoles`, or its admins are refused. `isAdmin` on the assert and rows inputs is deprecated/optional and behaves as before when passed without `authRoles` (a provider with its own `canConnect` is refused). The registry now also throws at startup on `canConnect` + `signIn`. `UserExternalConnectionResolvedProviderPolicy` gained required `canConnect` / `connectRule`: a hand-built stub must add them or use `resolveUserExternalConnectionProviderPolicy()`. (`@dereekb/firebase-server/model`, `@dereekb/dbx-firebase`)
  - Applies to: apps with an `adminOnly` or `canConnect` external connection provider
  - Why: `adminOnly` now means the app-wide `adminRule`, which admits only AUTH_ADMIN_ROLE unless the app sets it

### Adopt

- 1) Declare once in the shared -firebase component: `export const appUserExternalConnectionAdminRule = userExternalConnectionAuthRoleRule({ roles: APP_ADMIN_ROLE })`. 2) Server: `appUserExternalConnectionModuleMetadata({ …, adminRule })`, keep `adminOnly: true` on policies. 3) Handlers: `authRoles: authRolesInRequest(request)` instead of `isAdmin` in read:authorizeState, read:data, update:data; use `isUserExternalConnectionProviderConnectableFunction({ oauthRegistry, policyRegistry, authRoles })` as the data filter. 4) create: `assertHasConnectableUserExternalConnectionProvider({ oauthRegistry, policyRegistry, authRoles: authRolesInRequest(request) })`. 5) Mint: `useFactory: (authService) => userExternalConnectionTokenAuthRolePredicate({ authService, canMint: appUserExternalConnectionAdminRule })`. 6) Web: `provideDbxFirebaseExternalConnections({ …, adminRule })` and restore `adminOnly: true` on rows for the chip. See the demo (`demoUserExternalConnectionAdminRule`). (`@dereekb/firebase`, `@dereekb/firebase-server/model`, `@dereekb/dbx-firebase`)
  - Applies to: apps with their own UserExternalConnection handlers
  - Why: `isAdmin` on the assert and rows inputs is deprecated

### New

- v14.33.x: `UserExternalConnectionAuthRoleRule` (`({ providerType, authRoles }) => boolean`), a sync rule over the caller's auth roles shared by server and web. Build with `userExternalConnectionAuthRoleRule({ roles, mode? })` (any of `roles` by default, `mode: 'all'` for every one; empty `roles` throws; a single string is one role). `defaultUserExternalConnectionAdminRule` admits `AUTH_ADMIN_ROLE`. Also `UserExternalConnectionProviderAccess` (`adminOnly`, `canConnect`), `userExternalConnectionProviderConnectRule()` and `isUserExternalConnectionConnectAllowed()`. (`@dereekb/firebase`)
- v14.33.x server: policy `canConnect` (wins over `adminOnly`); `appUserExternalConnectionModuleMetadata({ adminRule })` / `userExternalConnectionProviderPolicyRegistry(policies, { adminRule })` define who 'admin' means for `adminOnly` (default `AUTH_ADMIN_ROLE`); resolved policy `canConnect` + effective `connectRule`; `AssertUserExternalConnectionProviderConnectableInput.authRoles` with `authRolesInRequest(request)`; `isUserExternalConnectionProviderConnectable()`, `isUserExternalConnectionProviderConnectableFunction()` (read:data filter), `isUserExternalConnectionConnectAllowedByPolicy()`; `hasConnectableUserExternalConnectionProvider()` / `assertHasConnectableUserExternalConnectionProvider()` create gate (403 FORBIDDEN); `userExternalConnectionTokenAuthRolePredicate({ authService, canMint })` standard mint predicate (live roles once; requires canMint AND connectRule). (`@dereekb/firebase-server`, `@dereekb/firebase-server/model`)
- v14.33.x web: `DbxFirebaseExternalConnectionProvider.canConnect`, `DbxFirebaseExternalConnectionsConfig.adminRule` (`provideDbxFirebaseExternalConnections({ adminRule })`), `DbxFirebaseExternalConnectionRowsInput.authRoles` / `.adminRule`. `adminOnly` now means 'gated by the app adminRule' and still shows the 'Admin Only' chip; the connections list no longer consults `DbxFirebaseAuthService.isAdminInAuthRoleSet`. (`@dereekb/dbx-firebase`)

## Migration to v14.33.0 — list group card appearance

### New

- `appearance: 'card'` on a `dbxListTitleGroup` delegate, `dbx-list-section-view` or `dbx-list-section-list` draws each header as an all-caps band, with the hint beside the title and an optional detail at the right. Set the band's color and height with `--dbx-list-group-card-header-background` and `--dbx-list-group-card-header-min-height`. (`@dereekb/dbx-web`)

<!-- /migration-notes:14.33.0 -->

<!-- migration-notes:14.32.0 -->

## Migration to v14.32.0 — pojo equality primitives

### Check

- areEqualPOJOValuesUsingPojoFilter now compares primitive values directly instead of running the copying pojo filter on them (which turned every primitive into {} so true equaled false). Code that relied on the old (buggy) equal result for primitives will now see them as different. (`@dereekb/util`)

## Migration to v14.32.0 — notification box config single-flag updates

### Check

- updateNotificationUserNotificationBoxRecipientConfigIfChanged now detects a single flipped box flag (e.g. se true -> false); such NotificationUser bc updates were previously dropped silently and now save. (`@dereekb/firebase`, `@dereekb/firebase-server`)
- updateNotificationUser now saves a box config update that only flips one existing flag (e.g. se true -> false). Before, it was silently dropped. Apps whose users toggle per-box settings will see those saves take effect and get synced. (`@dereekb/firebase`, `@dereekb/firebase-server`)

## Migration to v14.32.0 — notification delivery check Run Check placement

### Check

- dbx-firebase-notification-healthcheck-view now places the Run Check button in the report header by default (was below the report). Pass [runCheckPlacement]="'footer'" (or 'both') on the view, runCheckPlacement on the dialog button/dialog config, or deliveryCheckRunCheckPlacement on the notification user settings config to keep the old layout. (`@dereekb/dbx-firebase`)

## Migration to v14.32.0 — notification delivery check counts

### New

- Each delivery method result carries ec/tc ("Turned on for N of M notifications"), shown on every method row. NotificationUserHealthCheckParams.templateTypes scopes the count; the settings component passes its visible rows automatically when showDeliveryCheckButton is on. Apps rendering the view directly may pass [templateTypes]. (`@dereekb/firebase`, `@dereekb/firebase-server/model`, `@dereekb/dbx-firebase`)

## Migration to v14.32.0 — notification delivery check out-of-date notice

### New

- NotificationUser.cuat (stamped by updateNotificationUser) and hc.v / hc.fat let notificationHealthCheckOutOfDateReason() flag stale checks; the view shows a notice under 'Last checked'. Every check stored before this release reads as out of date (VERSION) until the next full run — intended. (`@dereekb/firebase`, `@dereekb/dbx-firebase`)

## Migration to v14.32.0 — pojo-filtered equality

### Check

- areEqualPOJOValuesUsingPojoFilter no longer runs the pojo filter on primitives. Under a copying filter (filterNullAndUndefinedValues / filterOnlyUndefinedValues), differing booleans and numbers now compare unequal, as they always should have, and null/undefined no longer read as {}. Check any caller that relied on the old (wrong) equality. (`@dereekb/util`)

## Migration to v14.32.0 — saving the texting number opts the user in to texts

### Check

- Saving a phone number in `dbx-firebase-notification-user-settings` now also turns texts on (`gc.c[type].st = true`) for the view's account-level notification types that can be texted, when none of them sends texts yet. That save records `gc.tcat` and, with an `optInConfirmationBuilder`, texts the opt-in confirmation right away; before, both happened only once a type was switched on by hand. Users who already chose types keep their choices. Apps in `perBox` mode should keep per-box types out of the account-level rows (`groups` / `templateTypes` / `hiddenTemplateTypes`). Apps should also restrict `userConfigurableDeliveryMethods` on types that should never be texted, since those types would otherwise get texts turned on. (`@dereekb/dbx-firebase`)

### New

- `DbxFirebaseNotificationUserSettingsStore.textOptInTemplateTypes$` and `textPhoneNumberUpdateParams(phoneNumber)`; `dbxFirebaseNotificationUserTextPhoneNumberUpdateParams()` accepts `textOptInTemplateTypes` and reads `gc.c`. Custom phone-number save UIs should build their params through the store method to get the opt-in. (`@dereekb/dbx-firebase`)

## Migration to v14.32.0 — FCM web push (PUSH delivery method)

### Check

- Exhaustive switches over NotificationDeliveryMethodDecisionSource must handle 'not_sent_by_template_type'. PUSH is now off unless resolveNotificationUidRecipientDelivery gets templateTypeDeliveryMethods listing it. Custom NotificationSendServiceHealthCheckServices receive two new optional request fields. SendNotificationResult/SendQueuedNotificationsResult gain sendPushNotificationsResult. NOTIFICATION_HEALTH_CHECK_VERSION is now 2, so stored checks read as out of date until re-run. With no pushSendService, behaviour is unchanged (ps NO_TRY). (`@dereekb/firebase`, `@dereekb/firebase-server`)
- Exhaustive switches over NotificationDeliveryMethodDecisionSource must handle not_sent_by_template_type. Custom NotificationSendServiceHealthCheckServices receive two new optional request fields (probeTargets, acknowledgedProbeIds). NOTIFICATION_HEALTH_CHECK_VERSION is now 2, so stored checks read as out of date until re-run. With no pushSendService, behaviour is unchanged (ps NO_TRY). (`@dereekb/firebase`)

### Adopt

- To send push: list PUSH in userConfigurableDeliveryMethods (or forcedDeliveryMethods) of the template types that should push; wire pushSendService: notificationPushSendService({ context, sender: fcmHttpV1SenderForFirebaseAdminApp(app), baseUrl }) into the app's NotificationSendService factory; add the three device handlers (register/update pass request.auth.uid as actingUid; roles 'update'); schedule cleanupStaleNotificationPushDevices; enable the Cloud Messaging API + Web Push certificate. The browser half ships in a later release. (`@dereekb/firebase`, `@dereekb/firebase-server`)
- To send push: (1) list PUSH on the template types that should push; (2) wire pushSendService (notificationPushSendService({ context, sender: fcmHttpV1SenderForFirebaseAdminApp(app), baseUrl })) into the app's NotificationSendService factory; (3) add the three NotificationUser device handlers (register/update self-only, remove owner-or-admin); (4) schedule cleanupStaleNotificationPushDevices; (5) complete the per-project console setup (dbx-push-notifications ref, setup doc). The browser half ships in a later release. (`@dereekb/firebase`, `@dereekb/firebase-server`)

### New

- NotificationUser.pd/pdc, Notification.psr, NotificationMessage.pushContent + resolveNotificationMessagePushContent, notificationUser update specifiers registerPushDevice/updatePushDevice/removePushDevice, healthCheck probeTargets/acknowledgedProbeIds, FcmNotificationHealthCheckIssueCode, notificationUsersWithPushDevicesQuery, notificationTemplateTypeInfoSendsPush. (`@dereekb/firebase`)
- fcmHttpV1Sender / fcmHttpV1SenderForFirebaseAdminApp (FCM HTTP v1 to FIDs with the Admin app credential; no firebase-admin 14 needed). /model: pushSendService, notificationPushSendService, ignoreSendNotificationPushSendService, NotificationServerActions.registerNotificationUserPushDevice/updateNotificationUserPushDevice/removeNotificationUserPushDevice/cleanupStaleNotificationPushDevices. /test: memoryFcmSender. (`@dereekb/firebase-server`)
- NotificationUser.pd/pdc, Notification.psr, NotificationMessage.pushContent, the registerPushDevice/updatePushDevice/removePushDevice NotificationUser specifiers, healthCheck probeTargets/acknowledgedProbeIds, FcmNotificationHealthCheckIssueCode, notificationUsersWithPushDevicesQuery. (`@dereekb/firebase`)
- fcmHttpV1Sender / fcmHttpV1SenderForFirebaseAdminApp (FCM HTTP v1 REST sender, FID targets on firebase-admin 13); /model: pushSendService, notificationPushSendService, ignoreSendNotificationPushSendService, the register/update/removeNotificationUserPushDevice actions, cleanupStaleNotificationPushDevices; /test: memoryFcmSender. Agent docs ship as the dbx-push-notifications package ref. (`@dereekb/firebase-server`)

## Migration to v14.32.0 — external connection allowed extra scopes

### Check

- A hand-built UserExternalConnectionResolvedProviderPolicy (a test fake, or a custom UserExternalConnectionProviderPolicyRegistry) must now include allowedExtraScopes ([] keeps today's behavior). A custom OAuth service that implements isReadOnlyScope is now checked against its policy's allowedExtraScopes at startup. (`@dereekb/firebase-server`)

### Adopt

- To let msgraph-cli read Teams channel messages: (1) add allowedExtraScopes: [MICROSOFT_GRAPH_CHANNEL_MESSAGE_READ_SCOPE] (or 'ChannelMessage.Read.All') to the Microsoft provider policy; (2) deploy; (3) only then have a tenant admin grant just that scope organization-wide (packages/microsoft/SETUP.md). Granting first refuses every connect and, after each connection's next token refresh, every mint (403 SCOPE_FORBIDDEN). (`@dereekb/firebase-server`)

### New

- UserExternalConnectionProviderPolicy.allowedExtraScopes: provider scopes the connect's over-grant check ignores and every providerScopes token-mint ceiling counts as inside. For READ-ONLY scopes an organization grants tenant-wide (e.g. Microsoft ChannelMessage.Read.All). Defaults to [] (behavior unchanged). Also new: the optional isReadOnlyScope?() provider hook on AbstractUserExternalConnectionOAuthService, and assertUserExternalConnectionAllowedExtraScopesReadOnly(), which userExternalConnectionOAuthProviderRegistry() runs at startup. (`@dereekb/firebase-server`)
- isMicrosoftGraphReadOnlyScope(): true for Graph scopes whose operation is Read / ReadBasic / ReadFor… (and the OIDC scopes). The Microsoft OAuth adapter implements isReadOnlyScope with it, so a write-capable Graph scope (ReadWrite, Send, Create, Manage, …) in allowedExtraScopes fails app startup. (`@dereekb/microsoft`, `@dereekb/firebase-server`)

## Migration to v14.32.0 — microsoft planner read

### Check

- MICROSOFT_GRAPH_READ_SCOPES (and so the Read + Write preset) now includes Tasks.Read. Mint ceilings built from the constants widen; existing connections keep minting. Each existing connection must reconnect once at its current level (its preset chip disappears until then), then run `msgraph-cli auth token-source refresh`. Add delegated Tasks.Read to the Entra app's API permissions. (`@dereekb/firebase`, `@dereekb/dbx-firebase`)

### Adopt

- Apps with custom Microsoft presets add Tasks.Read to gain msgraph-cli planner. (`@dereekb/firebase`)

### New

- New graph.planner.api (Planner types, MICROSOFT_GRAPH_PLANNER_READ_SCOPE, isMicrosoftGraphPlannerReadScopeGranted, request builders, listMyPlannerTasks, loadPlannerPlanContext, microsoftGraphPlannerTaskSummary and helpers) and msgraph-cli `planner tasks|task|plans|plan` (read only, Tasks.Read). (`@dereekb/microsoft`)

## Migration to v14.32.0 — Notification SMS allowlist (texts only for SMS-ready template types)

### Required

- List TEXT on every template type that should text: `userConfigurableDeliveryMethods: [...DEFAULT_USER_CONFIGURABLE_NOTIFICATION_DELIVERY_METHODS, NotificationDeliveryMethod.TEXT]`. A type that does not list it never texts again. The runtime unlisted-delivery-methods warning and `dbx_notification_m_validate_app` name every type whose factory returns `textContent` without listing TEXT. (`@dereekb/firebase`)
- A template type with `onlyTextExplicitlyEnabledRecipients: false` that does not list TEXT now throws when the record is built (`assertNotificationTemplateTypeInfo`). (`@dereekb/firebase`)
- Code that calls `expandNotificationRecipients` directly and expects texts (or push) must pass `templateTypeDeliveryMethods`; unset now means no texts. (`@dereekb/firebase-server`)

### Check

- `DEFAULT_USER_CONFIGURABLE_NOTIFICATION_DELIVERY_METHODS` is now `[EMAIL, NOTIFICATION_SUMMARY]`, so lists that spread it lose TEXT. `Notification.ots: false`, `explicitOptInTextSmsSendOnly`, a listed recipient's `st: true` and message-function global recipients no longer text a type that is not SMS-ready; its `ts` ends `NO_TRY`. Stored `st`/`sd` flags are kept and resume texting if the type later lists TEXT. (`@dereekb/firebase`)
- `gc.tcat` and the opt-in confirmation text only count an opt-in to an SMS-ready type. (`@dereekb/firebase-server`)
- Settings columns drop methods no shown template type lists. `dbxFirebaseNotificationSettingsDeliveryMethods()` now takes `{ ...config, typeInfos }`, and `cliNotificationDeliveryMethods()` reads the config's `templateTypeInfoRecord`. (`@dereekb/dbx-firebase`, `@dereekb/dbx-cli`)
- `NOTIFICATION_HEALTH_CHECK_VERSION` is now 3, so stored checks read as out of date until re-run. For TEXT and PUSH the delivery check reports a method the checked types are not sent by as a single SKIPPED finding (`METHOD_DISABLED_FOR_TEMPLATE` with `notSentByTemplateType`, or the new `METHOD_NOT_SENT_BY_ANY_TEMPLATE` for the default type), with no test message. (`@dereekb/firebase`)

### Adopt

- Give each SMS-ready type a short `textContent` with a deep link (Twilio otherwise falls back to `content`). Apps with no SMS-ready type can drop `hiddenDeliveryMethods: [NotificationDeliveryMethod.TEXT]`, since the text column hides itself.

### New

- `notificationTemplateTypeInfoSendsText`, `TEMPLATE_TYPE_ALLOWLISTED_NOTIFICATION_DELIVERY_METHODS`, `applyTemplateTypeAllowlistToNotificationDeliveryMethodDecisions`, `DEFAULT_NOTIFICATION_SETTINGS_DELIVERY_METHOD_COLUMNS`, `notificationSettingsDeliveryMethodColumns`, `KnownNotificationHealthCheckIssueCode.METHOD_NOT_SENT_BY_ANY_TEMPLATE`, the `templateTypes` parameter of `hasNotificationDeliveryMethodOptIn` and the `textTemplateTypes` input of `notificationUserTextOptInConfirmationPhoneNumber`. (`@dereekb/firebase`)
- Validator rule `NOTIF_TEMPLATE_TEXT_DEFAULT_WITHOUT_TEXT_DELIVERY_METHOD`; the notification validator now reads a spread of `DEFAULT_USER_CONFIGURABLE_NOTIFICATION_DELIVERY_METHODS` as the defaults. (`@dereekb/dbx-cli`)

## Migration to v14.32.0 — list section view

### New

- New dbx-list-section-view / dbx-list-section-list: a dbx-list of collapsible sections whose content is a dbx-injection config (typically an inner dbx-list). Group values ahead of time with dbxListSectionsFactory({ sectionKeysForValue, sectionInfoForKey, contentConfigForSection }); content components read their values with injectDbxListSectionContentContext(). Use [multi]="false" for one open section at a time. (`@dereekb/dbx-web`)

## Migration to v14.32.0 — outlined dbx-list-section-view

### New

- dbx-list-section-list and dbx-list-section-view accept `appearance: 'outlined'`: each section header becomes an outlined, rounded card with a gap between cards, and the expanded content sits below it. The default 'flat' look is unchanged. (`@dereekb/dbx-web`)
- Section headers take a background from --dbx-list-section-header-background, and the groups of a section's inner list are spaced by --dbx-list-section-group-gap (default --dbx-padding-4); set it to 0 to remove the gap. (`@dereekb/dbx-web`)
- Sections carry .dbx-list-section-expanded / .dbx-list-section-collapsed. The open header can be styled with --dbx-list-section-header-expanded-background, --dbx-list-section-header-expanded-color and (outlined) --dbx-list-section-header-expanded-outline-color; all default to the regular header styling. (`@dereekb/dbx-web`)

## Migration to v14.32.0 — accordion panel outline

### Check

- dbx-list-accordion-view panels now show a 1px outline ring (--dbx-list-accordion-view-panel-outline-color, default --dbx-divider-color) in both themes, on top of the elevation shadow. Check accordion lists that restyle panel shadows; set the token to transparent for the previous look. (`@dereekb/dbx-web`)
- dbx-list-accordion-view panels are now flat with a 1px hairline border (--dbx-list-accordion-view-panel-outline-color, default --dbx-divider-color) instead of Material's elevation shadow. Set --dbx-list-accordion-view-panel-elevation to a shadow value (e.g. var(--mat-sys-level2), not `none`) to bring elevation back. Check accordion lists that restyle panel shadows. (`@dereekb/dbx-web`)

## Migration to v14.32.0 — FCM web push client

### Check

- DbxFirebaseAuthService.logOut() is now async: it awaits the registered before-logout hooks, then signs out. Callers that relied on sign-out completing synchronously, and custom fakes of DbxFirebaseAuthService, should await it or return a Promise. (`@dereekb/dbx-firebase`)
- With push configured, the notification settings show a PUSH column and switch by default; apps that set deliveryMethods or switchableDeliveryMethods explicitly must add PUSH themselves. logOut() now awaits before-logout hooks (capped at 5 s). The delivery check sends probeTargets / acknowledgedProbeIds for PUSH. DbxFirebaseNotificationUserSettingsDeliveryMethodSwitch gains awaitingPushDevice (tests comparing switch objects need it). (`@dereekb/dbx-firebase`)

### Adopt

- To enable web push, add the `assets/dbx-firebase-messaging-sw.js` asset from @dereekb/dbx-firebase at the app root (output '/'), add a no-cache header for /dbx-firebase-messaging-sw.js in firebase.json hosting, and set vapidKey plus notifications.push in the app config. (`@dereekb/dbx-firebase`)
- To turn on browser push: (1) set firebase.vapidKey per environment from each Firebase project's Web Push certificate; (2) pass push: { optInTemplateTypes, handlers? } to provideDbxFirebaseNotifications, with enabled: false on preview builds; (3) add the asset entry { glob: 'dbx-firebase-messaging-sw.js', input: 'node_modules/@dereekb/dbx-firebase/assets', output: '/' }; (4) add a firebase.json no-cache header for /dbx-firebase-messaging-sw.js; (5) place dbx-firebase-push-notification-enable-button or -prompt at high-intent moments. The server half (pushSendService, the device handlers) must already be wired. See dbx-claude-ref dbx-push-notifications doc client. (`@dereekb/dbx-firebase`)

### New

- New push module: provideDbxFirebaseNotifications({ push }), DbxFirebaseAppOptions.vapidKey, DbxFirebasePushDeviceService, DbxFirebasePushNotificationService, the push enable-button / prompt / device-status / device-list components, and browserAgentInfoLabel(). (`@dereekb/dbx-firebase`, `@dereekb/browser`)
- Services DbxFirebasePushDeviceService, DbxFirebasePushNotificationService, DbxFirebaseMessagingService; config provideDbxFirebaseNotifications({ push }) and DbxFirebaseAppOptions.vapidKey; components dbx-firebase-push-notification-{item-view,enable-button,prompt,device-status,device-list}; the @dereekb/dbx-firebase/assets/dbx-firebase-messaging-sw.js worker; NotificationUserDocumentStore.registerPushDevice / updatePushDevice / removePushDevice; DbxFirebaseAuthService.registerBeforeLogOutHook. (`@dereekb/dbx-firebase`)
- browserAgentInfoLabel() builds a readable device label such as 'Chrome on macOS'. (`@dereekb/browser`)

## Migration to v14.32.0 — dev-server Nx state pre-launch

### Check

- A project on the dbx-claude supervisor recipe should replace `serve.preLaunch: ["npx", "nx", "reset", "--onlyWorkspaceData"]` with `["node", "--disable-warning=ExperimentalWarning", "tools/scripts/prepare-container-nx-state.mjs", "--container", "<api>-server"]`. Copy `tools/scripts/prepare-container-nx-state.mjs` from the dbx-components-cli root templates (`setup validate` lists it as missing until then), and make the same swap on `serve-server.sh`'s fallback line. The container trusts the host build's cache only when `nx.json` pins `cacheDirectory` into the checkout, as dbx-components does. Without that pin the script only clears stale task rows. (`@dereekb/dbx-components-cli`)
- After an Nx upgrade, re-check the `<machine-id>-v<N>.db` naming and the `running_tasks` / `task_invocations` / `cache_outputs` / `task_details` tables `prepare-container-nx-state.mjs` relies on.

## Migration to v14.32.0 — dev-server container Nx state prep

### Adopt

- Projects on the dbx-claude serve supervisor should replace `serve.preLaunch: ["npx", "nx", "reset", "--onlyWorkspaceData"]` with `["node", "--disable-warning=ExperimentalWarning", "tools/scripts/prepare-container-nx-state.mjs", "--container", "<api>-server"]`. Copy `tools/scripts/prepare-container-nx-state.mjs` from the dbx-components-cli root templates (`setup validate` lists it as missing until you do), and make the same swap on `serve-server.sh`'s plain-docker fallback line. The container trusts the host build's cache only when nx.json pins `cacheDirectory` into the checkout; without that pin the script only clears stale task rows. After an Nx upgrade, re-check the `<machine-id>-v<N>.db` naming and the running_tasks / task_invocations / cache_outputs / task_details tables the script relies on. (`@dereekb/dbx-components-cli`)

## Migration to v14.32.0 — firebase auth error codes

### Check

- FirebaseAuthError.code is now FirebaseAuthErrorCode (SuggestedString of known codes) instead of the `${string}/${string}` template literal; code that assigned it to a FirebaseErrorCode-typed value may need a cast. (`@dereekb/firebase`)

### New

- New constants FIREBASE_AUTH_INVALID_CREDENTIAL_ERROR, FIREBASE_AUTH_TOO_MANY_REQUESTS_ERROR, FIREBASE_AUTH_USER_DISABLED_ERROR, FIREBASE_AUTH_INVALID_EMAIL_ERROR and type FirebaseAuthErrorCode; firebaseAuthErrorToReadableError now returns specific messages for them. (`@dereekb/firebase`)

<!-- /migration-notes:14.32.0 -->

<!-- migration-notes:14.31.0 -->

## Migration to v14.31.0 — exactOptionalPropertyTypes support

### Check

- LimitDateTimeInstance.dateRange() no longer includes start/end keys that are undefined; fetchJson request init uses body: null instead of undefined. Check any toStrictEqual assertions on these values. (`@dereekb/util`, `@dereekb/date`)
- sanitizeDbxDialogContentConfig no longer sets panelClass: undefined when no panelClass is given, so a MAT_DIALOG_DEFAULT_OPTIONS.panelClass now applies to those dialogs. (`@dereekb/dbx-web`)
- DbxTableViewDelegate.columnFooter is now an optional property instead of an optional method; object-literal delegates are unaffected, class implementations with narrower parameter types may need adjusting. (`@dereekb/dbx-web`)
- SetOptionsMerge.merge is now optional (`merge?: boolean`) to match the Firestore SDKs; code that relied on it being a required key should still compile. (`@dereekb/firebase`)
- More values leave a key out instead of setting it to `undefined`: the props of several forge fields, `expiresAt` of `oauthResourceAuthInfoForVerifiedBearer()` and the update `sendNotification` writes. Check any `toStrictEqual` or `in` test on these values. Unset `assets` of an external connection login provider no longer overwrite the registered defaults. (`@dereekb/dbx-form`, `@dereekb/dbx-firebase`, `@dereekb/firebase-server`)

### New

- New util types PartialWithUndefined<T>, DefinedValues<T>, NonNullableValues<T>. filterUndefinedValues() now returns DefinedValues<T> (or NonNullableValues<T> with filterNull=true), and filterFromPOJO(obj) with no config returns DefinedValues<T>. (`@dereekb/util`)

## Migration to v14.31.0 — exactOptionalPropertyTypes

### Check

- `Building<T>` is now `PartialWithUndefined<Configurable<T>>`. In an app with exactOptionalPropertyTypes on, a value typed `Building<T>` no longer assigns to a strict `T`/`Maybe<T>` input (seen as an Angular template error); type it `Configurable<T>` when every key of T is optional. Apps without the flag see no change. (`@dereekb/util`)

### Adopt

- dbx-components now compiles with exactOptionalPropertyTypes. Inbound config/input types accept an explicit `undefined` (`foo?: T | undefined`), except configs the library spreads over defaults, which stay strict on purpose. Apps can enable the flag in tsconfig.base.json; it also silences SonarJS S4782 on `?: Maybe<T>`. Sweep the app with tsc flag ON vs OFF before enabling it. (`@dereekb/util`, `@dereekb/firebase`, `@dereekb/dbx-web`, `@dereekb/dbx-form`, `@dereekb/dbx-firebase`)

## Migration to v14.31.0 — @dereekb/llm pre-release API

### New

- Unreleased package; no consumer has published against it yet. New: defineLlmDecision<I, Q, D> descriptor type, maxOutputTokensByProvider / strategy defaultMaxOutputTokens, hintSchema, describeResponseSchemaHint, decision-request fields E on dispatcher hooks, fastFixMeta on miss rows, resolveLlmDefaultProviderId (/node), LLM_PROVIDER_COMPLETION_ONLY_KEYS, generic mapLlmModelSettings, isLlmSendFailureFinishReason. parseLlmQuotaMaxUsed is exported from the root (not /test); the OpenRouter decision strategy kind is 'openrouter-decisions'. (`@dereekb/llm`)

## Migration to v14.31.0 — llm pre-release API fixes

### New

- @dereekb/llm is unpublished, so no consumer migration is required. New API: the defineLlmDecision descriptor type D, LlmStrategy.defaultMaxOutputTokens with maxOutputTokensByProvider, hintSchema, the dispatcher's describeResponseSchemaHint, the decision-request fields E, fastFixMeta, resolveLlmDefaultProviderId, LLM_PROVIDER_COMPLETION_ONLY_KEYS, a generic mapLlmModelSettings, and isLlmSendFailureFinishReason. The OpenRouter decision kind is 'openrouter-decisions'. (`@dereekb/llm`)

## Migration to v14.31.0 — util extra-set removal

### Check

- @dereekb/util no longer declares extra-set as a peer dependency. An app that imported extra-set directly and relied on util's peer to install it must add extra-set to its own dependencies (pin ~3.2.3, or configure the JSR registry for 3.3+). (`@dereekb/util`)

## Migration to v14.31.0 — pickable maxPicks

### Check

- A pickable chip or list field that already sets `maxPicks` now limits the picks. At the limit the unselected items are disabled, and select-all is hidden while `maxPicks` is below the number of loaded items. (`@dereekb/dbx-form`)
  - Applies to: apps that set maxPicks on a pickable field
  - Why: maxPicks was declared before, but never read
- Pickable fields changed how they write their value: the list keeps picks that the filter hides and values that are not loaded, select-all adds or removes the visible items instead of replacing the value, `asArrayValue: false` renders a single choice, and a refused pick no longer writes the field. (`@dereekb/dbx-form`)
  - Applies to: apps that use dbxForgePickableChipField or dbxForgePickableListField
- A test that clicks a pickable chip must click its inner button, or use `MatChipOptionHarness`. The value of a chip or list option is now the item key. (`@dereekb/dbx-form`)
  - Applies to: apps with specs that click a pickable chip
- Remove `changeSelectionModeToViewOnDisabled` from pickable field props. It was never read, and it is gone from the type. (`@dereekb/dbx-form`)

### Adopt

- Replace a pick limit built from `sortItems` and `filterSelectedValues` with `maxPicks`. Add `maxLength` (and `validationMessages.maxLength`) to also refuse a longer value. (`@dereekb/dbx-form`)
  - Applies to: apps that limit the picks of a pickable field themselves

### New

- `maxPicks` on `dbxForgePickableChipField` and `dbxForgePickableListField` limits how many items can be picked. (`@dereekb/dbx-form`)

<!-- /migration-notes:14.31.0 -->

## Migration to v14.30.x — router-neutral history replace for `DbxRouterService.go()`

### New
- **`DbxRouterService.go(segueRef, options?)`** (`@dereekb/dbx-core`) takes an optional `DbxRouterServiceGoOptions`.
  `{ replace: true }` replaces the current history entry instead of adding one, so the back button skips a page that
  only redirects. `DbxUIRouterService` maps it to UIRouter's `location: 'replace'` and `DbxAngularRouterService` to
  Angular Router's `replaceUrl: true`. It is applied on top of the segue ref's `refOptions` and wins over a conflicting
  replace option there; `false` or unset leaves `refOptions` as they are. Both providers' `updateParams()` now use it,
  with no change in behavior.
- `goWithRouter(service)(route, options?)` passes the options to `go()`. The `GoWithRouter` type now matches what
  `goWithRouter()` returns, so it also accepts a router link string.

### Check
- A custom `DbxRouterService` implementation or test fake still compiles, since the parameter is optional. If it
  navigates for real, map `options.replace` to its router.

### Adopt
- Instead of putting a router's own replace option on a segue ref passed to `go()` (`refOptions: { location: 'replace' }`
  for UIRouter, `{ replaceUrl: true }` for Angular Router), call `go(segueRef, { replace: true })`. Anchors still read
  `refOptions` only.

## Migration to v14.30.x — notification short links (NotificationRedirectEntry)

### New
- **`NotificationRedirectEntry`** (`@dereekb/firebase`, identity `notificationRedirectEntry` / `nre`): the record behind a
  notification short link (`<appUrl>/s/<prefix>-<code>`). Fields: `cat`, `xat` (expires at, default 60 days), `o` (the only
  owner allowed to open it; unset means any signed-in user with the link) and `m` (target model key). It lives outside
  the Notification, so the link keeps working after the notification is cleaned up. The id's prefix is app-defined
  (lowercase letters and digits, e.g. `j` for job links) and stays readable after the entry is deleted, so an expired link
  can still fall back to a page for its kind. Helpers: `notificationRedirectEntryId`, `notificationRedirectEntryIdPrefix`,
  `isNotificationRedirectEntryId`, `isNotificationRedirectEntryExpired`, `notificationRedirectEntryShortLinkUrl`,
  `createNotificationRedirectEntryData`, `notificationRedirectEntriesExpiredQuery`.
- **Create a short link with a notification:** `CreateNotificationTemplate.redirectEntry` (`{ prefix?, m?, o?, xat?,
  expiresInDays? }`) makes `createNotificationDocument` create the entry alongside the notification (in the same
  transaction when there is one) and store its id on the item as `NotificationItem.l`. The target defaults to the item's `m`.
  One entry is shared by all recipients; give it an owner only when the notification goes to one person. Ignored for
  notification tasks and logged events.
- **Create a short link per recipient:** `notificationShortLinkFactory({ notificationRedirectEntryCollection, baseUrl,
  ownershipKeyForUid })` (`@dereekb/firebase-server/model`) returns a function a message function calls with
  `{ prefix, m, uid: inputContext.recipient.uid, xat }` to get `{ id, url, entry }`; `urlForId(item.l)` builds the url of an
  entry created with the notification.
- `cleanupSentNotifications` now also deletes expired entries; `CleanupSentNotificationsResult.notificationRedirectEntriesDeleted`.
- **Frontend** (`@dereekb/dbx-firebase`): `DbxFirebaseNotificationRedirectComponent` (`dbx-firebase-notification-redirect`),
  the short link page. It reads the id from the `key` route param, opens the entry's target page (its model type's `sref`,
  or `segueRefForEntry`), and otherwise opens the prefix's fallback page with a snackbar message (expired / missing /
  not the owner). Configure it with `provideDbxFirebaseNotifications({ redirect: { defaultFallback, prefixes, ... } })`.
  Also `NotificationRedirectEntryDocumentStore` and `DbxFirebaseModelTypesService.segueRefForKey()` / `currentInfoForKey()`.
  The page opens its target with `DbxRouterService.go(segueRef, { replace: true })`, so the back button skips the short
  link. The interim `dbxFirebaseNotificationRedirectReplaceSegueRef()` helper from pre-release builds, which set both
  routers' replace options on the segue ref, was removed.

### Required
- **Add `notificationRedirectEntryCollection` to your app's `NotificationFirestoreCollections` implementation** (it is a new
  abstract member): `notificationRedirectEntryCollection: notificationRedirectEntryFirestoreCollection(firestoreContext)`.
- **Add a `notificationRedirectEntry` entry to your model service factories** (the `NotificationTypes` union gained
  `notificationRedirectEntryIdentity`). See `notificationRedirectEntryFirebaseModelServiceFactory` in
  `components/demo-firebase/src/lib/model/service.ts`.

### Adopt (to use short links)
- Add a firestore rule so the owner can open their link and a missing entry reads as missing (see `match /nre/` in
  `firestore.rules`):
  `allow get: if request.auth != null && (resource == null || resource.data.get('o', null) == null || <owner check>); allow list: if false;`
- Add a signed-in route `/s/:key` with `DbxFirebaseNotificationRedirectComponent`, and the `redirect` config with a fallback
  page per prefix (see `SHORT_LINK_STATE` in `apps/demo` and the `redirect` block of `root.app.config.ts`).
- Request links from your notification templates (`redirectEntry`) or message functions (`notificationShortLinkFactory`), and
  put the url in the channels you want (the demo uses short links in texts only, see `notification.factory.ts` in demo-api).

## Migration to v14.28.x — McpModuleConfig.advertisedAssignmentOnlyScopes

### New
- **`McpModuleConfig.advertisedAssignmentOnlyScopes`** (`@dereekb/firebase-server/mcp`): an optional
  `readonly OidcScope[]` of provider-profile-gated scopes the MCP protected-resource document advertises anyway, so a
  dynamic-registration connector (which requests the advertised list verbatim) can ask for them at all.
  `McpWellKnownController` appends them to `scopes_supported` AFTER the `scopesSupported` filter runs, so a filter
  cannot drop them. The final list is deduplicated, so a listed scope a default profile already unlocks (as outside
  production) is not repeated. A listed scope the OIDC provider does not register (not a `claims` key) is never
  advertised, and the controller logs one warning at boot naming it. Advertising widens nothing: the consent URL
  builder still withholds a gated scope from any client whose profiles do not unlock it, so assigning the profile
  stays the switch.
- `McpScopesSupportedFilter`'s parameter is renamed `requestableScopes`, and its docs now state the input contract:
  it is `OidcProviderConfigService.clientRequestableScopesSupported`, which has ALREADY dropped the assignment-only
  scopes. The filter only narrows. Its type and behaviour are unchanged.

### Adopt
- Move any scope your `scopesSupported` filter appends (`token.cli`, `token.external`, the external-token ceilings, …)
  to `advertisedAssignmentOnlyScopes`, and keep the filter for narrowing only. Append-style filters keep working
  (the controller dedupes), but they are easy to get wrong: a keep-only predicate that names a gated scope
  (`scopes.filter((s) => … || GATED.has(s))`) keeps nothing in a deployed environment, because the gated scope is
  not in its input there. It still passes outside production, where a default profile unlocks the scope, and it
  passes any spec that feeds the filter the full claims list. See `demoMcpModuleConfigFactory` in
  `apps/demo-api/src/app/server/mcp/mcp.module.ts`, and its `mcp.module.spec.ts` for a spec that builds a real
  `OidcProviderConfigService` so the production shape is covered.

## Migration to v14.27.x — dbx-cli `docs` (the app API's docs), docs API wire contract in `@dereekb/firebase`

### New
- **`<cli> docs list | search <words..> | read <id> [section]`** on every app CLI built with `runCli` / `createCli`.
  It reads the app API's audience-gated docs (`/api/docs`) over the logged-in session and is the CLI twin of the MCP
  `search_<prefix>_documentation` tool and the `docs-read` built-in method: the same `DocsApiService`, so the same
  ranking, scope and audience checks. Markdown by default (`read` prints the raw doc), `--json` for the `{ ok, data }`
  envelope, and `--pick` / `--dump-dir` switch to JSON. `docs list --sections` lists section ids. It never uses the
  dataset cache. **Nothing to wire.**
- `CreateCliInput.disableDocs` (opt out, for an API that does not mount `docsApiModuleMetadata()`) and
  `CreateCliInput.docsCommandName` (rename the group; default `docs`).
- `createPackageRefsDocsCommand({ commandName })` and `DEFAULT_PACKAGE_REFS_DOCS_COMMAND_NAME`;
  `renderPackageRefsDocsIndexMarkdown(refs, cliName, commandName?)`.
- `@dereekb/dbx-cli`: `getApiJsonOverHttp` (an authenticated `GET <apiBaseUrl><path>` with `--verbose` / `--timeout`
  support), plus `listDocsOverHttp` / `searchDocsOverHttp` / `readDocOverHttp`, `describeDocsApiFailureSuggestion`,
  `buildDocsApiCommand`, `DEFAULT_DOCS_API_COMMAND_NAME` and `DOCS_API_NOT_AVAILABLE_ERROR_CODE`.
- `@dereekb/firebase`: `DOCS_API_SEARCH_PATH` / `DOCS_API_READ_PATH`, the query-param constants
  (`DOCS_API_SEARCH_QUERY_PARAM`, `DOCS_API_SEARCH_LIMIT_QUERY_PARAM`, `DOCS_API_READ_ID_QUERY_PARAM`,
  `DOCS_API_READ_SECTION_QUERY_PARAM`) and the path builders `docsApiSearchPath` / `docsApiReadPath`.

### Changed
- **The docs API wire contract moved from `@dereekb/firebase-server` to `@dereekb/firebase`** (`common/docs`):
  `DOCS_API_PATH`, `DocsManifestSection`, `DocsSectionSummary`, `DocsListEntry` / `DocsListResult`,
  `DocsSearchParams` / `DocsSearchResultEntry` / `DocsSearchResult`, `DocsReadParams` / `DocsReadResult`,
  `DOCS_NOT_FOUND_ERROR_CODE`, `DOCS_SECTION_NOT_FOUND_ERROR_CODE`, `DEFAULT_DOCS_SEARCH_LIMIT` and
  `MAX_DOCS_SEARCH_LIMIT`. `@dereekb/firebase-server` still re-exports them, so existing imports keep compiling;
  import them from `@dereekb/firebase` in new code. Server-only names (audiences, manifest entries, config, service,
  dynamic sources) stay in `@dereekb/firebase-server`.
- An app CLI that already registers a top-level `docs` command (for example `createPackageRefsDocsCommand`) keeps it:
  the built-in steps aside. To keep both, pass `commandName: 'refs'` to `createPackageRefsDocsCommand` or
  `docsCommandName` to `runCli`.

### Check
- Where the app sets the docs API's `requiredScope` (hellosubs: `hellosubs`, dev and staging), an env with narrowed
  scopes (hellosubs-cli's `external-token` / `msgraph-*` envs) gets a 403 `MISSING_ENDPOINT_OIDC_SCOPE_ERROR`. Its
  suggestion says to run on the main env (`--env dev`) or add the scope with `auth setup --scopes` then `auth login`.
- A doc outside the user's audiences reads as `DOCS_NOT_FOUND`, exactly like a missing one; `docs list` shows only
  readable docs.
- hellosubs-cli needs no change after the upgrade: `hellosubs-cli docs read admin/hellosubs/trello/trello-cli-setup`.

## Migration to v14.26.x — UserExternalConnectionData: encrypted per-user connection defaults

### New
- **`UserExternalConnectionData` (`/uecd`)**, a server-only model in `@dereekb/firebase-server/model`
  (`userExternalConnectionDataIdentity`). Its actions are on `UserExternalConnectionServerActions`:
  `readUserExternalConnectionData` / `updateUserExternalConnectionData` (transform-and-validate actions over the API
  params, run against the caller's `/uec` document), `readUserExternalConnectionProviderData` and
  `deleteUserExternalConnectionData`. The app module takes the data types as `dataTypes`. It stores a user's per-connection
  data (keyed provider type → data type → item key, with the reserved item key `me` for the connection's own account),
  encrypted at rest as one AES-256-GCM string. Like `uecp` it has no rules block, no model service and no `@dbxModel`,
  so it cannot be read from a client SDK, `ModelApiGetService` or `<cli> get`, and it is absent from the manifests.
  Data is kept on disconnect and unlink. `deleteAllUserExternalConnectionsForUser` deletes it along with the
  connections. `UserExternalConnectionServerActions.deleteUserExternalConnectionData({ uid })` deletes only the
  data document, for a server path such as account deletion. It never decrypts, so it also removes an unreadable
  document, and no user-callable route exposes it.
- **Data type registry** (`@dereekb/firebase`): `UserExternalConnectionDataTypeConfig` / `userExternalConnectionDataTypeConfig`
  (an arktype `valueType`, optional `normalizeItemKey`, `packFile`, `maxItems`, `maxValueBytes`),
  `userExternalConnectionDataTypeConfigLookup`, and the typed views `UserExternalConnectionDataTypings` /
  `TypedUserExternalConnectionDataMap` / `readUserExternalConnectionDataItem`. The registry fails closed: an
  unregistered provider or data type is refused. Limits default to 32 KiB per value, 50 items per data type, 256 KiB per
  document and 50 operations per update.
- **Microsoft mail signatures**: `microsoftMailSignatureUserExternalConnectionDataTypeConfig(providerType)` registers
  `mail_signature` (`{ html } | { text }`, exactly one, up to 64 KiB; item keys `me` or a lowercased sending address via
  `microsoftMailSignatureItemKey`; `.html` files pack to `{ html }`). Typings: `MicrosoftUserExternalConnectionDataTypes`.
- **Model API specifiers on `userExternalConnection`**: `read:data` (`ReadUserExternalConnectionDataParams`: optional
  `providerType` / `dataType` / `itemKey` / `keysOnly`; returns `data`, keys-only `items` and the `dataTypes` the caller
  may store) and `update:data` (`UpdateUserExternalConnectionDataParams`: `clear`, then `unset`, then `set`, in one
  transaction). Both act on the caller's own uid only, with no target `key` (see Adopt). They assert the new `data`
  role on the caller's `/uec` document, and
  apply the provider's connect policy (an `adminOnly` provider needs an admin). On MCP, `read:data` is a read method and
  `update:data` a write method whose `unset` / `clear` escalate to destructive.
- **Error codes** (`@dereekb/firebase`): `USER_EXTERNAL_CONNECTION_DATA_TYPE_NOT_ALLOWED_ERROR`,
  `..._DATA_ITEM_KEY_INVALID_ERROR`, `..._DATA_VALUE_INVALID_ERROR`, `..._DATA_TOO_LARGE_ERROR` (400) and
  `..._DATA_UNREADABLE_ERROR` (500; `update:data` with `clear: true` replaces an unreadable document). Errors carry
  paths and counts, never values.
- **Token mint `?include=data`.** `GET /api/session/external/:providerType?include=data` attaches the caller's stored data
  for that provider (`UserExternalConnectionAccessTokenResponse.data`), only after every mint gate passed. A data
  failure still returns the token. `userExternalConnectionTokenApiPath(providerType, { includeData: true })` builds the
  path. No app change is needed: the token module reads the data through the app's `UserExternalConnectionServerActions`.
- `@dereekb/nestjs`: `deriveAES256GCMEncryptionSecret` (HKDF-SHA256). The data key is derived from
  `USER_EXTERNAL_CONNECTION_ENCRYPTION_SECRET` with a versioned info label, so `uecp` ciphertext cannot be replayed as
  data. **There is no new env var.**
- **`@dereekb/dbx-cli`**: `CreateCliInput.externalConnectionData` (`CliExternalConnectionDataConfig`: `dataTypes` plus
  per-provider `adapters`), `passthroughCliExternalConnectionDataAdapter`, `summarizeCliExternalConnectionSettings`, and
  `CliExternalConnectionTokenBundle.settings`. `external-token` requests `?include=data` only for a provider with an
  adapter and forwards only the adapter's `unpack` output as `settings`. New `connection-data` command group
  (`list` / `get` / `set` / `unset` / `import`, on the everyday login). Token sources cache `settings` in their entry
  (keys only in reports) and gain `auth token-source refresh`.
- **msgraph-cli server defaults.** A token source whose bundle carries `mail_signature` settings supplies default
  signatures: `--no-signature` > `--signature-file` > the local file for that address > the server item for that
  address > none, and a shared mailbox never falls back to `me`. Server HTML is used as-is (web image URLs, no local
  embedding). `--dry-run` resolves it too, and degrades to a warning when the token source fails. New
  `msgraph-cli config export` prints the local signatures as importable settings (refusing local images).

### Adopt
- Declare the app's registry in its `-firebase` component (e.g. `DEMO_USER_EXTERNAL_CONNECTION_DATA_TYPES` with
  `microsoftMailSignatureUserExternalConnectionDataTypeConfig(<your microsoft provider type>)`) and a hand-written
  `<App>UserExternalConnectionDataTypings` interface beside it.
- Pass `dataTypes` (and optionally `dataLimits`) to the app's `UserExternalConnectionModule` config.
- Add `read:data` / `update:data` handlers (see `apps/demo-api/src/app/function/userexternalconnection/userexternalconnection.data.ts`)
  to the CRUD map's `userExternalConnection` read and update specifier handlers. They call the data actions on the
  existing `userExternalConnectionActions` getter (`UserExternalConnectionServerActions`). Grant the `data` role to the
  owner in the `userExternalConnection` role map (a full-access owner map already includes it).
- In the app CLI, pass `externalConnectionData: { dataTypes, adapters }` to `runCli`, then regenerate the API and MCP
  manifests.
- Nothing is required of an app that does not register data types: with no `dataTypes` the registry is empty and every
  write is refused.
- **No UserExternalConnection call takes a target `key` any more** (create, `read:authorizeState`, `update:disconnect`,
  `update:unlink`, `read:data`, `update:data`). Each acts on the caller's own document, from their auth, and a `key`
  sent anyway fails validation (`VALIDATION_ERROR`, "key must be undefined"), admins included. The params types no
  longer extend `InferredTargetModelParams`. `UserExternalConnectionDocumentStore` no longer sends the key. Client code
  that calls `disconnect` / `unlink` through `firebaseDocumentStoreUpdateFunction` (which injects the store's key) must
  call the function directly instead, e.g. with `firebaseDocumentStoreCrudFunction`.

## Migration to v14.26.x — external connection scope presets + token scope ceilings

### New
- **Connect-time scope presets.** A provider's OAuth config takes `scopePresets` (`{ key, label, description?, scopes }`,
  `UserExternalConnectionScopePreset` from `@dereekb/firebase`) and an optional `defaultScopePreset`, both passed through
  `userExternalConnectionOAuthServiceConfigFactory`. `assertValidConfig` rejects duplicate keys and a default that names no
  preset. `ReadUserExternalConnectionAuthorizeStateParams` gains `scopePreset` (connect mode only); the connect state
  carries it, the PKCE re-mint keeps it, and the `/authorize` route resolves it (else the default) and hands the resolved
  preset to the adapter as `UserExternalConnectionOAuthAuthorizeUrlInput.scopePreset`. An unknown key is refused there
  the same way as a bad state.
- **`assertUserExternalConnectionProviderConnectable({ scopePreset })`** refuses a preset the mounted provider does not
  declare with `USER_EXTERNAL_CONNECTION_SCOPE_PRESET_NOT_ALLOWED` (400).
- **Provider hooks** on `AbstractUserExternalConnectionOAuthService`: `normalizeScopes?(scopes)` canonicalizes scope
  strings so the token mint can compare a connection's grant with a caller's ceiling, plus `scopePresets`,
  `defaultScopePreset` and `scopePresetForKey(key)`.
- **Token scope ceilings.** `UserExternalConnectionTokenApiModuleConfig.providerScopes`
  (`{ providerType, oidcScopeCeilings: { [oidcScope]: providerScopes[] } }[]`) caps what a caller may mint by its OIDC
  scopes; the ceiling is the union over the mapped scopes it holds. The mint hands out the connection's stored token
  unchanged, and under a ceiling only when the connection's whole grant fits inside it (an unknown grant never fits). It
  never narrows a token: no provider issues one narrower than the connection's grant (Microsoft Entra accepts a scope
  subset on a refresh but still issues every consented Graph scope), so a read-only caller needs a connection made with a
  read-only preset. A non-OIDC caller, or a provider absent from `providerScopes`, gets no ceiling.
- **Token error code** (`@dereekb/firebase`): `USER_EXTERNAL_CONNECTION_TOKEN_SCOPE_FORBIDDEN_ERROR` (403): the
  connection's grant reaches past the caller's ceiling (`data: { providerType, excessScopes }`; no `excessScopes` when
  the grant is unknown), or the caller holds none of the provider's mapped OIDC scopes (`data: { providerType }`). The
  mint controller now returns the error `data` for it (and for `..._EXPORT_NOT_ALLOWED_ERROR`).
- `@dereekb/dbx-firebase`: `DbxFirebaseExternalConnectionProvider.scopePresets` (also a
  `dbxFirebaseKnownExternalConnectionProvider` override). A provider with presets gets one connect action per preset
  ("Connect: Read"), "Switch to <label>" actions once connected, and a chip with the preset its granted scopes cover
  (`DbxFirebaseExternalConnectionRow.scopePreset`). `connectToProvider(providerType, { scopePreset })`, and
  `mintAuthorizeStateForProvider` / `authorizeUrlWithStateForProvider` take a mode or an options object
  (`{ mode, scopePreset }`).
- **Over-granted connects are refused by default.** `UserExternalConnectionProviderPolicy.onOverGrant: 'block' | 'allow'`
  (default `block`) refuses a CONNECT whose code exchange granted scopes beyond what the round trip requested: nothing is
  stored, an existing connection is left as it was, and the entry is not marked `error`. Enforced only when the provider
  knows what it requested (a resolved preset, or the new overridable `requestedScopesForScopePreset()` hook on
  `AbstractUserExternalConnectionOAuthService`); connects only. New `USER_EXTERNAL_CONNECTION_OVER_GRANTED` (403,
  `userExternalConnectionOverGrantedError`) and its allowlist `USER_EXTERNAL_CONNECTION_CONNECT_REPORTABLE_ERROR_CODES`
  (`@dereekb/firebase`, read with `userExternalConnectionConnectErrorCode`).
- **Connect failure redirect params.** A refused connect returns to the failure url carrying `connectError` and
  `connectErrorProvider` (`USER_EXTERNAL_CONNECTION_CONNECT_ERROR_PARAM` / `_PROVIDER_PARAM`, built by
  `userExternalConnectionConnectFailureRedirectUrl`); other connect failures keep the bare failure url.
- **`normalizeUserExternalConnectionProviderScopes(oauthService, scopes)`** is exported from the OAuth service module; the
  connect's over-grant check and the token mint share it.
- **`packages/microsoft/SETUP.md`** documents the app registration, the "Consent on behalf of your organization" checkbox
  (it cannot be disabled — leave it unticked) and how to find and revoke tenant-wide or per-user consent.
- **`@dereekb/dbx-firebase` connect notice and refusal banner.** `DbxFirebaseExternalConnectionProvider.connectConfirm`
  (a `DbxActionConfirmConfig`, shown before Connect, a preset connect, Reconnect and "Switch to") and `connectErrorMessages`
  (copy per reported code, over `DEFAULT_DBX_FIREBASE_EXTERNAL_CONNECTION_CONNECT_ERROR_MESSAGES`), both also
  `dbxFirebaseKnownExternalConnectionProvider` overrides. `DbxFirebaseExternalConnectionService.connectFailure` (a signal),
  `handleConnectRedirectResult(url?)` (synchronous, leaves the url as is) and `clearConnectFailure()`;
  `connectToProvider` clears a recorded failure. `readExternalConnectionConnectFailureFromUrl`,
  `EXTERNAL_CONNECTION_CONNECT_ERROR_PARAM` / `_PROVIDER_PARAM` and `dbxFirebaseExternalConnectionConnectFailureReadableError`
  are exported. `provideDbxFirebaseExternalConnections({ handleConnectRedirectResult })` (default true) records the failure
  on app start, and `dbx-firebase-external-connections` renders it as a `<dbx-error>` banner above the list.
- **Microsoft default notice.** `DBX_FIREBASE_EXTERNAL_CONNECTION_MICROSOFT_PROVIDER` declares a `connectConfirm` telling
  administrators to leave "Consent on behalf of your organization" unticked, plus over-grant copy explaining how to revoke
  the extra consent. To drop the notice, spread the constant and set `connectConfirm: undefined`.
- **`@dereekb/dbx-cli` error envelope.** `CliError.serverCode` / `CliError.data` (constructed from a `CliErrorInput`), and
  the error envelope's `serverCode?` / `data?` (`CliHttpError` inherits `serverCode`). `runCliCredentialProcess` carries a
  child's `serverCode`, and `CliTokenSourceStatus` / `CliTokenSourceReport` gain `serverCode`.
- `@dereekb/dbx-cli`: `cliTokenSourceStatusError` (the error a report command throws for a failing active token source),
  `CLI_TOKEN_SOURCE_FAILED_ERROR_CODE`, `CLI_TOKEN_SOURCE_UNKNOWN_ERROR_CODE`,
  `describeExternalConnectionTokenFailureSuggestion` and `cliCollectionPickApplier` (applies `--pick` to each item of a
  collection page).

### Changed
- `AssertUserExternalConnectionProviderConnectableInput`, `UserExternalConnectionOAuthAuthorizeUrlInput`,
  `MintUserExternalConnectionConnectStateInput` and `UserExternalConnectionConnectStateActor` each gain an optional
  field; existing callers compile unchanged.
- The Microsoft adapter always requests `User.Read` beside the preset's scopes (`requestedScopesForScopePreset()`); the
  default presets' authorize urls are unchanged, while a custom preset without `User.Read` now also requests it.
- `external-token` failures print the server's code as `serverCode` (`code` is unchanged), and their suggestions are
  handoff-aware: a handoff credential is told to re-mint through the MCP CLI token tool, never to run `auth login`.
- An unknown token-source name fails with `TOKEN_SOURCE_UNKNOWN` (was `ERROR`); the save hint moved from the message to
  `suggestion`.
- `--pick` prints a stderr warning naming the available fields when it matches nothing. msgraph-cli applies it to each
  item of a collection page (`value[]`).
- **zoho-cli `auth show` / `auth check` print `ok: false` and exit 1 when the active token source fails** (msgraph-cli
  `auth show` too). The full report stays under `data`, so scripts reading `.data` keep working; scripts keyed on `ok` or
  the exit code now see the failure.
- `ZohoCliTokenSourceStatus` / `ZohoCliTokenSourceReport` extend dbx-cli's types and carry `errorCode` / `serverCode` /
  `suggestion`; zoho-cli `doctor`'s token-source check carries `suggestion`.

### Adopt
- **Forward `scopePreset` in the app's `read:authorizeState` handler** — pass `data.scopePreset` (connect mode only) to
  `assertUserExternalConnectionProviderConnectable` and to `mintState({ uid, providerType, scopePreset })`. Optional:
  without it every connect uses the provider's default preset, and the per-preset connect buttons all connect with it.
- To cap what each CLI login may mint, declare per-provider OIDC scopes (e.g. `token.external.<provider>_read` /
  `_admin`) in the scope union and the OIDC `claims` (as `[]`), assign them through the admin-only `external-token`
  profile, and list them in `providerScopes`. A CLI branching on mint errors should handle
  `..._SCOPE_FORBIDDEN_ERROR`.
- Nothing is required for the over-grant refusal. Declare `onOverGrant: 'allow'` on a provider's policy to store wider
  grants instead. An app with its own connect UI should read `connectError` / `connectErrorProvider` off the failure url —
  with `@dereekb/dbx-firebase`, read `DbxFirebaseExternalConnectionService.connectFailure` (recorded on app start) and
  render it with `dbxFirebaseExternalConnectionConnectFailureReadableError`.

## Migration to v14.22.x — dynamic docs sources

### New
- **`DYNAMIC_DOCS_SOURCES`** (`@dereekb/firebase-server`) serves docs built in code next to the markdown docs. Provide a
  `DynamicDocsSource[]` from the docs module's dependency module (and export it). Each source's `loadDocs()` runs once, on
  the first docs request, and returns `DynamicDocsEntry` values: `id`, `title`, optional `description` / `tags`,
  `audience`, and markdown `content`. The docs API and the MCP documentation tools serve them under the same checks as the
  file docs (an authenticated caller, the required OIDC scope, the doc's audiences; a hidden dynamic doc 404s like a
  missing one), and search ranks file and dynamic docs together.
- A dynamic doc's sections are its H2/H3 headings outside fenced code, slugged like `dbx-cli-generate-docs-manifest`
  (`-2`, `-3` on repeats). `extractDocsMarkdownSections()` and `slugifyDocsHeading()` apply the same rules.

### Changed
- `listDocs` (`GET /api/docs`) sorts the docs by id itself. Manifests written by `dbx-cli-generate-docs-manifest` are
  already sorted, so their order is unchanged.
- `DocsApiService`'s constructor takes an optional third argument (the dynamic sources). Subclasses that call
  `super(config, audienceReader)` still compile.
- A dynamic doc whose id is taken (file docs first, then the first source) or that has no audience is skipped with a
  warning. A source whose `loadDocs()` throws is logged and serves no docs until the server restarts.

### Adopt
- An app that subclassed `DocsApiService` to serve code-built docs can drop the subclass: register its sources under
  `DYNAMIC_DOCS_SOURCES` and remove its `DocsApiService` provider override.

## Migration to v14.21.x — dbx-cli `enum-info` / `info`, MCP `<p>_api_info`, `@dereekb/firebase/manifest`

### New
- **`runCli({ enumManifest })`** registers an auth-free `enum-info [name..]` command, the CLI counterpart of the MCP
  `enum-info` tool. Pass `<NAMESPACE>_ENUM_MANIFEST`, which `dbx-cli-generate-firebase-api-manifest --emit-models`
  already writes into `api.manifest.generated.ts`. `disableEnumInfo` suppresses the command.
- **`model-info <model>`** ends with the value tables of the enums its fields use when `enumManifest` is passed
  (`--json`: an `enums` array next to `fields`).
- **`@dereekb/firebase/manifest`**, a new secondary entry point holding the one copy of the data-model catalog both
  dbx-cli and `@dereekb/firebase-server/mcp` use: the `ModelManifest*` catalog and `McpManifest*` wire types, model and
  enum lookup, Firestore key decode (`decodeModelManifestKey`), and the catalog search / info resolver
  (`buildModelManifestCatalog`, `searchModelManifestCatalog`, `resolveModelManifestInfoOutput`).
- **MCP `<p>_api_info`** (compact key `info`), a read-only tool listed in compact mode once `mcp.manifest.json` carries
  models or enums. It searches the data model (models, stored fields, enum tables with the fields that use them) and
  returns catalog details only. Rename it with `tools.names.info`; add `_meta` with `tools.meta.info`. Never listed in
  legacy mode (`compact: false`).
- **`runCli` `info [query..]`**, the auth-free CLI counterpart, registered when `modelManifest` or `enumManifest` is
  passed. `--json` `data` is exactly the MCP tool's output. `disableInfo` suppresses it.

### Changed
- `McpCompactToolNames` gains `info`. Code that builds a full names literal instead of calling
  `resolveMcpCompactToolNames` must add it.
- An additional tool named `<p>_api_info` is now dropped at boot (with an error logged): the compact name is reserved.
- dbx-cli's `McpManifestModelEntry` gains `read` / `serviceFactory`, matching the MCP side.
- The dbx-cli `Cli*` and MCP `McpManifest*` catalog types (`CliModelManifest`, `CliEnumManifest`, `McpManifestEnum`, …)
  are now aliases of the shared `@dereekb/firebase/manifest` types. Their shapes are unchanged.
- MCP `model-info` attaches only enums that are own keys of the enum map, the same rule `enum-info` uses.
- `model-info`'s field table gains an `ENUM` column whenever a field has an `enumRef`, with or without `enumManifest`.
- The MCP `enum-info` tool matches only the enum map's own keys, so `constructor` / `toString` / `__proto__` now land in
  `notFound` instead of resolving to `Object.prototype` members.

### Adopt
- Add `enumManifest: <NS>_ENUM_MANIFEST` to `runCli`. It bundles the tables (about 47 KB minified for 75 enums);
  until then they are tree-shaken out.
- Allow `mcp__<server>__<p>_api_info` in Claude Code permission rules: it is read-only.
- A CLI that registers its own `info` command passes `disableInfo: true`.

## Migration to v14.18.x — a direct callModel handler rejects a stray specifier

A handler registered straight on a CRUD map (not through `onCallSpecifierHandler`) used to run for any `specifier` a
request carried, while its per-function `requiredScope` and `analytics` were looked up by that specifier and came back
empty. `POST /api/model/<model>/create/x` reached the handler without its `requiredScope`.

### What changed
- **A direct handler answers only the default specifier**: omitted, `null` or `'_'`. Any other value throws the 400
  `UNKNOWN_SPECIFIER_ERROR` that `onCallSpecifierHandler` throws for a key it does not map. The check runs after the auth
  check and the CRUD `preAssert`, before input validation.
- **`resolveRequiredScopeFromApiDetails()` / `resolveAnalyticsFromApiDetails()` read a direct handler's `_` entry
  whatever specifier the request carries**, so the `/api/model` + MCP scope gate, the `onCallModel` `preAssert` context and
  analytics always see the handler's own `requiredScope` / `analytics`.
- **`onCallSpecifierHandler()` marks its function with `_isSpecifierHandler: true`** (`OnCallSpecifierHandlerRef`). The
  dispatch uses it, not `_apiDetails`, to tell the two kinds apart.

### Check
- A client that sends a specifier to a direct handler now gets `UNKNOWN_SPECIFIER_ERROR`. `dbx_model_api_validate_app`
  reports a declared specifier the server map lacks as `MISSING_HANDLER`; wire it through `onCallSpecifierHandler` or
  drop it from the client.
- A hand-rolled handler that routes `request.specifier` itself, or a wrapper around an `onCallSpecifierHandler`, must be
  built with `onCallSpecifierHandler` or carry `_isSpecifierHandler: true`.
- A `preAssert` still sees the specifier as sent, including `'_'` and stray values the dispatch then rejects.

## Migration to v14.18.x — callModel params are validated against their `inputType`

A handler's declared `withApiDetails({ inputType })` is now a guard, not only MCP metadata. The callModel dispatch
checks each request's `data` against the leaf handler's `inputType` right after the auth check (and the CRUD
`preAssert`) and before the handler runs. One check covers HTTP callables, `/api/model` REST, MCP per-method tools,
the compact `read` / `write` / `destructive` routers and every `batch-execute` operation.

### What changed
- **Validation is on by default (`'enforce'`).** Invalid data throws the same `VALIDATION_ERROR` bad request the
  per-action transforms throw today (`details.data.message` carries the ArkType summary, one line per field). Any
  `inputType` that implements Standard Schema (every ArkType `Type`) validates; a plain `{ toJsonSchema }` ref is skipped.
- **Handlers still receive the raw data.** Per-action `firebaseServerActionTransformFunctionFactory` checks keep
  parsing what they parse today; they are now redundant, not broken.
- **Undeclared keys are allowed** (ArkType's default). A type opts into rejecting them with `.onUndeclaredKey('reject')`
  (also exported as `additionalProperties: false`), or into stripping them under `'parse'` with `'delete'`.
- **Missing data** (`null` / `undefined`) is checked as `{}`, so an all-optional params type accepts "no params".
- **Built-in and app-supplied static MCP tools** (`whoami`, `model-get`, `docs-read`, …) check their args against their
  own JSON-Schema `inputSchema` (`whoami { detail: true }` is now an error). The compact `search` / `details` tools are
  exempt. Opt a tool out with `buildStaticToolDefinition({ validateInput: false })`.
- **`mcpAdditionalTool({ inputType })`** validates the args with ArkType (even when `inputSchema` overrides the
  advertised schema) and hands the handler the **parsed** output.
- **The REST error body gains `details`.** `ModelApiController` adds the server error (`details.data.message` holds the
  summary) next to the unchanged `statusCode`, `message` and `code`. dbx-cli appends the summary to the error message
  and reports `VALIDATION_ERROR` instead of `API_ERROR`.

### Rollout
- **`'log'` mode first.** Downstream clients that send data their types reject (nulls into fields that are not
  `clearable`, a required key the handler infers) start failing on upgrade. Roll out with:
  ```ts
  export const appCallModelFn = onCallModel(APP_CALL_MODEL_MAP, { inputValidation: 'log' });
  ```
  `'log'` `console.warn`s each failure (call, modelType, specifier and summary, never the data) and runs the handler.
  Fix each offending client or type, then drop the option. `'off'` skips the check entirely.
- **Per-handler escape hatch.** `withApiDetails({ inputValidation: 'off', ... })` skips the check for a handler that
  validates itself or must accept data its type does not describe.
- **`'parse'`.** `withApiDetails({ inputValidation: 'parse', ... })` hands the handler the type's output (morphs
  applied, defaults filled). It replaces an `assertValidParams(type, data)` in a handler that reads `data` directly, and
  is always enforced whatever the app mode. `withApiDetails` throws when `'parse'` is set without a validator `inputType`.

### Review
- Check that each handler's declared `inputType` matches what its clients send. A declared type that is wrong now
  rejects valid traffic (the demo `profile.read.downloadArchive` declared a required `key` its handler infers).
- Per-handler `assertValidParams(inputType, data)` calls that re-check the same type are now redundant.

## Migration to v14.18.x — CLI handoff bearer credentials

The `cli-token` MCP tool now hands the CLI a **bearer access token** by default instead of a refresh token. The CLI
uses it directly and never calls `/oidc/token`, so it never authenticates as the app's CLI OAuth client. A refresh
handoff only worked when the CLI could present that client's exact identity (including a secret, if it had one).

### What changed
- **MCP default is `bearer`.** `McpCliTokenMintInput` gains `credentialType` (already defaulted to `bearer` by the
  tool), and the tool accepts a `credentialType: 'bearer' | 'refresh'` argument. `POST /oidc/cli-token` is unchanged:
  with no `credentialType` it still mints `refresh`. An unknown value returns 400 `CLI_TOKEN_INVALID_CREDENTIAL_TYPE_ERROR`.
- **`CliTokenHandoffBundle`**: `credentialType`, `accessToken` and `tokenType` are new, and `refreshToken` is now
  optional (present for `refresh` only). `CliTokenMintResult` gains `credentialType`. The mint still returns only the
  one-time claim code; the credential comes only from `POST /oidc/cli-token/claim`.
- **A bearer credential never carries `offline_access`.** It still gets its own child Grant owned by the CLI client,
  so userinfo, the `dbx_session_expires_at` bound and grant revocation all work. It does not cascade-revoke with
  the parent session (unchanged).
- **Narrowing keeps identity scopes.** With `scopes`, the mint now keeps every scope the provider's `claims` config
  maps to at least one claim (`openid`, `profile`, `email` and the app's claims scope), so a narrowed credential keeps
  the caller's role claims. Override with `CliTokenApiModuleConfig.retainedScopes` (`[]` restores the old behavior).
- **The model API error `code` is specific.** `ModelApiController` now returns `error.details.code` (e.g.
  `CALL_MODEL_MISSING_OIDC_SCOPE`) instead of the generic `permission-denied`.
- **`OidcAuthData.oidcValidatedToken.grantId`** is set for opaque access tokens.
- **dbx-cli**: a bearer handoff entry (`handoff: true`, no refresh token) is used until it expires and then fails
  `AUTH_HANDOFF_EXPIRED` with a re-mint suggestion. `auth status` / `show` / `check`, `doctor` and
  `auth logout --revoke` handle it. API 401/403 responses throw `CliHttpError`, and the suggestion now tells a missing
  scope apart from a missing role and from an expired credential.

### Required
- **Forward `credentialType` in your `McpCliTokenMinter`**, or the mint falls back to `refresh`:
  ```ts
  cliTokenService.mintCliToken(input.auth, { scopes: input.scopes, ttlSeconds: input.ttlSeconds, credentialType: input.credentialType }, { requestIp: input.requestIp });
  ```
- Update tests that read `bundle.refreshToken` as required.

### Check
- A CLI that predates bearer support rejects a bearer claim with `AUTH_HANDOFF_FAILED`, and the code is used up. Ship
  the matching CLI (the tool's `installCommand`), or mint with `credentialType: 'refresh'`.
- Set `retainedScopes` if your role claims hang off a scope whose `claims` entry is `[]`.

## Migration to v14.18.x — MCP tool examples and built-in tools

The MCP tool text no longer names HelloSubs or demo models. Examples now come from the app itself, and several
built-in tools gained small features.

### Optional
- **`tools.examples`** on `McpModuleConfig` sets the examples shown in the usage block, tool descriptions and input
  schemas: `searchQueries`, `methodId`, `modelType`, `modelKey`, `enumName`, `pageUrl`. Each omitted field is derived:
  method examples per request from the methods the caller can see, catalog examples at boot from `mcp.manifest.json`
  and `route.manifest.json`. Configured values are shown to every caller, so do not name a method some callers cannot see.
  ```ts
  tools: { examples: { searchQueries: ['create guestbook'], methodId: 'guestbook.update.subscribeToNotifications' } }
  ```
- **`tools: { examples: false }`** shows generic wording with no examples.
- A configured `methodId` / `modelType` / `enumName` that does not resolve logs a boot warning, and the
  `MCP tool surface: ...` line now ends with `examples=configured|derived|off`.

### Changed text
- The compact usage block, the `search` / `details` input schemas and the router `method` description were reworded.
  Method ids are described as `model.call` or `model.call.specifier`. Tests that assert the old example strings
  (`'reopen timesheet'`, `worker.update.schedule`) need updating.

### Review
- **`whoami`**: standard JWT / OIDC / OAuth / Firebase claims (`aud`, `iss`, `sub`, `iat`, `exp`, `auth_time`, `scope`,
  `client_id`, `firebase`, `uid`, …, see `WHOAMI_STANDARD_CLAIM_KEYS`) move from `unknownClaimKeys` to a new
  `standardClaimKeys` list at `detail: "full"`. `claimCount` now counts custom claims only.
- **`model-decode`**: output gains `valid` and `issues` (`NESTED_ROOT_COLLECTION`, `MISSING_PARENT`, `WRONG_PARENT`).
  `derivedKeys` and `compositeSource` are only computed for a valid key. The dbx-cli `model-decode`, `get` and
  `get-many` commands apply the same check and refuse invalid keys.
- **`EnumInfoToolOutput`** is now `EnumInfoToolLookupOutput | EnumInfoToolListOutput`; `resolveEnumInfoOutput` still
  returns the lookup shape (plus a `hint` on misses).
- **`ModelGetToolInput.modelType`** is optional.

### New
- **Search paging**: `search` accepts `offset` and returns `nextOffset` while more matches remain.
- **`model-get` without `modelType`**: each full key resolves its own model by collection path
  (`ModelApiGetService.getModelIdentityForKey`), so keys of different models can be mixed in one call. A bare id
  reports `MODEL_TYPE_REQUIRED` and an unknown path `UNKNOWN_MODEL_KEY`, per key.
- **`enum-info` with no arguments** lists the registered enum names.
- **`@dereekb/util`**: `jsDocInlineLinksToText()` and `firstSentence()`.

### Rebuild
- Regenerate `mcp.manifest.json` (`generate-mcp-manifest`): JSDoc `{@link X}` tags now render as plain text in every
  `description`. Search summaries use the first sentence of a description rather than its first line.

## Migration to v14.17.x — compact (Stripe-like) MCP surface

v14.17 changes the default tool surface of `@dereekb/firebase-server/mcp`. Instead of one tool per callModel
(model, call, specifier) plus the built-ins, the server now lists a few **compact tools** named from a prefix:
`<p>_api_search` (find methods by keyword), `<p>_api_details` (a method's parameter schema), `<p>_api_read` /
`<p>_api_write` / `<p>_api_destructive` (call a read / additive write / destructive method with `{ method, params }`),
`<p>_cli_token` (the old `cli-token`) and, when the docs module is wired, `search_<p>_documentation`. Generation, visibility, scopes and dispatch are unchanged;
the compact tools only ever resolve methods the caller could see before.

### Required (pick one)
- **Keep today's surface** with one line in your `McpModuleConfig`:
  ```ts
  tools: { compact: false, methodTools: true }
  ```
  This reproduces the old `tools/list` exactly (names, order and instructions).
- **Adopt the compact surface.** Set `toolNamePrefix: '<app>'` (otherwise it is derived from `serverName`:
  `demo-api-mcp` → `demo`) and, to also keep the per-method tools listed next to the compact ones (BOTH
  mode), `tools: { methodTools: true }`. The boot log prints one `MCP tool surface: ...` line describing what is listed.

### What changes for callers
- **Tool name → method id.** A method is addressed by its id, `modelType.call[.specifier]` (`guestbook.create`,
  `guestbook.update.subscribeToNotifications`), or by its old tool name (`guestbook-create`), which stays an alias. Built-ins
  keep their names as ids (`model-get`, `model-info`, `whoami`, `batch-execute`, ...). `cli-token` is the
  `<p>_cli_token` tool. A client calling an old tool name that is no longer listed gets an error naming the compact
  call to make instead.
- **Claude Code permission rules.** `mcp__<server>__<old-tool>` rules no longer match. Allow
  `mcp__<server>__<p>_api_search`, `..._details` and `..._read` (and, from v14.21, the read-only `..._api_info`). `..._write` only runs additive changes, so it may be
  allowed where those are acceptable. Never allow `..._destructive`: one "always allow" on it covers every call that
  deletes or overwrites data or sends real messages. `tools.meta` can add `'anthropic/requiresUserInteraction': true`
  to `destructive`, `write` or `token`.
- **Analytics.** The Segment `tool` property is now the wire tool name (`<p>_api_write`, or `<p>_api_destructive` for a
  destructive call). The executed method is in the
  new `method` property (plus `routed`), and `call` / `modelType` / `specifier` / `toolKind` / `args` describe the
  executed method, so breakdowns by model and call keep working.

### Review: `readOnly` on invokes
In compact mode the read/write split is a permission boundary: only methods with `mcp.readOnly: true` (or a
`read`/`query` call) run through `<p>_api_read`, which clients tend to auto-approve. Every `invoke` is a write unless
marked. Review read-like invokes for side effects (sync triggers, recomputes, analytics writes) before marking them
`mcp: { readOnly: true }`.

`dbx_model_api_validate_app` (and `dbx_app_validate`) now warn with `HANDLER_MCP_READ_ONLY_UNSET` for every `invoke` /
custom-verb handler whose `withApiDetails({ ... })` leaves `mcp.readOnly` unset. Mark reads `mcp: { readOnly: true }`
and writes `mcp: { readOnly: false }`, each with a short comment saying why, so every classification is a decision.

### Review: `destructive` on updates, deletes and invokes
Writes are split into two tiers. A call that may delete or overwrite data, or that sends real messages or changes a
third-party service, runs only through `<p>_api_destructive`; an additive one runs through `<p>_api_write`.

- Every `update` / `delete` / `invoke` / custom-verb method now runs through `<p>_api_destructive` unless it declares
  `mcp: { destructive: false }`. Declare it on additive updates and invokes (an append, a like, a reversible
  preference, a recompute of derived data) to keep them on `<p>_api_write`.
- `create` methods stay on `<p>_api_write` unless they declare `destructive: true` (e.g. an upload that replaces an
  existing file).
- Declare `mcp: { openWorld: true }` on calls that exist to send real messages (email / SMS / push, now or queued) or
  change third-party state. They run through `<p>_api_destructive` and advertise `openWorldHint`.
- For a param that makes one call riskier, declare `mcp: { escalatingParams: { sendProbe: { openWorld: true } } }` (or
  `{ destructive: true }`). A call that sets the param (to anything but `null` / `undefined` / `false`) must go through
  `<p>_api_destructive`; a call without it stays on the method's own tool. `<p>_api_details` marks such params.
  `escalatingParams` on a read-only handler drops the tool at boot with an error.
- A `methodTools` predicate on `kind === 'write'` no longer selects destructive methods; use `kind === 'destructive'`
  too.
- Additional tools (`mcpAdditionalTool`) that are not read-only run through `<p>_api_destructive` unless they declare
  `destructive: false`. `batch-execute` is destructive.
- Legacy per-method tools now carry a `[DESTRUCTIVE] ` marker and `destructiveHint: true` per method; creates advertise
  `destructiveHint: false` with the `[WRITE] ` marker.

### Review: method descriptions
A method's MCP tool description (and its CLI command help) comes from the JSDoc summary on its member in the
`<Group>ModelCrudFunctionsConfig` type, plus the summary on its params interface. With neither, MCP shows only the
generic `Performs the "<verb>" call on the "<model>" model.`, so agents have to guess what the method does and what its
params mean.

`dbx_model_api_validate_app` (and `dbx_app_validate`) now warn with `MISSING_DESCRIPTION` for every declared entry that
has neither. Add a JSDoc summary above the config member saying what the call does and what it acts on. Keep its first
line a complete sentence, since the CLI's one-line help shows only that line.

### Optional: audience-gated docs
`@dereekb/firebase-server` adds a docs API (`GET /api/docs`, `/api/docs/search`, `/api/docs/read`) and the MCP
documentation tools over a folder of markdown plus a generated manifest:
1. Put docs under `apps/<app>-api/src/assets/docs/*.md` with frontmatter `audience: [admin]` (`any` = every
   authenticated caller), plus optional `title`, `description`, `tags`.
2. Add a `generate-docs-manifest` target that runs
   `dbx-cli-generate-docs-manifest --docs-dir=apps/<app>-api/src/assets/docs --output=dist/apps/<app>-api/docs.manifest.json --app=<app>-api --audiences=admin,user`
   (add `--allow-empty` while there is no content), and list it in `build.dependsOn` (and `serve.dependsOn`).
3. Provide `DocsApiModuleConfig` (`docsRoot`, `docsManifestPath`, optionally `requiredScope`) and `DOCS_AUDIENCE_READER`
   (see `docsAudienceReaderForRoles`) from a dependency module, and import a module built with
   `docsApiModuleMetadata()`. To expose the docs over MCP, the MCP dependency module must import AND export it.
4. Add `FIREBASE_SERVER_DOCS_API_PROTECTED_PATH` (`'/api/docs'`) to the OIDC module's `protectedPaths`.

**Never put `docsRoot` under the download module's `secureAssetsRoot`** (e.g. `assets/secure/docs`): every file there
can be minted as a signed download, which bypasses a doc's audience.


## Migration to v14.17.x — NotificationTaskBot

v14.17 adds `NotificationTaskBot` (`ntb`) to the `notification` model group: a generic per-model bot whose embedded
script entries each run as a series of unique `NTBR` NotificationTasks, fenced by run number. Most of it is opt-in,
but two changes require an update in every app that implements the notification collections.

### Required
- **`NotificationFirestoreCollections` gains `notificationTaskBotCollection`.** Add the member to your app's
  `FirestoreCollections` class and its factory:
  ```ts
  abstract readonly notificationTaskBotCollection: NotificationTaskBotFirestoreCollection;
  // ...
  notificationTaskBotCollection: notificationTaskBotFirestoreCollection(firestoreContext),
  ```
- **`NotificationTypes` now includes `notificationTaskBotIdentity`,** and `NotificationFunctions` gains
  `notificationTaskBot.readNotificationTaskBot.optOuts` and `notificationTaskBot.updateNotificationTaskBot.{entry,run,optOut}`
  (`notificationTaskBot: ['read:optOuts', 'update:entry,run,optOut']`). Register
  a model service factory (system admin only is a good default) and the two CRUD functions:
  ```ts
  export const notificationTaskBotFirebaseModelServiceFactory = firebaseModelServiceFactory<AppFirebaseContext, NotificationTaskBot, NotificationTaskBotDocument, NotificationTaskBotRoles>({
    roleMapForModel: (output, context) => grantModelRolesIfAdmin(context, fullAccessRoleMap()),
    getFirestoreCollection: (c) => c.app.notificationTaskBotCollection
  });
  // crud functions: notificationTaskBot: onCallSpecifierHandler({ entry: ..., run: ... }) calling
  // nest.notificationActions.updateNotificationTaskBotEntry / runNotificationTaskBotEntry with useModel('notificationTaskBot', { roles: 'update' | 'run' })
  // read: notificationTaskBot: onCallSpecifierHandler({ optOuts: ... }) and update optOut: ... calling
  // nest.notificationActions.readNotificationTaskBotOptOuts / updateNotificationTaskBotOptOut with
  // useModel('notificationTaskBot', { roles: 'optOut', use: (x) => action(x) }) — pass the roles reader itself, not x.document
  ```
- **The bot helpers now REQUIRE the script registry.** `NotificationTaskBotServerActionsContext` requires
  `appNotificationTaskBotScriptConfigService` (every write resolves each entry's owner opt-out group from it).
  `notificationServerActions()` fills in an empty registry when your context has none, but a context you pass straight
  to `ensureNotificationTaskBotEntryFactory()` and the other helpers must carry it.
- **Subtask handlers now enforce `validate`.** The StorageFile, FormSpace and NotificationTaskBot subtask handlers
  (anything built on `notificationTaskSubtaskNotificationTaskHandlerFactory()`) now throw at creation when a target
  listed in their `validate` list has no processor. Before, the list was never read. Fix the list or add the processor.
- **The notification build check now covers upstream task types.** `dbx_notification_m_validate_app` and
  `dbx-cli-generate-notification-manifest` now error (`NOTIF_TASK_UPSTREAM_HANDLER_NOT_REGISTERED`) when a
  `notificationTaskService({ validate })` lists `...ALL_STORAGE_FILE_NOTIFICATION_TASK_TYPES` or
  `...ALL_FORM_SPACE_NOTIFICATION_TASK_TYPES` (directly, as `validate` itself, or inside one of the app's own
  `ALL_*_NOTIFICATION_TASK_TYPES` arrays it spreads or names, as in `validate: ALL_NOTIFICATION_TASK_TYPES`) but its `handlers` don't reach `storageFileProcessingNotificationTaskHandler(...)` /
  `formSpaceSubmissionNotificationTaskHandler(...)`. Such an app already throws at startup; the check moves that failure to
  build time. It follows `@dereekb/*` import aliases, namespace imports and a factory held in a local `const`, and is
  skipped for a service whose `handlers` the scanner can't follow completely. It also warns
  (`NOTIF_TASK_UPSTREAM_TASK_TYPES_NOT_IN_VALIDATE`) the other way round. If the handler is reachable but `validate` doesn't list its aggregate, startup would no longer fail when the
  handler is removed; add the aggregate to `validate`. A warning only fails the build under `--strict` /
  `--max-warnings`, and `--allow-warning` tolerates it. A `validate` that names an aggregate instead of an array
  literal is now read like `[...X]` by every task check. That covers one of the app's component aggregates, or an upstream
  aggregate such as `validate: ALL_STORAGE_FILE_NOTIFICATION_TASK_TYPES`, imported by name, under an alias or as a
  namespace member, and written directly or through a local `const`. So an app written that way can see these findings,
  and `NOTIF_TASK_IN_VALIDATE_WITHOUT_HANDLER`, for the first time.

### Optional (to use bots)
- **Firestore rules:** `match /ntb/{id} { allow get, list: if userClaimsIsSysAdmin(); }` (or add `notificationTaskBot`
  to the `require-firestore-rule-for-service-model` allowlist).
- **Script registry:** declare `NotificationTaskBotScriptConfig`s and set `appNotificationTaskBotScriptConfigService`
  on your server actions context. It is optional on `BaseNotificationServerActionsContext` (`notificationServerActions()`
  uses an empty registry otherwise) but required by the bot helpers, see above.
- **Run handler:** add `notificationTaskBotRunNotificationTaskHandler({ processors, validate, notificationTaskBotContext })`
  to your `NotificationTaskService` handlers and `ALL_NOTIFICATION_TASK_BOT_NOTIFICATION_TASK_TYPES` to its `validate` list.
  The handler throws at creation unless the processors match the context's script registry both ways: every registered
  script type needs a processor, and every processor's target must be a registered script type. At runtime, an entry
  whose script has no processor (e.g. a removed script) records a SKIPPED run and goes idle.
- **Repair cron:** call `notificationActions.repairAllNotificationTaskBots()` from your notification schedule, after
  `sendQueuedNotifications`. Log or alert on its `entriesStalled`.
- **Firestore index:** no `firestore.indexes.json` entry is needed. `notificationTaskBotsDueForRepairQuery` queries
  `ntb` by `nat` (for repair), and `notificationTaskBotsStalledQuery` queries it by `stl` (for stalled bots); both are
  single-field queries that Firestore's automatic single-field indexes serve. Don't exempt `ntb.nat` (or `ntb.stl`) in
  `fieldOverrides`.
- **Scaffold and checks:** `dbx_artifact_scaffold` `notification-task-bot-script` emits a bot script end-to-end (the
  script config with its `dataType`, the processor, and for the first script the registry and the NTBR handler), plus
  the wiring steps. `dbx_notification_m_validate_app`, the `notification_m` cluster of `dbx_app_validate` and
  `dbx-cli-generate-notification-manifest` now check the bot wiring (`NOTIF_TASK_BOT_*`: registry declared and wired,
  NTBR handler registered and in `validate`, scripts and processors matching both ways, the repair cron, the `ntb` rule,
  the `ntb.nat` index). The checks only run for apps that use bots; the errors fail the manifest build.
  `dbx_notification_m_list_app` and `notification.manifest.json` list the bot wiring in a `taskBot` section, and mark
  scripts without a `dataType` (`update:entry` refuses their data patches).
- **Generator inputs:** `dbx-cli-generate-notification-manifest` now also reads `src/app/function/notification/**`,
  `firestore.rules` and `firestore.indexes.json` (`--rules-file` / `--indexes-file`, defaulting to the workspace-root
  files). Add `{workspaceRoot}/apps/<app>-api/src/app/function/notification/**/*.ts`, `{workspaceRoot}/firestore.rules`
  and `{workspaceRoot}/firestore.indexes.json` to the `generate-notification-manifest` target's `inputs`.
- **Client:** `NotificationTaskBotDocumentStore` / `NotificationTaskBotCollectionStore` (and their directives) are
  available in `@dereekb/dbx-firebase`. The admin store also has `readOptOuts` / `updateOptOut`.
- **Run timing.** Every run has a scheduled time (`sa`), and no run except a FORCED one starts its first step before
  it; the run handler enforces this even for scripts that never call `notificationTaskBotDelayUntilDue()`, and even when
  a run is woken early (`ignoreSendAtThrottle`). A run is either **not before** (the default: it starts at `sa` or later
  and the script's due check still applies) or **explicit** (it starts at `sa` and skips the due check). A Date alone
  always means not before; explicit is opt-in with `explicit: true` on `ensure` / `scheduleNotificationTaskBotEntryFactory()`
  and `nextRunAtExplicit` on cleanup instructions and `update:entry`. When the due check finds a MANUAL run not due yet,
  the run hands over to a SCHEDULED run at the due time and ends (a new `deferRun` change), so history only records
  MANUAL for a run that went ahead right away. The next run a cleanup schedules, explicit or not, is never sooner than
  now plus the script's `minimumRunInterval`, which now defaults to 5 minutes
  (`DEFAULT_NOTIFICATION_TASK_BOT_SCRIPT_MINIMUM_RUN_INTERVAL`; `0` turns it off).
- **`update:entry` params.** `nextRunAt` schedules a not-before run (a Date) or a run due now (null).
  `nextRunAtExplicit` schedules an explicit run and wins over `nextRunAt`. `pauseUntil` pauses the entry (reason
  `'manual'`) until a time; `pause: false` in the same request wins. `runImmediately` is skipped when the same request
  scheduled the live run in the future; to re-evaluate an entry now, pass `{ nextRunAt: null, runImmediately: true }`.
- **Admin data patches:** `update:entry` takes `updateData`, a `ClearableObjectUpdate` merged into the entry's data `d`
  (top-level keys; null deletes a key). A script opts in by setting `dataType` (an arktype type of its entry data) on its
  `NotificationTaskBotScriptConfig`, and the data after the patch must satisfy it. A script without one refuses every
  patch (`NOTIFICATION_TASK_BOT_ENTRY_DATA_PATCH_NOT_ALLOWED`), and invalid data is refused with
  `NOTIFICATION_TASK_BOT_ENTRY_DATA_PATCH_INVALID`. Either way the whole request is refused. `dataType` only validates
  and its output is not stored; use `.onUndeclaredKey('reject')` to refuse unknown keys. Writes from server code are not
  checked. The client can pre-check with `assertNotificationTaskBotEntryDataPatchAllowed()`.
- **Pause until.** A pause may carry `until` (the `pause` change, cleanup's `pause`, a seed pause, `pauseUntil` on
  `update:entry`). The entry stores it in `pu` (`pausedUntil`) and keeps a not-before resume run at that time, which
  resumes the entry when it starts. The status stays `paused` meanwhile and `update:run` stays refused. Disabling or
  opting out cancels the resume run; enabling, opting in, `ensure` and the repair sweep re-issue it.
- **Failures.** A step that returns `notificationTaskFailed()` is now a real failure: the attempt is counted, the run
  retries after the failure delay, and once the task runs out of attempts the repair sweep records the run as LOST and
  applies the script's `lostRunPolicy`. While the task is still retrying, the run shows as stalled. On
  a failed step, `updateMetadata` and `removeFromCompletedCheckpoints` are ignored and the same step retries; read
  `input.notificationTask.totalSendAttempts` to see how many times the run has failed. A cleanup that reports
  `outcome: FAILED` now adds 1 to the entry's `fc` (any other outcome resets it) and pauses the entry with `'failed'` at
  the script's `maxConsecutiveFailures`, unless the cleanup requested its own pause.
- **Stalled runs (`stl`).** The repair sweep now also checks a run that is still pending. It marks the entry stalled
  (`stl`, `stalledAt`) when the run's task has failed attempts, or its send time is more than `overdueThreshold` (1
  hour) in the past, meaning nothing has picked it up. A pending task with no failed attempts and a future send time
  (a delay or a poll) is not stalled; repair only syncs `nat` for it, as before.
  - `stl` is stamped once and kept until the run ends. A newly issued run clears it: a schedule or supersede, cleanup's
    next run, a repair retry, a resume run, `update:run`. So does the run completing, being cancelled, removed or lost.
  - The computed status is the new `stalled` (`NotificationTaskBotEntryStatus.STALLED`). A paused entry still reports
    `paused`.
  - A stalled entry keeps its run fence, so nothing starts a new run by itself. An admin supersedes it with `update:run`
    (MANUAL or FORCED), which deletes the stuck task.
- **Querying stalled bots.** Entries are embedded, so query the bot-level `stl`: the earliest entry `stl`, kept like
  `nat`. Use `notificationTaskBotsStalledQuery(stalledBefore?)`, for example with `NotificationTaskBotCollectionStore`
  for an admin list. Firestore's automatic single-field index covers it.
- **Lost runs (`lostRunPolicy`).** `NotificationTaskBotScriptConfig.lostRunPolicy` decides what the repair sweep does
  when a run's task is missing, or finished without its cleanup. Every lost run is recorded as LOST and adds 1 to `fc`.
  Then:
  - `'stop'` (the default, `DEFAULT_NOTIFICATION_TASK_BOT_SCRIPT_LOST_RUN_POLICY`) pauses the entry with `'failed'`, so
    the bot never relaunches a lost run by itself;
  - `'idle'` leaves the entry idle, so your next `ensure` (`schedule: 'ifIdle'`) re-arms it. Use it if your app re-arms
    its bots on its own schedule;
  - `'retry'` issues a new run due now (the behavior before this change).

  Under `'idle'` and `'retry'`, reaching `maxConsecutiveFailures` pauses the entry with `'failed'` instead.
- **`update:run` FORCED clears a `'failed'` pause.** A FORCED run on an entry paused with `'failed'` resumes it and
  runs; the resume resets `fc` and stamps `rpr: 'failed'`. MANUAL runs and every other pause reason are still refused
  with `NOTIFICATION_TASK_BOT_ENTRY_NOT_RUNNABLE`.
- **Repair result.** `RepairAllNotificationTaskBotsResult` gains `entriesStalled`: the entries the sweep newly marked
  stalled, a subset of `entriesSynced`. Log or alert on it from your cron.
- **Client.** `NotificationTaskBotDocumentStore` gains `stalledAt$`, `stalled$` and `entryStatus$(entryId)`.
- **Resume side effects.** Every resume stamps the cleared pause reason on the entry's `rpr` (`resumedPauseReason`)
  until the next run completes. Enabling a disabled entry and an owner opt-in do not stamp it. In the first step, check
  `entry.rpr` and undo what the pause did inside `runNotificationTaskBotEntryTransaction()` (e.g. reset a counter with
  `updateEntryData({ npc: null })`); make it idempotent, since the first step re-runs when the due check delays the run.
- **Cleanup can remove its entry.** Return `{ remove: true }` from a script's cleanup (e.g. when the attached model was
  deleted). The entry is removed with no history and no next run.
- **Migrating an earlier bot.** `ensureNotificationTaskBotEntryFactory()` takes a creation-only `seed` (`lsat`, `lat`,
  `sc`, `h`, `pause`), ignored when the entry already exists so a migration can be re-run. Seeded history is sorted,
  capped to the script's `historyLimit` and stamped with run number `0`; `lsr` is not seedable. For example, a
  hellosubs-style bot maps `fuh`/`exh` → `seed.h`, `fuat`/`exat` → `seed.lsat`, OFF → `state: DISABLED`,
  NO_PROGRESS_DETECTED → `seed.pause: { reason: 'no_progress' }`, and the legacy task's `sat` → `schedule: <Date>`
  (not before):
  ```ts
  await ensureNotificationTaskBotEntryFactory(context)({
    model, entryId: 'follow-up', scriptType: 'jwrs_follow_up', data, owner,
    state: legacy.off ? NotificationTaskBotEntryState.DISABLED : undefined,
    schedule: legacy.taskSat ?? 'ifIdle',
    seed: { lsat: legacy.fuat, sc: legacy.fuh.length, h: legacy.fuh.map(toHistoryItem), pause: legacy.noProgress ? { reason: 'no_progress' } : undefined }
  });
  ```

### Optional (testing bots)
`@dereekb/firebase-server/test` ships a NotificationTaskBot test context and helpers that drive bot runs. The package
now imports `@dereekb/firebase-server/model`, which every app with notifications already loads.
- **Fixture:** subclass the library pair and register it, like the authorized-user family. The parent instance needs
  `serverActionsContext` (with the NotificationTaskBot collection and the script registry) and
  `notificationServerActions`; an app function context that exposes both fits as-is.
  ```ts
  // MARK: NotificationTaskBot
  export type MyApiNotificationTaskBotTestContextParams = NotificationTaskBotTestContextParams;

  export class MyApiNotificationTaskBotTestContextFixture<F extends FirebaseAdminFunctionTestContextInstance = FirebaseAdminFunctionTestContextInstance> extends NotificationTaskBotTestContextFixture<MyApiFunctionContextFixtureInstance<F>, MyApiFunctionContextFixture<F>, MyApiNotificationTaskBotTestContextInstance<F>> {}

  export class MyApiNotificationTaskBotTestContextInstance<F extends FirebaseAdminFunctionTestContextInstance = FirebaseAdminFunctionTestContextInstance> extends NotificationTaskBotTestContextInstance<MyApiFunctionContextFixtureInstance<F>> {}

  export const myNotificationTaskBotContextFactory = () =>
    notificationTaskBotTestContextFactory<MyApiFunctionContextFixtureInstance<FirebaseAdminFunctionTestContextInstance>, MyApiFunctionContextFixture<FirebaseAdminFunctionTestContextInstance>, MyApiNotificationTaskBotTestContextInstance<FirebaseAdminFunctionTestContextInstance>, MyApiNotificationTaskBotTestContextFixture<FirebaseAdminFunctionTestContextInstance>>({
      makeFixture: (f) => new MyApiNotificationTaskBotTestContextFixture(f),
      makeInstance: (config) => new MyApiNotificationTaskBotTestContextInstance(config)
    });

  export const myNotificationTaskBotContext = myNotificationTaskBotContextFactory();
  ```
  Nest it in the attached model's context: `myNotificationTaskBotContext({ f, for: p, owner: p, entries: [{ entryId, scriptType, data }] }, (ntb) => …)`.
  `entries` are ensured in order (no entries, no bot); `entryId` (default: the first entry's) is the helpers' default entry.
- **`ntb.sendRun()`** sends the entry's live run once, ignoring the send-at throttle (`taskKey` sends another task).
  `untilDone: true` keeps sending while the run progresses, until it is done or waits (a delay, the due check or a
  poll). `schedule: true` (or `{ trigger, at, explicit }`) first supersedes the live run with one due now, since the
  run start gate holds a run that is not due yet.
- **A lost run:** `ntb.exhaustRun()` drives the live run's task to deletion, then `ntb.repairAt()` runs the repair sweep
  two hours ahead (pass `now` to pick the time), which records the run as LOST.
- **A stalled run (`stl`):** `ntb.stallRun()` gives the live run's task a failed attempt (`mode: 'unpicked'` leaves it
  as if nothing picked it up), then runs the sweep far enough ahead that it marks the entry stalled.
- **Expectations:** `ntb.expectStatus(status)` / `ntb.expectHistory([NotificationTaskBotRunOutcome.SUBMITTED, { tr }])`
  load the entry and assert; `expectNotificationTaskBotEntryStatus(entry, status)` and
  `expectNotificationTaskBotEntryHistory(entry, expected)` check an entry you already hold.
- **Plumbing:** `ntb.ensure()`, `ntb.applyChanges()`, `ntb.schedule()`, `ntb.assertEntry()`, `ntb.loadRunTask()`,
  `ntb.loadRunTaskDocument()` and `ntb.sendQueuedNotifications()` fill in the attached model and the default entry.
- **Without the fixture:** the standalone forms take `{ context, model, entryId }`, where `context` is the app's function
  test context: `sendNotificationTaskBotRun()`, `exhaustNotificationTaskBotRun()`, `repairNotificationTaskBotsAt()`,
  `stallNotificationTaskBotRun()`, `assertNotificationTaskBotEntry()` and `loadNotificationTaskBotRunTask()`.

### Optional (owner opt-outs)
The bot's **owner** can turn off groups of scripts, which stops those bots entirely (not just their notifications).
- **Owner key:** a bot has an owner key `o`, the same ownership key the attached model's `NotificationBox.o` uses
  (e.g. `pr/<uid>`). Pass `owner` to `ensureNotificationTaskBotEntryFactory()` on every ensure to keep it in sync, or
  use `setNotificationTaskBotOwnerFactory()`. A bot without an owner can't be opted out of.
- **Opt-out-able scripts:** give a `NotificationTaskBotScriptConfig` a `group` (`NotificationTaskBotScriptGroup`, the
  topic shown to the owner) and `allowOwnerOptOut: true`. A script in the group without the flag keeps running when the
  owner turns the group off. Opting out sets `oat` (`optOutAt`) on each opt-out-able entry in the group and deletes its
  pending run; opting back in clears it and schedules a run due now. The entry status is `opted_out` meanwhile.
- **The `optOut` role:** grant the owner ONLY `optOut` (never `read`, so the bot document is never returned to them).
  The update refuses full access, so admins can read opt-outs but never change them in either direction — an admin has
  no way to undo an owner's opt-out. For an admin who is the owner, merge it in:
  ```ts
  const isOwner = ownerKey != null && output.data?.o === ownerKey;
  return grantModelRolesIfAdmin(
    context,
    () => (isOwner ? ({ ...fullAccessRoleMap(), optOut: true } as GrantedRoleMap<NotificationTaskBotRoles>) : fullAccessRoleMap()),
    () => grantedRoleKeysMapFromArray<NotificationTaskBotRoles>(isOwner ? ['optOut'] : [])
  );
  ```
- **Firestore rules:** leave `ntb` admin-only; owners read their opt-outs through `read:optOuts` on purpose.
- **Settings component:** `dbx-firebase-notification-task-bot-settings` (`[modelKey]` = the attached model's key) shows
  the owner one switch per group. Place a user's own model's bot (e.g. their profile) on their notification settings
  page, and a shared model's bot (e.g. a guestbook) on that model's own page.

## Migration to v13.39.x — the publishable packages are ESM-only

### Overview
Every rollup-built `@dereekb/*` package (and every one of their subpath entry points) now ships a
**single ESM build**. The CommonJS build, the `index.cjs.mjs` bridge, and the bundler-only `module`
condition are gone; each package declares `"type": "module"` and exports one shape:

```jsonc
".": {
  "types":   "./index.d.ts",
  "import":  "./index.esm.js",
  "default": "./index.esm.js"
}
```

Previously the standard `import` condition resolved to an ESM shim that re-exported the **CommonJS**
build. Anything that `require()`d its way into that build then had to `require('arktype')`, which is
ESM-only — so a consumer on a loader without `require(ESM)` support (notably vitest's jsdom VM
CommonJS executor) died with `SyntaxError: Unexpected token 'export'`. `import` now resolves to
genuine, Node-loadable ESM, which fixes that class of failure at the source.

The Angular packages (`dbx-core`, `dbx-web`, `dbx-form`, `dbx-firebase`, `dbx-analytics`) already
shipped ESM via `fesm2022/*.mjs` and are unchanged apart from their `eslint` subpath entries.

### Breaking Changes
- **No CommonJS build is published.** `require('@dereekb/<pkg>')` still works, because a `default`
  condition is kept and Node has supported `require(ESM)` since **20.19 / 22.12** — but a loader
  older than that, or one that does not implement `require(ESM)`, can no longer load these packages.
  In practice this was already true: these packages depend on the ESM-only `arktype`, so loading
  them already required a `require(ESM)`-capable loader.
- **The `module` condition is gone.** A bundler config that resolved `@dereekb/*` through an explicit
  `module`-first condition list now falls through to `import`, which is the real ESM build. No action
  is needed; drop any `module` entry added specifically to reach the ESM bundle.

### Migration Steps
- **Node consumers:** ensure Node **>= 20.19** (>= 22.12 on the 22 line). Nothing else to do.
- **Bundler / Angular consumers:** nothing to do.
- **Vitest consumers:** remove any workaround that restored the `module` condition to
  `resolve.conditions` to dodge the CJS/ESM error. It is no longer needed, and it never covered
  externalized ESM packages anyway — those resolve their own imports through Node's resolver, which
  never honors `module`.

## Migration of v13.x.x to v14.x.x

> **This section is a cumulative staging document for the eventual v14 cut, not a record of when a
> change first shipped.** The breaking visual + color work described below lands incrementally in the
> **v13 line** as minors carrying a `BREAKING CHANGE:` footer (Batches 1–5 shipped in `v13.18.0`;
> Batches 6+ follow in later v13 minors). Each such release renders its own `### BREAKING CHANGES`
> block in [`CHANGELOG.md`](CHANGELOG.md). This section accumulates the migration prose so that, when
> v14 is actually cut, the upgrade guide is already written. Per-rule before/after detail lives in
> [`packages/dbx-web/VISUAL_CHANGES.md`](packages/dbx-web/VISUAL_CHANGES.md).

### Overview
Version 14 is a **breaking visual** release for `@dereekb/dbx-web` and `@dereekb/dbx-form`. It
burns down the M2-era visual technical debt that prior passes deliberately preserved, leaning the
component defaults onto Angular Material **M3** system tokens (`--mat-sys-*`). Apps that adopt v14
will see shapes, dividers, and chips render differently unless they opt back in (see below).

v14 also **refactors the dbx color system**: the `.dbx-{color}-bg` classes and the `[dbxColor]`
directive become token providers only (they no longer paint `background`/`color`), painting moves to
the explicit `.dbx-color-bg`/`.dbx-color-text` utilities or to the components themselves, and the
`color` passthrough inputs on `dbx-loading`, `dbx-bar`, `dbx-pagebar`, `dbx-sidenav-*`, and friends
were **removed** in favor of applying `[dbxColor]` directly on the component. `dbx-button`,
`dbx-chip`, and `dbx-step-block` **keep** their `color` inputs — button and chip now host a
`DbxColorDirective` internally and push their resolved color into it (so do not apply `[dbxColor]`
to them). This part of the release IS API (TypeScript) breaking — see the dedicated guide in
[`packages/dbx-web/COLOR_MIGRATION.md`](packages/dbx-web/COLOR_MIGRATION.md).

A full, per-rule before/after ledger lives in
[`packages/dbx-web/VISUAL_CHANGES.md`](packages/dbx-web/VISUAL_CHANGES.md). To preview the new look
under your own theme before upgrading, mount the `<dbx-style-demo>` showcase (from
`@dereekb/dbx-web/style-demo`) in a sandbox route and toggle your light/dark themes.

### Breaking Changes
- **Removed the `dbx.m2-visual-compat()` SCSS mixin.** The `_m2-visual-compat.scss` partial was
  renamed to `_shapes.scss`, and `@dereekb/dbx-web` now only forwards `dbx-components-shapes()`. The
  `m2-visual-compat()` mixin (which restored M2 ~4px shapes, 16px pill chips, and a square list
  indicator) no longer exists.
- **`.dbx-chip` no longer emits the fake `mat-standard-chip` class** and its default corner radius
  changed from a full pill to the M3 "small" corner (`--mat-sys-corner-small`). The chip layout rules
  merged into the base `.dbx-chip` class. See the chip entry in `VISUAL_CHANGES.md`.
- **`.dbx-{color}-bg` classes no longer paint** — they only set `--dbx-bg-color-current` /
  `--dbx-color-current`. Pair them with `dbx-color-bg` to keep a painted background. Plain
  `.dbx-{color}` text classes are unchanged.
- **`[dbxColor]` no longer paints plain elements** — it provides tokens + the `.dbx-color` marker;
  add `dbx-color-bg` on generic elements that relied on the painted background. dbx components paint
  themselves from the tokens.
- **Removed color passthrough inputs** (`color` on `dbx-loading`/`dbx-basic-loading`/
  `dbx-loading-progress`/`dbx-bar`/`dbx-bar-header`/`dbx-pagebar`/`dbx-sidenav`/`dbx-sidenav-page`/
  `dbx-sidenav-pagebar`, and `buttonColor` on `DbxProgressButtonConfig`). Apply `[dbxColor]`
  directly on the component element instead. **Not removed:** `color` on `dbx-button`, `dbx-chip`,
  and `dbx-step-block` — button and chip host a `DbxColorDirective` (via `hostDirectives`) and push
  their resolved color (including `DbxButtonEcho.color`) into it; applying `[dbxColor]` to
  `dbx-button`/`dbx-chip` now throws `NG0309` (duplicate directive).
- **`<dbx-loading>` no longer defaults to `'primary'`** — uncolored loading indicators use the
  Material default indicator color.
- **Renamed the `@dereekb/dbx-form` preset search form exports** to the `DbxForge*` family they
  belong to: `DbxFormSearchFormComponent` → `DbxForgePresetSearchFormComponent`,
  `DbxFormSearchFormFieldsConfig` → `DbxForgePresetSearchFormFieldsConfig`,
  `DbxFormSearchFormFieldsValue` → `DbxForgePresetSearchFormFieldsValue`, and
  `dbxFormSearchFormFields` → `dbxForgePresetSearchFormFields`. No deprecated aliases are kept. The
  `dbx-form-search-form` selector and `.dbx-form-search-form` host class are unchanged.
- **Removed the deprecated `filter` param** from `ZohoCrmGetRelatedRecordsRequest` and
  `ZohoRecruitGetRelatedRecordsRequest` in `@dereekb/zoho`. It was a `ZohoPageFilter` that both
  requests already extend, so set `page` / `per_page` on the request directly instead.
- **Reshaped the `LoadingState` generics** in `@dereekb/rxjs`, plus removed and re-signed several
  exports. That one is large enough to have its own walkthrough in the upgrade-info document linked
  below.

### Migration Steps
- **Replace `@include dbx.m2-visual-compat();`** in your theme mixin(s) with one of:
  - `@include dbx.dbx-components-shapes();` — the recommended restrained 8px house style (what the
    dbx-components demo and the new-app scaffold now use), **or**
  - nothing — drop the include entirely to inherit Angular Material's full M3 default shapes, **or**
  - your own root-selector block that sets the `--mat-*-container-shape*` custom properties to the
    values you want to keep.
- If you previously relied on the M2 pill chip, restore it per-app with
  `--dbx-chip-container-shape: var(--mat-sys-corner-full);` (see the chip batch entry). If you
  targeted `.mat-standard-chip` in your own CSS to style dbx chips, retarget `.dbx-chip`.
- Review `packages/dbx-web/VISUAL_CHANGES.md` for the remaining color/divider/typography deltas;
  none require code changes but they do change rendering.
- Follow [`packages/dbx-web/COLOR_MIGRATION.md`](packages/dbx-web/COLOR_MIGRATION.md) for the color
  system refactor: grep recipes for finding static `dbx-{color}-bg` usages (append `dbx-color-bg`),
  removed `color` inputs (rename to `dbxColor`), and `[dbxColor]` on plain painted elements (add
  `dbx-color-bg`), plus the scoped `.dbx-color` SCSS pattern for making your own components respond
  to an external `[dbxColor]`.

Migration/Upgrade info for the tooling changes (Nx 23, Angular 22, zone.js removal, ESM, Vitest) and
for the `@dereekb/*` API changes listed above is available in the
[`setup/upgrades/v13-to-v14/v13-to-v14-upgrade-info.md`](setup/upgrades/v13-to-v14/v13-to-v14-upgrade-info.md)
document, which carries the sed/grep recipes for each rename.

## Migration of v11.x.x to v12.x.x
### Overview
Version 11 to 12 stays upgrades dbx-component to Angular 18 and the equivalent Nx version. The minimum number of breaking changes are introduced as possible, but all "compat"/deprecated marked code is cleared again for this major version.

### Breaking Changes


### Migration Steps
Migration/Upgrade info is available in the `setup/v11-to-v12-upgrade-info.md` document.

## Migration of v10.x.x to v11.x.x
### Overview
Version 10 to 11 stays on Angular 16, but updates the build target to ES2022. The change to ES2022 brought about some breaking changes with regards to the implicit "useDefineForClassFields" usage. We decided to just update the entire project to use Angular's inject() and replaced some classes with their pojo/functional equivalent and now force "useDefineForClassFields"=true for all builds.

Some related threads to the useDefineForClassFields usage:
- https://github.com/microsoft/TypeScript/issues/52331
- https://github.com/microsoft/vscode/issues/186726
- https://github.com/ngrx/platform/issues/3654

### Breaking Changes
- `tsconfig.base.json` now targets `ES2022`
- `tsconfig.base.json` now has the configuration `"useDefineForClassFields"=true`, which explicitly declares useDefineForClassFields
- All dbx-components Angular components and directives were update to use Angular's `inject()` functionality and reduced dependency on constructor injection.
- The `AbstractSubscriptionDirective` had the constructor removed. Update any subclasses.
- Many dbx-component classes had their constructor removed where only items were being injected. Child classes no longer need to pass those constructors, so update those classes.
- Updated various LoadingState related functions. A compatability of all the prior functions is available for v11.
- `DbxRouteParamReaderInstance` is now an interface. The getter/setter is replaced with methods.
- `DbxFirebaseIdRouteParamRedirectInstance` is now an interface. The getter/setter is replaced with methods.
- The `DbxTextCompatModule` has been added to include a number of deprecated components that were removed from `DbxTextModule`.
- Renamed `AbstractDbxPresetFilterMenuComponent` to `AbstractDbxPresetFilterMenuDirective`
- Removed deprecated type `HandleActionWithFunctionOrContext` and related deprecated types
- Removed deprecated function `modelFirebaseFunctionMapFactory()`
- Removed deperecated type `FirestoreStringTransformOption` and other deprecated firestore snapshot-type functions
- Removed deprecated string `CREATE_MODEL_APP_FUNCTION_KEY` and related strings
- Removed mergeIntoArray and related types
- Renamed `DbxFormExpandWrapperComponent` and related values. The function was always `expandWrapper()` so this change most likely causes no issues.
- Removed `ZohoRecruitModule` and replaced it will `appZohoRecruitModuleMetadata()`
- Most `PageItemIteration` and related implementations are now functional. `maxPageLoadLimit` is now split into a getter and setter function, instead of a get/set on the variable.
- `MappedItemIterationInstance` and related types are now interfaces with functional implementations. 
- `BooleanKeyArrayUtilityInstance` was removed and replaced with a functional implementation, `booleanKeyArrayUtility`. The `BooleanStringKeyArrayUtility` is now deprecated.
- `DbxAnalyticsStreamEventAnalyticsEventWrapper` is now an interface

## Migration of v9.x.x to v10.x.x
### Migration Steps
Migration/Upgrade info is available in the `setup/v9-to-v10-upgrade-info.md` document.
