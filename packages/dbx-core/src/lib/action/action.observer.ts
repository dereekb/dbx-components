import { type DbxActionContextBaseSource } from './action.holder';

/**
 * Is told of every `[dbxAction]` that is made below it, so that something around an action can follow it without the action knowing.
 *
 * Provide it on an element around the actions. It is optional: with none around, an action works the same.
 *
 * @example
 * ```ts
 * @Directive({
 *   selector: '[appActionCount]',
 *   providers: [{ provide: DbxActionContextObserver, useExisting: forwardRef(() => AppActionCountDirective) }]
 * })
 * export class AppActionCountDirective implements DbxActionContextObserver {
 *   count = 0;
 *
 *   onActionContext(): void {
 *     this.count += 1;
 *   }
 * }
 * ```
 *
 * @see {@link DbxActionDirective} which looks for one when it is made.
 */
export abstract class DbxActionContextObserver {
  /**
   * Called once for each action, while its directive is made and in its injection context. So the action has not begun, and what lies inside of its element is not there yet.
   *
   * @param source - The action. Its streams end with it.
   * @param node - Where the action is: its element, or the comment that Angular leaves for an `ng-container`.
   */
  abstract onActionContext(source: DbxActionContextBaseSource, node: Node): void;
}
