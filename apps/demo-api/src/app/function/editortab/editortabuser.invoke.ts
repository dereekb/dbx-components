import { type AskEditorTabUserParams, askEditorTabUserParamsType, type TellEditorTabUserParams, tellEditorTabUserParamsType, type TellEditorTabUserResult } from '@dereekb/firebase';
import { withApiDetails } from '@dereekb/firebase-server';
import { type DbxEditorTabReply } from '@dereekb/util/editor-tab';
import { type DemoInvokeModelFunction } from '../function.context';

/**
 * Takes what an open editor page says: hello, goodbye, or the answer to a question.
 *
 * It uses the caller's own document, and only the uid of the caller decides which one that is. The document may not exist yet, so there is
 * no role to check. It is no tool for an agent over MCP.
 */
export const editorTabUserTell: DemoInvokeModelFunction<TellEditorTabUserParams, TellEditorTabUserResult> = withApiDetails({
  inputType: tellEditorTabUserParamsType,
  // readOnly: false — it saves what the page said to the caller's document.
  mcp: { visibility: false, readOnly: false },
  fn: async (request) => {
    const { nest, auth, data } = request;
    const tellEditorTabUser = await nest.editorTabServerActions.tellEditorTabUser(data);
    return tellEditorTabUser(nest.demoFirestoreCollections.editorTabUserCollection.documentAccessor().loadDocumentForId(auth.uid));
  }
});

/**
 * Asks the open editor pages of the caller, and waits for their answers.
 *
 * It is made for a command, so it is hidden from MCP. An app that wants it there changes only that.
 */
export const editorTabUserAsk: DemoInvokeModelFunction<AskEditorTabUserParams, DbxEditorTabReply> = withApiDetails({
  inputType: askEditorTabUserParamsType,
  // readOnly: false — it saves the question for the pages to answer, and the question may change the page.
  mcp: { visibility: false, readOnly: false },
  fn: async (request) => {
    const { nest, auth, data } = request;
    const askEditorTabUser = await nest.editorTabServerActions.askEditorTabUser(data);
    return askEditorTabUser(nest.demoFirestoreCollections.editorTabUserCollection.documentAccessor().loadDocumentForId(auth.uid));
  }
});
