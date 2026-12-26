import { computed, Directive, DOCUMENT, effect, ElementRef, inject, input, NgZone, untracked } from '@angular/core';
import { clean, cleanSubscription } from '@dereekb/dbx-core';
import { type Maybe, type Milliseconds } from '@dereekb/util';
import { map, type Observable } from 'rxjs';
import { type DbxEditorAddress, type DbxEditorDocumentSource } from './editor';
import { DbxEditorArranger, dbxEditorMoveKeyOf, dbxEditorShelfKeyOf } from './editor.arranger';
import { injectDbxEditorLocalBackupKeeper } from './editor.backup';
import { DbxEditorCanvas, isDbxEditorMark, isDbxEditorTypingTarget } from './editor.canvas';
import { keepDbxEditorFocus } from './editor.focus';
import { DbxEditorRegistry } from './editor.registry';
import { DEFAULT_DBX_EDITOR_SAVE_MODE, type DbxEditorSaveMode, DbxEditorSession } from './editor.session';
import { DbxEditorStore } from './editor.store';

/**
 * How long the places that a change reached stay marked, also when somebody else made it.
 */
export const DBX_EDITOR_TOUCHED_TIME: Milliseconds = 1500;

/**
 * Opens a document in an editor, for everything inside the element.
 *
 * It provides the `DbxEditorSession`, which the page, the tools, the lists and the app's own parts inject. And it turns clicks and keys on the page into a selection:
 *
 * - a click selects the innermost `[dbxEditorSelectable]`, and with Shift, Cmd or Ctrl adds it or takes it out
 * - a click beside everything selects nothing
 * - a click in a `[dbxEditorOwnSelection]` is left to the app
 * - a click on a link of the page selects, and does not follow the link
 * - Enter and Space select what has the focus
 * - Alt with the up or down arrow moves the `[dbxEditorSection]` that has the focus. With Shift too, it stays on its level
 * - Cmd or Ctrl with X holds the section that has the focus, and with V the first one that is held goes behind it, or into it when it cannot lie beside it. While somebody types or has text selected, both stay the browser's own, and so does V with nothing held. See `dbx-editor-shelf`
 *
 * A thing may be drawn more than once, such as on the page and as a row of a list in the panel. The keys, the grip and the focus then go on with the one that was used last.
 *
 * Several editors can be open on one screen, each with its own document and its own Undo. The keys of `[dbxEditorKeys]` go to the one that was pressed or had the focus last. Only then the class `dbx-editor-active` or `dbx-editor-inactive` is on the element, the bar of the active one has a thick line and a keyboard icon, and the marks of the others are gray. Give each a `dbxEditorLabel`.
 *
 * When what has the focus goes, such as the button of a tool, the focus goes to what is selected, or to the panel when that did not change. So the next key never reaches nothing.
 *
 * @dbxWebComponent
 * @dbxWebSlug editor
 * @dbxWebCategory misc
 * @dbxWebRelated editor-frame, editor-bar, editor-tool-panel, editor-change-list, editor-entry-list, editor-problem-list, editor-keys, editor-selectable, editor-own-selection, editor-section, editor-container
 * @dbxWebMinimalExample ```html
 * <div [dbxEditor]="source">Body</div>
 * ```
 *
 * @example
 * ```html
 * <dbx-editor-frame [dbxEditor]="source" #editor="dbxEditor" dbxEditorSaveMode="manual" dbxEditorKeys>
 *   <dbx-editor-bar bar saveText="Publish"></dbx-editor-bar>
 *   <app-page [page]="editor.session.documentSignal()"></app-page>
 *   <div panel>
 *     <dbx-editor-tool-panel [tools]="tools"></dbx-editor-tool-panel>
 *     <dbx-editor-problem-list></dbx-editor-problem-list>
 *     <dbx-editor-entry-list></dbx-editor-entry-list>
 *   </div>
 * </dbx-editor-frame>
 * ```
 */
