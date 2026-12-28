import { afterEveryRender, DOCUMENT, effect, EnvironmentInjector, inject, untracked } from '@angular/core';
import { clean } from '@dereekb/dbx-core';
import { type Maybe } from '@dereekb/util';
import { type DbxEditorAddress } from './editor';
import { type DbxEditorCanvas } from './editor.canvas';
import { type DbxEditorSession } from './editor.session';

/**
 * What had the focus last in an editor.
 */
interface DbxEditorLastFocus {
  readonly element: HTMLElement;
  /**
   * The thing it stood for, or was in.
   */
  readonly address: Maybe<DbxEditorAddress>;
  readonly isInPanel: boolean;
  /**
   * What was selected then.
   */
  readonly selected: Maybe<DbxEditorAddress>;
  /**
   * Whether it was seen disabled since. A browser takes the focus from a button that is disabled while it works.
   */
  readonly wasDisabled?: Maybe<boolean>;
}

/**
 * Input of {@link keepDbxEditorFocus}.
 */
export interface KeepDbxEditorFocusConfig {
  /**
   * The element of the editor.
   */
  readonly element: HTMLElement;
  readonly canvas: DbxEditorCanvas;
  readonly session: DbxEditorSession;
}

/**
 * Gives the focus back when a render took it, so that the next key reaches what somebody is working on and not nothing.
 *
 * - An element that was moved, or that is no longer disabled, has it again.
 * - When it is gone, the thing it stood for has it, if that is still drawn.
 * - When it was in the panel and the same thing is selected as before, the panel has it. So Tab goes on at the tools.
 * - Otherwise what is selected has it, or what holds that, or the page.
 *
 * Somebody who presses beside everything takes the focus away on purpose, and nothing gives it back.
 *
 * Call it in an injection context.
 *
 * @param config - The editor.
 */
export function keepDbxEditorFocus(config: KeepDbxEditorFocusConfig): void {
  const { element: editorElement, canvas, session } = config;
  const document = inject(DOCUMENT);
  let last: Maybe<DbxEditorLastFocus>;
  /**
   * Whether `last` had the focus when the render began.
   */
  let hadFocus = false;

  const mainAddress = () => session.selectionSignal().at(-1)?.address;

  const remember = (target: Maybe<Element>) => {
    last = target instanceof HTMLElement && editorElement.contains(target) ? { element: target, address: canvas.partAround(target)?.addressSignal(), isInPanel: canvas.isInPanel(target), selected: mainAddress() } : undefined;
  };

  const onFocusIn = (event: FocusEvent) => remember(event.target as Element);

  // by now a press beside everything has taken the focus away. Some browsers give none to a button that is pressed
  const onClick = (event: MouseEvent) => {
    if (canvas.hasNoFocus()) {
      remember((event.target as Maybe<Element>)?.closest?.('button'));
    }
  };

  const giveBack = ({ address: lastAddress, isInPanel, selected }: DbxEditorLastFocus) => {
    const main = mainAddress();
    const address = lastAddress == null ? undefined : session.nodeOf(lastAddress)?.address; // a move may have changed it

    if (address != null && canvas.elementOf(address) != null) {
      canvas.focusOn(address);
    } else if (isInPanel && selected === main) {
      canvas.focusOnPanel();
    } else {
      canvas.focusOn(main);
    }
  };

  // in the root, so it runs before anything is drawn. An element that is moved is still where it was, and loses the focus right after
  const beforeRender = effect(
    () => {
      session.documentSignal();
      session.selectionSignal();
      untracked(() => (hadFocus = last?.element === document.activeElement));
    },
    { injector: inject(EnvironmentInjector) }
  );

  afterEveryRender({
    read: () => {
      const hadFocusBefore = hadFocus;
      hadFocus = false;

      if (last?.element.isConnected && last.element.matches(':disabled')) {
        last = { ...last, wasDisabled: true };
      } else if (last != null && canvas.hasNoFocus()) {
        const lost = last;
        const isGone = !lost.element.isConnected;

        if (!isGone && (lost.wasDisabled || hadFocusBefore)) {
          lost.element.focus({ preventScroll: true });
        }

        if ((isGone || hadFocusBefore) && canvas.hasNoFocus()) {
          last = undefined;
          giveBack(lost);
        }
      }
    }
  });

  document.addEventListener('focusin', onFocusIn, { capture: true });
  document.addEventListener('click', onClick, { capture: true });

  clean(() => {
    beforeRender.destroy();
    document.removeEventListener('focusin', onFocusIn, { capture: true });
    document.removeEventListener('click', onClick, { capture: true });
  });
}
