import { type EmbeddedPackageRefs } from '@dereekb/dbx-cli';
import msgraphCliRef from '../../../../refs/msgraph-cli/REF.md?raw';
import msgraphCliCalendarDoc from '../../../../refs/msgraph-cli/references/calendar.md?raw';
import msgraphCliFilesDoc from '../../../../refs/msgraph-cli/references/files.md?raw';
import msgraphCliMailDoc from '../../../../refs/msgraph-cli/references/mail.md?raw';
import msgraphCliPlannerDoc from '../../../../refs/msgraph-cli/references/planner.md?raw';
import msgraphCliTeamsDoc from '../../../../refs/msgraph-cli/references/teams.md?raw';

/**
 * The agent docs (dbx-claude refs) `@dereekb/microsoft` ships under `refs/`, embedded in the msgraph-cli bundle for
 * `msgraph-cli docs`. Every file under `packages/microsoft/refs/` (each REF.md and its `references/<doc>.md` sub-docs)
 * is imported here; `msgraph.docs.spec.ts` fails when one is missing.
 */
export const MSGRAPH_CLI_PACKAGE_REFS: EmbeddedPackageRefs = {
  packageName: '@dereekb/microsoft',
  refs: [
    {
      name: 'msgraph-cli',
      content: msgraphCliRef,
      docs: {
        calendar: msgraphCliCalendarDoc,
        files: msgraphCliFilesDoc,
        mail: msgraphCliMailDoc,
        planner: msgraphCliPlannerDoc,
        teams: msgraphCliTeamsDoc
      }
    }
  ]
};
