import {
  type AskEditorTabUserParams,
  askEditorTabUserParamsType,
  type EditorTabAsk,
  editorTabAskIdForQuestion,
  editorTabAsksOverQuery,
  type EditorTabFirestoreCollections,
  type EditorTabUser,
  type EditorTabUserDocument,
  editorTabUsersOverQuery,
  type FirestoreContextReference,
  type FirestoreDocumentDataAccessor,
  iterateFirestoreDocumentSnapshotPairs,
  type TellEditorTabUserParams,
  tellEditorTabUserParamsType,
  type TellEditorTabUserResult,
  type Transaction
} from '@dereekb/firebase';
import { type FirebaseServerActionsContext } from '@dereekb/firebase-server';
import { type TransformAndValidateFunctionResult } from '@dereekb/model';
import { type Maybe, parseJsonOrUndefined } from '@dereekb/util';
import { type DbxEditorTabAnswerMessage, type DbxEditorTabByeMessage, DbxEditorTabDesk, type DbxEditorTabHelloMessage, type DbxEditorTabQuestion, type DbxEditorTabQuestionId, type DbxEditorTabReply, readDbxEditorTabAsk, readDbxEditorTabMessage } from '@dereekb/util/editor-tab';
import { type InjectionToken } from '@nestjs/common';
import { type EditorTabServerActionsConfig } from './editortab.config';
import { editorTabAnswerTooLargeError, editorTabMessageInvalidError } from './editortab.error';

/**
 * NestJS injection token for the {@link BaseEditorTabServerActionsContext}.
 */
export const BASE_EDITOR_TAB_SERVER_ACTION_CONTEXT_TOKEN: InjectionToken = 'BASE_EDITOR_TAB_SERVER_ACTION_CONTEXT';

/**
 * NestJS injection token for the fully assembled {@link EditorTabServerActionsContext}.
 */
export const EDITOR_TAB_SERVER_ACTION_CONTEXT_TOKEN: InjectionToken = 'EDITOR_TAB_SERVER_ACTION_CONTEXT';

/**
 * The longest name of a page that is taken. The pages make names of 6 characters.
 */
export const EDITOR_TAB_MAX_TAB_LENGTH = 100;

/**
 * How many bytes a refusal may go past the size of the answers, so that a page whose answer is too large can still say so.
 */
export const EDITOR_TAB_REFUSAL_ROOM = 50 * 1024;

/**
 * What Firestore answers to a write that makes a document too large.
 */
const GRPC_INVALID_ARGUMENT_CODE = 3;

/**
 * What Firestore answers to an update of a document that is gone.
 */
const GRPC_NOT_FOUND_CODE = 5;

/**
 * Minimal context providing the Firebase infrastructure and Firestore collections every EditorTab server action needs.
 */
export interface BaseEditorTabServerActionsContext extends FirebaseServerActionsContext, EditorTabFirestoreCollections, FirestoreContextReference {}

/**
 * Full context for the EditorTab server actions, adding the times and limits.
 */
export interface EditorTabServerActionsContext extends BaseEditorTabServerActionsContext {
  readonly editorTabServerActionsConfig: EditorTabServerActionsConfig;
}

/**
 * What {@link EditorTabServerActions.deleteAllEditorTabsThatAreOver} deleted. Counts only, since a schedule logs what its tasks return.
 */
export interface DeleteAllEditorTabsThatAreOverResult {
  readonly editorTabUsersDeleted: number;
  readonly editorTabAsksDeleted: number;
}

/**
 * Server-side actions that let an agent look into the open editor pages of the person it is signed in as.
 *
 * None of them writes a question, an answer or a body into a log or an error.
 */
