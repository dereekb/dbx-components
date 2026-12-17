import { type Transition } from '@uirouter/core';
import { type Maybe } from '@dereekb/util';

/**
 * Whether the transition's redirect chain began with a URL sync, such as a deep link, a refresh, back/forward, or `urlService.url()`.
 *
 * @param transition - Transition to check.
 * @returns True when the first transition of the chain came from the URL.
 */
export function isUrlSourcedAuthTransition(transition: Transition): boolean {
  return transition.originalTransition().options().source === 'url';
}

/**
 * Returns the in-app URL the user asked for at the start of the transition's redirect chain.
 *
 * - When the chain began with a URL sync, this is the browser URL (`urlService.url()`). The browser URL stays the requested URL through every redirect and lazy-load retry until the chain succeeds, and it keeps undeclared query params and the hash.
 * - Otherwise this is the first transition's target state URL, formatted with its params.
 *
 * The result is not sanitized; pass it through {@link toSafeAuthReturnUrl} (as {@link DbxAppAuthReturnUrlService.set} does).
 *
 * @param transition - Transition being redirected.
 * @returns The requested URL, or undefined when the target state has no URL.
 */
export function authTransitionRequestedUrl(transition: Transition): Maybe<string> {
  const original = transition.originalTransition();
  let result: Maybe<string>;

  if (original.options().source === 'url') {
    result = transition.router.urlService.url();
  } else {
    result = original.$to()?.navigable?.url?.format(original.params()) ?? undefined;
  }

  return result;
}

/**
 * Reads the raw return URL param from a transition.
 *
 * Reads the transition's params first. When the param is absent there and the chain began with a URL sync, falls back to the browser URL's query, which covers a cold boot where the matched state (such as a lazy future state) does not declare the param.
 *
 * The result is not sanitized.
 *
 * @param transition - Transition to read from.
 * @param paramName - Name of the return URL param.
 * @returns The raw param value, if any.
 */
export function readAuthTransitionReturnUrlParam(transition: Transition, paramName: string): unknown {
  let result: unknown = (transition.params() as Record<string, unknown>)[paramName];

  if (result == null && isUrlSourcedAuthTransition(transition)) {
    result = transition.router.urlService.search()[paramName];
  }

  return result;
}
