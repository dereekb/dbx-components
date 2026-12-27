/* eslint-disable @nx/enforce-module-boundaries */
// AUTO-GENERATED — DO NOT EDIT.
// Run `pnpm nx run demo-cli:generate-api-manifest` to refresh.

import {
  askEditorTabUserParamsType,
  createFormSpaceParamsType,
  createNoteTreeNoteParamsType,
  createNotificationUserParamsType,
  createOidcClientParamsType,
  createStorageFileParamsType,
  createStorageFileSignedUploadUrlParamsType,
  createUserExternalConnectionParamsType,
  deleteFormSpaceParamsType,
  deleteNoteTreeNoteParamsType,
  deleteOidcClientParamsType,
  deleteOidcTokenParamsType,
  deleteStorageFileParamsType,
  disconnectUserExternalConnectionParamsType,
  downloadMultipleStorageFilesParamsType,
  downloadStorageFileParamsType,
  initializeAllStorageFilesFromUploadsParamsType,
  initializeStorageFileFromUploadParamsType,
  lockFormSpaceParamsType,
  notificationUserHealthCheckAutofixParamsType,
  notificationUserHealthCheckParamsType,
  processStorageFileParamsType,
  readMultipleStorageFilesMetadataParamsType,
  readNotificationTaskBotOptOutsParamsType,
  readStorageFileMetadataParamsType,
  readUserExternalConnectionAuthorizeStateParamsType,
  readUserExternalConnectionDataParamsType,
  regenerateStorageFileGroupContentParamsType,
  registerNotificationUserPushDeviceParamsType,
  removeFormSpaceFileParamsType,
  removeNotificationUserPushDeviceParamsType,
  reopenFormSpaceParamsType,
  resyncNotificationUserParamsType,
  rotateCalendarIcsParamsType,
  rotateOidcClientSecretParamsType,
  runNotificationTaskBotEntryParamsType,
  sendNotificationParamsType,
  submitFormSpaceParamsType,
  syncStorageFileWithGroupsParamsType,
  tellEditorTabUserParamsType,
  unlinkUserExternalConnectionLoginParamsType,
  updateFormSpaceParamsType,
  updateNoteTreeNoteParamsType,
  updateNotificationBoxParamsType,
  updateNotificationBoxRecipientParamsType,
  updateNotificationSummaryParamsType,
  updateNotificationTaskBotEntryParamsType,
  updateNotificationTaskBotOptOutParamsType,
  updateNotificationUserParamsType,
  updateNotificationUserPushDeviceParamsType,
  updateOidcClientParamsType,
  updateStorageFileGroupParamsType,
  updateStorageFileParamsType,
  updateUserExternalConnectionDataParamsType
} from '@dereekb/firebase';
import { createOpenRouterPromptVersionParamsType, createOpenRouterTemplateParamsType, previewOpenRouterTemplateParamsType, queryOpenRouterPromptsParamsType, readOpenRouterPromptParamsType, updateOpenRouterPromptParamsType, updateOpenRouterPromptVersionParamsType } from '@dereekb/openrouter/firebase';
import {
  allPublishedGuestbookEntriesParamsType,
  createGuestbookParamsType,
  downloadProfileArchiveParamsType,
  entryDetailsGuestbookEntryParamsType,
  exampleReadParamsType,
  finishOnboardingProfileParamsType,
  guestbookEntryParamsType,
  insertGuestbookEntryParamsType,
  likeGuestbookEntryParamsType,
  profileCreateTestCalendarEventParamsType,
  profileCreateTestNotificationParamsType,
  profileCreateTestNotificationTaskBotParamsType,
  publishGuestbookParamsType,
  queryGuestbookEntriesParamsType,
  resetProfilePasswordParamsType,
  setGuestbookLockedParamsType,
  setProfileUsernameParamsType,
  subscribeToGuestbookNotificationsParamsType,
  updateProfileParamsType
} from 'demo-firebase';
import { type CliApiManifest, type CliGeneratedManifestStamp, type CliModelManifest, type CliEnumManifest } from '@dereekb/dbx-cli';

export const DEMO_CLI_API_MANIFEST_STAMP: CliGeneratedManifestStamp = { generatorVersion: '14.36.0' };

