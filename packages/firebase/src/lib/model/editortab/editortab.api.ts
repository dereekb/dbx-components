import { type, type Type } from 'arktype';
import { type JSONEncodedString, type Maybe, type UnixDateTimeMillisecondsNumber } from '@dereekb/util';
import { clearable } from '@dereekb/model';
import { type DbxEditorTabId, type DbxEditorTabReply } from '@dereekb/util/editor-tab';
import { callModelFirebaseFunctionMapFactory, type FirebaseFunctionTypeConfigMap, type ModelFirebaseCrudFunctionConfigMap, type ModelFirebaseFunctionMap, type ModelFirebaseInvokeFunction } from '../../client';
import { type EditorTabTypes } from './editortab';

/**
 * @module editortab.api
 *
 * ARKTYPE PARAM TYPES plus the callable map for the EditorTab models.
 *
 * Page and command are the same signed-in person: both functions use only the uid of the caller, and neither takes a `key`.
 *
 * What a page or an agent sends crosses as a JSON string, and the types check nothing but that it is one. `firebase-functions` writes
 * some objects into the log, and a stricter ArkType check would put the value into its error text.
 */

// MARK: Tell
/**
 * Parameters for what a page tells the server.
 *
 * Always about the caller's own pages, resolved from their auth.
 *
 * @dbxModelApiParams
 */
export interface TellEditorTabUserParams {
  /**
   * A `DbxEditorTabMessage` as JSON: `hello`, `answer` or `bye`.
   */
  readonly message: JSONEncodedString;
}

export const tellEditorTabUserParamsType = /* @__PURE__ */ type({
  message: 'string'
}) as Type<TellEditorTabUserParams>;

/**
 * What the server says to a message of a page.
 */
export interface TellEditorTabUserResult {
  /**
   * The time of the server, read last. The page works out from it how far its own clock is off.
   */
  readonly at: UnixDateTimeMillisecondsNumber;
  /**
   * Whether the message counts. False = it is an answer that nobody waits for any more, and nothing was kept of it.
   */
  readonly isTaken: boolean;
}

// MARK: Ask
/**
 * Parameters for what an agent asks of the open pages.
 *
 * Always the caller's own pages, resolved from their auth.
 *
 * @dbxModelApiParams
 */
export interface AskEditorTabUserParams {
  /**
   * A `DbxEditorTabRequest` as JSON: `read`, `select` or `show`.
   */
  readonly request: JSONEncodedString;
  /**
   * The page to ask. None = the one that was used last.
   */
  readonly tab?: Maybe<DbxEditorTabId>;
}

export const askEditorTabUserParamsType = /* @__PURE__ */ type({
  request: 'string',
  'tab?': clearable('string')
}) as Type<AskEditorTabUserParams>;

// MARK: Functions
/**
 * Custom (non-CRUD) function type map for EditorTab. Empty: both callables use the model call pattern.
 */
export type EditorTabFunctionTypeMap = {};

export const editorTabFunctionTypeConfigMap: FirebaseFunctionTypeConfigMap<EditorTabFunctionTypeMap> = {};

/**
 * Function configuration for the EditorTab models. Only the person's own document is callable.
 *
 * Both are `invoke`: they fit no CRUD verb, and a login that is cut down to reading cannot look at what is not saved.
 */
export type EditorTabModelCrudFunctionsConfig = {
  readonly editorTabUser: {
    invoke: {
      /**
       * A page says hello or goodbye, or answers a question.
       */
      tell: [TellEditorTabUserParams, TellEditorTabUserResult];
      /**
       * An agent asks the caller's open editor pages what is open, selected and not saved, sets the selection, or shows a proposal.
       *
       * It waits for the pages, and never edits what is open there.
       */
      ask: [AskEditorTabUserParams, DbxEditorTabReply];
    };
  };
  readonly editorTabAsk: null;
};

export const editorTabModelCrudFunctionsConfig: ModelFirebaseCrudFunctionConfigMap<EditorTabModelCrudFunctionsConfig, EditorTabTypes> = {
  editorTabUser: ['invoke:tell,ask']
};

/**
 * Client-side callable function map for the EditorTab models.
 */
export const editorTabFunctionMap = callModelFirebaseFunctionMapFactory(editorTabFunctionTypeConfigMap, editorTabModelCrudFunctionsConfig);

/**
 * Abstract class declaring the EditorTab callables available to the client.
 */
export abstract class EditorTabFunctions implements ModelFirebaseFunctionMap<EditorTabFunctionTypeMap, EditorTabModelCrudFunctionsConfig> {
  abstract editorTabUser: {
    invokeEditorTabUser: {
      tell: ModelFirebaseInvokeFunction<TellEditorTabUserParams, TellEditorTabUserResult>;
      ask: ModelFirebaseInvokeFunction<AskEditorTabUserParams, DbxEditorTabReply>;
    };
  };
}
