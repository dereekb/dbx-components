import { type Renderer2 } from '@angular/core';
import { type Maybe } from '@dereekb/util';

/**
 * Sets an attribute, or takes it away again.
 */
export type SetDbxEditorAttributeFunction = (name: string, value: Maybe<string>) => void;

/**
 * Makes a function that sets attributes on an element of the page, and leaves alone every attribute the element has itself.
 *
 * It is no host binding, since one that is null would take away an attribute the app set.
 *
 * @param renderer - The renderer.
 * @param element - The element.
 * @returns Sets one attribute. None = it takes the attribute away, if it was set here.
 */
export function setDbxEditorAttributeFunction(renderer: Renderer2, element: Element): SetDbxEditorAttributeFunction {
  const ownAttributes = new Set<string>();

  return (name, value) => {
    if (value != null && (ownAttributes.has(name) || !element.hasAttribute(name))) {
      ownAttributes.add(name);
      renderer.setAttribute(element, name, value);
    } else if (value == null && ownAttributes.delete(name)) {
      renderer.removeAttribute(element, name);
    }
  };
}