export const DEMO_CLI_API_MANIFEST: CliApiManifest = [
  {
    model: 'calendar',
    verb: 'update',
    specifier: 'rotateIcs',
    paramsTypeName: 'RotateCalendarIcsParams',
    paramsValidator: rotateCalendarIcsParamsType,
    resultTypeName: 'RotateCalendarIcsResult',
    groupName: 'Calendar',
    sourceFile: 'packages/firebase/src/lib/model/calendar/calendar.api.ts',
    description:
      "Rotates the calendar's public ICS link, revoking the previous one.\n\nFlags the current ICS StorageFile for delete and clears the calendar's pointer + url, then re-syncs\nso a fresh StorageFile — and therefore a fresh url — is minted. Existing subscribers to the old url\nbreak by design; that is the revocation.",
    paramsTypeDescription: "Parameters for rotating a Calendar's published ICS link.",
    resultTypeDescription: "Result of rotating a Calendar's published ICS link.",
    resultFields: [
      { name: 'revokedIcsStorageFile', typeText: 'boolean', description: 'True if an existing ICS StorageFile was flagged for delete, revoking the url that named it.\n\nFalse when the calendar had never published one, in which case the rotation is a no-op that still\nqueues a first publish.' },
      { name: 'createdIcsStorageFile', typeText: 'boolean', description: 'True if the immediate re-sync minted the replacement ICS StorageFile.' },
      {
        name: 'publishedIcs',
        typeText: 'boolean',
        description:
          'True if the expedited publish finished, meaning the replacement url is already live in `Calendar.iu`.\n\nFalse means only that the publish did not complete INLINE — the replacement is still queued and the\nregular sweep will publish it. Rotation itself has already succeeded either way, so a caller treats this\nas "is the new link ready to show yet", never as a failure.'
      }
    ]
  },
  {
    model: 'editorTabUser',
    verb: 'invoke',
    specifier: 'ask',
    paramsTypeName: 'AskEditorTabUserParams',
    paramsValidator: askEditorTabUserParamsType,
    resultTypeName: 'DbxEditorTabReply',
    groupName: 'EditorTab',
    sourceFile: 'packages/firebase/src/lib/model/editortab/editortab.api.ts',
    description: "An agent asks the caller's open editor pages what is open, selected and not saved, sets the selection, or shows a proposal.\n\nIt waits for the pages, and never edits what is open there.",
    paramsTypeDescription: "Parameters for what an agent asks of the open pages.\n\nAlways the caller's own pages, resolved from their auth.",
    paramsFields: [
      { name: 'request', typeText: 'JSONEncodedString', description: 'A `DbxEditorTabRequest` as JSON: `read`, `select` or `show`.' },
      { name: 'tab', typeText: 'Maybe<DbxEditorTabId>', description: 'The page to ask. None = the one that was used last.' }
    ]
  },
  {
    model: 'editorTabUser',
    verb: 'invoke',
    specifier: 'tell',
    paramsTypeName: 'TellEditorTabUserParams',
    paramsValidator: tellEditorTabUserParamsType,
    resultTypeName: 'TellEditorTabUserResult',
    groupName: 'EditorTab',
    sourceFile: 'packages/firebase/src/lib/model/editortab/editortab.api.ts',
    description: 'A page says hello or goodbye, or answers a question.',
    paramsTypeDescription: "Parameters for what a page tells the server.\n\nAlways about the caller's own pages, resolved from their auth.",
    paramsFields: [{ name: 'message', typeText: 'JSONEncodedString', description: 'A `DbxEditorTabMessage` as JSON: `hello`, `answer` or `bye`.' }],
    resultTypeDescription: 'What the server says to a message of a page.',
    resultFields: [
      { name: 'at', typeText: 'UnixDateTimeMillisecondsNumber', description: 'The time of the server, read last. The page works out from it how far its own clock is off.' },
      { name: 'isTaken', typeText: 'boolean', description: 'Whether the message counts. False = it is an answer that nobody waits for any more, and nothing was kept of it.' }
    ]
  },
  {
    model: 'formSpace',
    verb: 'create',
    specifier: '_',
    paramsTypeName: 'CreateFormSpaceParams',
    paramsValidator: createFormSpaceParamsType,
    groupName: 'FormSpace',
    sourceFile: 'packages/firebase/src/lib/model/formspace/formspace.api.ts',
    paramsTypeDescription: 'Parameters for creating a FormSpace.',
    paramsFields: [
      { name: 'formSpaceType', typeText: 'FormSpaceType', description: 'The registered {@link FormSpaceType} to create. Creation of an unregistered type is rejected.' },
      { name: 'displayName', typeText: 'Maybe<string>', description: 'Display name for the space.' },
      { name: 'targetModelKey', typeText: 'Maybe<FirestoreModelKey>', description: 'The model this space is being opened against, if any.' },
      { name: 'data', typeText: 'Maybe<T>', description: 'Initial form data.' }
    ]
  },
  {
    model: 'formSpace',
    verb: 'delete',
    specifier: '_',
    paramsTypeName: 'DeleteFormSpaceParams',
    paramsValidator: deleteFormSpaceParamsType,
    groupName: 'FormSpace',
    sourceFile: 'packages/firebase/src/lib/model/formspace/formspace.api.ts',
    paramsTypeDescription: 'Parameters for deleting a FormSpace and flagging its uploaded files for deletion.'
  },
  {
    model: 'formSpace',
    verb: 'update',
    specifier: '_',
    paramsTypeName: 'UpdateFormSpaceParams',
    paramsValidator: updateFormSpaceParamsType,
    groupName: 'FormSpace',
    sourceFile: 'packages/firebase/src/lib/model/formspace/formspace.api.ts',
    paramsTypeDescription: "Parameters for updating a draft FormSpace's content.\n\n`data` REPLACES the stored JSON rather than merging into it. The client owns the whole form; a merge\nwould make clearing a field impossible to express.",
    paramsFields: [
      { name: 'displayName', typeText: 'Maybe<string>' },
      { name: 'data', typeText: 'Maybe<T>' }
    ]
  },
  {
    model: 'formSpace',
    verb: 'update',
    specifier: 'lock',
    paramsTypeName: 'LockFormSpaceParams',
    paramsValidator: lockFormSpaceParamsType,
    groupName: 'FormSpace',
    sourceFile: 'packages/firebase/src/lib/model/formspace/formspace.api.ts',
    paramsTypeDescription: "Parameters for locking a submitted FormSpace's submission immediately."
  },
  {
    model: 'formSpace',
    verb: 'update',
    specifier: 'removeFile',
    paramsTypeName: 'RemoveFormSpaceFileParams',
    paramsValidator: removeFormSpaceFileParamsType,
    groupName: 'FormSpace',
    sourceFile: 'packages/firebase/src/lib/model/formspace/formspace.api.ts',
    paramsTypeDescription:
      "Parameters for removing one uploaded file from a FormSpace slot.\n\nThe file is dropped from the space's `f` array and its StorageFile is FLAGGED for deletion, never deleted\ninline — the StorageFile delete sweep owns removing the object, and a second code path that removed it\nhere is how an orphaned object gets left behind.",
    paramsFields: [
      { name: 'slot', typeText: 'FormSpaceFileSlot', description: 'The slot holding the file.' },
      { name: 'storageFileId', typeText: 'Maybe<StorageFileId>', description: 'The StorageFile to remove.\n\nOptional only when the slot holds exactly one file: a folder slot with several files has no unambiguous\n"the" file, so omitting it there is an error rather than a guess.' }
    ]
  },
  {
    model: 'formSpace',
    verb: 'update',
    specifier: 'reopen',
    paramsTypeName: 'ReopenFormSpaceParams',
    paramsValidator: reopenFormSpaceParamsType,
    groupName: 'FormSpace',
    sourceFile: 'packages/firebase/src/lib/model/formspace/formspace.api.ts',
    paramsTypeDescription:
      "Parameters for reopening a submitted FormSpace back into an editable draft.\n\nNo options: whether the space may be reopened is the type's policy plus the caller's `reopen` role, and\nneither is anything a client gets to say. The acting user is taken from the request, never the body,\nbecause it is what `rby` records."
  },
  {
    model: 'formSpace',
    verb: 'update',
    specifier: 'submit',
    paramsTypeName: 'SubmitFormSpaceParams',
    paramsValidator: submitFormSpaceParamsType,
    resultTypeName: 'SubmitFormSpaceResult',
    groupName: 'FormSpace',
    sourceFile: 'packages/firebase/src/lib/model/formspace/formspace.api.ts',
    paramsTypeDescription: 'Parameters for submitting a FormSpace.',
    paramsFields: [{ name: 'runImmediately', typeText: 'Maybe<boolean>', description: "Whether to run the submission's processing task immediately rather than waiting for the queue." }],
    resultTypeDescription: 'Result of submitting a FormSpace.',
    resultFields: [
      { name: 'processingNotificationKey', typeText: 'string', description: 'The key of the NotificationTask processing the submission.' },
      { name: 'processingTaskCreated', typeText: 'boolean', description: 'True if the processing task was newly created by this call.' }
    ]
  },
  {
    model: 'guestbook',
    verb: 'create',
    paramsTypeName: 'CreateGuestbookParams',
    paramsValidator: createGuestbookParamsType,
    groupName: 'Guestbook',
    sourceFile: 'components/demo-firebase/src/lib/model/guestbook/guestbook.api.ts',
    description: "Creates a guestbook owned by the caller.\n\nIt starts unlocked, and unpublished unless `published` is set. Returns the new guestbook's key in `modelKeys`.",
    paramsFields: [
      { name: 'name', typeText: 'string' },
      { name: 'published', typeText: 'Maybe<boolean>' },
      { name: 'cby', typeText: 'Maybe<ProfileId>' }
    ]
  },
  {
    model: 'guestbook',
    verb: 'query',
    paramsTypeName: 'QueryGuestbooksParams',
    resultTypeName: 'OnCallQueryModelResult',
    groupName: 'Guestbook',
    sourceFile: 'components/demo-firebase/src/lib/model/guestbook/guestbook.api.ts',
    paramsTypeDescription: 'Query parameters for searching guestbooks.',
    paramsFields: [{ name: 'published', typeText: 'boolean', description: 'Filter by published status. When omitted, returns all guestbooks.' }]
  },
  {
    model: 'guestbook',
    verb: 'update',
    specifier: 'publish',
    paramsTypeName: 'PublishGuestbookParams',
    paramsValidator: publishGuestbookParamsType,
    groupName: 'Guestbook',
    sourceFile: 'components/demo-firebase/src/lib/model/guestbook/guestbook.api.ts',
    paramsTypeDescription: 'Parameters for the `guestbook / update / publish` call. One-way publish of the targeted guestbook.'
  },
  {
    model: 'guestbook',
    verb: 'update',
    specifier: 'setLocked',
    paramsTypeName: 'SetGuestbookLockedParams',
    paramsValidator: setGuestbookLockedParamsType,
    groupName: 'Guestbook',
    sourceFile: 'components/demo-firebase/src/lib/model/guestbook/guestbook.api.ts',
    description: 'Locks or unlocks the guestbook targeted by `key`. Only its creator or an admin may call it.\n\nA locked guestbook refuses new entries and publishing, and freezes the moderation notes on its entries.',
    paramsTypeDescription: 'Parameters for the `guestbook / update / setLocked` call. Locks or unlocks the targeted guestbook.',
    paramsFields: [{ name: 'locked', typeText: 'boolean', description: 'Whether the guestbook should be locked.' }]
  },
  {
    model: 'guestbook',
    verb: 'update',
    specifier: 'subscribeToNotifications',
    paramsTypeName: 'SubscribeToGuestbookNotificationsParams',
    paramsValidator: subscribeToGuestbookNotificationsParamsType,
    groupName: 'Guestbook',
    sourceFile: 'components/demo-firebase/src/lib/model/guestbook/guestbook.api.ts',
    description: 'Subscribes a user to the notifications of the guestbook targeted by `key`.\n\n`uid` defaults to the caller. Only an admin can subscribe another user; anyone else always subscribes themselves.'
  },
  {
    model: 'guestbookEntry',
    verb: 'delete',
    paramsTypeName: 'GuestbookEntryParams',
    paramsValidator: guestbookEntryParamsType,
    groupName: 'Guestbook',
    sourceFile: 'components/demo-firebase/src/lib/model/guestbook/guestbook.api.ts',
    description: "Deletes the caller's own entry in a guestbook.\n\nPass the guestbook as `guestbook` (its id or its full key), not the entry's key. An entry's id is its author's uid, so\nthis always targets the caller's entry. Succeeds without changing anything when the caller has no entry.",
    paramsFields: [{ name: 'guestbook', typeText: 'GuestbookId | GuestbookKey', description: 'The guestbook the entry is in: its id (`abc123`) or its full key (`gb/abc123`).' }]
  },
  {
    model: 'guestbookEntry',
    verb: 'invoke',
    specifier: 'allPublishedEntries',
    paramsTypeName: 'AllPublishedGuestbookEntriesParams',
    paramsValidator: allPublishedGuestbookEntriesParamsType,
    resultTypeName: 'AllPublishedGuestbookEntriesResult',
    groupName: 'Guestbook',
    sourceFile: 'components/demo-firebase/src/lib/model/guestbook/guestbook.api.ts',
    paramsTypeDescription:
      'Parameters for the `guestbookEntry / invoke / allPublishedEntries` RPC.\n\nServer-side equivalent of the client-side\n{@link QUERY_ALL_PUBLISHED_GUESTBOOK_ENTRIES_ACTION} composition — paginates\nthe cross-guestbook query internally and returns one aggregate response. Use\nthis when the caller wants a single round trip instead of driving pagination.',
    paramsFields: [{ name: 'limit', typeText: 'Maybe<number>', description: 'Cap the number of entries returned. The server enforces an additional hard upper bound.' }],
    resultTypeDescription: 'Result of an all-published-entries invoke.',
    resultFields: [
      { name: 'count', typeText: 'number' },
      { name: 'entries', typeText: 'ReadonlyArray<GuestbookEntry>' },
      { name: 'hitLimit', typeText: 'boolean' }
    ],
    mcpResultTypeName: 'AllPublishedGuestbookEntriesMcpResult',
    mcpResultTypeDescription:
      "MCP-mapped projection of {@link AllPublishedGuestbookEntriesResult}.\n\nReturned to MCP clients via the handler's `mapSuccessfulResult` mapper — drops the potentially\nlarge `entries` array (an LLM rarely needs every full entry document) down to the aggregate\ncounts, demonstrating how MCP access can strip unhelpful information from a callModel result.",
    mcpResultFields: [
      { name: 'count', typeText: 'number', description: 'Number of published entries gathered.' },
      { name: 'hitLimit', typeText: 'boolean', description: 'Whether the server-side hard cap was hit before the collection group was exhausted.' }
    ]
  },
  {
    model: 'guestbookEntry',
    verb: 'invoke',
    specifier: 'entryDetails',
    paramsTypeName: 'EntryDetailsGuestbookEntryParams',
    paramsValidator: entryDetailsGuestbookEntryParamsType,
    resultTypeName: 'EntryDetailsGuestbookEntryResult',
    groupName: 'Guestbook',
    sourceFile: 'components/demo-firebase/src/lib/model/guestbook/guestbook.api.ts',
    paramsTypeDescription: "Parameters for the `guestbookEntry / invoke / entryDetails` RPC.\n\nTargets a single GuestbookEntry by key (the store's current document) and\nreturns a computed summary. Exists primarily as a keyed-invoke example\nexercising {@link firebaseDocumentStoreInvokeFunction}.",
    resultTypeDescription: 'Result of an entry-details invoke — a small computed projection of the targeted GuestbookEntry.',
    resultFields: [
      { name: 'key', typeText: 'FirestoreModelKey' },
      { name: 'messageLength', typeText: 'number' },
      { name: 'signedLength', typeText: 'number' },
      { name: 'published', typeText: 'boolean' },
      { name: 'likes', typeText: 'number' },
      { name: 'ageMs', typeText: 'Milliseconds' }
    ]
  },
  {
    model: 'guestbookEntry',
    verb: 'query',
    specifier: '_',
    paramsTypeName: 'QueryGuestbookEntriesParams',
    paramsValidator: queryGuestbookEntriesParamsType,
    resultTypeName: 'OnCallQueryModelResult',
    groupName: 'Guestbook',
    sourceFile: 'components/demo-firebase/src/lib/model/guestbook/guestbook.api.ts',
    paramsTypeDescription: 'Query parameters for searching guestbook entries for one guestbook.\n\nUsed with the default `guestbookEntry.query._` specifier — for cross-guestbook\ncollection-group queries, see {@link QueryAllGuestbookEntriesParams}.',
    paramsFields: [
      { name: 'guestbook', typeText: 'GuestbookId | GuestbookKey', description: 'The guestbook to query entries from: its id (`abc123`) or its full key (`gb/abc123`). Required.' },
      { name: 'published', typeText: 'boolean', description: 'Filter by published status. When omitted, returns all entries.' }
    ]
  },
  {
    model: 'guestbookEntry',
    verb: 'query',
    specifier: 'entries',
    paramsTypeName: 'QueryAllGuestbookEntriesParams',
    resultTypeName: 'OnCallQueryModelResult',
    groupName: 'Guestbook',
    sourceFile: 'components/demo-firebase/src/lib/model/guestbook/guestbook.api.ts',
    paramsTypeDescription: 'Query parameters for searching GuestbookEntry across all guestbooks via the collection group.\n\nUsed with the `guestbookEntry.query.entries` specifier — unlike\n{@link QueryGuestbookEntriesParams}, the parent guestbook key is NOT required.',
    paramsFields: [{ name: 'published', typeText: 'boolean', description: 'Filter by published status. When omitted, returns all entries the caller is allowed to see\n(server-side admin gate may restrict non-admins to `published: true`).' }]
  },
  {
    model: 'guestbookEntry',
    verb: 'update',
    specifier: 'insert',
    paramsTypeName: 'InsertGuestbookEntryParams',
    paramsValidator: insertGuestbookEntryParamsType,
    resultTypeName: 'InsertGuestbookEntryResult',
    groupName: 'Guestbook',
    sourceFile: 'components/demo-firebase/src/lib/model/guestbook/guestbook.api.ts',
    description: "Creates or updates the caller's entry in a guestbook. Each user has one entry per guestbook.\n\nPass the guestbook as `guestbook`: its id or its full key. Fails when the guestbook is locked. Returns the entry's\nkey in `modelKeys`.",
    paramsFields: [
      { name: 'message', typeText: 'string' },
      { name: 'signed', typeText: 'string' },
      { name: 'published', typeText: 'boolean' }
    ],
    resultTypeDescription: 'Result of the `guestbookEntry / update / insert` call.',
    resultFields: [{ name: 'modelKeys', typeText: '[GuestbookEntryKey]', description: "Key of the caller's entry: the one just created, or the existing one that was updated." }]
  },
  {
    model: 'guestbookEntry',
    verb: 'update',
    specifier: 'like',
    paramsTypeName: 'LikeGuestbookEntryParams',
    paramsValidator: likeGuestbookEntryParamsType,
    groupName: 'Guestbook',
    sourceFile: 'components/demo-firebase/src/lib/model/guestbook/guestbook.api.ts',
    description: "Adds one like to the published guestbook entry targeted by `key`, the entry's own key (`gb/<guestbookId>/gbe/<uid>`).\n\nFails when the entry is not published."
  },
  {
    model: 'noteTreeNote',
    verb: 'create',
    paramsTypeName: 'CreateNoteTreeNoteParams',
    paramsValidator: createNoteTreeNoteParamsType,
    groupName: 'NoteTree',
    sourceFile: 'packages/firebase/src/lib/model/notetree/notetree.api.ts',
    description: "Creates a note, or upserts the subject's single note for a single-mode type.",
    paramsTypeDescription: 'Parameters for creating a note. For a single-mode type, a create of an existing note upserts it.',
    paramsFields: [
      { name: 'owner', typeText: 'FirestoreModelKey', description: 'Key of the owner model whose tree holds the note.' },
      { name: 'subject', typeText: 'NoteTreeSubjectKey', description: 'Key of the subject the note is attached to.' },
      { name: 'type', typeText: 'NoteTreeNoteTypeCode', description: 'The note type code.' },
      { name: 'body', typeText: 'string', description: "The note's text." }
    ]
  },
  {
    model: 'noteTreeNote',
    verb: 'delete',
    paramsTypeName: 'DeleteNoteTreeNoteParams',
    paramsValidator: deleteNoteTreeNoteParamsType,
    groupName: 'NoteTree',
    sourceFile: 'packages/firebase/src/lib/model/notetree/notetree.api.ts',
    description: "Deletes a note, under the type's delete policy.",
    paramsTypeDescription: "Parameters for deleting a note. `key` is the note's key."
  },
  {
    model: 'noteTreeNote',
    verb: 'update',
    paramsTypeName: 'UpdateNoteTreeNoteParams',
    paramsValidator: updateNoteTreeNoteParamsType,
    groupName: 'NoteTree',
    sourceFile: 'packages/firebase/src/lib/model/notetree/notetree.api.ts',
    description: "Edits a note's body, under the type's edit policy.",
    paramsTypeDescription: "Parameters for editing a note's body. `key` is the note's key.",
    paramsFields: [{ name: 'body', typeText: 'string', description: "The note's new text." }]
  },
  {
    model: 'notification',
    verb: 'update',
    specifier: 'send',
    paramsTypeName: 'SendNotificationParams',
    paramsValidator: sendNotificationParamsType,
    resultTypeName: 'SendNotificationResult',
    groupName: 'NotificationBox',
    sourceFile: 'packages/firebase/src/lib/model/notification/notification.api.ts',
    paramsTypeDescription: 'Used for sending the notification immediately, if it has not already been sent.',
    paramsFields: [
      { name: 'ignoreSendAtThrottle', typeText: 'Maybe<boolean>' },
      { name: 'throwErrorIfSent', typeText: 'Maybe<boolean>' }
    ],
    resultTypeDescription: 'Detailed result returned by the `sendNotification` function, describing the outcome of sending a single notification.',
    resultFields: [
      { name: 'notificationTemplateType', typeText: 'Maybe<NotificationTemplateType>' },
      { name: 'isKnownTemplateType', typeText: 'Maybe<boolean>' },
      { name: 'isNotificationTask', typeText: 'boolean' },
      { name: 'isLoggedEvent', typeText: 'boolean', description: 'True if the notification was a logged-event record (`st === LOGGED_EVENT`). Logged events bypass\nthe send pipeline entirely; the factory short-circuits and returns immediately when one is loaded.' },
      { name: 'isUniqueNotificationTask', typeText: 'boolean' },
      { name: 'uniqueNotificationTaskConflict', typeText: 'boolean' },
      { name: 'isConfiguredTemplateType', typeText: 'Maybe<boolean>' },
      { name: 'throttled', typeText: 'boolean' },
      { name: 'success', typeText: 'boolean' },
      { name: 'notificationTaskCompletionType', typeText: 'Maybe<NotificationTaskServiceTaskHandlerCompletionType>' },
      { name: 'notificationTaskPartsRunCount', typeText: 'Maybe<number>' },
      { name: 'notificationTaskLoopingProtectionTriggered', typeText: 'Maybe<boolean>' },
      { name: 'notificationMarkedDone', typeText: 'boolean' },
      { name: 'createdBox', typeText: 'boolean' },
      { name: 'notificationBoxNeedsInitialization', typeText: 'boolean' },
      { name: 'deletedNotification', typeText: 'boolean' },
      { name: 'exists', typeText: 'boolean' },
      { name: 'boxExists', typeText: 'boolean' },
      { name: 'tryRun', typeText: 'boolean' },
      { name: 'sendEmailsResult', typeText: 'Maybe<NotificationSendEmailMessagesResult>' },
      { name: 'sendTextsResult', typeText: 'Maybe<NotificationSendTextMessagesResult>' },
      { name: 'sendNotificationSummaryResult', typeText: 'Maybe<NotificationSendNotificationSummaryMessagesResult>' },
      { name: 'sendPushNotificationsResult', typeText: 'Maybe<NotificationSendPushMessagesResult>' },
      { name: 'loadMessageFunctionFailure', typeText: 'boolean' },
      { name: 'buildMessageFailure', typeText: 'boolean' },
      { name: 'onSendAttemptedResult', typeText: 'Maybe<SendNotificationResultOnSendCompleteResult>' },
      { name: 'onSendSuccessResult', typeText: 'Maybe<SendNotificationResultOnSendCompleteResult>' }
    ]
  },
  {
    model: 'notificationBox',
    verb: 'update',
    specifier: '_',
    paramsTypeName: 'UpdateNotificationBoxParams',
    paramsValidator: updateNotificationBoxParamsType,
    groupName: 'NotificationBox',
    sourceFile: 'packages/firebase/src/lib/model/notification/notification.api.ts',
    paramsTypeDescription: 'Used for updating the NotificationBox.'
  },
  {
    model: 'notificationBox',
    verb: 'update',
    specifier: 'recipient',
    paramsTypeName: 'UpdateNotificationBoxRecipientParams',
    paramsValidator: updateNotificationBoxRecipientParamsType,
    groupName: 'NotificationBox',
    sourceFile: 'packages/firebase/src/lib/model/notification/notification.api.ts',
    paramsTypeDescription: 'Used to create/update a notification box recipient.',
    paramsFields: [
      { name: 'key', typeText: 'FirestoreModelKey' },
      { name: 'i', typeText: 'Maybe<IndexNumber>' },
      { name: 'uid', typeText: 'Maybe<FirebaseAuthUserId>' },
      { name: 'insert', typeText: 'Maybe<boolean>' },
      { name: 'enabled', typeText: 'Maybe<boolean>' },
      { name: 'remove', typeText: 'Maybe<boolean>' },
      { name: 'setExclusion', typeText: 'Maybe<boolean>' }
    ]
  },
  {
    model: 'notificationSummary',
    verb: 'update',
    specifier: '_',
    paramsTypeName: 'UpdateNotificationSummaryParams',
    paramsValidator: updateNotificationSummaryParamsType,
    groupName: 'NotificationBox',
    sourceFile: 'packages/firebase/src/lib/model/notification/notification.api.ts',
    paramsTypeDescription: 'Used for updating the NotificationSummary.',
    paramsFields: [
      { name: 'flagAllRead', typeText: 'Maybe<boolean>' },
      { name: 'setReadAtTime', typeText: 'Maybe<Date>' }
    ]
  },
  {
    model: 'notificationTaskBot',
    verb: 'read',
    specifier: 'optOuts',
    paramsTypeName: 'ReadNotificationTaskBotOptOutsParams',
    paramsValidator: readNotificationTaskBotOptOutsParamsType,
    resultTypeName: 'NotificationTaskBotOptOutsResult',
    groupName: 'NotificationBox',
    sourceFile: 'packages/firebase/src/lib/model/notification/notification.api.ts',
    description: "Lists the script groups the bot's owner can opt out of, with their opt-out state. Never returns entries.\n\nCallable by the bot's owner and by admins.",
    paramsTypeDescription:
      "Used for reading the owner opt-outs of a {@link NotificationTaskBot}.\n\nThe `key` is the bot's key (see `notificationTaskBotKeyForModel()`). Lists only the script groups the bot's owner can\nopt out of; the bot's entries and script types are never returned.\n\nCallable by the bot's owner and by admins (read-only for admins).",
    resultTypeDescription: 'Result of reading or updating the owner opt-outs of a {@link NotificationTaskBot}.',
    resultFields: [{ name: 'groups', typeText: 'NotificationTaskBotOwnerOptOutGroup[]', description: 'The groups the owner can opt out of, with their opt-out state. A set `optOutAt` means the group is opted out.' }]
  },
  {
    model: 'notificationTaskBot',
    verb: 'update',
    specifier: 'entry',
    paramsTypeName: 'UpdateNotificationTaskBotEntryParams',
    paramsValidator: updateNotificationTaskBotEntryParamsType,
    resultTypeName: 'UpdateNotificationTaskBotEntryResult',
    groupName: 'NotificationBox',
    sourceFile: 'packages/firebase/src/lib/model/notification/notification.api.ts',
    description:
      "Admin-only. Enables/disables, pauses/resumes, reschedules or patches the data of a single entry. A data patch must\nsatisfy the script's `dataType`, and scripts without one refuse it. Reports `opted_out` when the owner opted out\nof the entry's group, which only the owner can undo, and `stalled` when the entry's live run is stalled.",
    paramsTypeDescription: 'Used for updating the state, schedule and data of a single entry on a {@link NotificationTaskBot}.\n\nAll changes apply in one transaction, in this order: data, state, pause, last submitted at, schedule. A refused data\npatch refuses the whole request.',
    paramsFields: [
      { name: 's', typeText: 'Maybe<NotificationTaskBotEntryState>', description: 'Enables or disables the entry. Disabling cancels the live run.' },
      { name: 'pause', typeText: 'Maybe<boolean>', description: "True pauses the entry (reason `'manual'`) and cancels the live run. False resumes it (also when it was paused until\na time) and schedules a run. False wins over {@link pauseUntil}." },
      { name: 'pauseUntil', typeText: 'Maybe<Date>', description: "Pauses the entry (reason `'manual'`) until this time; it then resumes on its own. A time in the past resumes it on\nthe next queue pass. Null is ignored. `pause: false` in the same request wins and resumes the entry." },
      { name: 'nextRunAt', typeText: 'Maybe<Date>', description: "Reschedules the entry. A date schedules a run that starts no sooner than that time, and the script's due check\nstill applies; null schedules a run due now, letting the script compute the real due time." },
      { name: 'nextRunAtExplicit', typeText: 'Maybe<Date>', description: "Reschedules the entry with an explicit run that starts at exactly this time and skips the script's due check. Wins\nover {@link nextRunAt}. Null is ignored." },
      { name: 'lsat', typeText: 'Maybe<Date>', description: "Sets the entry's last submitted at time. Null clears it." },
      {
        name: 'runImmediately',
        typeText: 'Maybe<boolean>',
        description:
          "Runs the entry's live run immediately after the update, if it has one.\n\nSkipped when this same request scheduled the live run in the future ({@link nextRunAt} or {@link nextRunAtExplicit}\nafter now, or {@link pauseUntil} given); the result then has no `runResult`. Any other live run that is scheduled in\nthe future still waits for its time. To re-evaluate an entry now, pass `nextRunAt: null` (optionally with\n`lsat: null`)."
      },
      {
        name: 'updateData',
        typeText: 'Maybe<NotificationTaskBotEntryDataUpdate<D>>',
        description:
          "Merges into the entry's script data (`d`). Only top-level keys merge: a key set to null is deleted, a key that is\nnot listed is kept, and a nested object replaces the stored one. Null or an empty object is ignored.\n\nOnly scripts that set `NotificationTaskBotScriptConfig.dataType` accept a patch, and the data after the patch must\nsatisfy it. Otherwise the whole request is refused.\n\nA patch never issues, cancels or supersedes a run. A run already in progress may still use the data it read. To\nrun again now with the new data, also pass `nextRunAt: null` and `runImmediately: true`."
      }
    ],
    resultTypeDescription: 'Result of updating a {@link NotificationTaskBot} entry.',
    resultFields: [
      {
        name: 'status',
        typeText: 'NotificationTaskBotEntryStatus',
        description:
          "Status of the entry after the update.\n\nA resume, enable or reschedule that could not take effect because the owner opted out of the entry's group reports\n`opted_out`. Admins can't undo an owner's opt-out. An entry whose live run the repair sweep marked stalled (see the\nentry's `stl`) reports `stalled`."
      },
      { name: 'taskKey', typeText: 'Maybe<NotificationTaskKey>', description: "Key of the entry's live run task, if it has one." },
      { name: 'runResult', typeText: 'Maybe<SendNotificationResult>', description: 'Result of running the live run immediately, if requested.' }
    ]
  },
  {
    model: 'notificationTaskBot',
    verb: 'update',
    specifier: 'optOut',
    paramsTypeName: 'UpdateNotificationTaskBotOptOutParams',
    paramsValidator: updateNotificationTaskBotOptOutParamsType,
    resultTypeName: 'NotificationTaskBotOptOutsResult',
    groupName: 'NotificationBox',
    sourceFile: 'packages/firebase/src/lib/model/notification/notification.api.ts',
    description: "Owner-only. Opts the bot's owner out of (or back into) script groups listed by `read:optOuts`. Admins can't\nchange an owner's opt-outs in either direction.",
    paramsTypeDescription:
      "Used for opting the bot's owner out of (or back into) script groups on a {@link NotificationTaskBot}.\n\nThe `key` is the bot's key. Only groups listed by `read:optOuts` can change, and only the bot's owner can change\nthem, in both directions. Admins can't: an admin has no way to undo an owner's opt-out. A group may not appear in\nboth lists.\n\nOpting out stops every opt-out-able entry in the group and deletes its pending run. Opting back in schedules a run\ndue now for each idle, enabled and unpaused entry, the same as an admin resume.",
    paramsFields: [
      { name: 'optOut', typeText: 'Maybe<NotificationTaskBotScriptGroupKey[]>', description: 'Groups to opt out of.' },
      { name: 'optIn', typeText: 'Maybe<NotificationTaskBotScriptGroupKey[]>', description: 'Groups to opt back into.' }
    ],
    resultTypeDescription: 'Result of reading or updating the owner opt-outs of a {@link NotificationTaskBot}.',
    resultFields: [{ name: 'groups', typeText: 'NotificationTaskBotOwnerOptOutGroup[]', description: 'The groups the owner can opt out of, with their opt-out state. A set `optOutAt` means the group is opted out.' }]
  },
  {
    model: 'notificationTaskBot',
    verb: 'update',
    specifier: 'run',
    paramsTypeName: 'RunNotificationTaskBotEntryParams',
    paramsValidator: runNotificationTaskBotEntryParamsType,
    resultTypeName: 'RunNotificationTaskBotEntryResult',
    groupName: 'NotificationBox',
    sourceFile: 'packages/firebase/src/lib/model/notification/notification.api.ts',
    description: "Admin-only. Runs a single entry on demand. Refused for disabled, paused and opted-out entries; FORCED resumes an\nentry paused with `'failed'`. Supersedes a stalled run.",
    paramsTypeDescription:
      "Used for running a single entry on a {@link NotificationTaskBot} on demand.\n\nThe live run is superseded by a new run due now. Disabled, paused and opted-out entries are refused; an entry is opted\nout when the bot's owner turned off its script group, which only the owner can undo.\n\nThe one exception: a FORCED run resumes an entry paused with the `'failed'` reason (its failure budget is spent, or a\nrun was lost under `lostRunPolicy: 'stop'`). That resume resets `fc` and stamps `rpr: 'failed'`.\n\nA stalled entry's run is superseded like any other live run: its task is deleted, and the new run clears `stl`.",
    paramsFields: [
      { name: 'trigger', typeText: 'Maybe<NotificationTaskBotRunTrigger.MANUAL | NotificationTaskBotRunTrigger.FORCED>', description: "MANUAL runs still apply the script's due check. FORCED runs skip it, and also resume an entry paused with the\n`'failed'` reason. Defaults to MANUAL." },
      { name: 'runImmediately', typeText: 'Maybe<boolean>', description: 'Whether to run the new run immediately. Defaults to true.' }
    ],
    resultTypeDescription: 'Result of running a {@link NotificationTaskBot} entry.',
    resultFields: [
      { name: 'taskKey', typeText: 'NotificationTaskKey', description: "Key of the new run task this call created.\n\nWhen the due check found a MANUAL run not due yet, that run handed over to a SCHEDULED run at the due time; the\nentry's live run (`nk`) is then that hand-over, not this task." },
      { name: 'runResult', typeText: 'Maybe<SendNotificationResult>', description: 'Result of running the new run, if it was run immediately.' }
    ]
  },
  {
    model: 'notificationUser',
    verb: 'create',
    paramsTypeName: 'CreateNotificationUserParams',
    paramsValidator: createNotificationUserParamsType,
    groupName: 'NotificationBox',
    sourceFile: 'packages/firebase/src/lib/model/notification/notification.api.ts',
    description: 'Creates the NotificationUser for a user, so they can manage their notification settings before\nbeing added to any NotificationBox.\n\nIdempotent: returns the existing document unchanged when it already exists.',
    paramsTypeDescription: 'Used for creating a new NotificationUser for a user.',
    paramsFields: [{ name: 'uid', typeText: 'FirebaseAuthUserId' }]
  },
  {
    model: 'notificationUser',
    verb: 'invoke',
    specifier: 'healthCheck',
    paramsTypeName: 'NotificationUserHealthCheckParams',
    paramsValidator: notificationUserHealthCheckParamsType,
    resultTypeName: 'NotificationUserHealthCheckResult',
    groupName: 'NotificationBox',
    sourceFile: 'packages/firebase/src/lib/model/notification/notification.api.ts',
    paramsTypeDescription:
      "Used for running a notification delivery health check for a user.\n\nThe check always inspects the user's configuration, their notification box subscriptions, and whatever\nread-only diagnostics each configured delivery method's send service offers. Actually dispatching a\ntest message is opt-in via `sendProbe`, since that delivers real mail/SMS to the user.",
    paramsFields: [
      { name: 'methods', typeText: 'Maybe<NotificationDeliveryMethod[]>', description: 'Restrict the check to these delivery methods. Defaults to every method the server has a send\nservice configured for.' },
      {
        name: 'sendProbe',
        typeText: 'Maybe<boolean>',
        description: 'Dispatch a real test message through each checked method that supports probing.\n\nDefaults to false. Delivery confirmation is asynchronous, so a dispatched probe is usually still\npending when the check returns and is resolved by a later {@link verifyPendingProbesOnly} run.'
      },
      {
        name: 'verifyPendingProbesOnly',
        typeText: 'Maybe<boolean>',
        description:
          "Only resolve probes left pending by the previous check, skipping the configuration, history, and\nprovider diagnostics.\n\nDefaults to false. This is the POLL that settles an in-flight test message, and it is deliberately\ncheap enough to be called repeatedly: it consults a provider only for a method that actually has a\nprobe in flight, and touches nothing else. It answers to its own short window rather than the run\nwindow, and advances the stored check's `vat` rather than its `at`, so polling a test message never\nconsumes the user's allowance for running the check itself."
      },
      {
        name: 'notificationTemplateType',
        typeText: 'Maybe<NotificationTemplateType>',
        description:
          "The notification template type to evaluate per-template configuration against.\n\nDefaults to the app's default template type. The default template type cannot be configured in the notification settings, so\nchecking it evaluates every known template type instead: each delivery method reports how many of the counted template\ntypes send it (see {@link templateTypes}), and a method's per-type configuration is only reported when none of them would."
      },
      {
        name: 'templateTypes',
        typeText: 'Maybe<NotificationTemplateType[]>',
        description:
          "The template types a check of the default template type counts each delivery method over — normally the types the\nuser's notification settings show (for example a settings view scoped to a set of groups).\n\nUnknown types are ignored, and an empty list counts as not given. Defaults to the scope stored on the previous check\n(`hc.tt`), then to every known template type not marked `hideFromUserSettings`.\n\nIgnored when {@link notificationTemplateType} is set."
      },
      {
        name: 'skipSubscriptionChecks',
        typeText: 'Maybe<boolean>',
        description: "Skip inspecting the user's notification box subscriptions.\n\nDefaults to false. Skipping avoids a document read per subscription, at the cost of not detecting\na subscription that is broken, still being set up, or out of sync with the user's settings."
      },
      {
        name: 'force',
        typeText: 'Maybe<boolean>',
        description:
          'Ignore the run and test message throttle windows.\n\nPRIVILEGED — admin only. The windows exist to stop a user from repeatedly hammering the delivery\nproviders and their own inbox, so this must never be honoured for an ordinary caller. The action\nitself cannot tell who is calling, so the API layer that can is responsible for clearing this\nbefore the params reach it:\n\n```ts\nconst params = isAdminInRequest(request) ? data : { ...data, force: undefined };\n```\n\nDefaults to false.'
      },
      {
        name: 'returnFullHealthCheck',
        typeText: 'Maybe<boolean>',
        description:
          "Return the complete health check rather than just the part the call was about.\n\nA `sendProbe` call is about one delivery method's test message, so by default its result carries only\nthe methods it actually probed — the caller already has the rest, and a client rendering the report\nreads it from the {@link NotificationUser} document instead. Set this to get the whole check back.\n\nDefaults to false. Has no effect on a plain run, which always returns everything, and never affects\nwhat is persisted: the stored check is always the complete picture."
      },
      { name: 'probeTargets', typeText: 'Maybe<NotificationPushDeviceId[]>', description: "PUSH only. The devices a `sendProbe` run sends its test push to.\n\nIds that are not one of the user's devices are ignored; when none remain, no test push is sent. Defaults to every device." },
      {
        name: 'acknowledgedProbeIds',
        typeText: 'Maybe<string[]>',
        description: "PUSH only. Ids of test pushes this browser saw arrive (the push's `dbxProbe` data).\n\nA `verifyPendingProbesOnly` run naming the id of a pending probe settles it as delivered, and skips the verify window,\nsince the run that dispatched the probe just used it."
      }
    ],
    resultTypeDescription: 'The result of a `healthCheck` invocation.',
    resultFields: [
      {
        name: 'healthCheck',
        typeText: 'NotificationHealthCheck',
        description:
          "The health check that was produced.\n\nThe COMPLETE check is always persisted to the {@link NotificationUser}'s `hc` field. What comes back\nhere can be narrower: a `sendProbe` call is about one delivery method's test message, so unless\n`returnFullHealthCheck` was set its result carries only the methods that were actually probed, with\n`s` rolled up over just those and the account-wide findings left out. Read the document for the\nwhole picture — see {@link NotificationUserHealthCheckParams.returnFullHealthCheck}."
      },
      { name: 'probesDispatched', typeText: 'number', description: 'The number of probes dispatched by this run.' },
      { name: 'probesResolved', typeText: 'number', description: 'The number of previously-pending probes this run resolved to a final status.' }
    ]
  },
  {
    model: 'notificationUser',
    verb: 'invoke',
    specifier: 'healthCheckAutofix',
    paramsTypeName: 'NotificationUserHealthCheckAutofixParams',
    paramsValidator: notificationUserHealthCheckAutofixParamsType,
    resultTypeName: 'NotificationUserHealthCheckAutofixResult',
    groupName: 'NotificationBox',
    sourceFile: 'packages/firebase/src/lib/model/notification/notification.api.ts',
    paramsTypeDescription:
      "Used for automatically fixing issues a notification delivery health check found for a user, such as\nremoving their address from a delivery provider's suppression list.\n\nPRIVILEGED — admin only. A fix changes state at the delivery provider, and can undo a choice the\nrecipient made, so the API layer must restrict who can call it:\n\n```ts\nassertIsAdminInRequest(request);\n```\n\nOnly issues on the user's STORED health check can be fixed, and only those the reporting provider marked\nas fixable (`af`). The fix is applied to the delivery target that check recorded, which is the one an\nadmin reviewing the check sees. The delivery method is checked again afterwards, so the result and the\nstored check both show whether the fix worked.",
    paramsFields: [
      { name: 'method', typeText: 'NotificationDeliveryMethod', description: 'The delivery method whose issues to fix.' },
      { name: 'codes', typeText: 'NotificationHealthCheckIssueCode[]', description: 'The codes of the issues to fix. Each must be on the stored health check for this method and be marked\nfixable, or the whole call is refused.' },
      {
        name: 'allowExplicitAutofix',
        typeText: 'Maybe<boolean>',
        description:
          'Allow fixing issues whose autofix is {@link NotificationHealthCheckIssueAutofixType.EXPLICIT}.\n\nThose fixes override a choice the recipient made, such as reporting a message as spam, so they are\nrefused unless this is set. Only set it when the recipient has explicitly asked for the fix.\n\nDefaults to false.'
      }
    ],
    resultTypeDescription: 'The result of a `healthCheckAutofix` invocation.',
    resultFields: [
      { name: 'results', typeText: 'NotificationHealthCheckIssueAutofixResult[]', description: 'The outcome of each requested fix, in the order the codes were requested.' },
      { name: 'healthCheck', typeText: 'NotificationHealthCheck', description: "The health check after the fixes were applied, with the fixed delivery method checked again.\n\nAlso persisted to the {@link NotificationUser}'s `hc` field." }
    ]
  },
  {
    model: 'notificationUser',
    verb: 'update',
    specifier: '_',
    paramsTypeName: 'UpdateNotificationUserParams',
    paramsValidator: updateNotificationUserParamsType,
    groupName: 'NotificationBox',
    sourceFile: 'packages/firebase/src/lib/model/notification/notification.api.ts',
    paramsTypeDescription: 'Used for updating the NotificationUser.',
    paramsFields: [
      { name: 'gc', typeText: 'Maybe<UpdateNotificationUserDefaultNotificationBoxRecipientConfigParams>' },
      { name: 'dc', typeText: 'Maybe<UpdateNotificationUserDefaultNotificationBoxRecipientConfigParams>' },
      { name: 'bc', typeText: 'Maybe<UpdateNotificationUserNotificationBoxRecipientParams[]>' },
      {
        name: 'resync',
        typeText: 'Maybe<boolean>',
        description:
          "Whether to sync the box configs this update leaves flagged (`ns`) to their NotificationBoxes right away, instead of waiting for\n`resyncNotificationUser` / `resyncAllNotificationUsers`.\n\nOnly the NotificationUser's own recipient entries are written. The sync is best-effort: a failed sync does not fail the update, and leaves\nthe configs flagged for the next resync. An app can turn it off by clearing it in its update handler, e.g. `{ ...data, resync: undefined }`."
      }
    ]
  },
  {
    model: 'notificationUser',
    verb: 'update',
    specifier: 'registerPushDevice',
    paramsTypeName: 'RegisterNotificationUserPushDeviceParams',
    paramsValidator: registerNotificationUserPushDeviceParamsType,
    resultTypeName: 'RegisterNotificationUserPushDeviceResult',
    groupName: 'NotificationBox',
    sourceFile: 'packages/firebase/src/lib/model/notification/notification.api.ts',
    description: "Registers the calling browser as one of the user's push devices. Self-only.",
    paramsTypeDescription:
      "Used for registering the calling browser as one of the user's push devices.\n\nSelf-only: the server refuses to register a device for any user but the caller, admins included, so a browser can't be bound to another user.\n\nA successful register also turns push back on: PUSH is removed from `gc.dm`, and `sp` is set for each of {@link optInTemplateTypes} that sends PUSH.",
    paramsFields: [
      { name: 'target', typeText: 'NotificationPushDeviceTarget', description: "The push target: the browser's Firebase Installation ID (FID) or registration token. Stored server-side only." },
      { name: 'kind', typeText: 'Maybe<NotificationPushDeviceTargetKind>', description: 'What kind of target it is. Defaults to {@link NotificationPushDeviceTargetKind.FID}.' },
      { name: 'platform', typeText: 'Maybe<NotificationPushDevicePlatform>', description: 'The device platform. Defaults to {@link NotificationPushDevicePlatform.WEB}.' },
      { name: 'label', typeText: 'Maybe<string>', description: 'Label shown to the user, e.g. "Chrome on macOS".' },
      { name: 'origin', typeText: 'Maybe<string>', description: 'The web origin the device registers from.' },
      { name: 'previousDeviceId', typeText: 'Maybe<NotificationPushDeviceId>', description: 'The device id this browser registered before (its FID changed). The old device is removed when it belongs to the caller.' },
      { name: 'optInTemplateTypes', typeText: 'Maybe<NotificationTemplateType[]>', description: "Template types to turn push on for (`sp: true`). Types the app doesn't know, or that don't send PUSH, are ignored." }
    ],
    resultTypeDescription: 'Result of registering a push device.',
    resultFields: [
      { name: 'deviceId', typeText: 'NotificationPushDeviceId', description: "The registered device's id." },
      { name: 'transferred', typeText: 'boolean', description: 'True when the device was registered to another user before and moved to the caller.' },
      { name: 'evictedDeviceIds', typeText: 'NotificationPushDeviceId[]', description: 'Devices removed to stay within the per-user cap.' }
    ]
  },
  {
    model: 'notificationUser',
    verb: 'update',
    specifier: 'removePushDevice',
    paramsTypeName: 'RemoveNotificationUserPushDeviceParams',
    paramsValidator: removeNotificationUserPushDeviceParamsType,
    resultTypeName: 'RemoveNotificationUserPushDeviceResult',
    groupName: 'NotificationBox',
    sourceFile: 'packages/firebase/src/lib/model/notification/notification.api.ts',
    description: "Removes one of the user's push devices. Owner or admin; idempotent.",
    paramsTypeDescription: "Used for removing one of a user's push devices. The owner or an admin may remove it. Idempotent.",
    paramsFields: [{ name: 'deviceId', typeText: 'NotificationPushDeviceId', description: 'The device to remove.' }],
    resultTypeDescription: 'Result of removing a push device.',
    resultFields: [{ name: 'removed', typeText: 'boolean', description: 'False when the device was already gone.' }]
  },
  {
    model: 'notificationUser',
    verb: 'update',
    specifier: 'resync',
    paramsTypeName: 'ResyncNotificationUserParams',
    paramsValidator: resyncNotificationUserParamsType,
    resultTypeName: 'ResyncNotificationUserResult',
    groupName: 'NotificationBox',
    sourceFile: 'packages/firebase/src/lib/model/notification/notification.api.ts',
    description: "Re-syncs the box configs of the NotificationUser targeted by `key` into their NotificationBoxes.\n\nEach config flagged as needing a sync is merged back into its NotificationBox's recipient list, and stale box\nreferences are cleaned up. Returns how many NotificationBoxes were updated.",
    resultFields: [{ name: 'notificationBoxesUpdated', typeText: 'number' }]
  },
  {
    model: 'notificationUser',
    verb: 'update',
    specifier: 'updatePushDevice',
    paramsTypeName: 'UpdateNotificationUserPushDeviceParams',
    paramsValidator: updateNotificationUserPushDeviceParamsType,
    resultTypeName: 'UpdateNotificationUserPushDeviceResult',
    groupName: 'NotificationBox',
    sourceFile: 'packages/firebase/src/lib/model/notification/notification.api.ts',
    description: "Refreshes one of the calling user's push devices. Self-only; never creates a device.",
    paramsTypeDescription: "Used for refreshing one of the calling user's push devices (on app open). Never creates a device.\n\nSelf-only, like {@link RegisterNotificationUserPushDeviceParams}. Throws a not-found error when the device is missing or belongs to another\nuser; the browser then registers again.",
    paramsFields: [
      { name: 'deviceId', typeText: 'NotificationPushDeviceId', description: 'The device to refresh.' },
      { name: 'label', typeText: 'Maybe<string>', description: 'New label, if it changed.' }
    ],
    resultTypeDescription: 'Result of refreshing a push device.',
    resultFields: [{ name: 'deviceId', typeText: 'NotificationPushDeviceId' }]
  },
  {
    model: 'oidcEntry',
    verb: 'create',
    specifier: 'client',
    paramsTypeName: 'CreateOidcClientParams',
    paramsValidator: createOidcClientParamsType,
    resultTypeName: 'CreateOidcClientResult',
    groupName: 'Oidc',
    sourceFile: 'packages/firebase/src/lib/model/oidcmodel/oidcmodel.api.ts',
    paramsTypeDescription:
      'Parameters for registering a new OAuth client for the target entity.\n\nIf no target model is provided, assumes the current user.\n\nThe server generates `client_id` and `client_secret` and creates the adapter entry.\n\nExtends {@link UpdateOidcClientFieldParams} with `token_endpoint_auth_method` which is immutable after creation.',
    paramsFields: [
      { name: 'token_endpoint_auth_method', typeText: 'OidcTokenEndpointAuthMethod' },
      {
        name: 'jwks_uri',
        typeText: 'WebsiteUrlWithPrefix',
        description: "URL where the client's public JSON Web Key Set can be fetched.\n\nUsed with `private_key_jwt` authentication so the provider can retrieve\nthe client's public keys to verify `client_assertion` JWTs.\nThe client manages key rotation at this URL independently."
      }
    ],
    resultTypeDescription: 'Result of creating a new OAuth client.\n\nIncludes the generated `client_secret` in plaintext — this is the only time\nit is returned to the caller.',
    resultFields: [
      { name: 'client_id', typeText: 'OidcEntryClientId' },
      {
        name: 'client_secret',
        typeText: 'string | undefined',
        description:
          'The generated client secret in plaintext. Only returned for auth methods that require a secret\n(e.g., `client_secret_basic`, `client_secret_post`, `client_secret_jwt`). Undefined for the\nsecret-less methods `private_key_jwt` and `none` (public PKCE client) — those clients never\nhave a secret to return.'
      }
    ]
  },
  { model: 'oidcEntry', verb: 'delete', specifier: 'client', paramsTypeName: 'DeleteOidcClientParams', paramsValidator: deleteOidcClientParamsType, groupName: 'Oidc', sourceFile: 'packages/firebase/src/lib/model/oidcmodel/oidcmodel.api.ts', paramsTypeDescription: 'Parameters for revoking/deleting an OAuth client.' },
  {
    model: 'oidcEntry',
    verb: 'delete',
    specifier: 'token',
    paramsTypeName: 'DeleteOidcTokenParams',
    paramsValidator: deleteOidcTokenParamsType,
    groupName: 'Oidc',
    sourceFile: 'packages/firebase/src/lib/model/oidcmodel/oidcmodel.api.ts',
    paramsTypeDescription:
      "Parameters for revoking a user's own OIDC token entry.\n\nThe target {@link OidcEntry} must be of type `Grant` and have its `uid`\nmatching the authenticated user. Revoking a grant cascades through\noidc-provider's grantable models (`AccessToken`, `RefreshToken`,\n`AuthorizationCode`, `DeviceCode`, `BackchannelAuthenticationRequest`),\ndeleting all entries that share the grant id."
  },
  {
    model: 'oidcEntry',
    verb: 'update',
    specifier: 'client',
    paramsTypeName: 'UpdateOidcClientParams',
    paramsValidator: updateOidcClientParamsType,
    groupName: 'Oidc',
    sourceFile: 'packages/firebase/src/lib/model/oidcmodel/oidcmodel.api.ts',
    paramsTypeDescription: 'Parameters for updating an existing OAuth client.\n\nUses {@link UpdateOidcClientFieldParams} — `token_endpoint_auth_method` is immutable.'
  },
  {
    model: 'oidcEntry',
    verb: 'update',
    specifier: 'rotateClientSecret',
    paramsTypeName: 'RotateOidcClientSecretParams',
    paramsValidator: rotateOidcClientSecretParamsType,
    resultTypeName: 'RotateOidcClientSecretResult',
    groupName: 'Oidc',
    sourceFile: 'packages/firebase/src/lib/model/oidcmodel/oidcmodel.api.ts',
    description: "Replaces the secret of the OAuth client targeted by `key` with a newly generated one.\n\nReturns the `client_id` and the new `client_secret`, which is only returned this once. Fails for a public PKCE client\n(`token_endpoint_auth_method: 'none'`), which has no secret."
  },
  {
    model: 'openRouterPrompt',
    verb: 'create',
    specifier: 'template',
    paramsTypeName: 'CreateOpenRouterTemplateParams',
    paramsValidator: createOpenRouterTemplateParamsType,
    resultTypeName: 'OnCallCreateModelResult',
    groupName: 'OpenRouterPrompt',
    sourceFile: 'packages/openrouter/firebase/src/lib/openrouter.api.ts',
    description: 'Admin-only. Creates a message template of a registered type.',
    paramsTypeDescription:
      'Parameters for creating a message TEMPLATE: an {@link OpenRouterPrompt} of a template type registered in code.\n\nThe one create on the prompt model, and it is template-only: a plain prompt still comes into existence from a seed against\nits code definition. A template is created at runtime so an admin can add one of an existing type without a deploy. The\ntype cannot change after, and the key must not belong to a code template or an existing prompt.',
    paramsFields: [
      { name: 'key', typeText: 'OpenRouterPromptKey', description: "The template key, used as the prompt's document id. Lowercase, dash-separated by convention." },
      { name: 'name', typeText: 'string', description: 'Human-readable name.' },
      { name: 'description', typeText: 'Maybe<string>', description: 'What the template is for.' },
      { name: 'tags', typeText: 'Maybe<string[]>', description: 'Grouping tags.' },
      { name: 'templateType', typeText: 'OpenRouterTemplateTypeKey', description: 'The registered template type. Its mode, context factory and output rules govern every version.' }
    ]
  },
  {
    model: 'openRouterPrompt',
    verb: 'invoke',
    specifier: 'previewTemplate',
    paramsTypeName: 'PreviewOpenRouterTemplateParams',
    paramsValidator: previewOpenRouterTemplateParamsType,
    resultTypeName: 'PreviewOpenRouterTemplateResult',
    groupName: 'OpenRouterPrompt',
    sourceFile: 'packages/openrouter/firebase/src/lib/openrouter.api.ts',
    description: 'Admin-only. Previews a template, or a draft of one, through the real render path.',
    paramsTypeDescription:
      "Parameters for previewing a template through the real render path.\n\nAn `invoke` rather than a `read`, because it can spend money: with `callModel` it makes the model call a render would.\nWithout it, the render stops before the call and feeds a final script `modelOutput` (or the type's sample output).",
    paramsFields: [
      { name: 'version', typeText: 'Maybe<OpenRouterPromptVersionNumber>', description: 'The version to preview. Omit for the active version.' },
      { name: 'draft', typeText: 'Maybe<PreviewOpenRouterTemplateDraftParams>', description: 'A draft to preview instead of the stored version. It runs only once its static checks pass.' },
      { name: 'data', typeText: 'Maybe<Record<string, unknown>>', description: "The template data, read by scripts as `context.data`. Defaults to the type's sample data." },
      { name: 'notification', typeText: 'Maybe<OpenRouterTemplateNotificationContext>', description: "The notification to render for, read by scripts as `context.notification`. Defaults to the type's sample notification;\nnull renders without one." },
      { name: 'accessorData', typeText: 'Maybe<Record<string, unknown>>', description: "Data that stands in for the accessors, keyed by accessor name. Defaults to the type's sample accessor data." },
      { name: 'modelOutput', typeText: 'Maybe<PreviewOpenRouterTemplateModelOutputParams>', description: "The model output to feed a final script when the model is not called. Defaults to the type's sample output." },
      { name: 'review', typeText: 'Maybe<boolean>', description: 'Whether to run the review too. Costs a model call.' },
      { name: 'callModel', typeText: 'Maybe<boolean>', description: 'Whether to make the model call a render would. Defaults to false.' }
    ],
    resultTypeDescription: 'Result of previewing a template.',
    resultFields: [
      { name: 'valid', typeText: 'boolean', description: 'Whether every check passed and the render succeeded.' },
      { name: 'warnings', typeText: 'string[]', description: 'Problems that would not stop a publish.' },
      { name: 'review', typeText: 'Maybe<OpenRouterTemplateReviewRecord>', description: 'The review, when one was asked for.' },
      { name: 'output', typeText: 'Maybe<PreviewOpenRouterTemplateOutput>', description: 'The rendered output, when the render ran.' }
    ]
  },
  {
    model: 'openRouterPrompt',
    verb: 'query',
    paramsTypeName: 'QueryOpenRouterPromptsParams',
    paramsValidator: queryOpenRouterPromptsParamsType,
    resultTypeName: 'OnCallQueryModelResult',
    groupName: 'OpenRouterPrompt',
    sourceFile: 'packages/openrouter/firebase/src/lib/openrouter.api.ts',
    paramsTypeDescription:
      'Parameters for querying {@link OpenRouterPrompt}s.\n\nThe standard query operation rather than a bespoke list endpoint: it inherits `limit` and\n`cursorDocumentKey` pagination that every client and the callModel MCP already know how to drive,\nand returns the stored documents rather than a hand-maintained projection of them.',
    paramsFields: [{ name: 'state', typeText: 'Maybe<OpenRouterPromptState>', description: 'Restrict to one lifecycle state. Omit to page through every prompt.\n\nThe only filter axis, deliberately — see {@link openRouterPromptsWithStateQuery}.' }]
  },
  {
    model: 'openRouterPrompt',
    verb: 'read',
    paramsTypeName: 'ReadOpenRouterPromptParams',
    paramsValidator: readOpenRouterPromptParamsType,
    resultTypeName: 'ReadOpenRouterPromptResult',
    groupName: 'OpenRouterPrompt',
    sourceFile: 'packages/openrouter/firebase/src/lib/openrouter.api.ts',
    paramsTypeDescription: 'Parameters for reading an {@link OpenRouterPrompt} together with the version it serves.',
    paramsFields: [{ name: 'version', typeText: 'Maybe<OpenRouterPromptVersionNumber>', description: 'The version to read. Omit to read the version an unpinned caller is served right now.' }],
    resultTypeDescription:
      'Result of reading a prompt.\n\nReturns the RESOLVED version rather than a stored document, because the stored document is not\nnecessarily what the app serves: a code {@link OpenRouterPromptDefinition} stands in when the store\ncannot serve, or is behind it. Reading the two documents by key would answer "what is stored", which\nis a different — and, when they disagree, misleading — question from "what will run".',
    resultFields: [
      { name: 'prompt', typeText: 'Maybe<OpenRouterPrompt>', description: 'The stored prompt document, or null when the prompt exists only as a code definition.\n\nNull here alongside a populated {@link resolved} is the never-seeded case, not an error.' },
      {
        name: 'resolved',
        typeText: 'OpenRouterResolvedPrompt',
        description: 'The version that will actually be served — instructions, seed messages, and model config.\n\nThis is the read the version model could not previously give back: a version could be written and\nnever read, so an author edited a prompt blind.'
      },
      {
        name: 'source',
        typeText: 'OpenRouterPromptResolutionSource',
        description: 'Which half of the resolution won: the stored version, or the code definition standing in for it.\n\nThe one field that makes the precedence rule observable. A caller who published version 3 and is\nstill being served version 4 from code sees `definition` here rather than having to rederive why.'
      },
      { name: 'warnings', typeText: 'string[]', description: 'Config problems that do not stop the prompt from being served.\n\nSame warnings a create or update returns, reported here so a prompt that was published before a\nvalidation rule existed still surfaces them on read.' },
      {
        name: 'errors',
        typeText: 'string[]',
        description:
          'Config problems that make {@link resolved} unusable.\n\nSeparate from {@link warnings}, and non-empty only in cases a create would have refused. A read\nstill returns rather than throwing on them: the resolver rejects an invalid config only when it is\nconfigured with `rejectInvalidConfig`, so such a version CAN be the live one — and showing the\ncaller the config that is breaking their calls is the entire point of the read.'
      }
    ]
  },
  {
    model: 'openRouterPrompt',
    verb: 'update',
    paramsTypeName: 'UpdateOpenRouterPromptParams',
    paramsValidator: updateOpenRouterPromptParamsType,
    groupName: 'OpenRouterPrompt',
    sourceFile: 'packages/openrouter/firebase/src/lib/openrouter.api.ts',
    paramsTypeDescription:
      "Parameters for updating an {@link OpenRouterPrompt}'s metadata and lifecycle state.\n\nNotably absent: anything that would change what a version SAYS. That is the version model's own\nupdate, so the only writes here are to the prompt's metadata, to which version is active, and to which\ntemplate versions are killed.",
    paramsFields: [
      { name: 'name', typeText: 'Maybe<string>' },
      { name: 'description', typeText: 'Maybe<string>' },
      { name: 'tags', typeText: 'Maybe<string[]>' },
      { name: 'state', typeText: 'Maybe<OpenRouterPromptState>', description: 'New lifecycle state.' },
      { name: 'activeVersion', typeText: 'Maybe<OpenRouterPromptVersionNumber>', description: 'Version to serve to unpinned callers.\n\nMust already exist — promoting a version that was never published would leave every unpinned caller\nfailing to resolve.' },
      {
        name: 'storeLocked',
        typeText: 'Maybe<boolean>',
        description:
          "Whether the prompt is locked to the store, so a code definition can neither seed it nor overtake it.\n\nThe one write that turns the lever on and off, and it is deliberately here rather than only on a\ndefinition: locking a prompt is an operator's decision about who maintains its content, and an\noperator has to be able to take that decision back."
      },
      {
        name: 'killVersions',
        typeText: 'Maybe<OpenRouterPromptVersionNumber[]>',
        description:
          "Template versions to kill. A killed version is never rendered, promoted or edited again, even by a caller that pins\nit, so a version found to be bad can't come back through a pinned render or a re-promotion.\n\nPermanent. Each must exist and belong to a template. Killing the active version stops the template from rendering\nuntil another version is made active."
      }
    ]
  },
  {
    model: 'openRouterPromptVersion',
    verb: 'create',
    paramsTypeName: 'CreateOpenRouterPromptVersionParams',
    paramsValidator: createOpenRouterPromptVersionParamsType,
    resultTypeName: 'CreateOpenRouterPromptVersionResult',
    groupName: 'OpenRouterPrompt',
    sourceFile: 'packages/openrouter/firebase/src/lib/openrouter.api.ts',
    paramsTypeDescription:
      "Parameters for creating a new {@link OpenRouterPromptVersion}.\n\nA create on the version model rather than an update on its parent: publishing writes a new document,\nwhich is what a create is, and it puts the operation on the model whose document appears. It also locks\nthe version it succeeds — see {@link OpenRouterPromptVersion}.\n\nThe version number is ALLOCATED by the server from the prompt's `lv`, not supplied — two concurrent\ncreates picking the same number would silently overwrite one another. That is also why the parent is\nnamed here rather than inferred: the target of the call is a document that does not exist yet.",
    paramsFields: [
      { name: 'prompt', typeText: 'FirestoreModelKey', description: 'Key of the {@link OpenRouterPrompt} the version belongs to.' },
      { name: 'instructions', typeText: 'Maybe<string>', description: 'System prompt.' },
      { name: 'messages', typeText: 'Maybe<OpenRouterPromptVersionMessageParams[]>', description: 'Static seed messages.' },
      { name: 'config', typeText: 'Maybe<Record<string, unknown>>', description: 'Model configuration. Passthrough JSON — validated against `OpenRouterModelConfig` but stored as-is.' },
      {
        name: 'questions',
        typeText: 'Maybe<Record<string, unknown>>',
        description:
          'The questions this version declares, making it a DECISION prompt.\n\nPassthrough JSON, validated against the declaration guards before the version is written — an\neleven-level Score or a question with blank instructions is refused here rather than at the wire.\nA version carrying questions must also name a System One model in its config.'
      },
      {
        name: 'script',
        typeText: 'Maybe<string>',
        description: "The template body script, when the prompt is a template.\n\nA version carrying any script is written only when every check passes — the shape rules of the type's mode, the static\nscript checks and the review — and is then approved by the server. A failure refuses the write."
      },
      { name: 'finalScript', typeText: 'Maybe<string>', description: "The template final script, run on a model's output. Allowed only when the template's type declares a `finalScript`\nsetting." },
      { name: 'notes', typeText: 'Maybe<string>', description: 'Why this version was created.' },
      { name: 'activate', typeText: 'Maybe<boolean>', description: 'Whether to promote this version to `activeVersion` on creation.\n\nDefaults to false: publishing and promoting are separate acts, so a version can be tested by a\npinned caller before it becomes what everyone gets.' }
    ],
    resultTypeDescription: 'Result of creating a version.',
    resultFields: [
      { name: 'modelKeys', typeText: '[FirestoreModelKey]', description: 'Key of the created version document.' },
      { name: 'version', typeText: 'OpenRouterPromptVersionNumber', description: 'The allocated version number.' },
      { name: 'activated', typeText: 'boolean', description: 'Whether the version was promoted to active.' },
      { name: 'warnings', typeText: 'string[]', description: 'Config problems that did not prevent the version from being written.\n\nSurfaced rather than swallowed: an unpinned PDF engine or an unpinned provider produces a wrong\nanswer rather than an error, so the warning is the only chance to notice.' },
      { name: 'review', typeText: 'Maybe<OpenRouterTemplateReviewRecord>', description: 'The review of a template version that carries a script.' }
    ]
  },
  {
    model: 'openRouterPromptVersion',
    verb: 'update',
    paramsTypeName: 'UpdateOpenRouterPromptVersionParams',
    paramsValidator: updateOpenRouterPromptVersionParamsType,
    resultTypeName: 'UpdateOpenRouterPromptVersionResult',
    groupName: 'OpenRouterPrompt',
    sourceFile: 'packages/openrouter/firebase/src/lib/openrouter.api.ts',
    paramsTypeDescription:
      'Parameters for updating the latest {@link OpenRouterPromptVersion} of a prompt.\n\nOnly what a version SAYS is editable, and only while the version is the latest one. Creating the\nnext version locks this one, and a locked version is refused — see {@link OpenRouterPromptVersion}\nfor why. The version number, its creation date and its lock are not caller-writable.',
    paramsFields: [
      { name: 'instructions', typeText: 'Maybe<string>', description: 'System prompt.' },
      { name: 'messages', typeText: 'Maybe<OpenRouterPromptVersionMessageParams[]>', description: 'Static seed messages.' },
      { name: 'config', typeText: 'Maybe<Record<string, unknown>>', description: 'Model configuration. Passthrough JSON — validated against `OpenRouterModelConfig` but stored as-is.' },
      { name: 'questions', typeText: 'Maybe<Record<string, unknown>>', description: 'The questions this version declares, making it a DECISION prompt. See\n{@link CreateOpenRouterPromptVersionParams.questions}.' },
      { name: 'script', typeText: 'Maybe<string>', description: 'The template body script. See {@link CreateOpenRouterPromptVersionParams.script}.' },
      { name: 'finalScript', typeText: 'Maybe<string>', description: 'The template final script. See {@link CreateOpenRouterPromptVersionParams.finalScript}.' },
      { name: 'notes', typeText: 'Maybe<string>', description: 'Why the version says what it says.' }
    ],
    resultTypeDescription: 'Result of updating a version.',
    resultFields: [
      {
        name: 'warnings',
        typeText: 'string[]',
        description: 'Config problems that did not prevent the edit from being written.\n\nReturned for the same reason the create returns them: an unpinned PDF engine or an unpinned\nprovider produces a wrong answer rather than an error, so an edit that introduces one has to say so.'
      },
      { name: 'review', typeText: 'Maybe<OpenRouterTemplateReviewRecord>', description: 'The review of a template version that carries a script.' }
    ]
  },
  {
    model: 'profile',
    verb: 'delete',
    paramsTypeName: 'UpdateProfileParams',
    paramsValidator: updateProfileParamsType,
    groupName: 'Profile',
    sourceFile: 'components/demo-firebase/src/lib/model/profile/profile.api.ts',
    description: "Deletes the current user's profile and associated private data.\n\nCurrently aliased to `UpdateProfileParams` for the params shape — only\nthe inferred target key is consumed.",
    paramsTypeDescription: "Params for updating the editable fields on the current user's profile.\n\nOnly fields explicitly provided are updated (merge-set). Pass `null` to\nclear an optional field.",
    paramsFields: [{ name: 'bio', typeText: 'Maybe<string>', description: 'Free-form profile bio, capped at 200 characters. Pass `null` to clear.' }]
  },
  {
    model: 'profile',
    verb: 'read',
    specifier: 'downloadArchive',
    paramsTypeName: 'DownloadProfileArchiveParams',
    paramsValidator: downloadProfileArchiveParamsType,
    resultTypeName: 'DownloadProfileArchiveResult',
    groupName: 'Profile',
    sourceFile: 'components/demo-firebase/src/lib/model/profile/profile.api.ts',
    description: "Generates and returns a signed URL for downloading a ZIP archive of\nthe current user's profile data. The archive is generated on demand\nand the URL expires after a short window.",
    paramsTypeDescription: "Params for downloading a profile's archive. The `key` is optional: the caller's own profile is used when it is omitted."
  },
  {
    model: 'profile',
    verb: 'update',
    specifier: '_',
    paramsTypeName: 'UpdateProfileParams',
    paramsValidator: updateProfileParamsType,
    groupName: 'Profile',
    sourceFile: 'components/demo-firebase/src/lib/model/profile/profile.api.ts',
    description: "Updates editable fields on the current user's profile (currently `bio`).\n\nPerforms a merge-set so only the provided fields are overwritten.\nPass `null` for an optional field to clear it.",
    paramsTypeDescription: "Params for updating the editable fields on the current user's profile.\n\nOnly fields explicitly provided are updated (merge-set). Pass `null` to\nclear an optional field.",
    paramsFields: [{ name: 'bio', typeText: 'Maybe<string>', description: 'Free-form profile bio, capped at 200 characters. Pass `null` to clear.' }]
  },
  {
    model: 'profile',
    verb: 'update',
    specifier: 'createTestCalendarEvent',
    paramsTypeName: 'ProfileCreateTestCalendarEventParams',
    paramsValidator: profileCreateTestCalendarEventParamsType,
    groupName: 'Profile',
    sourceFile: 'components/demo-firebase/src/lib/model/profile/profile.api.ts',
    description: 'Adds a test event to the current user\'s profile calendar, creating the\ncalendar (`cal/pr_<uid>`) on the first call.\n\nEvery write flags the calendar for sync, so the hourly sweep republishes\nits ".ics" without any further action from the caller.',
    paramsTypeDescription:
      "Params for adding a test event to the current user's profile calendar.\n\nThe worked example of the caller-owned Calendar write: the Calendar's only callable is `rotateIcs`, and\nthere is deliberately no Calendar EVENT api, so the profile's own action loads `cal/pr_<uid>` inside its\nown transaction and merges the library's templates.",
    paramsFields: [
      { name: 'name', typeText: 'Maybe<string>', description: 'Display name of the event. Defaults to a generated name.' },
      { name: 'startsAt', typeText: 'Maybe<Date>', description: 'Instant the event starts at. Defaults to now.' },
      { name: 'durationMinutes', typeText: 'Maybe<number>', description: 'Duration of the event in minutes. Defaults to 60.' },
      { name: 'recurrenceRule', typeText: 'Maybe<string>', description: 'When set, the event recurs on this rule instead of being a one-off. I.E. "RRULE:FREQ=WEEKLY;BYDAY=MO".' }
    ]
  },
  {
    model: 'profile',
    verb: 'update',
    specifier: 'createTestNotification',
    paramsTypeName: 'ProfileCreateTestNotificationParams',
    paramsValidator: profileCreateTestNotificationParamsType,
    groupName: 'Profile',
    sourceFile: 'components/demo-firebase/src/lib/model/profile/profile.api.ts',
    description: "Creates a test notification on the current user's profile to exercise\nthe notification pipeline.\n\nCaps the number of test notifications per profile at 6 (throws when\nexceeded). Honors `skipSend` to persist without enqueuing, and\n`expediteSend` to dispatch immediately via the expedite service.",
    paramsTypeDescription: "Params for creating a test notification on the current user's profile.\n\nUsed by the demo to exercise the notification pipeline end-to-end without\ntriggering a real notification trigger.",
    paramsFields: [
      { name: 'skipSend', typeText: 'Maybe<boolean>', description: 'When true, the notification is created in the database but not enqueued\nfor sending. Useful for inspecting the persisted record without consuming\na delivery slot.' },
      { name: 'expediteSend', typeText: 'Maybe<boolean>', description: 'When true, the notification is sent immediately via the expedite service\nrather than waiting for the regular send window.' }
    ]
  },
  {
    model: 'profile',
    verb: 'update',
    specifier: 'createTestNotificationTaskBot',
    paramsTypeName: 'ProfileCreateTestNotificationTaskBotParams',
    paramsValidator: profileCreateTestNotificationTaskBotParamsType,
    groupName: 'Profile',
    sourceFile: 'components/demo-firebase/src/lib/model/profile/profile.api.ts',
    description: "Starts the demo ping NotificationTaskBot on the current user's profile\n(`ntb/pr_<uid>`), owned by the profile so the user can opt out of it.\n\nIdempotent: an existing ping entry is left as-is.",
    paramsTypeDescription: "Params for starting the demo ping NotificationTaskBot on the current user's profile.\n\nEnsures the `demo_ping` entry on `ntb/pr_<uid>`, owned by the profile (`pr/<uid>`), so the user can turn it off from\ntheir notification settings. Idempotent: an existing entry is left as-is.",
    paramsFields: [
      { name: 'interval', typeText: 'Maybe<Milliseconds>', description: 'Interval between pings, in milliseconds. Defaults to one minute. Only used when the entry is created.' },
      { name: 'pauseAfter', typeText: 'Maybe<number>', description: 'Pauses the entry after this many pings. Defaults to 3. Only used when the entry is created.' }
    ]
  },
  {
    model: 'profile',
    verb: 'update',
    specifier: 'onboard',
    paramsTypeName: 'FinishOnboardingProfileParams',
    paramsValidator: finishOnboardingProfileParamsType,
    resultTypeName: 'boolean',
    groupName: 'Profile',
    sourceFile: 'components/demo-firebase/src/lib/model/profile/profile.api.ts',
    description:
      'Marks onboarding complete for the current user.\n\nInitializes the profile document if it does not exist, then grants the\n`onboarded` and `tos-signed` auth roles. Returns `true` on success.\n\nAn account created for the user must send `newPassword`, which replaces its\ntemporary password. Anyone else must not send one.',
    paramsTypeDescription: 'Params for finishing onboarding.',
    paramsFields: [
      {
        name: 'newPassword',
        typeText: 'Maybe<PasswordString>',
        description:
          "The user's own password, which replaces the temporary one their account was created with.\n\nRequired when the account was created for the user, so it still has its setup claims. Refused for everyone else.\n\nFirebase ends the user's sessions when a password changes. After the call succeeds, sign in again with the new\npassword (for example with `reauthenticateWithCredential()`) before refreshing the token. Refreshing alone works on\nthe Auth emulator but signs the user out in production."
      }
    ]
  },
  {
    model: 'profile',
    verb: 'update',
    specifier: 'resetPassword',
    paramsTypeName: 'ResetProfilePasswordParams',
    paramsValidator: resetProfilePasswordParamsType,
    groupName: 'Profile',
    sourceFile: 'components/demo-firebase/src/lib/model/profile/profile.api.ts',
    description: 'Initiates or completes a password reset for the current user.\n\nSet `requestReset: true` to start a new reset (generates a temporary\ncode and sends an email). Provide `oobCode` + `newPassword` to\ncomplete the reset by verifying the code and setting the new password.',
    paramsTypeDescription:
      "Params for initiating or completing a password reset for the current user's profile.\n\nSet `requestReset: true` to initiate a new password reset (generates a temporary code and sends an email).\nProvide `oobCode` and `newPassword` to complete the reset by verifying the code and setting the new password.",
    paramsFields: [
      { name: 'requestReset', typeText: 'Maybe<boolean>', description: 'When true, initiates a new password reset and sends the reset email.' },
      { name: 'email', typeText: 'Maybe<string>', description: "Email address identifying the target user for a logged-out forgot-password request.\nOnly consulted when the caller has no authenticated user context; an authenticated\ncaller's `auth.uid` always takes precedence." },
      { name: 'oobCode', typeText: 'Maybe<string>', description: 'The full oob token from the recovery email — includes the embedded uid; do not split or mutate.\nThe server decodes the token to resolve the target user, so this single value is sufficient\neven for a logged-out forgot-password flow.' },
      { name: 'newPassword', typeText: 'Maybe<string>', description: 'The new password to set. Required to complete the reset.' }
    ]
  },
  {
    model: 'profile',
    verb: 'update',
    specifier: 'username',
    paramsTypeName: 'SetProfileUsernameParams',
    paramsValidator: setProfileUsernameParamsType,
    groupName: 'Profile',
    sourceFile: 'components/demo-firebase/src/lib/model/profile/profile.api.ts',
    description: "Sets the current user's profile username.\n\nNormalizes to lowercase, checks for conflicts with existing profiles,\nand updates the private data's `usernameSetAt` timestamp when the\nvalue actually changed. Throws `usernameAlreadyTaken` when the\nrequested username belongs to another profile.",
    paramsTypeDescription: "Params for changing the current user's profile username.\n\nUsernames are normalized to lowercase server-side and must be unique across\nall profiles.",
    paramsFields: [{ name: 'username', typeText: 'string', description: 'Desired username. 1-30 characters; case-insensitive and unique. The server\nlowercases the value before persisting and rejects collisions with the\n`usernameAlreadyTaken` error.' }]
  },
  {
    model: 'storageFile',
    verb: 'create',
    specifier: '_',
    paramsTypeName: 'CreateStorageFileParams',
    paramsValidator: createStorageFileParamsType,
    groupName: 'StorageFile',
    sourceFile: 'packages/firebase/src/lib/model/storagefile/storagefile.api.ts',
    paramsTypeDescription: 'Parameters for directly creating a new StorageFile document (no upload initialization).\n\nTypically used server-side or for testing. Validated with {@link createStorageFileParamsType}.'
  },
  {
    model: 'storageFile',
    verb: 'create',
    specifier: 'allFromUpload',
    paramsTypeName: 'InitializeAllStorageFilesFromUploadsParams',
    paramsValidator: initializeAllStorageFilesFromUploadsParamsType,
    resultTypeName: 'InitializeAllStorageFilesFromUploadsResult',
    groupName: 'StorageFile',
    sourceFile: 'packages/firebase/src/lib/model/storagefile/storagefile.api.ts',
    paramsTypeDescription: 'Parameters for batch-initializing all files found in the uploads folder.\n\nScans the uploads folder (or a custom path) and runs the upload determination/initialization\npipeline for each file found. Validated with {@link initializeAllStorageFilesFromUploadsParamsType}.',
    paramsFields: [
      { name: 'maxFilesToInitialize', typeText: 'Maybe<number>' },
      { name: 'folderPath', typeText: 'Maybe<StorageSlashPath>' },
      { name: 'overrideUploadsFolderPath', typeText: 'Maybe<StorageSlashPath>' },
      {
        name: 'expediteProcessing',
        typeText: 'Maybe<boolean>',
        description:
          'Whether to expedite processing of each initialized file that ends up queued for it.\n\nThe same option {@link InitializeStorageFileFromUploadParams} already offers for a single file. Without\nit a file initialized by this sweep waits for the next `processAllQueuedStorageFiles` pass, which is a\nwhole scheduling tick of latency for a purpose whose processing the uploader is waiting on.'
      }
    ],
    resultTypeDescription: 'Result of batch upload initialization, reporting visit and success/failure counts.',
    resultFields: [
      { name: 'filesVisited', typeText: 'number' },
      { name: 'initializationsSuccessCount', typeText: 'number' },
      { name: 'initializationsFailureCount', typeText: 'number' }
    ]
  },
  {
    model: 'storageFile',
    verb: 'create',
    specifier: 'fromUpload',
    paramsTypeName: 'InitializeStorageFileFromUploadParams',
    paramsValidator: initializeStorageFileFromUploadParamsType,
    groupName: 'StorageFile',
    sourceFile: 'packages/firebase/src/lib/model/storagefile/storagefile.api.ts',
    paramsTypeDescription:
      'Parameters for initializing a single StorageFile from an uploaded file at a specific storage path.\n\nThe file is run through the upload type determination pipeline and, if matched,\ncreates a corresponding StorageFile document. Validated with {@link initializeStorageFileFromUploadParamsType}.',
    paramsFields: [
      { name: 'bucketId', typeText: 'Maybe<StorageBucketId>' },
      { name: 'pathString', typeText: 'StorageSlashPath' },
      { name: 'expediteProcessing', typeText: 'Maybe<boolean>' }
    ]
  },
  {
    model: 'storageFile',
    verb: 'create',
    specifier: 'signedUploadUrl',
    paramsTypeName: 'CreateStorageFileSignedUploadUrlParams',
    paramsValidator: createStorageFileSignedUploadUrlParamsType,
    resultTypeName: 'CreateStorageFileSignedUploadUrlResult',
    groupName: 'StorageFile',
    sourceFile: 'packages/firebase/src/lib/model/storagefile/storagefile.api.ts',
    paramsTypeDescription:
      "Parameters for creating a short-lived signed PUT URL for a StorageFile upload.\n\nThe resulting URL is restricted to a specific {@link StorageFilePurpose}, MIME\ntype, and file size and lands the bytes inside the authenticated caller's\n`/uploads/u/{uid}/...` namespace. Once uploaded, the existing\n`StorageFileInitializeFromUploadService` flow picks the file up and creates\nthe matching `StorageFile` document.",
    paramsFields: [
      { name: 'purpose', typeText: 'StorageFilePurpose', description: "The {@link StorageFilePurpose} to upload as. Must be supported by the\napp's signed-upload-url policy registry. The chosen policy decides where\nthe file lands and which content-types/sizes are allowed." },
      { name: 'contentType', typeText: 'ContentTypeMimeType', description: "The MIME type the client intends to PUT. Validated against the policy's\n`allowedMimeTypes` and signed into the URL so GCS rejects any PUT with a\ndifferent `Content-Type`." },
      {
        name: 'filename',
        typeText: 'Maybe<SlashPathFile>',
        description: "Filename to place inside the policy's upload folder. Required when the\npolicy has `requiresFilenameInput: true`. Sanitized server-side — must not\ncontain `/`, `..`, or NUL bytes; capped at\n{@link CREATE_STORAGE_FILE_SIGNED_UPLOAD_URL_MAX_FILENAME_LENGTH} chars."
      },
      {
        name: 'fileSizeBytes',
        typeText: 'number',
        description:
          "Client-declared size in bytes for the upload. Validated against the\npolicy's `maxFileSizeBytes` cap before the URL is signed.\n\nThis value is only a declaration. The cap on the bytes that are actually\nsent comes from the signed `x-goog-content-length-range` header in\n{@link CreateStorageFileSignedUploadUrlResult.requiredHeaders}. A signed\nURL bypasses `storage.rules`, so the rules do not check its size."
      },
      {
        name: 'expiresInMs',
        typeText: 'Maybe<Milliseconds>',
        description: 'Lifetime of the signed URL in milliseconds. Clamped to\n[{@link CREATE_STORAGE_FILE_SIGNED_UPLOAD_URL_MIN_EXPIRES_IN_MS},\n{@link CREATE_STORAGE_FILE_SIGNED_UPLOAD_URL_MAX_EXPIRES_IN_MS}].\nDefaults to {@link DEFAULT_CREATE_STORAGE_FILE_SIGNED_UPLOAD_URL_EXPIRES_IN_MS}\nwhen omitted.'
      },
      { name: 'scope', typeText: 'Maybe<StorageFileUploadScope>', description: 'The model, and optionally the slot within it, this upload belongs to. Required when the resolved\npolicy sets `requiresScopeInput: true` (e.g. a FormSpace upload, which is keyed by space and slot\nrather than by the uid alone).' }
    ],
    resultTypeDescription:
      'Result of creating a signed upload URL.\n\nThe caller PUTs the file bytes to {@link uploadUrl} with the headers in\n{@link requiredHeaders}. The existing initializer flow then picks the file\nup from {@link uploadPath} and creates the StorageFile document.\n\n`modelKeys` is intentionally empty — minting the URL does not create a\nStorageFile document; the document is created later by the upload-complete\npipeline.',
    resultFields: [
      { name: 'modelKeys', typeText: '[]' },
      { name: 'uploadUrl', typeText: 'string', description: 'Short-lived, content-type-pinned PUT URL.' },
      { name: 'uploadPath', typeText: 'SlashPath', description: 'The full storage path the URL writes to (inside `/uploads/u/{uid}/...`).\nReturned so the caller can confirm where the file landed.' },
      { name: 'expiresAt', typeText: 'UnixDateTimeMillisecondsNumber', description: 'Unix millisecond timestamp at which the URL expires.' },
      {
        name: 'requiredHeaders',
        typeText: 'Readonly<Record<string, string>>',
        description:
          "Headers the caller MUST send on the PUT. Send every entry with its exact\nvalue: each one is part of the signature, so a PUT that leaves one out or\nchanges it is refused.\n\nContains `content-type` and {@link SIGNED_UPLOAD_URL_CONTENT_LENGTH_RANGE_HEADER},\nwhich caps the size of the upload at {@link maxFileSizeBytes}.\n\nA browser client also needs the bucket's CORS configuration to list these\nheaders under `responseHeader`, or the preflight request fails."
      },
      { name: 'maxFileSizeBytes', typeText: 'number', description: "Echo of the policy's `maxFileSizeBytes` cap, for caller-side validation.\nIt is the upper end of the signed size range in {@link requiredHeaders}." },
      { name: 'purpose', typeText: 'StorageFilePurpose', description: 'The resolved {@link StorageFilePurpose}.' }
    ]
  },
  {
    model: 'storageFile',
    verb: 'delete',
    specifier: '_',
    paramsTypeName: 'DeleteStorageFileParams',
    paramsValidator: deleteStorageFileParamsType,
    groupName: 'StorageFile',
    sourceFile: 'packages/firebase/src/lib/model/storagefile/storagefile.api.ts',
    paramsTypeDescription: 'Parameters for deleting a StorageFile.',
    paramsFields: [{ name: 'force', typeText: 'Maybe<boolean>' }]
  },
  {
    model: 'storageFile',
    verb: 'read',
    specifier: 'download',
    paramsTypeName: 'DownloadStorageFileParams',
    paramsValidator: downloadStorageFileParamsType,
    resultTypeName: 'DownloadStorageFileResult',
    groupName: 'StorageFile',
    sourceFile: 'packages/firebase/src/lib/model/storagefile/storagefile.api.ts',
    paramsTypeDescription: 'Parameters for generating a signed download URL for a single StorageFile.\n\nExtends {@link DownloadStorageFileOptions} with target model key.\nValidated with {@link downloadStorageFileParamsType}.',
    resultTypeDescription: 'Result of downloading a StorageFile.',
    resultFields: [
      { name: 'url', typeText: 'StorageFileSignedDownloadUrl' },
      { name: 'fileName', typeText: 'Maybe<string>' },
      { name: 'mimeType', typeText: 'Maybe<ContentTypeMimeType>' },
      { name: 'expiresAt', typeText: 'Maybe<UnixDateTimeSecondsNumber>' }
    ]
  },
  {
    model: 'storageFile',
    verb: 'read',
    specifier: 'downloadMultiple',
    paramsTypeName: 'DownloadMultipleStorageFilesParams',
    paramsValidator: downloadMultipleStorageFilesParamsType,
    resultTypeName: 'DownloadMultipleStorageFilesResult',
    groupName: 'StorageFile',
    sourceFile: 'packages/firebase/src/lib/model/storagefile/storagefile.api.ts',
    paramsTypeDescription:
      'Parameters for batch-downloading multiple StorageFiles.\n\nTop-level {@link DownloadStorageFileOptions} serve as defaults for all files.\nEach item in `files` can override per-file options (except `asAdmin`, which is root-level only).\nValidated with {@link downloadMultipleStorageFilesParamsType}.',
    paramsFields: [
      { name: 'files', typeText: 'DownloadMultipleStorageFilesFileParams[]' },
      { name: 'throwOnFirstError', typeText: 'Maybe<boolean>', description: 'When true, throws on the first download failure instead of collecting it in the errors array.' }
    ],
    resultTypeDescription: 'Result of a batch StorageFile download.\n\nContains separate arrays for successful downloads and failures.\nIndividual download errors do not fail the entire batch.',
    resultFields: [
      { name: 'success', typeText: 'DownloadMultipleStorageFileSuccessItem[]' },
      { name: 'errors', typeText: 'DownloadMultipleStorageFileErrorItem[]' }
    ]
  },
  {
    model: 'storageFile',
    verb: 'read',
    specifier: 'metadata',
    paramsTypeName: 'ReadStorageFileMetadataParams',
    paramsValidator: readStorageFileMetadataParamsType,
    resultTypeName: 'ReadStorageFileMetadataResult',
    groupName: 'StorageFile',
    sourceFile: 'packages/firebase/src/lib/model/storagefile/storagefile.api.ts',
    paramsTypeDescription:
      "Parameters for reading the underlying Cloud Storage object metadata of a single StorageFile.\n\nUnlike {@link DownloadStorageFileParams}, no signed URL is minted — only the object's\n{@link StorageMetadata} (size, md5Hash, generation, content headers, custom metadata, etc.) is returned.\n`asAdmin` only selects the read role used for permission gating. Validated with {@link readStorageFileMetadataParamsType}.",
    paramsFields: [{ name: 'asAdmin', typeText: 'Maybe<boolean>' }],
    resultTypeDescription: "Result of reading a StorageFile's underlying Cloud Storage object metadata.\n\nWhen the underlying object does not exist, `exists` is false and `metadata` is omitted\ninstead of the call throwing — useful for polling whether an upload has landed.",
    resultFields: [
      { name: 'exists', typeText: 'boolean' },
      { name: 'metadata', typeText: 'Maybe<StorageMetadata>' }
    ]
  },
  {
    model: 'storageFile',
    verb: 'read',
    specifier: 'metadataMultiple',
    paramsTypeName: 'ReadMultipleStorageFilesMetadataParams',
    paramsValidator: readMultipleStorageFilesMetadataParamsType,
    resultTypeName: 'ReadMultipleStorageFilesMetadataResult',
    groupName: 'StorageFile',
    sourceFile: 'packages/firebase/src/lib/model/storagefile/storagefile.api.ts',
    paramsTypeDescription: 'Parameters for batch-reading the Cloud Storage metadata of multiple StorageFiles.\n\n`asAdmin` selects the read role for the whole batch. Validated with {@link readMultipleStorageFilesMetadataParamsType}.',
    paramsFields: [
      { name: 'files', typeText: 'ReadMultipleStorageFilesMetadataFileParams[]' },
      { name: 'asAdmin', typeText: 'Maybe<boolean>' },
      { name: 'throwOnFirstError', typeText: 'Maybe<boolean>', description: 'When true, throws on the first failure instead of collecting it in the errors array.' }
    ],
    resultTypeDescription: 'Result of a batch StorageFile metadata read.\n\nContains separate arrays for successful reads and failures.\nIndividual read errors do not fail the entire batch.',
    resultFields: [
      { name: 'success', typeText: 'ReadMultipleStorageFileMetadataSuccessItem[]' },
      { name: 'errors', typeText: 'ReadMultipleStorageFileMetadataErrorItem[]' }
    ]
  },
  {
    model: 'storageFile',
    verb: 'update',
    specifier: '_',
    paramsTypeName: 'UpdateStorageFileParams',
    paramsValidator: updateStorageFileParamsType,
    groupName: 'StorageFile',
    sourceFile: 'packages/firebase/src/lib/model/storagefile/storagefile.api.ts',
    paramsTypeDescription: 'Parameters for updating a StorageFile.',
    paramsFields: [{ name: 'sdat', typeText: 'Maybe<Date>' }]
  },
  {
    model: 'storageFile',
    verb: 'update',
    specifier: 'process',
    paramsTypeName: 'ProcessStorageFileParams',
    paramsValidator: processStorageFileParamsType,
    resultTypeName: 'ProcessStorageFileResult',
    groupName: 'StorageFile',
    sourceFile: 'packages/firebase/src/lib/model/storagefile/storagefile.api.ts',
    paramsTypeDescription:
      "Parameters for triggering processing of a specific StorageFile.\n\nWhich flag is required depends on the file's current processing state. A `FAILED` file\nrestarts with no flag, while a `SUCCESS` file needs `processAgainIfSuccessful` (or\n`forceRestartProcessing`) — note that a file whose processor ran to completion is `SUCCESS`\neven when the outcome was a rejection, so re-validating a rejected file normally needs one of\nthose flags. `ARCHIVED` and `DO_NOT_PROCESS` files cannot be processed at all.\n\nValidated with {@link processStorageFileParamsType}.",
    paramsFields: [
      { name: 'runImmediately', typeText: 'Maybe<boolean>', description: 'Runs the first step of the processing task inline instead of waiting for the scheduled task runner.' },
      { name: 'checkRetryProcessing', typeText: 'Maybe<boolean>', description: 'Checks an in-flight `PROCESSING` task immediately, instead of waiting for it to age past the\nstuck-check throttle.' },
      {
        name: 'forceRestartProcessing',
        typeText: 'Maybe<boolean>',
        description:
          "Abandons the file's existing processing task and begins a new one, clearing the completed\ncheckpoints so the flow runs again from the start. For a `PROCESSING` file this is only applied\nonce the retry check runs, so pair it with `checkRetryProcessing` to force a restart while the\nexisting task is still within the stuck-check throttle."
      },
      { name: 'processAgainIfSuccessful', typeText: 'Maybe<boolean>', description: 'Allows processing a file that has already finished processing and is in the `SUCCESS` state.' }
    ],
    resultFields: [
      { name: 'runImmediately', typeText: 'boolean' },
      { name: 'expediteResult', typeText: 'Maybe<SendNotificationResult>' }
    ]
  },
  {
    model: 'storageFile',
    verb: 'update',
    specifier: 'syncWithGroups',
    paramsTypeName: 'SyncStorageFileWithGroupsParams',
    paramsValidator: syncStorageFileWithGroupsParamsType,
    resultTypeName: 'SyncStorageFileWithGroupsResult',
    groupName: 'StorageFile',
    sourceFile: 'packages/firebase/src/lib/model/storagefile/storagefile.api.ts',
    paramsTypeDescription: 'Parameters for syncing a StorageFile with its StorageFileGroups.',
    paramsFields: [{ name: 'force', typeText: 'Maybe<boolean>' }],
    resultFields: [
      { name: 'storageFilesGroupsCreated', typeText: 'number' },
      { name: 'storageFilesGroupsUpdated', typeText: 'number' }
    ]
  },
  {
    model: 'storageFileGroup',
    verb: 'update',
    specifier: '_',
    paramsTypeName: 'UpdateStorageFileGroupParams',
    paramsValidator: updateStorageFileGroupParamsType,
    groupName: 'StorageFile',
    sourceFile: 'packages/firebase/src/lib/model/storagefile/storagefile.api.ts',
    paramsTypeDescription: 'Parameters for updating a StorageFileGroup.',
    paramsFields: [{ name: 'entries', typeText: 'Maybe<UpdateStorageFileGroupEntryParams[]>' }]
  },
  {
    model: 'storageFileGroup',
    verb: 'update',
    specifier: 'regenerateContent',
    paramsTypeName: 'RegenerateStorageFileGroupContentParams',
    paramsValidator: regenerateStorageFileGroupContentParamsType,
    resultTypeName: 'RegenerateStorageFileGroupContentResult',
    groupName: 'StorageFile',
    sourceFile: 'packages/firebase/src/lib/model/storagefile/storagefile.api.ts',
    paramsTypeDescription: "Parameters for regenerating a StorageFileGroup's content.",
    paramsFields: [{ name: 'force', typeText: 'Maybe<boolean>' }],
    resultFields: [{ name: 'contentStorageFilesFlaggedForProcessing', typeText: 'number' }]
  },
  {
    model: 'systemState',
    verb: 'read',
    specifier: 'exampleread',
    paramsTypeName: 'ExampleReadParams',
    paramsValidator: exampleReadParamsType,
    resultTypeName: 'ExampleReadResponse',
    groupName: 'SystemState',
    sourceFile: 'components/demo-firebase/src/lib/model/system/system.api.ts',
    description: 'Example read that echoes `message` back with `read: true`. Hidden from MCP.',
    paramsFields: [{ name: 'message', typeText: 'string' }],
    resultFields: [
      { name: 'read', typeText: 'boolean' },
      { name: 'message', typeText: 'string' }
    ]
  },
  {
    model: 'userExternalConnection',
    verb: 'create',
    paramsTypeName: 'CreateUserExternalConnectionParams',
    paramsValidator: createUserExternalConnectionParamsType,
    groupName: 'UserExternalConnection',
    sourceFile: 'packages/firebase/src/lib/model/userexternalconnection/userexternalconnection.api.ts',
    description:
      'Creates the calling user\'s connection document.\n\nEvery other client-reachable operation asserts a role against this document, so it must exist\nbefore a user can begin a connect. Creating it is its own call — rather than a side effect of\nthe first connect — so that "may this user have external connections at all?" is decided in\none place instead of being folded into the OAuth handoff.\n\nThrows when the document already exists.',
    paramsTypeDescription:
      "Parameters for creating the calling user's connection document.\n\nDeliberately empty: the document is keyed by uid, so there is nothing to target and nothing to\nseed it with — providers arrive one at a time through the OAuth flow, never at creation.\n\n\nAlways the caller's own connection, resolved from their auth. There is no target `key`, so no caller, an admin\nincluded, can act on another user's connection; a `key` sent anyway is refused."
  },
  {
    model: 'userExternalConnection',
    verb: 'read',
    specifier: 'authorizeState',
    paramsTypeName: 'ReadUserExternalConnectionAuthorizeStateParams',
    paramsValidator: readUserExternalConnectionAuthorizeStateParamsType,
    resultTypeName: 'UserExternalConnectionAuthorizeStateResult',
    groupName: 'UserExternalConnection',
    sourceFile: 'packages/firebase/src/lib/model/userexternalconnection/userexternalconnection.api.ts',
    description: 'Mints the short-lived `state` that begins an OAuth connect handoff for a provider.\n\nA read rather than an update: it changes nothing, it just proves who is asking. The app\ndecides how the state is signed and how long it lives.',
    paramsTypeDescription: "Parameters for beginning an OAuth connect handoff for a provider.\n\nAlways the caller's own connection, resolved from their auth. There is no target `key`, so no caller, an admin\nincluded, can act on another user's connection; a `key` sent anyway is refused.",
    paramsFields: [
      { name: 'providerType', typeText: 'UserExternalConnectionProviderType', description: 'The provider type to begin connecting to.' },
      {
        name: 'mode',
        typeText: "Maybe<'connect' | 'link'>",
        description:
          'Which handoff the state begins. Defaults to `connect`.\n\n- `connect` — attach the provider as a DATA connection, with the data scopes.\n- `link` — make the provider a LOGIN METHOD for the already-signed-in caller, with the sign-in\n  scopes. A separate round trip because the two scope sets are not guaranteed to be the same,\n  so a data grant cannot be assumed to cover an identity read.\n\nAbsent means `connect`, so a client minting a state before `link` existed still gets one.'
      },
      {
        name: 'scopePreset',
        typeText: 'Maybe<UserExternalConnectionScopePresetKey>',
        description:
          "Key of the scope preset to connect with, for a provider that declares scope presets.\n\nOnly applies to the `connect` mode; ignored for `link`. Absent means the provider's default preset\n(or no preset at all when the provider declares none). A key the provider does not declare is\nrefused with `USER_EXTERNAL_CONNECTION_SCOPE_PRESET_NOT_ALLOWED`."
      }
    ],
    resultTypeDescription:
      "The opaque, short-lived `state` to carry through a provider's OAuth handoff.\n\nMinting it requires an authenticated call, because a top-level navigation to the provider's\nauthorize endpoint carries no credentials and the server must already know who is connecting. The\nclient's only job is to pass this through — it must never append its ID token to the redirect.",
    resultFields: [{ name: 'state', typeText: 'string', description: 'The state to send on the authorize request.' }]
  },
  {
    model: 'userExternalConnection',
    verb: 'read',
    specifier: 'data',
    paramsTypeName: 'ReadUserExternalConnectionDataParams',
    paramsValidator: readUserExternalConnectionDataParamsType,
    resultTypeName: 'ReadUserExternalConnectionDataResult',
    groupName: 'UserExternalConnection',
    sourceFile: 'packages/firebase/src/lib/model/userexternalconnection/userexternalconnection.api.ts',
    description:
      "Reads the caller's stored connection data (UserExternalConnectionData): per-provider settings such as default\nmail signatures, decrypted server-side. Also returns the data types the caller may store.\n\nExample: `{ providerType: 'microsoft', dataType: 'mail_signature' }`. Use `keysOnly: true` to list items without values.",
    paramsTypeDescription:
      "Parameters for reading the calling user's stored connection data (`UserExternalConnectionData`).\n\nAlways reads the caller's own data, resolved from their auth. There is no target `key`, so no caller, an admin\nincluded, can read another user's data; a `key` sent anyway is refused by {@link readUserExternalConnectionDataParamsType}.\nEvery filter is optional: omit them all to read everything the caller may use.",
    paramsFields: [
      { name: 'providerType', typeText: 'Maybe<UserExternalConnectionProviderType>', description: "Only this provider's data. Omit for every provider the caller may use." },
      { name: 'dataType', typeText: 'Maybe<UserExternalConnectionDataTypeKey>', description: 'Only this data type, e.g. `mail_signature`.' },
      { name: 'itemKey', typeText: 'Maybe<UserExternalConnectionDataItemKey>', description: 'Only this item, e.g. `me` or a mailbox address.' },
      { name: 'keysOnly', typeText: 'Maybe<boolean>', description: 'Return item summaries only, without values.' }
    ],
    resultTypeDescription: "Result of reading the calling user's connection data.",
    resultFields: [
      { name: 'data', typeText: 'UserExternalConnectionDataMap | undefined', description: 'The values, keyed provider type → data type → item key. Absent with `keysOnly`.' },
      { name: 'items', typeText: 'readonly UserExternalConnectionDataItemSummary[]', description: 'A summary of every matching item.' },
      { name: 'dataTypes', typeText: 'readonly UserExternalConnectionDataTypeSummary[]', description: 'The data types the caller may store (for the matching provider), so a caller can discover what to save.' }
    ]
  },
  {
    model: 'userExternalConnection',
    verb: 'update',
    specifier: 'data',
    paramsTypeName: 'UpdateUserExternalConnectionDataParams',
    paramsValidator: updateUserExternalConnectionDataParamsType,
    resultTypeName: 'UpdateUserExternalConnectionDataResult',
    groupName: 'UserExternalConnection',
    sourceFile: 'packages/firebase/src/lib/model/userexternalconnection/userexternalconnection.api.ts',
    description:
      "Saves or removes the caller's stored connection data for one provider, encrypted at rest. The app CLI hands it\nto the provider's CLI as DEFAULT settings when it mints a token (explicit local config and flags still win).\n\nExample (a default msgraph-cli signature for a shared mailbox):\n`{ providerType: 'microsoft', set: [{ dataType: 'mail_signature', itemKey: 'support@example.com', value: { html: '<p>…</p>' } }] }`.\nUse `itemKey: 'me'` for your own mailbox. `unset` removes items; `clear: true` removes everything for the provider.\nCall `read` `data` first to see which data types are allowed.",
    paramsTypeDescription:
      "Parameters for changing the calling user's stored data for one provider.\n\nApplies `clear`, then every `unset`, then every `set`, in one transaction.\n\nAlways changes the caller's own data, resolved from their auth. There is no target `key`, so no caller, an admin\nincluded, can change another user's data; a `key` sent anyway is refused by {@link updateUserExternalConnectionDataParamsType}.",
    paramsFields: [
      { name: 'providerType', typeText: 'UserExternalConnectionProviderType', description: 'The provider whose data to change, e.g. `microsoft`.' },
      { name: 'set', typeText: 'Maybe<readonly UserExternalConnectionDataSetOperation[]>', description: 'Items to set (create or replace).' },
      { name: 'unset', typeText: 'Maybe<readonly UserExternalConnectionDataUnsetOperation[]>', description: 'Items (or whole data types) to remove.' },
      { name: 'clear', typeText: 'Maybe<boolean>', description: "Drop all of this provider's data first. It also recovers a document that can no longer be decrypted, by\nreplacing the whole document: every provider's data is lost then, since none of it can be read." }
    ],
    resultTypeDescription: "Result of changing the calling user's connection data. Never carries values.",
    resultFields: [{ name: 'items', typeText: 'readonly UserExternalConnectionDataItemSummary[]', description: "The provider's items after the write." }]
  },
  {
    model: 'userExternalConnection',
    verb: 'update',
    specifier: 'disconnect',
    paramsTypeName: 'DisconnectUserExternalConnectionParams',
    paramsValidator: disconnectUserExternalConnectionParamsType,
    groupName: 'UserExternalConnection',
    sourceFile: 'packages/firebase/src/lib/model/userexternalconnection/userexternalconnection.api.ts',
    description:
      "Disconnects the current user from the given provider.\n\nRemoves the provider's credentials and its entry in one transaction, and recomputes the\nconnected-provider array from the result. The provider's LOGIN LINK is retained — a data\nconnection ending says nothing about whether the provider is still a way to sign in.",
    paramsTypeDescription:
      "Parameters for disconnecting the current user from a third-party provider.\n\nThis is the ONLY write path a client has to the connection pair. There is deliberately no connect\nor update params type here: connecting requires credentials, which only the server ever sees.\n\nAlways the caller's own connection, resolved from their auth. There is no target `key`, so no caller, an admin\nincluded, can act on another user's connection; a `key` sent anyway is refused.",
    paramsFields: [{ name: 'providerType', typeText: 'UserExternalConnectionProviderType', description: 'The provider type to disconnect from.' }]
  },
  {
    model: 'userExternalConnection',
    verb: 'update',
    specifier: 'unlink',
    paramsTypeName: 'UnlinkUserExternalConnectionLoginParams',
    paramsValidator: unlinkUserExternalConnectionLoginParamsType,
    groupName: 'UserExternalConnection',
    sourceFile: 'packages/firebase/src/lib/model/userexternalconnection/userexternalconnection.api.ts',
    description: 'Removes the given provider as a login method for the current user.\n\nRemoves the login link, the entry, and the credentials in one transaction. Refused when it\nwould leave the account with no way to sign back in.',
    paramsTypeDescription:
      'Parameters for removing a provider as a LOGIN METHOD for the current user.\n\nDistinct from {@link DisconnectUserExternalConnectionParams}, and strictly larger: a disconnect\ndrops the data connection and leaves the login link in place, whereas an unlink removes the login\nlink AND the data connection and its credentials. "Stop using my Discord token" and "Discord is no\nlonger how I log in" are different requests, so they are different calls.\n\nAlways the caller\'s own connection, resolved from their auth. There is no target `key`, so no caller, an admin\nincluded, can act on another user\'s connection; a `key` sent anyway is refused.',
    paramsFields: [{ name: 'providerType', typeText: 'UserExternalConnectionProviderType', description: 'The provider type to unlink.' }]
  }
];