export abstract class EditorTabServerActions {
  /**
   * Takes what a page of the person says: hello, goodbye, or the answer to a question.
   */
  abstract tellEditorTabUser(params: TellEditorTabUserParams): Promise<TransformAndValidateFunctionResult<TellEditorTabUserParams, (document: EditorTabUserDocument) => Promise<TellEditorTabUserResult>>>;
  /**
   * Asks the open pages of the person, waits for their answers, deletes everything again and replies.
   */
  abstract askEditorTabUser(params: AskEditorTabUserParams): Promise<TransformAndValidateFunctionResult<AskEditorTabUserParams, (document: EditorTabUserDocument) => Promise<DbxEditorTabReply>>>;
  /**
   * Deletes what pages that crashed and servers that died left behind. Run it from a schedule.
   */
  abstract deleteAllEditorTabsThatAreOver(): Promise<DeleteAllEditorTabsThatAreOverResult>;
}

/**
 * Factory that creates a concrete {@link EditorTabServerActions} implementation by wiring each method to its action factory.
 *
 * @param context - The fully assembled EditorTab server actions context.
 * @returns A concrete EditorTabServerActions implementation.
 */
export function editorTabServerActions(context: EditorTabServerActionsContext): EditorTabServerActions {
  return {
    tellEditorTabUser: tellEditorTabUserFactory(context),
    askEditorTabUser: askEditorTabUserFactory(context),
    deleteAllEditorTabsThatAreOver: deleteAllEditorTabsThatAreOverFactory(context)
  };
}

// MARK: EditorTabUser
/**
 * What still counts of an {@link EditorTabUser}.
 */
type EditorTabUserLive = Pick<EditorTabUser, 'p' | 'q' | 'l'>;

/**
 * Leaves out the pages and questions that are over. A page that crashed never says goodbye, so every read goes through this.
 *
 * @param user - What is stored.
 * @param now - The current time.
 * @param config - The times.
 * @returns What still counts.
 */
function liveEditorTabUser(user: Maybe<EditorTabUser>, now: Date, config: EditorTabServerActionsConfig): EditorTabUserLive {
  const time = now.getTime();

  return {
    p: user?.p.filter((x) => x.e.getTime() > time) ?? [],
    q: user?.q.filter((x) => x.at.getTime() + x.ms > time) ?? [],
    l: user?.l != null && user.l.getTime() + config.returnTime > time ? user.l : undefined
  };
}

/**
 * Input for an {@link UpdateEditorTabUserInTransactionFunction}.
 */
interface UpdateEditorTabUserInTransactionInput {
  readonly transaction: Transaction;
  readonly document: EditorTabUserDocument;
  /**
   * Makes the new value of what still counts.
   */
  readonly change: (live: EditorTabUserLive, now: Date) => EditorTabUserLive;
}

type UpdateEditorTabUserInTransactionFunction = (input: UpdateEditorTabUserInTransactionInput) => Promise<EditorTabUserLive>;

/**
 * Factory for the one way an {@link EditorTabUser} is written: it drops what is over, and deletes the document once nothing is left in it.
 *
 * @param context - The EditorTab server actions context.
 * @returns The function. It reads before it writes, so it has to come first in its transaction.
 */
function updateEditorTabUserInTransactionFactory(context: EditorTabServerActionsContext): UpdateEditorTabUserInTransactionFunction {
  const { editorTabUserCollection, editorTabServerActionsConfig: config } = context;

  return async ({ transaction, document, change }) => {
    const documentInTransaction = editorTabUserCollection.documentAccessorForTransaction(transaction).loadDocumentFrom(document);
    const stored = await documentInTransaction.snapshotData();
    const now = new Date();
    const next = change(liveEditorTabUser(stored, now, config), now);
    const overTimes = [...next.p.map((x) => x.e.getTime()), ...next.q.map((x) => x.at.getTime() + x.ms), ...(next.l == null ? [] : [next.l.getTime() + config.returnTime])];

    if (overTimes.length > 0) {
      await documentInTransaction.accessor.set({ uid: document.id, ...next, e: new Date(Math.max(...overTimes)) });
    } else if (stored != null) {
      await documentInTransaction.accessor.delete();
    }

    return next;
  };
}

