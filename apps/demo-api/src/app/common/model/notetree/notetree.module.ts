import { Module } from '@nestjs/common';
import { appNoteTreeModuleMetadata, BASE_NOTE_TREE_SERVER_ACTION_CONTEXT_TOKEN, type NoteTreeServerConfig } from '@dereekb/firebase-server/model';
import { DEMO_GUESTBOOK_NOTE_TREE_MODERATION_NOTE_TYPE, DEMO_NOTE_TREE_CONFIGS, demoGuestbookNoteTreeGroupKey, guestbookIdentity } from 'demo-firebase';
import { DemoFirebaseServerActionsContext } from '../../firebase/action.context';
import { DemoApiActionModule } from '../../firebase/action.module';

/**
 * Builds the demo's NoteTree server hooks: one guestbook-owned tree config.
 *
 * - `loadOwner` stamps the tree with the creator's profile key as its group key, so a creator can list the period
 *   index across every guestbook they created.
 * - `loadSubject` reads the guestbook entry (the period comes from its `createdAt`) and the owning guestbook. A locked
 *   guestbook freezes its moderation notes while the comment thread stays open, which exercises the per-type lock.
 *
 * @param context - The demo's base server actions context.
 * @returns The server hook configs.
 */
export function demoNoteTreeServerConfigs(context: DemoFirebaseServerActionsContext): NoteTreeServerConfig[] {
  const guestbookConfig: NoteTreeServerConfig = {
    ownerIdentity: guestbookIdentity,
    loadOwner: async ({ ownerKey }) => {
      const guestbook = await context.guestbookCollection.documentAccessor().loadDocumentForKey(ownerKey).snapshotData();
      return guestbook ? { groupKey: demoGuestbookNoteTreeGroupKey(guestbook.cby) } : undefined;
    },
    loadSubject: async ({ ownerKey, subjectKey, type }) => {
      // the subject was already validated to sit under the owner, so the owner IS the entry's guestbook
      const entry = await context.guestbookEntryCollectionGroup.documentAccessor().loadDocumentForKey(subjectKey).snapshotData();
      const guestbook = entry ? await context.guestbookCollection.documentAccessor().loadDocumentForKey(ownerKey).snapshotData() : undefined;

      return entry && guestbook
        ? {
            createdAt: entry.createdAt,
            writeLocked: type === DEMO_GUESTBOOK_NOTE_TREE_MODERATION_NOTE_TYPE && guestbook.locked === true
          }
        : undefined;
    }
  };

  return [guestbookConfig];
}

/**
 * Dependencies for the NoteTreeModule.
 */
@Module({
  imports: [DemoApiActionModule],
  providers: [
    {
      provide: BASE_NOTE_TREE_SERVER_ACTION_CONTEXT_TOKEN,
      useExisting: DemoFirebaseServerActionsContext
    }
  ],
  exports: [DemoApiActionModule, BASE_NOTE_TREE_SERVER_ACTION_CONTEXT_TOKEN]
})
export class NoteTreeDependencyModule {}

/**
 * NoteTree model module.
 */
@Module(
  appNoteTreeModuleMetadata<DemoFirebaseServerActionsContext>({
    dependencyModule: NoteTreeDependencyModule,
    noteTreeConfigs: DEMO_NOTE_TREE_CONFIGS,
    noteTreeServerConfigsFactory: demoNoteTreeServerConfigs
  })
)
export class NoteTreeModule {}