export const DEMO_CLI_MODEL_MANIFEST: CliModelManifest = [
  {
    modelType: 'calendar',
    modelName: 'Calendar',
    identityConst: 'calendarIdentity',
    collectionPrefix: 'cal',
    exampleKey: 'cal/<calendarId>',
    description: 'A calendar and all of its events, stored in one document and published as an ".ics" file.',
    sourcePackage: '@dereekb/firebase',
    sourceFile: 'packages/firebase/src/lib/model/calendar/calendar.ts',
    fields: [
      { name: 't', longName: 'calendarType', tsType: 'CalendarType', optional: false, description: 'The kind of calendar this is, resolving its retention policy and ICS emission config.' },
      { name: 'n', longName: 'name', tsType: 'string', optional: false, description: 'Display name of the calendar. Emitted as NAME/X-WR-CALNAME.' },
      { name: 'd', longName: 'description', tsType: 'Maybe<string>', optional: true, description: 'Description of the calendar. Emitted as DESCRIPTION/X-WR-CALDESC.' },
      { name: 'tz', longName: 'timezone', tsType: 'TimezoneString', optional: false, description: 'Default timezone of the calendar. Emitted as X-WR-TIMEZONE, and the fallback for an event with no `tz`.' },
      { name: 'c', longName: 'color', tsType: 'Maybe<string>', optional: true, description: 'CSS3 color name for the calendar. Emitted as COLOR.' },
      { name: 'o', longName: 'ownerKey', tsType: 'Maybe<FirebaseAuthOwnershipKey>', optional: true, description: 'Ownership key, if applicable.' },
      {
        name: 'e',
        longName: 'events',
        tsType: 'CalendarEventItem[]',
        optional: false,
        description: "The calendar's one-off events, ascending by start instant and unique by id.",
        nestedFields: [
          { name: 'id', longName: 'eventId', tsType: 'CalendarEventId', optional: false, description: 'Identifier of the event, unique within its calendar. Stable across publishes.' },
          { name: 'm', longName: 'modelKey', tsType: 'Maybe<FirestoreModelKey>', optional: true, description: 'Key of the model this event was generated from, when it was generated from one.' },
          { name: 'sa', longName: 'startsAt', tsType: 'Date', optional: false, description: 'Instant the event starts at.' },
          { name: 'dur', longName: 'durationMinutes', tsType: 'Minutes', optional: false, description: 'Duration of the event in minutes.' },
          { name: 'ad', longName: 'allDay', tsType: 'Maybe<SavedToFirestoreIfTrue>', optional: true, description: 'True if the event occupies whole calendar days rather than an instant range.' },
          { name: 'tz', longName: 'timezone', tsType: 'Maybe<TimezoneString>', optional: true, description: "Timezone the event's wall clock is anchored to. Defaults to the calendar's timezone." },
          { name: 'n', longName: 'name', tsType: 'string', optional: false, description: 'Display name of the event. Emitted as SUMMARY.' },
          { name: 'd', longName: 'description', tsType: 'Maybe<string>', optional: true, description: 'Longer description of the event. Emitted as DESCRIPTION.' },
          { name: 'l', longName: 'location', tsType: 'Maybe<string>', optional: true, description: 'Location of the event. Emitted as LOCATION.' },
          { name: 'u', longName: 'url', tsType: 'Maybe<WebsiteUrl>', optional: true, description: 'Website for the event. Emitted as URL.' },
          { name: 'st', longName: 'status', tsType: 'Maybe<CalendarEventStatus>', optional: true, description: 'Status of the event. Emitted as STATUS.', enumRef: 'CalendarEventStatus' },
          { name: 'q', longName: 'sequence', tsType: 'Maybe<number>', optional: true, description: 'Revision counter. Emitted as SEQUENCE.' },
          { name: 'ca', longName: 'categories', tsType: 'Maybe<string[]>', optional: true, description: 'Categories of the event. Emitted as CATEGORIES.' },
          { name: 'x', longName: 'extensionData', tsType: 'Maybe<CalendarExtensionData>', optional: true, description: 'Extension data emitted as "X-" properties on this event\'s VEVENT.' },
          { name: 'cat', longName: 'createdAt', tsType: 'Date', optional: false, description: 'Created at date.' },
          { name: 'uat', longName: 'updatedAt', tsType: 'Date', optional: false, description: 'Updated at date.' }
        ],
        nestedIsArray: true
      },
      {
        name: 'r',
        longName: 'recurringEvents',
        tsType: 'CalendarRecurringEventItem[]',
        optional: false,
        description: "The calendar's recurring events, ascending by anchor instant and unique by id.",
        nestedFields: [
          { name: 'id', longName: 'eventId', tsType: 'CalendarEventId', optional: false, description: 'Identifier of the event, unique within its calendar. Stable across publishes.' },
          { name: 'm', longName: 'modelKey', tsType: 'Maybe<FirestoreModelKey>', optional: true, description: 'Key of the model this event was generated from, when it was generated from one.' },
          { name: 'sa', longName: 'startsAt', tsType: 'Date', optional: false, description: 'Instant the event starts at.' },
          { name: 'dur', longName: 'durationMinutes', tsType: 'Minutes', optional: false, description: 'Duration of the event in minutes.' },
          { name: 'ad', longName: 'allDay', tsType: 'Maybe<SavedToFirestoreIfTrue>', optional: true, description: 'True if the event occupies whole calendar days rather than an instant range.' },
          { name: 'tz', longName: 'timezone', tsType: 'Maybe<TimezoneString>', optional: true, description: "Timezone the event's wall clock is anchored to. Defaults to the calendar's timezone." },
          { name: 'n', longName: 'name', tsType: 'string', optional: false, description: 'Display name of the event. Emitted as SUMMARY.' },
          { name: 'd', longName: 'description', tsType: 'Maybe<string>', optional: true, description: 'Longer description of the event. Emitted as DESCRIPTION.' },
          { name: 'l', longName: 'location', tsType: 'Maybe<string>', optional: true, description: 'Location of the event. Emitted as LOCATION.' },
          { name: 'u', longName: 'url', tsType: 'Maybe<WebsiteUrl>', optional: true, description: 'Website for the event. Emitted as URL.' },
          { name: 'st', longName: 'status', tsType: 'Maybe<CalendarEventStatus>', optional: true, description: 'Status of the event. Emitted as STATUS.', enumRef: 'CalendarEventStatus' },
          { name: 'q', longName: 'sequence', tsType: 'Maybe<number>', optional: true, description: 'Revision counter. Emitted as SEQUENCE.' },
          { name: 'ca', longName: 'categories', tsType: 'Maybe<string[]>', optional: true, description: 'Categories of the event. Emitted as CATEGORIES.' },
          { name: 'x', longName: 'extensionData', tsType: 'Maybe<CalendarExtensionData>', optional: true, description: 'Extension data emitted as "X-" properties on this event\'s VEVENT.' },
          { name: 'cat', longName: 'createdAt', tsType: 'Date', optional: false, description: 'Created at date.' },
          { name: 'uat', longName: 'updatedAt', tsType: 'Date', optional: false, description: 'Updated at date.' },
          { name: 'rr', longName: 'recurrenceRule', tsType: 'RRuleLines', optional: false, description: "The recurrence rule, in the workspace's compact newline-joined storage form." },
          { name: 'rea', longName: 'recurrenceEndsAt', tsType: 'Maybe<Date>', optional: true, description: 'Instant the final occurrence of the series ends at, when the series ends.' },
          { name: 'rfe', longName: 'recurrenceForever', tsType: 'Maybe<SavedToFirestoreIfTrue>', optional: true, description: 'True if the series never ends. A forever recurrence is never pruned.' },
          { name: 'rex', longName: 'recurrenceExceptionDates', tsType: 'Maybe<UnixDateTimeSecondsNumber[]>', optional: true, description: 'Occurrences excluded from the series, as unix seconds.' }
        ],
        nestedIsArray: true
      },
      { name: 'x', longName: 'extensionData', tsType: 'Maybe<CalendarExtensionData>', optional: true, description: 'Extension data emitted as "X-" properties on the calendar\'s VCALENDAR.' },
      { name: 'cat', longName: 'createdAt', tsType: 'Date', optional: false, description: 'Created at date.' },
      { name: 'uat', longName: 'updatedAt', tsType: 'Date', optional: false, description: 'Updated at date. Moves on every content change.' },
      { name: 's', longName: 'needsSync', tsType: 'Maybe<NeedsSyncBoolean>', optional: true, description: 'True if this Calendar should be swept and its published ICS regenerated.' },
      { name: 'sat', longName: 'syncedAt', tsType: 'Maybe<Date>', optional: true, description: 'The last date the published ICS was successfully uploaded.' },
      { name: 'rat', longName: 'icsRotatedAt', tsType: 'Maybe<Date>', optional: true, description: "The last date this calendar's published ICS link was rotated." },
      { name: 'isf', longName: 'icsStorageFileId', tsType: 'Maybe<StorageFileId>', optional: true, description: 'StorageFile that holds the published ICS for this calendar.' },
      { name: 'iu', longName: 'icsUrl', tsType: 'Maybe<StorageFilePublicDownloadUrl>', optional: true, description: 'The permanent, anonymously-readable URL the published ICS is served from.' }
    ],
    read: 'owner',
    serviceFactory: { exportName: 'calendarFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' }
  },
  {
    modelType: 'editorTabAsk',
    modelName: 'EditorTabAsk',
    identityConst: 'editorTabAskIdentity',
    collectionPrefix: 'eta',
    exampleKey: 'eta/<editorTabAskId>',
    description: 'One ask of an agent, while the server waits for the answers.',
    sourcePackage: '@dereekb/firebase',
    sourceFile: 'packages/firebase/src/lib/model/editortab/editortab.ts',
    fields: [
      { name: 'uid', longName: 'uid', optional: false },
      { name: 'a', longName: 'answers', tsType: 'JSONEncodedString[]', optional: false, description: 'The answers to the question that is open, each a `DbxEditorTabAnswerMessage` as JSON.' },
      { name: 'e', longName: 'overAt', tsType: 'Date', optional: false, description: 'When nobody waits any more, so that no answer is taken and a sweep can delete it.' }
    ],
    read: 'system',
    serverOnly: true,
    serviceFactory: { exportName: 'editorTabAskFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' }
  },
  {
    modelType: 'editorTabUser',
    modelName: 'EditorTabUser',
    identityConst: 'editorTabUserIdentity',
    collectionPrefix: 'etu',
    exampleKey: 'etu/<editorTabUserId>',
    description: 'The open pages of one person that let an agent look into them, and the questions to these pages. Its id is the uid.',
    sourcePackage: '@dereekb/firebase',
    sourceFile: 'packages/firebase/src/lib/model/editortab/editortab.ts',
    fields: [
      { name: 'uid', longName: 'uid', optional: false },
      {
        name: 'p',
        longName: 'pages',
        tsType: 'EditorTabUserPage[]',
        optional: false,
        description: 'The open pages.',
        nestedFields: [
          { name: 't', longName: 'tab', tsType: 'DbxEditorTabId', optional: false, description: 'The name of this visit of the page. The page makes it.' },
          { name: 'n', longName: 'title', tsType: 'string', optional: false, description: 'The title of the page.' },
          { name: 'e', longName: 'overAt', tsType: 'Date', optional: false, description: 'When the page counts as gone, if it does not say hello again before.' }
        ],
        nestedIsArray: true
      },
      {
        name: 'q',
        longName: 'questions',
        tsType: 'EditorTabUserQuestion[]',
        optional: false,
        description: 'The open questions.',
        nestedFields: [
          { name: 'i', longName: 'id', tsType: 'DbxEditorTabQuestionId', optional: false, description: 'The id of the question: `<ask>-<count>`.' },
          { name: 't', longName: 'tab', tsType: 'Maybe<DbxEditorTabId>', optional: true, description: 'The page that is asked. None = every page.' },
          { name: 'r', longName: 'request', tsType: 'JSONEncodedString', optional: false, description: 'The request as JSON. It is no object, since `firebase-functions` writes some objects into the log.' },
          { name: 'at', longName: 'askedAt', tsType: 'Date', optional: false, description: 'When it was left here, by the clock of the server.' },
          { name: 'ms', longName: 'answerTime', tsType: 'Milliseconds', optional: false, description: "How long it counts, in milliseconds. The clock of a page may differ from the server's, so the page adds this to its own time." }
        ],
        nestedIsArray: true
      },
      { name: 'l', longName: 'leftAt', tsType: 'Maybe<Date>', optional: true, description: 'When a page last left that may only be loading again. None = no page is expected back.' },
      { name: 'e', longName: 'overAt', tsType: 'Date', optional: false, description: 'When all of it is over, so that a sweep can delete it.' }
    ],
    read: 'owner',
    serviceFactory: { exportName: 'editorTabUserFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' }
  },
  {
    modelType: 'formSpace',
    modelName: 'FormSpace',
    identityConst: 'formSpaceIdentity',
    collectionPrefix: 'fsp',
    exampleKey: 'fsp/<formSpaceId>',
    description: 'A type-registered container for a client-side form: its in-progress JSON, its uploads, and its submission state.',
    sourcePackage: '@dereekb/firebase',
    sourceFile: 'packages/firebase/src/lib/model/formspace/formspace.ts',
    fields: [
      { name: 't', longName: 'formSpaceType', tsType: 'FormSpaceType', optional: false, description: 'The kind of form this space holds, resolving its upload restrictions, expiration policy, and the server-side handler its submission is dispatched to.' },
      { name: 'n', longName: 'displayName', tsType: 'Maybe<string>', optional: true, description: "Display name of the space, for the owner's own list of in-progress forms." },
      { name: 's', longName: 'state', tsType: 'FormSpaceState', optional: false, description: 'Lifecycle state. Only DRAFT is editable.', enumRef: 'FormSpaceState' },
      { name: 'ps', longName: 'processingState', tsType: 'FormSpaceProcessingState', optional: false, description: 'Processing state of the submission.', enumRef: 'FormSpaceProcessingState' },
      { name: 'd', longName: 'data', tsType: 'Maybe<T>', optional: true, description: "The form's own values, stored as pass-through JSON." },
      { name: 'u', longName: 'userId', tsType: 'FirebaseAuthUserId', optional: false, description: 'The user the space belongs to. Set at creation and never changed.' },
      { name: 'o', longName: 'ownerKey', tsType: 'Maybe<FirebaseAuthOwnershipKey>', optional: true, description: 'Ownership key, if applicable. Drives read access in the security rules.' },
      { name: 'm', longName: 'targetModelKey', tsType: 'Maybe<FirestoreModelKey>', optional: true, description: 'Key of the model this space was opened against, when it was opened against one.' },
      { name: 'uc', longName: 'uploadCount', tsType: 'number', optional: false, description: 'Monotonic count of uploads this space has ACCEPTED over its whole lifetime.' },
      { name: 'fi', longName: 'nextFileIndex', tsType: 'number', optional: false, description: "The next index a file's permanent storage path is keyed by." },
      {
        name: 'f',
        longName: 'files',
        tsType: 'FormSpaceFile[]',
        optional: false,
        description: 'Every file the space currently holds, across every slot.',
        nestedFields: [
          { name: 'sl', longName: 'slot', tsType: 'FormSpaceFileSlot', optional: false, description: 'The slot this file fills.' },
          { name: 'sf', longName: 'storageFileId', tsType: 'StorageFileId', optional: false, description: 'The id of the StorageFile holding the bytes.' },
          { name: 'ub', longName: 'uploadedBy', tsType: 'Maybe<FirebaseAuthUserId>', optional: true, description: 'The user who put the file here.' },
          { name: 'n', longName: 'fileName', tsType: 'SlashPathFile', optional: false, description: "The file's name, as it was uploaded." },
          { name: 'v', longName: 'validationState', tsType: 'FormSpaceFileValidationState', optional: false, description: 'Validation state.', enumRef: 'FormSpaceFileValidationState' },
          { name: 'r', longName: 'invalidReason', tsType: 'Maybe<string>', optional: true, description: 'Free-text reason the file was judged INVALID, written for the owner to act on.' },
          { name: 'fr', longName: 'failureReason', tsType: 'Maybe<FormSpaceFileValidationFailureReason>', optional: true, description: 'Reason validation never reached a content verdict, if it did not.' },
          { name: 'at', longName: 'uploadedAt', tsType: 'Date', optional: false, description: 'The date the upload was accepted.' },
          { name: 'vat', longName: 'validatedAt', tsType: 'Maybe<Date>', optional: true, description: 'The date validation concluded, if it has.' }
        ],
        nestedIsArray: true
      },
      { name: 'pn', longName: 'processingNotificationKey', tsType: 'Maybe<NotificationKey>', optional: true, description: "The NotificationTask key processing this space's submission." },
      { name: 'pat', longName: 'processingAt', tsType: 'Maybe<Date>', optional: true, description: 'The date `ps` was last moved to PROCESSING. Used to detect a stuck task.' },
      { name: 'cat', longName: 'createdAt', tsType: 'Date', optional: false, description: 'Created at date.' },
      { name: 'uat', longName: 'updatedAt', tsType: 'Date', optional: false, description: 'Updated at date. Moves on every content change.' },
      { name: 'sat', longName: 'submittedAt', tsType: 'Maybe<Date>', optional: true, description: 'The date the CURRENT submission was made, if the space is submitted. Its presence IS the lock.' },
      { name: 'fsat', longName: 'firstSubmittedAt', tsType: 'Maybe<Date>', optional: true, description: 'The date the space was FIRST submitted, if it ever was.' },
      { name: 'cpat', longName: 'completedAt', tsType: 'Maybe<Date>', optional: true, description: 'The date processing of the submission concluded, if it has.' },
      { name: 'eat', longName: 'expiresAt', tsType: 'Maybe<Date>', optional: true, description: 'The date this space becomes eligible for the expiration sweep, if it expires at all.' },
      { name: 'lat', longName: 'locksAt', tsType: 'Maybe<Date>', optional: true, description: 'The date reopening stops being possible — the instant the submission becomes FULLY LOCKED.' },
      { name: 'lby', longName: 'lockedBy', tsType: 'Maybe<FirebaseAuthUserId>', optional: true, description: 'The user who locked the submission early, when a caller did rather than the deadline passing.' },
      { name: 'rc', longName: 'reopenCount', tsType: 'number', optional: false, description: 'Monotonic count of times this space has been REOPENED after a submission.' },
      { name: 'rat', longName: 'reopenedAt', tsType: 'Maybe<Date>', optional: true, description: 'The date the space was last reopened, if it ever was.' },
      { name: 'rby', longName: 'reopenedBy', tsType: 'Maybe<FirebaseAuthUserId>', optional: true, description: 'The user who last reopened the space.' }
    ],
    read: 'owner',
    serviceFactory: { exportName: 'formSpaceFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' }
  },
  {
    modelType: 'guestbook',
    modelName: 'Guestbook',
    modelGroup: 'Guestbook',
    identityConst: 'guestbookIdentity',
    collectionPrefix: 'gb',
    exampleKey: 'gb/<guestbookId>',
    description: 'A guestbook record that owns a list of {@link GuestbookEntry} signatures.',
    sourcePackage: 'demo-firebase',
    sourceFile: 'components/demo-firebase/src/lib/model/guestbook/guestbook.ts',
    fields: [
      { name: 'published', longName: 'published', tsType: 'boolean', optional: false, description: 'Whether or not this guestbook should show up in the list.' },
      { name: 'name', longName: 'name', tsType: 'string', optional: false, description: 'Guestbook name.' },
      { name: 'locked', longName: 'locked', tsType: 'boolean', optional: false, description: "Whether or not this guestbook and it's entries can still be edited." },
      { name: 'lockedAt', longName: 'lockedAt', tsType: 'Maybe<Date>', optional: true, description: 'Date the guestbook was locked at.' },
      { name: 'cby', longName: 'createdBy', tsType: 'Maybe<ProfileId>', optional: true, description: 'User who created the guestbook.' }
    ],
    read: 'permissions',
    serviceFactory: { exportName: 'guestbookFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' }
  },
  {
    modelType: 'guestbookEntry',
    modelName: 'GuestbookEntry',
    modelGroup: 'Guestbook',
    identityConst: 'guestbookEntryIdentity',
    collectionPrefix: 'gbe',
    parentIdentityConst: 'guestbookIdentity',
    exampleKey: 'gb/<guestbookId>/gbe/<guestbookEntryId>',
    description: 'A signed entry in a {@link Guestbook}.',
    sourcePackage: 'demo-firebase',
    sourceFile: 'components/demo-firebase/src/lib/model/guestbook/guestbook.ts',
    fields: [
      { name: 'uid', longName: 'uid', optional: false },
      { name: 'message', longName: 'message', tsType: 'string', optional: false, description: 'Guestbook message.' },
      { name: 'signed', longName: 'signed', tsType: 'string', optional: false, description: 'Arbitrary string for signature.' },
      { name: 'updatedAt', longName: 'updatedAt', tsType: 'Date', optional: false, description: 'Date the entry was last updated at.' },
      { name: 'createdAt', longName: 'createdAt', tsType: 'Date', optional: false, description: 'Date the entry was originally created at.' },
      { name: 'published', longName: 'published', tsType: 'boolean', optional: false, description: 'Whether or not the entry has been published. It can be unpublished at any time by the user.' },
      { name: 'likes', longName: 'likes', tsType: 'number', optional: false, description: 'The number of likes the entry has recieved from users.' }
    ],
    read: 'owner',
    serviceFactory: { exportName: 'guestbookEntryFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' }
  },
  {
    modelType: 'noteTree',
    modelName: 'NoteTree',
    identityConst: 'noteTreeIdentity',
    collectionPrefix: 'nt',
    exampleKey: 'nt/<noteTreeId>',
    description: 'Root of the notes attached to the subjects of one owner model. The tree is the access boundary: every note type in it has the same readers.',
    sourcePackage: '@dereekb/firebase',
    sourceFile: 'packages/firebase/src/lib/model/notetree/notetree.ts',
    fields: [
      { name: 'o', longName: 'ownerKey', tsType: 'FirestoreModelKey', optional: false, description: 'Key of the owner model. Redundant with the id; the source of truth for the copies on period and note docs.' },
      { name: 'gk', longName: 'groupKey', tsType: 'Maybe<FirestoreModelKey>', optional: true, description: "Optional ancestor key set by the app's `loadOwner` hook when the tree is initialized. Copied to every period and note doc so a group-wide view above the owner can query the period index by it. Never resynced." },
      { name: 'cat', longName: 'createdAt', tsType: 'Date', optional: false, description: 'When the tree was initialized.' }
    ],
    read: 'permissions',
    serviceFactory: { exportName: 'noteTreeFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' },
    compositeKey: { from: '*', encoding: 'two-way' }
  },
  {
    modelType: 'noteTreeNote',
    modelName: 'NoteTreeNote',
    identityConst: 'noteTreeNoteIdentity',
    collectionPrefix: 'ntn',
    parentIdentityConst: 'noteTreeIdentity',
    exampleKey: 'nt/<noteTreeId>/ntn/<noteTreeNoteId>',
    description: 'One note attached to a subject, stored flat under its tree.',
    sourcePackage: '@dereekb/firebase',
    sourceFile: 'packages/firebase/src/lib/model/notetree/notetree.ts',
    fields: [
      { name: 'm', longName: 'subjectKey', tsType: 'NoteTreeSubjectKey', optional: false, description: 'Key of the subject this note is attached to.' },
      { name: 't', longName: 'noteType', tsType: 'NoteTreeNoteTypeCode', optional: false, description: 'The note type code.' },
      { name: 'p', longName: 'periodCode', tsType: 'NoteTreePeriodCode', optional: false, description: "The period this note is indexed under. Computed from the subject's creation date when the note is created and never changed afterwards." },
      { name: 'o', longName: 'ownerKey', tsType: 'FirestoreModelKey', optional: false, description: 'Key of the owner model. Copied from the tree.' },
      { name: 'gk', longName: 'groupKey', tsType: 'Maybe<FirestoreModelKey>', optional: true, description: "The tree's optional group key. Copied from the tree." },
      { name: 'b', longName: 'body', tsType: 'string', optional: false, description: "The note's text." },
      { name: 'd', longName: 'subjectEventDate', tsType: 'Maybe<Date>', optional: true, description: "Optional event date of the subject (e.g. the day a job happens), for filtering. Written from the app's `loadSubject().eventDate` on every note write, and resynced with `syncNoteTreeSubjectEventDate`." },
      { name: 'cat', longName: 'createdAt', tsType: 'Date', optional: false, description: 'When the note was created.' },
      { name: 'cby', longName: 'createdBy', tsType: 'FirebaseAuthUserId', optional: false, description: "The note's author." },
      { name: 'uat', longName: 'updatedAt', tsType: 'Date', optional: false, description: 'When the note was last changed. Equals `cat` on create.' },
      { name: 'uby', longName: 'updatedBy', tsType: 'FirebaseAuthUserId', optional: false, description: 'Who last changed the note. Equals `cby` on create.' }
    ],
    read: 'permissions',
    serviceFactory: { exportName: 'noteTreeNoteFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' }
  },
  {
    modelType: 'noteTreePeriod',
    modelName: 'NoteTreePeriod',
    identityConst: 'noteTreePeriodIdentity',
    collectionPrefix: 'ntp',
    parentIdentityConst: 'noteTreeIdentity',
    exampleKey: 'nt/<noteTreeId>/ntp/<noteTreePeriodId>',
    description: 'Index of which subjects have notes in one period of a tree, per note type. Never holds note text.',
    sourcePackage: '@dereekb/firebase',
    sourceFile: 'packages/firebase/src/lib/model/notetree/notetree.ts',
    fields: [
      { name: 'o', longName: 'ownerKey', tsType: 'FirestoreModelKey', optional: false, description: 'Key of the owner model. Copied from the tree.' },
      { name: 'gk', longName: 'groupKey', tsType: 'Maybe<FirestoreModelKey>', optional: true, description: "The tree's optional group key. Copied from the tree; lets a collection-group query list periods across owners." },
      { name: 'p', longName: 'periodCode', tsType: 'NoteTreePeriodCode', optional: false, description: 'The period code. Matches the document id.' },
      { name: 'k', longName: 'keyPrefixes', tsType: 'NoteTreeSubjectKeyPrefix[]', optional: false, description: "Append-only table of subject key prefixes (e.g. `['gb/abc/gbe']`). Packed entries reference it by index, so it is never sorted or deduplicated after the fact." },
      { name: 'g', longName: 'subjectsByType', tsType: 'NoteTreePeriodSubjectsByType', optional: false, description: 'Packed subjects with notes, keyed by note type code.' }
    ],
    read: 'permissions',
    serviceFactory: { exportName: 'noteTreePeriodFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' }
  },
  {
    modelType: 'notification',
    modelName: 'Notification',
    identityConst: 'notificationIdentity',
    collectionPrefix: 'nbn',
    parentIdentityConst: 'notificationBoxIdentity',
    exampleKey: 'nb/<notificationBoxId>/nbn/<notificationId>',
    description: 'Individual notification document, stored as a subcollection of {@link NotificationBox}.',
    sourcePackage: '@dereekb/firebase',
    sourceFile: 'packages/firebase/src/lib/model/notification/notification.ts',
    fields: [
      { name: 'cat', longName: 'createdAt', tsType: 'Date', optional: false, description: 'Creation timestamp.' },
      { name: 'st', longName: 'sendType', tsType: 'NotificationSendType', optional: false, description: 'Send type controlling how this notification interacts with its parent NotificationBox.', enumRef: 'NotificationSendType' },
      { name: 'rf', longName: 'recipientSendFlag', tsType: 'Maybe<NotificationRecipientSendFlag>', optional: true, description: 'Recipient send flag controlling who receives this notification and whether it should be archived to {@link NotificationWeek} after delivery.', enumRef: 'NotificationRecipientSendFlag' },
      { name: 'ts', longName: 'textSendState', tsType: 'NotificationSendState', optional: false, description: 'Text/SMS send state.', enumRef: 'NotificationSendState' },
      { name: 'es', longName: 'emailSendState', tsType: 'NotificationSendState', optional: false, description: 'Email send state.', enumRef: 'NotificationSendState' },
      { name: 'ps', longName: 'pushSendState', tsType: 'NotificationSendState', optional: false, description: 'Push notification send state.', enumRef: 'NotificationSendState' },
      { name: 'ns', longName: 'summarySendState', tsType: 'NotificationSendState', optional: false, description: 'In-app notification summary send state (delivery to {@link NotificationSummary}).', enumRef: 'NotificationSendState' },
      { name: 'n', longName: 'notificationItem', tsType: 'NotificationItem', optional: false, description: 'Embedded notification content (subject, message, template type, metadata).' },
      {
        name: 'r',
        longName: 'recipients',
        tsType: 'NotificationRecipientWithConfig[]',
        optional: false,
        description: 'Additional per-notification recipients with inline config overrides.',
        nestedFields: [
          { name: 'uid', longName: 'uid', tsType: 'Maybe<FirebaseAuthUserId>', optional: true, description: "Firebase auth UID. When set, contact info is resolved from the user's profile and push notification tokens." },
          { name: 'n', longName: 'n', tsType: 'Maybe<string>', optional: true, description: "Display name override. Takes precedence over the user's profile name." },
          { name: 'e', longName: 'e', tsType: 'Maybe<EmailAddress>', optional: true, description: "Email address override. Takes precedence over the user's profile email." },
          { name: 't', longName: 't', tsType: 'Maybe<E164PhoneNumber>', optional: true, description: "Phone number override (E.164 format). Takes precedence over the user's profile phone." },
          { name: 's', longName: 's', tsType: 'Maybe<NotificationSummaryId>', optional: true, description: 'Notification summary ID for in-app delivery. Automatically cleared when `uid` is set.' },
          { name: 'sd', longName: 'sd', tsType: 'Maybe<boolean>', optional: true, description: "Master toggle. When set, acts as the default for all channels that aren't individually configured." },
          { name: 'se', longName: 'se', tsType: 'Maybe<boolean>', optional: true, description: 'Email channel enabled/disabled.' },
          { name: 'st', longName: 'st', tsType: 'Maybe<boolean>', optional: true, description: 'Text/SMS channel enabled/disabled.' },
          { name: 'sp', longName: 'sp', tsType: 'Maybe<boolean>', optional: true, description: 'Push notification channel enabled/disabled.' },
          { name: 'sn', longName: 'sn', tsType: 'Maybe<boolean>', optional: true, description: 'In-app notification summary channel enabled/disabled.' }
        ],
        nestedIsArray: true
      },
      { name: 'ois', longName: 'optInSendOnly', tsType: 'Maybe<SavedToFirestoreIfTrue>', optional: true, description: 'Explicit opt-in send only. When true, only sends to users who have explicitly opted in for each channel.' },
      { name: 'ots', longName: 'optInTextSend', tsType: 'Maybe<SavedToFirestoreIfFalse>', optional: true, description: "Opt-in text/SMS override. When false, sends text/SMS to all users even if they haven't explicitly opted in (still respects explicit opt-outs)." },
      { name: 'sat', longName: 'sendAt', tsType: 'Date', optional: false, description: 'Scheduled send time. The notification is guaranteed to be sent only after this time.' },
      { name: 'a', longName: 'attempts', tsType: 'number', optional: false, description: 'Total error attempt count. Incremented only when sending encounters an error (not on success).' },
      { name: 'at', longName: 'taskAttempts', tsType: 'Maybe<number>', optional: true, description: 'Current task attempt count for the active checkpoint. Incremented on delay or failure responses.' },
      { name: 'd', longName: 'done', tsType: 'boolean', optional: false, description: 'Delivery complete flag. When true, content has been delivered and is ready to archive to {@link NotificationWeek}.' },
      { name: 'tsr', longName: 'textRecipients', tsType: 'E164PhoneNumber[]', optional: false, description: 'Phone numbers that have already received the text/SMS for this notification.' },
      { name: 'esr', longName: 'emailRecipients', tsType: 'EmailAddress[]', optional: false, description: 'Email addresses that have already received the email for this notification.' },
      { name: 'tpr', longName: 'taskCheckpoints', tsType: 'NotificationTaskCheckpointString[]', optional: false, description: 'Completed checkpoint strings for multi-step task notifications.' },
      { name: 'psr', longName: 'pushRecipients', tsType: 'NotificationPushDeviceId[]', optional: false, description: 'Push devices that have already received the push for this notification.' },
      { name: 'ut', longName: 'uniqueTask', tsType: 'Maybe<SavedToFirestoreIfTrue>', optional: true, description: 'Unique task flag. Only used for task-type notifications.' }
    ],
    read: 'admin-only',
    serviceFactory: { exportName: 'notificationFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' }
  },
  {
    modelType: 'notificationBox',
    modelName: 'NotificationBox',
    identityConst: 'notificationBoxIdentity',
    collectionPrefix: 'nb',
    exampleKey: 'nb/<notificationBoxId>',
    description: 'Root notification container for a model. The document ID is the two-way flat key of the model it represents (see {@link notificationBoxIdForModel} in `notification.id.ts`).',
    sourcePackage: '@dereekb/firebase',
    sourceFile: 'packages/firebase/src/lib/model/notification/notification.ts',
    fields: [
      { name: 'cat', longName: 'createdAt', tsType: 'Date', optional: false, description: 'Creation date of this NotificationBox document.' },
      { name: 'm', longName: 'modelKey', tsType: 'FirestoreModelKey', optional: false, description: "Model key of the model this box is assigned to (e.g., `'project/abc123'`)." },
      { name: 'o', longName: 'ownerKey', tsType: 'FirestoreModelKey', optional: false, description: 'Owner model key. Set to a dummy value on creation and populated during server-side initialization.' },
      {
        name: 'r',
        longName: 'recipients',
        tsType: 'NotificationBoxRecipient[]',
        optional: false,
        description: 'Embedded recipient entries. Each entry represents a user who can receive notifications from this box.',
        nestedFields: [
          { name: 'i', longName: 'i', optional: false },
          { name: 'uid', longName: 'uid', tsType: 'Maybe<FirebaseAuthUserId>', optional: true, description: "Firebase auth UID. When set, contact info is resolved from the user's profile and push notification tokens." },
          { name: 'n', longName: 'n', tsType: 'Maybe<string>', optional: true, description: "Display name override. Takes precedence over the user's profile name." },
          { name: 't', longName: 't', tsType: 'Maybe<E164PhoneNumber>', optional: true, description: "Phone number override (E.164 format). Takes precedence over the user's profile phone." },
          { name: 'e', longName: 'e', tsType: 'Maybe<EmailAddress>', optional: true, description: "Email address override. Takes precedence over the user's profile email." },
          { name: 's', longName: 's', tsType: 'Maybe<NotificationSummaryId>', optional: true, description: 'Notification summary ID for in-app delivery. Automatically cleared when `uid` is set.' },
          { name: 'f', longName: 'f', tsType: 'Maybe<NotificationBoxRecipientFlag>', optional: true, description: 'Opt-in/opt-out flag. Non-zero values prevent notification delivery to this recipient.', enumRef: 'NotificationBoxRecipientFlag' },
          { name: 'c', longName: 'c', tsType: 'NotificationBoxRecipientTemplateConfigRecord', optional: false, description: 'Per-template channel configuration. Keys are {@link NotificationTemplateType} values.' },
          { name: 'lk', longName: 'lk', tsType: 'Maybe<SavedToFirestoreIfTrue>', optional: true, description: "Locked flag. When true, the box cannot modify this recipient's config — only the user can update via their {@link NotificationUser}." },
          { name: 'x', longName: 'x', tsType: 'Maybe<SavedToFirestoreIfTrue>', optional: true, description: "Excluded flag. Set when the recipient is excluded via a {@link NotificationBoxSendExclusion} on their {@link NotificationUser}. Can only be cleared by removing the exclusion from the user's exclusion list." }
        ],
        nestedIsArray: true
      },
      { name: 'w', longName: 'latestWeek', tsType: 'YearWeekCode', optional: false, description: 'Year-week code of the latest {@link NotificationWeek} subcollection document.' },
      { name: 's', longName: 'needsSync', tsType: 'Maybe<NeedsSyncBoolean>', optional: true, description: 'Whether this box needs server-side sync/initialization with its source model. Cleared when `fi` is set true (flagged invalid).' },
      { name: 'fi', longName: 'flaggedInvalid', tsType: 'Maybe<SavedToFirestoreIfTrue>', optional: true, description: 'Flagged invalid — set when the box cannot be properly initialized (e.g., source model deleted).' }
    ],
    read: 'system',
    serviceFactory: { exportName: 'notificationBoxFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' },
    compositeKey: { from: '*', encoding: 'two-way' }
  },
  {
    modelType: 'notificationLoggedEventDay',
    modelName: 'NotificationLoggedEventDay',
    identityConst: 'notificationLoggedEventDayIdentity',
    collectionPrefix: 'nbnle',
    parentIdentityConst: 'notificationBoxIdentity',
    exampleKey: 'nb/<notificationBoxId>/nbnle/<notificationLoggedEventDayId>',
    description: "Day-keyed wrapper document for a single day's worth of archived logged-event notifications under a {@link NotificationBox}.",
    sourcePackage: '@dereekb/firebase',
    sourceFile: 'packages/firebase/src/lib/model/notification/notification.ts',
    fields: [{ name: 'd', longName: 'day', tsType: 'string', optional: false, description: 'ISO 8601 day string identifying this day. Matches the document ID.' }],
    read: 'admin-only',
    serviceFactory: { exportName: 'notificationLoggedEventDayFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' }
  },
  {
    modelType: 'notificationRedirectEntry',
    modelName: 'NotificationRedirectEntry',
    identityConst: 'notificationRedirectEntryIdentity',
    collectionPrefix: 'nre',
    exampleKey: 'nre/<notificationRedirectEntryId>',
    description: 'The record behind a notification short link. The document id is the {@link NotificationRedirectEntryId} in the link.',
    sourcePackage: '@dereekb/firebase',
    sourceFile: 'packages/firebase/src/lib/model/notification/notification.redirect.ts',
    fields: [
      { name: 'cat', longName: 'createdAt', tsType: 'Date', optional: false, description: 'Creation date of this entry.' },
      { name: 'xat', longName: 'expiresAt', tsType: 'Date', optional: false, description: 'When this entry expires. An expired entry no longer redirects to its target, even before it is deleted.' },
      { name: 'o', longName: 'ownerKey', tsType: 'Maybe<FirebaseAuthOwnershipKey>', optional: true, description: "Ownership key of the only person who may open this entry (e.g. `'pr/<uid>'`)." },
      { name: 'm', longName: 'targetModelKey', tsType: 'Maybe<FirestoreModelKey>', optional: true, description: "Model key of the model the link opens. With no target, the link opens its prefix's fallback page." }
    ],
    read: 'owner',
    serviceFactory: { exportName: 'notificationRedirectEntryFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' }
  },
  {
    modelType: 'notificationSummary',
    modelName: 'NotificationSummary',
    identityConst: 'notificationSummaryIdentity',
    collectionPrefix: 'ns',
    exampleKey: 'ns/<notificationSummaryId>',
    description: 'Aggregated notification feed for a specific model. Holds embedded {@link NotificationItem} entries that summarize recent notifications, similar to an activity feed.',
    sourcePackage: '@dereekb/firebase',
    sourceFile: 'packages/firebase/src/lib/model/notification/notification.ts',
    fields: [
      { name: 'cat', longName: 'createdAt', tsType: 'Date', optional: false, description: 'Creation date of this summary document.' },
      { name: 'm', longName: 'modelKey', tsType: 'FirestoreModelKey', optional: false, description: "Model key of the model this summary represents (e.g., `'project/abc123'`)." },
      { name: 'o', longName: 'ownerKey', tsType: 'FirestoreModelKey', optional: false, description: 'Owner model key. Set to a dummy value on creation and populated during server-side initialization.' },
      {
        name: 'n',
        longName: 'notifications',
        tsType: 'NotificationItem[]',
        optional: false,
        description: 'Embedded notification items, sorted ascending by date (newest at end).',
        nestedFields: [
          { name: 'id', longName: 'id', tsType: 'NotificationId', optional: false, description: 'Unique notification item identifier.' },
          { name: 'cat', longName: 'cat', tsType: 'Date', optional: false, description: 'Creation timestamp of this notification item.' },
          { name: 'cb', longName: 'cb', tsType: 'Maybe<FirebaseAuthUserId>', optional: true, description: 'UID of the user who triggered this notification, if applicable.' },
          { name: 't', longName: 't', tsType: 'NotificationTemplateType | NotificationTaskType', optional: false, description: 'Template type (for standard notifications) or task type (for task notifications). Determines how the notification is rendered and which handler processes it.' },
          { name: 'm', longName: 'm', tsType: 'Maybe<FirestoreModelKey>', optional: true, description: 'Model key of the target object this notification relates to.' },
          { name: 's', longName: 's', tsType: 'Maybe<string>', optional: true, description: "Subject text override. Replaces the template's default subject when present." },
          { name: 'g', longName: 'g', tsType: 'Maybe<string>', optional: true, description: "Message text override. Replaces the template's default message when present." },
          { name: 'd', longName: 'd', tsType: 'Maybe<D>', optional: true, description: 'Arbitrary metadata payload. Stored directly in Firestore — keep values serializable and small.' },
          { name: 'v', longName: 'v', tsType: 'Maybe<SavedToFirestoreIfTrue>', optional: true, description: 'Read/viewed flag. True if the recipient has seen this notification item.' },
          { name: 'l', longName: 'l', tsType: 'Maybe<NotificationRedirectEntryId>', optional: true, description: 'Id of the {@link NotificationRedirectEntry} created alongside this notification, if one was requested.' }
        ],
        nestedIsArray: true
      },
      { name: 'lat', longName: 'lastNotificationAt', tsType: 'Maybe<Date>', optional: true, description: 'Timestamp of the most recently added notification item.' },
      { name: 'rat', longName: 'lastReadAt', tsType: 'Maybe<Date>', optional: true, description: 'Timestamp of when the user last read this summary. Items with dates after this are considered unread.' },
      { name: 's', longName: 'needsSync', tsType: 'Maybe<NeedsSyncBoolean>', optional: true, description: 'Whether this summary needs server-side sync/initialization with its source model.' },
      { name: 'fi', longName: 'flaggedInvalid', tsType: 'Maybe<SavedToFirestoreIfTrue>', optional: true, description: 'True if this model has been flagged invalid.' }
    ],
    read: 'system',
    serviceFactory: { exportName: 'notificationSummaryFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' },
    compositeKey: { from: '*', encoding: 'two-way' }
  },
  {
    modelType: 'notificationTaskBot',
    modelName: 'NotificationTaskBot',
    identityConst: 'notificationTaskBotIdentity',
    collectionPrefix: 'ntb',
    exampleKey: 'ntb/<notificationTaskBotId>',
    description: 'A generic per-model bot. Attaches to any model and holds embedded script entries that each run as a series of unique NotificationTasks, fenced by run number.',
    sourcePackage: '@dereekb/firebase',
    sourceFile: 'packages/firebase/src/lib/model/notification/notification.taskbot.ts',
    fields: [
      { name: 'cat', longName: 'createdAt', tsType: 'Date', optional: false, description: 'Creation date of this bot document.' },
      { name: 'm', longName: 'modelKey', tsType: 'FirestoreModelKey', optional: false, description: 'Model key of the model this bot is attached to.' },
      { name: 'o', longName: 'ownerKey', tsType: 'Maybe<FirebaseAuthOwnershipKey>', optional: true, description: "Ownership key of the bot's owner: the same key the attached model's NotificationBox uses (e.g. `'pr/<uid>'`)." },
      { name: 'rc', longName: 'runCounter', tsType: 'number', optional: false, description: 'Run counter for the whole bot. Only ever goes up, so run ids and external keys never repeat, even when an entry is removed and re-added.' },
      {
        name: 'e',
        longName: 'entries',
        tsType: 'NotificationTaskBotEmbeddedScriptEntry[]',
        optional: false,
        description: "The bot's script entries.",
        nestedFields: [
          { name: 'i', longName: 'entryId', tsType: 'NotificationTaskBotEntryId', optional: false, description: 'Entry id, unique within the bot. Must match `NOTIFICATION_TASK_BOT_ENTRY_ID_REGEX`.' },
          { name: 't', longName: 'scriptType', tsType: 'NotificationTaskBotScriptType', optional: false, description: 'Script type that runs this entry.' },
          { name: 's', longName: 'state', tsType: 'NotificationTaskBotEntryState', optional: false, description: 'Enabled/disabled state.', enumRef: 'NotificationTaskBotEntryState' },
          { name: 'cat', longName: 'createdAt', tsType: 'Date', optional: false, description: 'When the entry was created.' },
          { name: 'd', longName: 'data', tsType: 'Maybe<D>', optional: true, description: 'Arbitrary permanent data owned by the script.' },
          { name: 'pat', longName: 'pausedAt', tsType: 'Maybe<Date>', optional: true, description: 'When the entry was paused.' },
          { name: 'pr', longName: 'pauseReason', tsType: 'Maybe<NotificationTaskBotPauseReason>', optional: true, description: 'Why the entry was paused.' },
          { name: 'pu', longName: 'pausedUntil', tsType: 'Maybe<Date>', optional: true, description: 'When a paused entry resumes on its own. Only set together with {@link pat}.' },
          { name: 'rpr', longName: 'resumedPauseReason', tsType: 'Maybe<NotificationTaskBotPauseReason>', optional: true, description: 'The pause reason the entry was last resumed from, kept until the next run completes.' },
          { name: 'oat', longName: 'optOutAt', tsType: 'Maybe<Date>', optional: true, description: "When the bot's owner opted out of this entry's script group. Set means opted out; this is the only opt-out state." },
          { name: 'rn', longName: 'runNumber', tsType: 'Maybe<NotificationTaskBotRunNumber>', optional: true, description: 'Run number of the live run. This is the fence: only a run with this number may write back. Null when idle.' },
          { name: 'nk', longName: 'runTaskKey', tsType: 'Maybe<NotificationTaskKey>', optional: true, description: "Key of the live run's NotificationTask." },
          { name: 'nat', longName: 'nextRunAt', tsType: 'Maybe<Date>', optional: true, description: 'When the live run is next due to run.' },
          {
            name: 'stl',
            longName: 'stalledAt',
            tsType: 'Maybe<Date>',
            optional: true,
            description: "When the repair sweep found the live run stalled: its task is still pending, but it has failed attempts or its send time is more than the sweep's overdue threshold in the past (nothing has picked it up). Set means stalled."
          },
          { name: 'lat', longName: 'lastRunAt', tsType: 'Maybe<Date>', optional: true, description: 'When the last run finished.' },
          { name: 'lsat', longName: 'lastSubmittedAt', tsType: 'Maybe<Date>', optional: true, description: 'When the last submission happened. The cadence anchor for scripts.' },
          { name: 'lsr', longName: 'lastSubmittedRunNumber', tsType: 'Maybe<NotificationTaskBotRunNumber>', optional: true, description: 'Run number of the last submission. Used as an idempotency marker so a re-run step never submits twice.' },
          { name: 'sc', longName: 'submissionCount', tsType: 'number', optional: false, description: 'Lifetime submission count.' },
          {
            name: 'fc',
            longName: 'failureCount',
            tsType: 'number',
            optional: false,
            description: "Consecutive failure count. Goes up for each lost run (found by repair) and each run whose cleanup reports FAILED, and is reset by a run that completes with any other outcome, or by a resume. Under `lostRunPolicy: 'stop'` (the default) a single lost run already pauses the entry."
          },
          {
            name: 'h',
            longName: 'history',
            tsType: 'NotificationTaskBotEntryHistoryItem<HD>[]',
            optional: false,
            description: 'Bounded run history, oldest first.',
            nestedFields: [
              { name: 'at', longName: 'at', tsType: 'Date', optional: false, description: 'When the run finished.' },
              { name: 'rn', longName: 'runNumber', tsType: 'NotificationTaskBotRunNumber', optional: false, description: 'Run number of the run.' },
              { name: 'tr', longName: 'trigger', tsType: 'NotificationTaskBotRunTrigger', optional: false, description: 'What triggered the run.', enumRef: 'NotificationTaskBotRunTrigger' },
              { name: 'o', longName: 'outcome', tsType: 'NotificationTaskBotRunOutcome', optional: false, description: 'Outcome of the run.', enumRef: 'NotificationTaskBotRunOutcome' },
              { name: 'd', longName: 'data', tsType: 'Maybe<HD>', optional: true, description: 'Script-specific data for the run. Keep it small: document size grows with entries × history.' }
            ],
            nestedIsArray: true
          }
        ],
        nestedIsArray: true
      },
      { name: 'nat', longName: 'nextRunAt', tsType: 'Maybe<Date>', optional: true, description: 'The soonest {@link NotificationTaskBotEmbeddedScriptEntry.nat} among entries with a live run. Kept for the repair query and for display.' },
      {
        name: 'stl',
        longName: 'stalledAt',
        tsType: 'Maybe<Date>',
        optional: true,
        description: 'The earliest {@link NotificationTaskBotEmbeddedScriptEntry.stl} among entries with a live run. Set means at least one entry is stalled. Entries are embedded, so this is the field to query stalled bots by (see `notificationTaskBotsStalledQuery()`).'
      }
    ],
    read: 'admin-only',
    serviceFactory: { exportName: 'notificationTaskBotFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' },
    compositeKey: { from: '*', encoding: 'two-way' }
  },
  {
    modelType: 'notificationUser',
    modelName: 'NotificationUser',
    identityConst: 'notificationUserIdentity',
    collectionPrefix: 'nu',
    exampleKey: 'nu/<notificationUserId>',
    description: 'A global notification user profile that tracks notification preferences and box subscriptions.',
    sourcePackage: '@dereekb/firebase',
    sourceFile: 'packages/firebase/src/lib/model/notification/notification.ts',
    fields: [
      { name: 'uid', longName: 'uid', optional: false },
      { name: 'b', longName: 'boxes', tsType: 'NotificationBoxId[]', optional: false, description: 'Notification box IDs this user is subscribed to. Managed by the server — not directly editable by clients.' },
      { name: 'x', longName: 'boxExclusions', tsType: 'NotificationBoxSendExclusionList', optional: false, description: 'Box exclusion list. Entries cause the user to be excluded from receiving notifications from matching boxes.' },
      { name: 'dc', longName: 'defaultConfig', tsType: 'NotificationUserDefaultNotificationBoxRecipientConfig', optional: false, description: "Direct/default config. Used when a recipient is added ad-hoc (by uid) to a notification that isn't associated with any of their subscribed boxes." },
      { name: 'gc', longName: 'globalConfig', tsType: 'NotificationUserDefaultNotificationBoxRecipientConfig', optional: false, description: 'Global config override. Overrides all other configs (both per-box `bc` and direct/default `dc`) at send time.' },
      {
        name: 'bc',
        longName: 'boxConfigs',
        tsType: 'NotificationUserNotificationBoxRecipientConfig[]',
        optional: false,
        description: "Per-box recipient configurations. Each entry corresponds to one of the user's subscribed notification boxes.",
        nestedFields: [
          { name: 'nb', longName: 'nb', tsType: 'NotificationBoxId', optional: false, description: 'ID of the {@link NotificationBox} this config mirrors. The related model key can be inferred via {@link inferNotificationBoxRelatedModelKey}.' },
          { name: 'rm', longName: 'rm', tsType: 'Maybe<SavedToFirestoreIfTrue>', optional: true, description: 'Self-removal flag. When set, the user has removed themselves from this box.' },
          { name: 'ns', longName: 'ns', tsType: 'Maybe<NeedsSyncBoolean>', optional: true, description: 'Whether this config needs to be synced with the corresponding {@link NotificationBox} recipient entry.' },
          { name: 'lk', longName: 'lk', tsType: 'Maybe<SavedToFirestoreIfTrue>', optional: true, description: "Locked flag. Prevents the box from modifying this user's recipient config." },
          { name: 'bk', longName: 'bk', tsType: 'Maybe<SavedToFirestoreIfTrue>', optional: true, description: 'Blocked flag. Prevents the box from re-adding this user as a recipient.' },
          { name: 'i', longName: 'i', optional: false },
          { name: 'x', longName: 'x', tsType: 'Maybe<SavedToFirestoreIfTrue>', optional: true, description: "Excluded flag. Set when the recipient is excluded via a {@link NotificationBoxSendExclusion} on their {@link NotificationUser}. Can only be cleared by removing the exclusion from the user's exclusion list." },
          { name: 'n', longName: 'n', tsType: 'Maybe<string>', optional: true, description: "Display name override. Takes precedence over the user's profile name." },
          { name: 't', longName: 't', tsType: 'Maybe<E164PhoneNumber>', optional: true, description: "Phone number override (E.164 format). Takes precedence over the user's profile phone." },
          { name: 'e', longName: 'e', tsType: 'Maybe<EmailAddress>', optional: true, description: "Email address override. Takes precedence over the user's profile email." },
          { name: 's', longName: 's', tsType: 'Maybe<NotificationSummaryId>', optional: true, description: 'Notification summary ID for in-app delivery. Automatically cleared when `uid` is set.' },
          { name: 'f', longName: 'f', tsType: 'Maybe<NotificationBoxRecipientFlag>', optional: true, description: 'Opt-in/opt-out flag. Non-zero values prevent notification delivery to this recipient.', enumRef: 'NotificationBoxRecipientFlag' },
          { name: 'c', longName: 'c', tsType: 'NotificationBoxRecipientTemplateConfigRecord', optional: false, description: 'Per-template channel configuration. Keys are {@link NotificationTemplateType} values.' }
        ],
        nestedIsArray: true
      },
      { name: 'ns', longName: 'needsConfigSync', tsType: 'Maybe<NeedsSyncBoolean>', optional: true, description: 'Whether one or more configs need to be synced to their corresponding NotificationBox recipients.' },
      { name: 'hc', longName: 'healthCheck', tsType: 'Maybe<NotificationHealthCheck>', optional: true, description: 'The result of the most recent notification delivery health check run for this user.' },
      { name: 'cuat', longName: 'configUpdatedAt', tsType: 'Maybe<Date>', optional: true, description: "When the user's notification settings (`gc`, `dc`, or a `bc` entry) last changed through `updateNotificationUser`." },
      { name: 'tso', longName: 'textStoppedPhoneNumbers', tsType: 'Maybe<E164PhoneNumber[]>', optional: true, description: 'Phone numbers that replied STOP to a text. Texts to a number in this list resolve to off, at send time and in the health check.' },
      { name: 'pd', longName: 'pushDevices', tsType: 'Maybe<NotificationUserPushDevice[]>', optional: true, description: "The user's registered push devices. A client-visible summary that never carries the push target." },
      { name: 'pdc', longName: 'pushDeviceCount', tsType: 'Maybe<number>', optional: true, description: 'The number of entries in {@link pd}. Queryable, so users with push turned on can be counted (`notificationUsersWithPushDevicesQuery()`).' }
    ],
    read: 'system',
    serviceFactory: { exportName: 'notificationUserFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' }
  },
  {
    modelType: 'notificationWeek',
    modelName: 'NotificationWeek',
    identityConst: 'notificationWeekIdentity',
    collectionPrefix: 'nbnw',
    parentIdentityConst: 'notificationBoxIdentity',
    exampleKey: 'nb/<notificationBoxId>/nbnw/<notificationWeekId>',
    description: 'Weekly archive of delivered notification items within a {@link NotificationBox}.',
    sourcePackage: '@dereekb/firebase',
    sourceFile: 'packages/firebase/src/lib/model/notification/notification.ts',
    fields: [
      { name: 'w', longName: 'yearWeek', tsType: 'YearWeekCode', optional: false, description: 'Year-week code identifying this week. Matches the document ID.' },
      {
        name: 'n',
        longName: 'notifications',
        tsType: 'NotificationItem[]',
        optional: false,
        description: 'Archived notification items delivered during this week.',
        nestedFields: [
          { name: 'id', longName: 'id', tsType: 'NotificationId', optional: false, description: 'Unique notification item identifier.' },
          { name: 'cat', longName: 'cat', tsType: 'Date', optional: false, description: 'Creation timestamp of this notification item.' },
          { name: 'cb', longName: 'cb', tsType: 'Maybe<FirebaseAuthUserId>', optional: true, description: 'UID of the user who triggered this notification, if applicable.' },
          { name: 't', longName: 't', tsType: 'NotificationTemplateType | NotificationTaskType', optional: false, description: 'Template type (for standard notifications) or task type (for task notifications). Determines how the notification is rendered and which handler processes it.' },
          { name: 'm', longName: 'm', tsType: 'Maybe<FirestoreModelKey>', optional: true, description: 'Model key of the target object this notification relates to.' },
          { name: 's', longName: 's', tsType: 'Maybe<string>', optional: true, description: "Subject text override. Replaces the template's default subject when present." },
          { name: 'g', longName: 'g', tsType: 'Maybe<string>', optional: true, description: "Message text override. Replaces the template's default message when present." },
          { name: 'd', longName: 'd', tsType: 'Maybe<D>', optional: true, description: 'Arbitrary metadata payload. Stored directly in Firestore — keep values serializable and small.' },
          { name: 'v', longName: 'v', tsType: 'Maybe<SavedToFirestoreIfTrue>', optional: true, description: 'Read/viewed flag. True if the recipient has seen this notification item.' },
          { name: 'l', longName: 'l', tsType: 'Maybe<NotificationRedirectEntryId>', optional: true, description: 'Id of the {@link NotificationRedirectEntry} created alongside this notification, if one was requested.' }
        ],
        nestedIsArray: true
      }
    ],
    read: 'admin-only',
    serviceFactory: { exportName: 'notificationWeekFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' }
  },
  {
    modelType: 'oidcEntry',
    modelName: 'OidcEntry',
    identityConst: 'oidcEntryIdentity',
    collectionPrefix: 'oidc_e',
    exampleKey: 'oidc_e/<oidcEntryId>',
    description: 'oidc-provider adapter entry stored in Firestore.',
    sourcePackage: '@dereekb/firebase',
    sourceFile: 'packages/firebase/src/lib/model/oidcmodel/oidcmodel.ts',
    fields: [
      { name: 'type', longName: 'type', tsType: 'OidcEntryType', optional: false, description: "The oidc-provider model type (e.g., 'Session', 'AccessToken', 'Client')." },
      { name: 'payload', longName: 'payload', tsType: 'JsonSerializableObject', optional: false, description: 'Serialized JSON of the full oidc-provider AdapterPayload.' },
      { name: 'o', longName: 'ownerKey', tsType: 'Maybe<FirebaseAuthOwnershipKey>', optional: true, description: 'Ownership key for Firestore security rules.' },
      { name: 'uid', longName: 'uid', tsType: 'Maybe<FirebaseAuthUserId>', optional: true, description: 'User identifier. Extracted from the payload for indexed queries.' },
      { name: 'grantId', longName: 'grantId', tsType: 'Maybe<string>', optional: true, description: 'Grant identifier for revocation support. Extracted from the payload for indexed queries.' },
      { name: 'clientId', longName: 'clientId', tsType: 'Maybe<string>', optional: true, description: 'OAuth client identifier. Extracted from the payload for indexed queries (e.g. listing or revoking every grant/token issued to a particular client).' },
      { name: 'userCode', longName: 'userCode', tsType: 'Maybe<string>', optional: true, description: 'User code for device flow. Extracted from the payload for indexed queries.' },
      { name: 'consumed', longName: 'consumedAt', tsType: 'Maybe<number>', optional: true, description: 'Epoch timestamp when this entry was consumed. Extracted from the payload for indexed queries.' },
      { name: 'createdAt', longName: 'createdAt', tsType: 'Maybe<Date>', optional: true, description: 'When this entry was created. Derived from `payload.iat` on grantable tokens (AccessToken, RefreshToken, AuthorizationCode, Grant, etc.) and from `payload.created_at` on Client entries.' },
      { name: 'expiresAt', longName: 'expiresAt', tsType: 'Maybe<Date>', optional: true, description: 'When this entry expires.' }
    ],
    read: 'permissions',
    serviceFactory: { exportName: 'oidcEntryFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' }
  },
  {
    modelType: 'openRouterPrompt',
    modelName: 'OpenRouterPrompt',
    modelGroup: 'OpenRouterPrompt',
    identityConst: 'openRouterPromptIdentity',
    collectionPrefix: 'orp',
    exampleKey: 'orp/<openRouterPromptId>',
    description: 'A reusable prompt.',
    sourcePackage: '@dereekb/openrouter/firebase',
    sourceFile: 'packages/openrouter/firebase/src/lib/openrouter.model.ts',
    fields: [
      { name: 'cat', longName: 'createdAt', tsType: 'Date', optional: false, description: 'Date this prompt was created at.' },
      { name: 'uat', longName: 'updatedAt', tsType: 'Maybe<Date>', optional: true, description: 'Date this prompt was last updated at.' },
      { name: 'n', longName: 'name', tsType: 'string', optional: false, description: 'Human-readable name.' },
      { name: 'd', longName: 'description', tsType: 'Maybe<string>', optional: true, description: 'What this prompt is for.' },
      { name: 's', longName: 'state', tsType: 'OpenRouterPromptState', optional: false, description: 'Lifecycle state.', enumRef: 'OpenRouterPromptState' },
      { name: 'av', longName: 'activeVersion', tsType: 'Maybe<OpenRouterPromptVersionNumber>', optional: true, description: 'Version served when a caller does not pin one.' },
      { name: 'lv', longName: 'latestVersion', tsType: 'OpenRouterPromptVersionNumber', optional: false, description: 'Highest version number allocated so far — the allocator for the next one.' },
      { name: 't', longName: 'tags', tsType: 'Maybe<string[]>', optional: true, description: 'Free-form tags for grouping.' },
      { name: 'sl', longName: 'storeLocked', tsType: 'Maybe<boolean>', optional: true, description: 'Whether this prompt is locked to the store, so a code definition can neither seed it nor overtake it.' },
      { name: 'tt', longName: 'templateType', tsType: 'Maybe<OpenRouterTemplateTypeKey>', optional: true, description: 'The template type, when this prompt is a message TEMPLATE.' }
    ],
    read: 'admin-only',
    serviceFactory: { exportName: 'openRouterPromptFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' }
  },
  {
    modelType: 'openRouterPromptVersion',
    modelName: 'OpenRouterPromptVersion',
    modelGroup: 'OpenRouterPrompt',
    identityConst: 'openRouterPromptVersionIdentity',
    collectionPrefix: 'orpv',
    parentIdentityConst: 'openRouterPromptIdentity',
    exampleKey: 'orp/<openRouterPromptId>/orpv/<openRouterPromptVersionId>',
    description: 'One version of a prompt.',
    sourcePackage: '@dereekb/openrouter/firebase',
    sourceFile: 'packages/openrouter/firebase/src/lib/openrouter.model.ts',
    fields: [
      { name: 'cat', longName: 'createdAt', tsType: 'Date', optional: false, description: 'Date this version was published at.' },
      { name: 'v', longName: 'version', tsType: 'OpenRouterPromptVersionNumber', optional: false, description: 'The version number. Matches the (unpadded) document id.' },
      { name: 'i', longName: 'instructions', tsType: 'Maybe<string>', optional: true, description: 'System prompt.' },
      { name: 'm', longName: 'messages', tsType: 'Maybe<OpenRouterPromptVersionMessage[]>', optional: true, description: "Static seed messages, emitted before the caller's dynamic input." },
      { name: 'c', longName: 'config', tsType: 'Maybe<OpenRouterModelConfig>', optional: true, description: 'Model configuration.' },
      { name: 'q', longName: 'questions', tsType: 'Maybe<LlmDecisionQuestions>', optional: true, description: 'The questions this version declares, when it is a DECISION prompt.' },
      { name: 'nt', longName: 'notes', tsType: 'Maybe<string>', optional: true, description: 'Why this version was published.' },
      { name: 'by', longName: 'createdBy', tsType: 'Maybe<FirebaseAuthUserId>', optional: true, description: 'Uid of whoever published it, following the `StorageFile.uby` / `NotificationItem.cb` precedent.' },
      { name: 'lk', longName: 'locked', tsType: 'Maybe<boolean>', optional: true, description: 'Whether the version is locked against further edits.' },
      { name: 'sc', longName: 'script', tsType: 'Maybe<string>', optional: true, description: 'The uploaded body script, when the prompt is a template.' },
      { name: 'fsc', longName: 'finalScript', tsType: 'Maybe<string>', optional: true, description: "The uploaded final script, run on a model's output to turn it into the message text." },
      { name: 'rv', longName: 'review', tsType: 'Maybe<OpenRouterTemplateReviewRecord>', optional: true, description: 'The review record of a template version that carries a script, stored as a JSON string.' },
      { name: 'ah', longName: 'approvalHash', tsType: 'Maybe<string>', optional: true, description: 'The approval HMAC the server signed once every check passed.' },
      { name: 'aat', longName: 'approvedAt', tsType: 'Maybe<Date>', optional: true, description: 'When the version was approved.' },
      { name: 'kat', longName: 'killedAt', tsType: 'Maybe<Date>', optional: true, description: 'When the template version was killed. A killed version is never rendered, promoted or edited again, even by a caller that pins it.' }
    ],
    read: 'admin-only',
    serviceFactory: { exportName: 'openRouterPromptVersionFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' }
  },
  {
    modelType: 'openRouterRunTask',
    modelName: 'OpenRouterRunTask',
    modelGroup: 'OpenRouterRunTask',
    identityConst: 'openRouterRunTaskIdentity',
    collectionPrefix: 'orrt',
    exampleKey: 'orrt/<openRouterRunTaskId>',
    description: 'One asynchronous OpenRouter run: both the queue entry and the conversation-state backend.',
    sourcePackage: '@dereekb/openrouter/firebase',
    sourceFile: 'packages/openrouter/firebase/src/lib/openrouter.model.ts',
    fields: [
      { name: 's', longName: 'state', tsType: 'OpenRouterRunTaskState', optional: false, description: 'Current state.', enumRef: 'OpenRouterRunTaskState' },
      { name: 'qat', longName: 'queuedAt', tsType: 'Date', optional: false, description: "Date this task was queued at. The sweep's ONLY sort key." },
      { name: 'sat', longName: 'startedAt', tsType: 'Maybe<Date>', optional: true, description: 'Date execution most recently started at.' },
      { name: 'fat', longName: 'finishedAt', tsType: 'Maybe<Date>', optional: true, description: 'Date this task reached a terminal state at.' },
      { name: 'lat', longName: 'leaseAt', tsType: 'Maybe<Date>', optional: true, description: 'Date the current lease was taken at.' },
      { name: 'lo', longName: 'leaseOwner', tsType: 'Maybe<string>', optional: true, description: 'Identifier of the sweep that holds the lease. Claiming is transactional, so two overlapping sweeps can never both run one task.' },
      { name: 'at', longName: 'attempts', tsType: 'number', optional: false, description: 'Number of attempts made.' },
      { name: 'pk', longName: 'promptKey', tsType: 'OpenRouterPromptKey', optional: false, description: 'Prompt this run uses.' },
      { name: 'pv', longName: 'promptVersion', tsType: 'OpenRouterPromptVersionNumber', optional: false, description: 'The resolved prompt version. Recorded rather than re-resolved so a retry cannot silently switch prompt text mid-run.' },
      { name: 'in', longName: 'input', tsType: 'Maybe<OpenRouterInputMessage[]>', optional: true, description: 'The call input.' },
      { name: 'fp', longName: 'files', tsType: 'Maybe<OpenRouterFileReference[]>', optional: true, description: 'Files to attach, as GCS object paths — never signed URLs. See {@link OpenRouterFileReference} for why.' },
      { name: 'fa', longName: 'fileAnnotations', tsType: 'Maybe<OpenRouterFileAnnotation[]>', optional: true, description: 'Cached `file-parser` annotations, resubmitted on retries and chained calls so an already-parsed PDF is not parsed again. See {@link OpenRouterFileAnnotation} for what a re-parse costs.' },
      { name: 'co', longName: 'configOverrides', tsType: 'Maybe<OpenRouterModelConfig>', optional: true, description: "Per-run overrides applied on top of the version's config. Passthrough JSON, for the reason {@link OpenRouterModelConfig} states." },
      { name: 'st', longName: 'state', tsType: 'Maybe<LlmStorableDecisionState>', optional: true, description: 'The content to judge, on a DECISION run.' },
      { name: 'q', longName: 'questions', tsType: 'Maybe<LlmDecisionQuestions>', optional: true, description: "Questions declared by the caller for THIS run, merged over the version's own stored questions." },
      { name: 'o', longName: 'outputText', tsType: 'Maybe<string>', optional: true, description: 'The output text.' },
      { name: 'j', longName: 'outputJson', tsType: 'Maybe<Record<string, unknown>>', optional: true, description: 'The output parsed as JSON, when it parsed as an object.' },
      { name: 'an', longName: 'answers', tsType: 'Maybe<LlmDecisionAnswers>', optional: true, description: 'The answers, on a completed DECISION run.' },
      { name: 'gi', longName: 'generationIds', tsType: 'Maybe<OpenRouterGenerationId[]>', optional: true, description: 'Generation ids produced, for auditing via `getGeneration` / `listGenerationContent`.' },
      { name: 'u', longName: 'usage', tsType: 'Maybe<OpenRouterRunUsage>', optional: true, description: 'Token and cost usage.' },
      { name: 'e', longName: 'error', tsType: 'Maybe<OpenRouterRunError>', optional: true, description: 'Why the run failed.' },
      { name: 'msg', longName: 'messages', tsType: 'Maybe<OpenRouterInputMessage[]>', optional: true, description: 'Conversation history. This is what replaces `previous_response_id`, which OpenRouter rejects with a 400 — continuing a conversation means resending its history.' },
      { name: 'ptc', longName: 'pendingToolCalls', tsType: 'Maybe<OpenRouterRunTaskPendingToolCall[]>', optional: true, description: 'Tool calls awaiting a result from another process. Only populated for deferred-tool runs.' },
      { name: 'utr', longName: 'unsentToolResults', tsType: 'Maybe<OpenRouterRunTaskUnsentToolResult[]>', optional: true, description: 'Tool results recorded but not yet delivered to the model. Only populated for deferred-tool runs.' }
    ],
    read: 'admin-only',
    serviceFactory: { exportName: 'openRouterRunTaskFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' }
  },
  {
    modelType: 'profile',
    modelName: 'Profile',
    identityConst: 'profileIdentity',
    collectionPrefix: 'pr',
    exampleKey: 'pr/<profileId>',
    description: "A user's public-facing profile, keyed by their uid.",
    sourcePackage: 'demo-firebase',
    sourceFile: 'components/demo-firebase/src/lib/model/profile/profile.ts',
    fields: [
      { name: 'uid', longName: 'uid', optional: false },
      { name: 'avatar', longName: 'avatar', tsType: 'Maybe<WebsiteUrl>', optional: true, description: 'Avatar URL' },
      { name: 'avatarStorageFile', longName: 'avatarStorageFile', tsType: 'Maybe<StorageFileKey>', optional: true, description: 'Avatar storage file' },
      {
        name: 'resume',
        longName: 'resume',
        tsType: 'ProfileResume',
        optional: false,
        description: "The user's resume and the resume check's verdict on it.",
        enumRef: 'ProfileResumeState',
        nestedFields: [
          { name: 'state', longName: 'state', tsType: 'ProfileResumeState', optional: false, description: 'The current state of the resume check.', enumRef: 'ProfileResumeState' },
          { name: 'storageFile', longName: 'storageFile', tsType: 'Maybe<StorageFileKey>', optional: true, description: 'The StorageFile the resume was copied to.' },
          { name: 'uploadedAt', longName: 'uploadedAt', tsType: 'Maybe<Date>', optional: true, description: 'When the upload was initialized.' },
          { name: 'checkedAt', longName: 'checkedAt', tsType: 'Maybe<Date>', optional: true, description: 'When the verdict was written, if it has been.' },
          { name: 'isResume', longName: 'isResume', tsType: 'Maybe<boolean>', optional: true, description: "The model's verdict, if it answered." },
          { name: 'reason', longName: 'reason', tsType: 'Maybe<string>', optional: true, description: "The model's reasoning for the verdict." }
        ],
        nestedIsArray: false
      },
      { name: 'username', longName: 'username', tsType: 'string', optional: false, description: 'Unique username.' },
      { name: 'bio', longName: 'bio', tsType: 'Maybe<string>', optional: true, description: 'Profile biography' },
      { name: 'updatedAt', longName: 'updatedAt', tsType: 'Date', optional: false, description: 'Last date the profile was updated at.' }
    ],
    read: 'owner',
    serviceFactory: { exportName: 'profileFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' }
  },
  {
    modelType: 'profilePrivate',
    modelName: 'ProfilePrivate',
    identityConst: 'profilePrivateIdentity',
    collectionPrefix: 'prp',
    parentIdentityConst: 'profileIdentity',
    singleton: true,
    singleItemIdentifier: '0',
    exampleKey: 'pr/<profileId>/prp/0',
    description: 'Private, server-managed half of a {@link Profile}.',
    sourcePackage: 'demo-firebase',
    sourceFile: 'components/demo-firebase/src/lib/model/profile/profile.ts',
    fields: [
      { name: 'usernameSetAt', longName: 'usernameSetAt', tsType: 'Date', optional: false, description: 'Date the username was set at.' },
      { name: 'createdAt', longName: 'createdAt', tsType: 'Date', optional: false, description: 'Date the profile was created at.' }
    ],
    serverOnly: true,
    serviceFactory: { exportName: 'profilePrivateFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' }
  },
  {
    modelType: 'storageFile',
    modelName: 'StorageFile',
    identityConst: 'storageFileIdentity',
    collectionPrefix: 'sf',
    exampleKey: 'sf/<storageFileId>',
    description: 'A StorageFile Firestore document that references a file in Google Cloud Storage.',
    sourcePackage: '@dereekb/firebase',
    sourceFile: 'packages/firebase/src/lib/model/storagefile/storagefile.ts',
    fields: [
      { name: 'bucketId', longName: 'bucketId', optional: false },
      { name: 'pathString', longName: 'pathString', optional: false },
      { name: 'n', longName: 'displayName', tsType: 'Maybe<StorageFileDisplayName>', optional: true, description: 'Arbitrary display name for the file.' },
      { name: 'cat', longName: 'createdAt', tsType: 'Date', optional: false, description: 'Created at date.' },
      { name: 'ct', longName: 'creationType', tsType: 'Maybe<StorageFileCreationType>', optional: true, description: 'Type of creation.', enumRef: 'StorageFileCreationType' },
      { name: 'fs', longName: 'fileState', tsType: 'StorageFileState', optional: false, description: 'State of the storage file.', enumRef: 'StorageFileState' },
      { name: 'ps', longName: 'processingState', tsType: 'StorageFileProcessingState', optional: false, description: 'Processing state of the storage file.', enumRef: 'StorageFileProcessingState' },
      { name: 'pn', longName: 'processingNotificationKey', tsType: 'Maybe<NotificationKey>', optional: true, description: 'The NotificationTask key for this storage file.' },
      { name: 'pat', longName: 'processingAt', tsType: 'Maybe<Date>', optional: true, description: 'The date that state was last updated to PROCESSING.' },
      { name: 'pcat', longName: 'processingCleanupAt', tsType: 'Maybe<Date>', optional: true, description: 'The date that the cleanup step of the processing task was run, and the notification ended.' },
      { name: 'u', longName: 'userId', tsType: 'Maybe<FirebaseAuthUserId>', optional: true, description: 'User this file is associated with, if applicable.' },
      { name: 'uby', longName: 'uploadedBy', tsType: 'Maybe<FirebaseAuthUserId>', optional: true, description: 'User who uploaded this file, if applicable.' },
      { name: 'o', longName: 'ownerKey', tsType: 'Maybe<FirebaseAuthOwnershipKey>', optional: true, description: 'Ownership key, if applicable.' },
      { name: 'p', longName: 'purpose', tsType: 'Maybe<StorageFilePurpose>', optional: true, description: 'Purpose of the file, if applicable.' },
      { name: 'pg', longName: 'purposeSubgroup', tsType: 'Maybe<StorageFilePurposeSubgroup>', optional: true, description: 'Subgroup of the purpose of the file, if applicable.' },
      { name: 'd', longName: 'data', tsType: 'Maybe<M>', optional: true, description: 'Arbitrary metadata attached to the StorageFile.' },
      { name: 'sdat', longName: 'scheduledDeleteAt', tsType: 'Maybe<Date>', optional: true, description: 'Scheduled delete at date. The StorageFile cannot be deleted before this set time.' },
      { name: 'g', longName: 'groupIds', tsType: 'StorageFileGroupId[]', optional: false, description: 'StorageFileGroup id(s) that this StorageFile should be associated with.' },
      { name: 'gs', longName: 'groupsNeedSync', tsType: 'Maybe<NeedsSyncBoolean>', optional: true, description: 'If true, this file should be re-synced with each StorageFileGroup that it references.' }
    ],
    read: 'permissions',
    serviceFactory: { exportName: 'storageFileFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' }
  },
  {
    modelType: 'storageFileGroup',
    modelName: 'StorageFileGroup',
    identityConst: 'storageFileGroupIdentity',
    collectionPrefix: 'sfg',
    exampleKey: 'sfg/<storageFileGroupId>',
    description: 'A group of {@link StorageFile}s aggregated around a related model or common identifier.',
    sourcePackage: '@dereekb/firebase',
    sourceFile: 'packages/firebase/src/lib/model/storagefile/storagefile.ts',
    fields: [
      {
        name: 'f',
        longName: 'files',
        tsType: 'StorageFileGroupEmbeddedFile[]',
        optional: false,
        description: 'List of embedded files in this group currently.',
        nestedFields: [
          { name: 's', longName: 'storageFileId', tsType: 'StorageFileId', optional: false, description: 'StorageFile id.' },
          { name: 'n', longName: 'displayName', tsType: 'Maybe<StorageFileDisplayName>', optional: true, description: 'Overrides the display name for this file within the group when generating a composite file (zip, etc.).' },
          { name: 'sat', longName: 'addedAt', tsType: 'Date', optional: false, description: 'The time number it was added to the group.' },
          { name: 'zat', longName: 'zippedAt', tsType: 'Maybe<Date>', optional: true, description: "The first time the StorageFile's file was added to the zip, if applicable." }
        ],
        nestedIsArray: true
      },
      { name: 'cat', longName: 'createdAt', tsType: 'Date', optional: false, description: 'Created at date.' },
      { name: 'o', longName: 'ownerKey', tsType: 'Maybe<FirebaseAuthOwnershipKey>', optional: true, description: 'Ownership key, if applicable.' },
      { name: 'z', longName: 'shouldZip', tsType: 'Maybe<SavedToFirestoreIfTrue>', optional: true, description: 'True if a zip file should be generated for this group.' },
      { name: 'zsf', longName: 'zipStorageFileId', tsType: 'Maybe<StorageFileId>', optional: true, description: 'StorageFile that contains the zip file for this group.' },
      { name: 'zat', longName: 'zippedAt', tsType: 'Maybe<Date>', optional: true, description: 'The last date the zip file was regenerated for this group.' },
      { name: 's', longName: 'needsSync', tsType: 'Maybe<NeedsSyncBoolean>', optional: true, description: "True if this model needs to be sync'd/initialized with the original model." },
      { name: 'fi', longName: 'flaggedInvalid', tsType: 'Maybe<SavedToFirestoreIfTrue>', optional: true, description: 'True if this model has been flagged invalid.' },
      { name: 're', longName: 'shouldRegenerate', tsType: 'Maybe<SavedToFirestoreIfTrue>', optional: true, description: 'True if this StorageFileGroup should flag regeneration of output StorageFiles/content.' },
      { name: 'c', longName: 'shouldCleanup', tsType: 'Maybe<SavedToFirestoreIfTrue>', optional: true, description: 'True if this StorageFileGroup should clean up file references.' }
    ],
    read: 'admin-only',
    serviceFactory: { exportName: 'storageFileGroupFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' }
  },
  {
    modelType: 'systemState',
    modelName: 'SystemState',
    identityConst: 'systemStateIdentity',
    collectionPrefix: 'sys',
    exampleKey: 'sys/<systemStateId>',
    description: 'A singleton Firestore document storing the current state of a system subcomponent.',
    sourcePackage: '@dereekb/firebase',
    sourceFile: 'packages/firebase/src/lib/model/system/system.ts',
    fields: [{ name: 'data', longName: 'data', tsType: 'T', optional: false, description: 'Arbitrary persisted data for this system state singleton.' }],
    read: 'system',
    serverOnly: true,
    serviceFactory: { exportName: 'systemStateFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' }
  },
  {
    modelType: 'userExternalConnection',
    modelName: 'UserExternalConnection',
    modelGroup: 'UserExternalConnection',
    identityConst: 'userExternalConnectionIdentity',
    collectionPrefix: 'uec',
    exampleKey: 'uec/<userExternalConnectionId>',
    description: "The client-readable half of a user's third-party OAuth connection state.",
    sourcePackage: '@dereekb/firebase',
    sourceFile: 'packages/firebase/src/lib/model/userexternalconnection/userexternalconnection.ts',
    fields: [
      { name: 'uid', longName: 'uid', optional: false },
      { name: 'e', longName: 'entries', tsType: 'UserExternalConnectionEntryMap', optional: false, description: 'Per-provider connection state, keyed by provider type.' },
      { name: 'li', longName: 'logins', tsType: 'UserExternalConnectionLoginMap', optional: false, description: 'Per-provider LOGIN LINKS, keyed by provider type.' },
      { name: 'c', longName: 'connectedProviderTypes', tsType: 'UserExternalConnectionProviderType[]', optional: false, description: 'DERIVED from `e`: every provider type whose entry status is `connected`.' },
      { name: 'ec', longName: 'externalAccountKeys', tsType: 'Maybe<UserExternalConnectionExternalAccountKey[]>', optional: true, description: "DERIVED from `e` UNION `li`: the `<providerType>:<externalAccountId>` key of every entry that names an external account, plus every login link's." },
      { name: 'uat', longName: 'updatedAt', tsType: 'Date', optional: false, description: 'Date this document was last updated at.' }
    ],
    read: 'owner',
    serviceFactory: { exportName: 'userExternalConnectionFirebaseModelServiceFactory', sourceFile: 'components/demo-firebase/src/lib/model/service.ts' }
  }
];