// MARK: Tell
/**
 * Factory for the `tellEditorTabUser` action.
 *
 * @param context - The EditorTab server actions context.
 * @returns An async transform-and-validate function that takes one message of a page.
 */
export function tellEditorTabUserFactory(context: EditorTabServerActionsContext) {
  const { firestoreContext, editorTabAskCollection, firebaseServerActionTransformFunctionFactory, editorTabServerActionsConfig: config } = context;
  const { pageTime, maxPages, maxTitleLength, maxAnswersSize } = config;
  const updateEditorTabUserInTransaction = updateEditorTabUserInTransactionFactory(context);

  async function sayHello(document: EditorTabUserDocument, { tab, title }: DbxEditorTabHelloMessage): Promise<void> {
    await firestoreContext.runTransaction((transaction) =>
      updateEditorTabUserInTransaction({
        transaction,
        document,
        change: (live, now) => ({
          ...live,
          // the last one is the one that said hello last
          p: [...live.p.filter((x) => x.t !== tab), { t: tab, n: title.slice(0, maxTitleLength), e: new Date(now.getTime() + pageTime) }].slice(-maxPages)
        })
      })
    );
  }

  async function sayBye(document: EditorTabUserDocument, { tab, isOff }: DbxEditorTabByeMessage): Promise<void> {
    await firestoreContext.runTransaction((transaction) =>
      updateEditorTabUserInTransaction({
        transaction,
        document,
        change: (live, now) => {
          const wasOpen = live.p.some((x) => x.t === tab);
          const leftAt = wasOpen ? now : live.l; // it may only be loading again
          return { ...live, p: live.p.filter((x) => x.t !== tab), l: isOff ? undefined : leftAt };
        }
      })
    );
  }

  /**
   * Keeps an answer for the ask that waits for it. Nothing is kept of any other, so that no late answer stays behind.
   *
   * It is no transaction: several pages answer one question at the same moment, and the retries of a transaction take longer than an ask
   * waits for the rest. The update itself fails when the ask is gone, so nothing is written behind its delete.
   *
   * @param document - The pages of the person who answers.
   * @param message - The answer.
   * @returns Whether somebody waits for it.
   */
  async function takeAnswer(document: EditorTabUserDocument, message: DbxEditorTabAnswerMessage): Promise<boolean> {
    const askId = editorTabAskIdForQuestion(message.question);
    let isTaken = false;

    if (askId != null) {
      const askDocument = editorTabAskCollection.documentAccessor().loadDocumentForId(askId);
      const ask = await askDocument.snapshotData();

      if (ask != null && ask.uid === document.id && ask.e.getTime() > Date.now()) {
        const taken = JSON.stringify(message);
        const maxSize = message.answer.ok ? maxAnswersSize : maxAnswersSize + EDITOR_TAB_REFUSAL_ROOM;

        if ([...ask.a, taken].reduce((size, x) => size + Buffer.byteLength(x), 0) > maxSize) {
          throw editorTabAnswerTooLargeError(maxAnswersSize);
        }

        isTaken = await askDocument.arrayUpdate({ union: { a: [taken] } }).then(
          () => true,
          (e: unknown) => {
            const code = (e as Maybe<{ readonly code?: Maybe<number> }>)?.code;

            if (code === GRPC_INVALID_ARGUMENT_CODE) {
              throw editorTabAnswerTooLargeError(maxAnswersSize); // another page's answer came in between, and both do not fit
            } else if (code !== GRPC_NOT_FOUND_CODE) {
              throw e;
            }

            return false; // the ask ended in between
          }
        );
      }
    }

    return isTaken;
  }

  return firebaseServerActionTransformFunctionFactory(tellEditorTabUserParamsType, async (params) => {
    if (Buffer.byteLength(params.message) > maxAnswersSize) {
      throw editorTabAnswerTooLargeError(maxAnswersSize);
    }

    const message = readDbxEditorTabMessage(parseJsonOrUndefined(params.message));

    if (message == null || message.tab.length > EDITOR_TAB_MAX_TAB_LENGTH) {
      throw editorTabMessageInvalidError();
    }

    return async (document: EditorTabUserDocument): Promise<TellEditorTabUserResult> => {
      let isTaken = true;

      switch (message.type) {
        case 'hello':
          await sayHello(document, message);
          break;
        case 'bye':
          await sayBye(document, message);
          break;
        case 'answer':
          isTaken = await takeAnswer(document, message);
          break;
      }

      return { at: Date.now(), isTaken };
    };
  });
}