@Directive({
  selector: '[dbxEditor]',
  exportAs: 'dbxEditor',
  providers: [DbxEditorStore, { provide: DbxEditorSession, useExisting: DbxEditorStore }, DbxEditorCanvas, DbxEditorArranger],
  host: {
    class: 'dbx-editor',
    '[class.dbx-editor-active]': "activitySignal() === 'active'",
    '[class.dbx-editor-inactive]': "activitySignal() === 'inactive'"
  }
})
export class DbxEditorDirective<D = unknown, E = unknown, U = unknown> {
  private readonly _canvas = inject(DbxEditorCanvas);
  private readonly _arranger = inject(DbxEditorArranger);
  private readonly _store = inject(DbxEditorStore) as DbxEditorStore<D, E, U>;
  private readonly _registry = inject(DbxEditorRegistry);
  private readonly _backupKeeper = injectDbxEditorLocalBackupKeeper<E, U>();

  /**
   * The document. Another source opens another document, also when its id is the same, so keep the object for as long as the document is open.
   */
  readonly source = input<Maybe<DbxEditorDocumentSource<D, E, U>>>(undefined, { alias: 'dbxEditor' });
  /**
   * When it saves. Defaults to `each`.
   */
  readonly saveMode = input<Maybe<DbxEditorSaveMode>>(undefined, { alias: 'dbxEditorSaveMode' });
  /**
   * Whether unsaved changes are kept in this browser, and offered when the document opens again. Defaults to true.
   *
   * Turn it off for a computer that several people use. It counts for the documents that are opened after it, and needs `provideDbxStorage()`.
   */
  readonly backup = input<Maybe<boolean>>(undefined, { alias: 'dbxEditorBackup' });

  /**
   * The name of the document, such as "Weekly menu". It is read out with the bar and the panel, and the question before unsaved changes are lost names it.
   */
  readonly label = input<Maybe<string>>(undefined, { alias: 'dbxEditorLabel' });

  /**
   * The session, for the template around the page.
   */
  readonly session: DbxEditorSession<D, E, U> = this._store;
  /**
   * Whether the keys go to this editor. None = it is the only one that is open.
   */
  readonly activitySignal = computed(() => this._registry.activityOf(this.session as DbxEditorSession));

  private readonly _isOpenSignal = computed(() => this.source() != null);

  constructor() {
    effect(() => {
      const saveMode = this.saveMode() ?? DEFAULT_DBX_EDITOR_SAVE_MODE;
      untracked(() => this._store.setSaveMode(saveMode));
    });

    effect(() => {
      const source = this.source();

      untracked(() => {
        this._store.setBackupKeeper(this.backup() === false ? undefined : this._backupKeeper);
        this._store.setSource(source);
        this._arranger.letGoOfAll();
      });
    });

    this._registerWhileOpen();
    this._listenToPage();
    this._markTouched();
    keepDbxEditorFocus({ element: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement, canvas: this._canvas, session: this.session as DbxEditorSession });
  }

  /**
   * Selects one thing, or nothing.
   *
   * @param address - The thing. None = nothing.
   * @param isAdding - Whether the rest stays selected. What is selected already is then taken out.
   */
  private _select(address: Maybe<DbxEditorAddress>, isAdding: boolean): void {
    const selected = this.session.selectionSignal().map((x) => x.address);

    if (!isAdding) {
      this.session.setSelection(address == null ? [] : [address]);
    } else if (address != null) {
      this.session.setSelection(selected.includes(address) ? selected.filter((x) => x !== address) : [...selected, address]);
    }
  }

  /**
   * Tells the registry that a document is open here, and when somebody uses this editor.
   */
  private _registerWhileOpen(): void {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const document = inject(DOCUMENT);
    const session = this.session as DbxEditorSession;
    const events = ['pointerdown', 'click', 'focusin']; // a screen reader may press with a click only
    const options = { capture: true, passive: true }; // something inside may keep them to itself
    const onUse = () => this._registry.setActive(session);

    effect((onCleanup) => {
      if (this._isOpenSignal()) {
        onCleanup(this._registry.register(session, { element, labelSignal: this.label, canvas: this._canvas }));

        // somebody may have picked the document in here
        if (element.contains(document.activeElement)) {
          onUse();
        }
      }
    });

    inject(NgZone).runOutsideAngular(() => events.forEach((x) => element.addEventListener(x, onUse, options)));
    clean(() => events.forEach((x) => element.removeEventListener(x, onUse, options)));
  }

