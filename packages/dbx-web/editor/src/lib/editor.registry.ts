import { computed, Injectable, type Signal, signal } from '@angular/core';
import { type Maybe } from '@dereekb/util';
import { type DbxEditorCanvas } from './editor.canvas';
import { type DbxEditorSession } from './editor.session';

/**
 * Whether the keys go to an editor, while several are open.
 */
export type DbxEditorActivity = 'active' | 'inactive';

/**
 * Removes an editor from the {@link DbxEditorRegistry} again.
 */
export type DbxEditorUnregisterFunction = () => void;

/**
 * Where an open editor is, for what works on the page around it and has only its session.
 */
export interface DbxEditorRegistryInfo {
  /**
   * The element of the editor.
   */
  readonly element: HTMLElement;
  /**
   * The name of the document.
   */
  readonly labelSignal: Signal<Maybe<string>>;
  readonly canvas: DbxEditorCanvas;
}

/**
 * Knows the editors that are open, and which of them was used last. The keys go to that one.
 *
 * `[dbxEditor]` adds its session while it has a document, and says when somebody uses it: by a press, or by the focus inside it. The first editor is active until another one is used. When the active one closes, the one that was used before it is active.
 *
 * @example
 * ```ts
 * const registry = inject(DbxEditorRegistry);
 * const unsavedCount = computed(() => registry.editorsSignal().filter((x) => x.hasUnsavedSignal()).length);
 * ```
 */
@Injectable({ providedIn: 'root' })
export class DbxEditorRegistry {
  private readonly _editorsSignal = signal<readonly DbxEditorSession[]>([]);
  private readonly _infos = new WeakMap<DbxEditorSession, DbxEditorRegistryInfo>();

  /**
   * The open editors, in the order they were used. The one used last is at the end, and those nobody used yet come first.
   */
  readonly editorsSignal = this._editorsSignal.asReadonly();
  /**
   * The editor that was used last. None = no editor is open.
   */
  readonly activeSignal: Signal<Maybe<DbxEditorSession>> = computed(() => this._editorsSignal().at(-1));

  /**
   * Adds an editor. It is not active before somebody uses it, unless it is the only one.
   *
   * @param session - Its session.
   * @param info - Where it is on the page.
   * @returns Removes it again.
   */
  register(session: DbxEditorSession, info?: Maybe<DbxEditorRegistryInfo>): DbxEditorUnregisterFunction {
    if (info != null) {
      this._infos.set(session, info);
    }

    this._editorsSignal.update((x) => [session, ...x]);

    return () => {
      this._infos.delete(session);
      this._editorsSignal.update((x) => x.filter((y) => y !== session));
    };
  }

  /**
   * Where an open editor is.
   *
   * @param session - Its session.
   * @returns What was registered with it. None = nothing was, or it is not open.
   */
  infoOf(session: DbxEditorSession): Maybe<DbxEditorRegistryInfo> {
    return this._infos.get(session);
  }

  /**
   * Says that somebody uses an editor. One that is not open is left alone.
   *
   * @param session - Its session.
   */
  setActive(session: DbxEditorSession): void {
    this._editorsSignal.update((x) => (x.at(-1) === session || !x.includes(session) ? x : [...x.filter((y) => y !== session), session]));
  }

  /**
   * Whether the keys go to an editor. It reads signals, so it can be used in a computed one.
   *
   * @param session - Its session.
   * @returns Which of the two it is. None = there is nothing to tell apart, since it is the only one, or it is not open.
   */
  activityOf(session: DbxEditorSession): Maybe<DbxEditorActivity> {
    const editors = this._editorsSignal();
    let result: Maybe<DbxEditorActivity>;

    if (editors.length > 1 && editors.includes(session)) {
      result = this.activeSignal() === session ? 'active' : 'inactive';
    }

    return result;
  }
}