// MARK: Ask
/**
 * Factory for the `askEditorTabUser` action.
 *
 * It lives for one ask: it listens to the pages of the person, lets a desk of its own ask them, and deletes the questions and answers
 * before it replies. With no page open it writes nothing.
 *
 * @param context - The EditorTab server actions context.
 * @returns An async transform-and-validate function that asks the open pages.
 */
export function askEditorTabUserFactory(context: EditorTabServerActionsContext) {
  const { firestoreContext, editorTabAskCollection, firebaseServerActionTransformFunctionFactory, editorTabServerActionsConfig: config } = context;
  const { answerTime, restTime, returnTime, askTime } = config;
  const updateEditorTabUserInTransaction = updateEditorTabUserInTransactionFactory(context);

  return firebaseServerActionTransformFunctionFactory(askEditorTabUserParamsType, async ({ request, tab }) => {
    const asked = readDbxEditorTabAsk({ request: parseJsonOrUndefined(request), tab });

    return async (document: EditorTabUserDocument): Promise<DbxEditorTabReply> => {
      const askDocument = editorTabAskCollection.documentAccessor().newDocument();
      const stops: (() => void)[] = [];
      const leaving: Promise<void>[] = [];
      const isOfThisAsk = (question: DbxEditorTabQuestionId) => editorTabAskIdForQuestion(question) === askDocument.id;

      let fail!: (error: unknown) => void;
      const failed = new Promise<never>((_, reject) => (fail = reject));
      failed.catch(() => undefined); // it may fail while nobody looks

      let desk: Maybe<DbxEditorTabDesk>;
      let user: Maybe<EditorTabUser>;

      // the accessor's own stream, since that of the document would hand what it reads to a cache
      function listen<T>(accessor: FirestoreDocumentDataAccessor<T>, next: (data: Maybe<T>) => void): void {
        const subscription = accessor.stream().subscribe({ next: (x) => next(x.data()), error: fail });
        stops.push(() => subscription.unsubscribe());
      }

      function followPages(): void {
        const { p: pages, l: leftAt } = liveEditorTabUser(user, new Date(), config);
        const open = new Set(pages.map((x) => x.t));
        const isOff = leftAt == null; // a page that may only be loading again leaves its time behind

        pages.forEach((x) => desk?.receive({ type: 'hello', tab: x.t, title: x.n }));
        desk?.tabs.filter((x) => !open.has(x)).forEach((x) => desk?.receive({ type: 'bye', tab: x, isOff }));
      }

      function followAnswers(ask: Maybe<EditorTabAsk>): void {
        ask?.a.forEach((x) => desk?.receive(parseJsonOrUndefined(x)));
      }

      async function leaveQuestion({ id, to, until, request: questionRequest }: DbxEditorTabQuestion): Promise<void> {
        await firestoreContext.runTransaction(async (transaction) => {
          const { q } = await updateEditorTabUserInTransaction({
            transaction,
            document,
            change: (live, now) => ({
              ...live,
              // without a page nobody answers, and the desk hears of it from the listener
              q: live.p.length === 0 ? live.q : [...live.q.filter((x) => !isOfThisAsk(x.i)), { i: id, t: to, r: JSON.stringify(questionRequest), at: now, ms: until - now.getTime() }]
            })
          });

          if (q.some((x) => x.i === id)) {
            // this also drops the answers to the question before
            await editorTabAskCollection
              .documentAccessorForTransaction(transaction)
              .loadDocumentFrom(askDocument)
              .accessor.set({ uid: document.id, a: [], e: new Date(Date.now() + askTime) });
          }
        });
      }

      async function removeQuestions(): Promise<void> {
        await firestoreContext.runTransaction(async (transaction) => {
          await updateEditorTabUserInTransaction({ transaction, document, change: (live) => ({ ...live, q: live.q.filter((x) => !isOfThisAsk(x.i)) }) });
          await editorTabAskCollection.documentAccessorForTransaction(transaction).loadDocumentFrom(askDocument).accessor.delete();
        });
      }

      function send(question: DbxEditorTabQuestion): void {
        if (leaving.length === 0) {
          listen(askDocument.accessor, followAnswers);
        }

        const left = leaveQuestion(question);
        left.catch(fail); // otherwise the ask would wait for an answer to a question that nobody got
        leaving.push(left);
      }

      let reply: DbxEditorTabReply;

      try {
        if (asked != null) {
          const isLoaded = new Promise<void>((resolve) => {
            listen(document.accessor, (x) => {
              user = x;
              followPages();
              resolve();
            });
          });

          await Promise.race([isLoaded, failed]);
        }

        const leftAt = liveEditorTabUser(user, new Date(), config).l?.getTime() ?? 0;
        desk = new DbxEditorTabDesk({ name: askDocument.id, answerTime, restTime, returnTime, leftAt, isSureOpen: false, send });
        followPages();
        reply = await Promise.race([desk.ask(asked), failed]);
      } finally {
        stops.forEach((x) => x());

        if (leaving.length > 0) {
          await Promise.allSettled(leaving); // a question that is still on its way would stay behind
          await removeQuestions().catch(() => console.error('askEditorTabUser(): the questions could not be removed. They expire on their own.'));
        }
      }

      return reply;
    };
  });
}