export const DEMO_CLI_ENUM_MANIFEST: CliEnumManifest = {
  CalendarEventStatus: {
    name: 'CalendarEventStatus',
    values: [
      { name: 'TENTATIVE', value: 'TENTATIVE' },
      { name: 'CONFIRMED', value: 'CONFIRMED' },
      { name: 'CANCELLED', value: 'CANCELLED' }
    ],
    description: 'The status of a calendar event, mirroring RFC 5545 3.8.1.11.'
  },
  FormSpaceFileValidationState: {
    name: 'FormSpaceFileValidationState',
    values: [
      { name: 'NONE', value: 0 },
      { name: 'PENDING', value: 1 },
      { name: 'VALID', value: 2 },
      { name: 'INVALID', value: 3 }
    ],
    description: 'Validation state of one {@link FormSpaceFile}.'
  },
  FormSpaceProcessingState: {
    name: 'FormSpaceProcessingState',
    values: [
      { name: 'INIT_OR_NONE', value: 0 },
      { name: 'QUEUED_FOR_PROCESSING', value: 1 },
      { name: 'PROCESSING', value: 2 },
      { name: 'FAILED', value: 3 },
      { name: 'SUCCESS', value: 4 },
      { name: 'DO_NOT_PROCESS', value: 5 }
    ],
    description: 'Processing state of a submitted {@link FormSpace}.'
  },
  FormSpaceState: {
    name: 'FormSpaceState',
    values: [
      { name: 'DRAFT', value: 0 },
      { name: 'SUBMITTED', value: 1 },
      { name: 'EXPIRED', value: 2 },
      { name: 'ARCHIVED', value: 3 }
    ],
    description: 'Lifecycle state of a {@link FormSpace}.'
  },
  NotificationBoxRecipientFlag: {
    name: 'NotificationBoxRecipientFlag',
    values: [
      { name: 'ENABLED', value: 0, description: 'Recipient is active and will receive notifications. This is the default; not stored in Firestore.' },
      { name: 'DISABLED', value: 1, description: 'Recipient is administratively disabled (e.g., by the box owner).' },
      { name: 'OPT_OUT', value: 2, description: 'Recipient opted themselves out from receiving notifications.' }
    ],
    description: 'Recipient-level opt-in/opt-out flag on a {@link NotificationBoxRecipient}.'
  },
  NotificationRecipientSendFlag: {
    name: 'NotificationRecipientSendFlag',
    values: [
      { name: 'NORMAL', value: 0, description: 'Will send to all recipients.' },
      { name: 'SKIP_NOTIFICATION_BOX_RECIPIENTS', value: 1, description: 'Will not send to any of the configured notification box recipients. Will only to the globally configured message recpients or the notification specified recipients.' },
      { name: 'SKIP_GLOBAL_RECIPIENTS', value: 2, description: 'Will not send to any of the globally configured message recpients. Will only send to the notification specified recipients or the notification box recipients.' },
      { name: 'ONLY_EXPLICIT_RECIPIENTS', value: 3, description: 'Will only sent to recipients that are configured in this notification. Will not send to globally configured message recipients or notification box recipients.' },
      { name: 'ONLY_GLOBAL_RECIPIENTS', value: 4, description: 'Will only sent to globally configured message recipients.' }
    ],
    description: 'Notification recipient send flags.'
  },
  NotificationSendState: {
    name: 'NotificationSendState',
    values: [
      { name: 'NONE', value: -1, description: 'Notification will not be sent.' },
      { name: 'QUEUED', value: 0, description: 'Notification is queued up.' },
      { name: 'SENT', value: 1, description: 'Notification has been sent/complete. Will still show as sent even if there were no messages/recipients to send for this medium.' },
      { name: 'SENT_PARTIAL', value: 2, description: 'Some of the notifications have been sent, but some failed.' },
      { name: 'SKIPPED', value: 3, description: "Notification has been skipped due to the box's settings." },
      { name: 'NO_TRY', value: 4, description: 'Notification is flagged as being skipped and should not be reattempetd' },
      { name: 'SEND_ERROR', value: 5, description: 'Notification encountered an error while sending and could not be sent.' },
      { name: 'BUILD_ERROR', value: 6, description: 'Notification encountered an error while building and could not be sent.' },
      { name: 'CONFIG_ERROR', value: 7, description: 'Notification encountered an error due to the system not being configured properly.' }
    ],
    description: 'Lifecycle state of a notification delivery channel (text, email, push, or summary).'
  },
  NotificationSendType: {
    name: 'NotificationSendType',
    values: [
      { name: 'SEND_IF_BOX_EXISTS', value: 0, description: 'Sends only if the NotificationBox exists.' },
      { name: 'INIT_BOX_AND_SEND', value: 1, description: "Creates a NotificationBox if it doesn't exist, and then sends the Notification." },
      { name: 'SEND_WITHOUT_CREATING_BOX', value: 2, description: 'Sends the notification even if the NotificationBox does not exist.' },
      { name: 'TASK_NOTIFICATION', value: 3, description: 'A task notification.' },
      { name: 'LOGGED_EVENT', value: 4, description: 'A write-only logged event notification.' }
    ],
    description: 'Controls how a {@link Notification} interacts with its parent {@link NotificationBox} during delivery.'
  },
  NotificationTaskBotEntryState: {
    name: 'NotificationTaskBotEntryState',
    values: [
      { name: 'ENABLED', value: 0, description: 'The entry is enabled and runs on its schedule.' },
      { name: 'DISABLED', value: 1, description: 'The entry is disabled and never runs.' }
    ],
    description: 'Stored enabled/disabled state of a {@link NotificationTaskBotEmbeddedScriptEntry}.'
  },
  NotificationTaskBotRunOutcome: {
    name: 'NotificationTaskBotRunOutcome',
    values: [
      { name: 'COMPLETED', value: 0, description: 'The run completed without submitting anything.' },
      { name: 'SUBMITTED', value: 1, description: 'The run submitted its side effect (e.g. sent an email).' },
      { name: 'SUPPRESSED', value: 2, description: 'The run decided a submission should be suppressed.' },
      { name: 'SKIPPED', value: 3, description: 'The run was skipped. Also recorded for an entry whose script has no processor.' },
      { name: 'FAILED', value: 4, description: "The run failed. Counts toward the script's `maxConsecutiveFailures`, the same as a LOST run." },
      { name: 'LOST', value: 5, description: "The run's task went missing before it could finish (found by the repair sweep). What happens next depends on the script's `lostRunPolicy`." }
    ],
    description: "Outcome of a single run, recorded in the entry's history."
  },
  NotificationTaskBotRunTrigger: {
    name: 'NotificationTaskBotRunTrigger',
    values: [
      { name: 'SCHEDULED', value: 0, description: 'The run was scheduled by the bot itself.' },
      { name: 'MANUAL', value: 1, description: "The run was requested manually. The script's due check still applies." },
      { name: 'FORCED', value: 2, description: "The run was forced. The script's due check is skipped." }
    ],
    description: 'What triggered a single run.'
  },
  OpenRouterPromptState: {
    name: 'OpenRouterPromptState',
    values: [
      { name: 'DRAFT', value: 0, description: 'Created but not yet servable. A caller resolving this prompt gets an error rather than a guess.' },
      { name: 'ACTIVE', value: 1, description: 'Servable.' },
      { name: 'ARCHIVED', value: 2, description: 'Retired. Retained so historical runs stay explicable, but no longer servable.' }
    ],
    description: 'Lifecycle state of an {@link OpenRouterPrompt}.'
  },
  OpenRouterRunTaskState: {
    name: 'OpenRouterRunTaskState',
    values: [
      { name: 'QUEUED', value: 0, description: 'Enqueued and waiting for a sweep to claim it.' },
      { name: 'RUNNING', value: 1, description: 'Claimed by a sweep and executing.' },
      { name: 'COMPLETE', value: 2, description: 'Finished successfully. `o` / `j` hold the result.' },
      { name: 'FAILED', value: 3, description: 'Finished unsuccessfully, with the retry budget spent. `e` holds why.' },
      { name: 'AWAITING_ASYNC_TOOLS', value: 4, description: 'Paused mid-run waiting on a deferred tool result from another process.' }
    ],
    description: 'State of an {@link OpenRouterRunTask}.'
  },
  ProfileResumeState: {
    name: 'ProfileResumeState',
    values: [
      { name: 'NONE', value: 0, description: 'No resume has been uploaded.' },
      { name: 'CHECKING', value: 1, description: 'A resume was uploaded and its check is queued or in flight.' },
      { name: 'CHECKED', value: 2, description: 'The check finished and wrote a verdict.' },
      { name: 'FAILED', value: 3, description: 'Every check attempt was spent without a verdict.' }
    ],
    description: "Where the user's resume sits in the upload -> check -> verdict lifecycle."
  },
  StorageFileCreationType: {
    name: 'StorageFileCreationType',
    values: [
      { name: 'NONE', value: 0, description: 'No info about how this file was created.' },
      { name: 'DIRECTLY_CREATED', value: 1, description: 'The StorageFile was directly created.' },
      { name: 'INIT_FROM_UPLOAD', value: 2, description: 'The StorageFile was initialized from an uploaded file.' },
      { name: 'FOR_STORAGE_FILE_GROUP', value: 3, description: 'This StorageFile was created by/for a StorageFileGroup.' }
    ],
    description: 'How a StorageFile was created, which affects document ID generation and initialization behavior.'
  },
  StorageFileProcessingState: {
    name: 'StorageFileProcessingState',
    values: [
      { name: 'INIT_OR_NONE', value: 0, description: 'The StorageFile has no processing state or is just being initialized.' },
      { name: 'QUEUED_FOR_PROCESSING', value: 1, description: 'The StorageFile is flagged for processing, which will create a NotificationTask for it.' },
      { name: 'PROCESSING', value: 2, description: 'The StorageFile has an associated NotificationTask for it.' },
      { name: 'FAILED', value: 3, description: 'The StorageFile has encountered an error during processing.' },
      { name: 'SUCCESS', value: 4, description: 'The StorageFile has been processed or required no processing and is done.' },
      { name: 'ARCHIVED', value: 5, description: 'The StorageFile has been archived.' },
      { name: 'DO_NOT_PROCESS', value: 6, description: "The StorageFile shouldn't be processed." }
    ],
    description: 'Processing lifecycle state for a StorageFile.'
  },
  StorageFileState: {
    name: 'StorageFileState',
    values: [
      { name: 'INIT', value: 0, description: 'The StorageFile has no state, or is just being initialized.' },
      { name: 'INVALID', value: 1, description: 'The StorageFile failed to initialize properly and is considered invalid.' },
      { name: 'OK', value: 2, description: 'The StorageFile has been initialized and is ok.' },
      { name: 'QUEUED_FOR_DELETE', value: 3, description: 'A previously OK file that is now queued for deletion.' }
    ],
    description: 'Lifecycle state of a StorageFile document.'
  }
};