  private _listenToPage(): void {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const document = inject(DOCUMENT);
    const zone = inject(NgZone);
    const canvas = this._canvas;
    const arranger = this._arranger;
    const isAdding = (event: MouseEvent | KeyboardEvent) => event.shiftKey || event.metaKey || event.ctrlKey;

    const onClick = (event: MouseEvent) => {
      if (canvas.isInPage(event.target)) {
        if ((event.target as Element).closest('a, area') != null) {
          event.preventDefault();
          event.stopPropagation();
        }

        arranger.clearRefusal();

        if (!canvas.hasOwnSelection(event.target)) {
          this._select(canvas.partAround(event.target)?.addressSignal(), isAdding(event));
        }
      }
    };

    const onKeydown = (event: KeyboardEvent) => {
      if (!event.defaultPrevented && !isDbxEditorTypingTarget(event.target)) {
        const part = event.key === 'Enter' || event.key === ' ' ? canvas.partOf(event.target) : undefined;
        const moveKey = dbxEditorMoveKeyOf(event);
        const moved = moveKey == null ? undefined : canvas.sectionAround(event.target)?.addressSignal();
        const shelfKey = document.getSelection()?.toString() ? undefined : dbxEditorShelfKeyOf(event); // selected text is what is cut
        const held = shelfKey === 'hold' ? canvas.sectionAround(event.target)?.addressSignal() : undefined;
        const putAt = shelfKey === 'put' && arranger.heldSignal().length > 0 ? canvas.partAround(event.target)?.addressSignal() : undefined;

        if (part != null) {
          event.preventDefault();
          this._select(part.addressSignal(), isAdding(event));
        } else if (moveKey != null && moved != null) {
          event.preventDefault();

          if (!event.repeat) {
            void arranger.moveBy(moved, moveKey.direction, moveKey.isSameLevel);
          }
        } else if (held != null) {
          event.preventDefault();
          arranger.hold(held);
        } else if (putAt != null) {
          event.preventDefault();

          if (!event.repeat) {
            void arranger.putHeld(putAt);
          }
        }
      }
    };

    // going onto the grip of a section does not leave the section. During a drag only the dragged one is marked
    const onPointerOver = (event: Event) => {
      if (!arranger.isDragging() && !isDbxEditorMark(event.target)) {
        const part = canvas.partAround(event.target);
        canvas.setHovered(part?.addressSignal(), part?.element);
      }
    };
    const onPointerLeave = () => canvas.setHovered(undefined);

    // the tools are no part of the page, so they do not change which one of a thing counts that is drawn twice
    const onUse = (event: Event) => {
      if (canvas.partAround(event.target) != null) {
        canvas.setUsed(event.target as Element);
      }
    };
    const useEvents = ['pointerdown', 'focusin'];
    const useOptions = { capture: true, passive: true };

    // in the capture phase, since a link of the page may listen on itself
    element.addEventListener('click', onClick, { capture: true });
    element.addEventListener('keydown', onKeydown);
    zone.runOutsideAngular(() => {
      element.addEventListener('pointerover', onPointerOver, { passive: true });
      element.addEventListener('pointerleave', onPointerLeave, { passive: true });
      useEvents.forEach((x) => element.addEventListener(x, onUse, useOptions));
    });

    clean(() => {
      element.removeEventListener('click', onClick, { capture: true });
      element.removeEventListener('keydown', onKeydown);
      element.removeEventListener('pointerover', onPointerOver);
      element.removeEventListener('pointerleave', onPointerLeave);
      useEvents.forEach((x) => element.removeEventListener(x, onUse, useOptions));
    });
  }

  /**
   * Marks for a moment what is changed here, and what somebody else changed.
   */
  private _markTouched(): void {
    const mark = (places$: Observable<readonly DbxEditorAddress[]>, setMarked: (addresses: readonly DbxEditorAddress[]) => void) => {
      let timer: ReturnType<typeof setTimeout> | undefined;

      cleanSubscription(
        places$.subscribe((places) => {
          clearTimeout(timer);
          // both, since something new is not drawn yet, and a change may name a place inside of what is drawn as one element
          setMarked(places.flatMap((x) => [x, this._canvas.drawnAddressOf(x) ?? x]));
          timer = setTimeout(() => setMarked([]), DBX_EDITOR_TOUCHED_TIME);
        })
      );
      clean(() => clearTimeout(timer));
    };

    mark(this.session.touched$, (x) => this._canvas.setTouched(x));
    mark(this.session.news$.pipe(map((x) => x.at)), (x) => this._canvas.setNews(x));
  }
}
