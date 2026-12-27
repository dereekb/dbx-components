import { type Maybe, type Milliseconds, MS_IN_MINUTE, MS_IN_SECOND } from '@dereekb/util';

/**
 * The times and limits of the EditorTab server actions.
 */
export interface EditorTabServerActionsConfig {
  /**
   * How long a page has to answer. Defaults to 8 seconds, since an answer may have to wait for a function that starts cold.
   */
  readonly answerTime: Milliseconds;
  /**
   * How long to wait for the rest once one page has answered. Defaults to 2 seconds.
   *
   * A browser runs the timers of a page in the background only once a second, so now and then such a page hears of a question that late.
   */
  readonly restTime: Milliseconds;
  /**
   * How long a page may take to load again before it counts as closed. Defaults to 8 seconds.
   */
  readonly returnTime: Milliseconds;
  /**
   * How long a page counts as open after it said hello. Defaults to 12 minutes.
   *
   * A page that crashed says no goodbye. The pages say hello again every 5 minutes, so one that misses two of them is gone.
   */
  readonly pageTime: Milliseconds;
  /**
   * How long an ask takes answers, and how old it has to be before the sweep deletes it. Defaults to 2 minutes.
   *
   * The server deletes an ask before it replies, so this counts only when the server died in the middle. It has to be longer than an ask takes.
   */
  readonly askTime: Milliseconds;
  /**
   * How many pages of one person are kept. Beyond it, the one that said hello the longest ago is left out. Defaults to 20.
   */
  readonly maxPages: number;
  /**
   * How long a title may be. The rest is cut off. Defaults to 200.
   */
  readonly maxTitleLength: number;
  /**
   * How many bytes all answers to one question may have together. Defaults to 900 KB, since a document of Firestore holds 1 MB.
   */
  readonly maxAnswersSize: number;
}

/**
 * What {@link EditorTabServerActionsConfig} is without anything set.
 */
export const DEFAULT_EDITOR_TAB_SERVER_ACTIONS_CONFIG: EditorTabServerActionsConfig = {
  answerTime: 8 * MS_IN_SECOND,
  restTime: 2 * MS_IN_SECOND,
  returnTime: 8 * MS_IN_SECOND,
  pageTime: 12 * MS_IN_MINUTE,
  askTime: 2 * MS_IN_MINUTE,
  maxPages: 20,
  maxTitleLength: 200,
  maxAnswersSize: 900 * 1024
};

/**
 * Fills in what an app did not set.
 *
 * @param config - What the app set.
 * @returns The whole config.
 *
 * @example
 * ```ts
 * const { answerTime, restTime } = editorTabServerActionsConfig({ answerTime: 12_000 }); // 12000, 2000
 * ```
 */
export function editorTabServerActionsConfig(config?: Maybe<Partial<EditorTabServerActionsConfig>>): EditorTabServerActionsConfig {
  return { ...DEFAULT_EDITOR_TAB_SERVER_ACTIONS_CONFIG, ...config };
}