// MARK: Sweep
/**
 * Factory for the `deleteAllEditorTabsThatAreOver` action.
 *
 * Looks at each document again in a transaction, since a page may have said hello since the query.
 *
 * @param context - The EditorTab server actions context.
 * @returns A function that deletes what is over and counts it.
 */
export function deleteAllEditorTabsThatAreOverFactory(context: EditorTabServerActionsContext) {
  const { firestoreContext, editorTabUserCollection, editorTabAskCollection } = context;

  return async (): Promise<DeleteAllEditorTabsThatAreOverResult> => {
    const now = new Date();
    let editorTabUsersDeleted = 0;
    let editorTabAsksDeleted = 0;

    await iterateFirestoreDocumentSnapshotPairs({
      documentAccessor: editorTabUserCollection.documentAccessor(),
      queryFactory: editorTabUserCollection,
      constraintsFactory: () => editorTabUsersOverQuery(now),
      batchSize: undefined,
      performTasksConfig: { maxParallelTasks: 10 },
      iterateSnapshotPair: async ({ document }) => {
        const isDeleted = await firestoreContext.runTransaction(async (transaction) => {
          const documentInTransaction = editorTabUserCollection.documentAccessorForTransaction(transaction).loadDocumentFrom(document);
          const user = await documentInTransaction.snapshotData();
          const isOver = user != null && user.e.getTime() <= now.getTime();

          if (isOver) {
            await documentInTransaction.accessor.delete();
          }

          return isOver;
        });

        editorTabUsersDeleted += Number(isDeleted);
      }
    });

    await iterateFirestoreDocumentSnapshotPairs({
      documentAccessor: editorTabAskCollection.documentAccessor(),
      queryFactory: editorTabAskCollection,
      constraintsFactory: () => editorTabAsksOverQuery(now),
      batchSize: undefined,
      performTasksConfig: { maxParallelTasks: 10 },
      iterateSnapshotPair: async ({ document }) => {
        await document.accessor.delete(); // an ask that is over is never used again
        editorTabAsksDeleted += 1;
      }
    });

    return { editorTabUsersDeleted, editorTabAsksDeleted };
  };
}
