import { describe, expect, it } from 'vitest';
import { type Transition } from '@uirouter/core';
import { authTransitionRequestedUrl, readAuthTransitionReturnUrlParam } from './return.url';

interface FakeTransitionConfig {
  readonly source?: string;
  readonly params?: Record<string, unknown>;
  readonly url?: string;
  readonly search?: Record<string, unknown>;
  readonly format?: (params: Record<string, unknown>) => string;
  readonly original?: Transition;
}

function fakeTransition(config: FakeTransitionConfig): Transition {
  const { source = 'sref', params = {}, url = '/', search = {}, format } = config;

  const transition = {
    options: () => ({ source }),
    params: () => params,
    $to: () => ({ navigable: format ? { url: { format } } : undefined }),
    router: { urlService: { url: () => url, search: () => search } }
  } as unknown as Transition & { originalTransition: () => Transition };

  transition.originalTransition = () => config.original ?? transition;
  return transition;
}

describe('authTransitionRequestedUrl()', () => {
  it('should return the browser URL for a URL-sourced transition', () => {
    const transition = fakeTransition({ source: 'url', url: '/app/item/42?tab=x#top', format: () => '/app' });
    expect(authTransitionRequestedUrl(transition)).toBe('/app/item/42?tab=x#top');
  });

  it('should return the browser URL for a redirect whose original transition was URL-sourced', () => {
    const original = fakeTransition({ source: 'url' });
    const transition = fakeTransition({ source: 'redirect', url: '/lazy/thing/9?x=1', original, format: () => '/login' });
    expect(authTransitionRequestedUrl(transition)).toBe('/lazy/thing/9?x=1');
  });

  it('should format the original target state URL for a non-URL transition', () => {
    const original = fakeTransition({ source: 'sref', params: { id: '7' }, format: (params) => `/app/item/${params['id'] as string}` });
    const transition = fakeTransition({ source: 'redirect', url: '/somewhere/else', original });
    expect(authTransitionRequestedUrl(transition)).toBe('/app/item/7');
  });

  it('should return undefined when the target state has no URL', () => {
    const transition = fakeTransition({ source: 'sref' });
    expect(authTransitionRequestedUrl(transition)).toBeUndefined();
  });
});

describe('readAuthTransitionReturnUrlParam()', () => {
  it('should read the param from the transition params', () => {
    const transition = fakeTransition({ source: 'sref', params: { target: '/a' }, search: { target: '/b' } });
    expect(readAuthTransitionReturnUrlParam(transition, 'target')).toBe('/a');
  });

  it('should fall back to the browser URL query for a URL-sourced transition', () => {
    const transition = fakeTransition({ source: 'url', params: {}, search: { target: '/b' } });
    expect(readAuthTransitionReturnUrlParam(transition, 'target')).toBe('/b');
  });

  it('should not read the browser URL query for a non-URL transition', () => {
    const transition = fakeTransition({ source: 'sref', params: {}, search: { target: '/b' } });
    expect(readAuthTransitionReturnUrlParam(transition, 'target')).toBeUndefined();
  });
});
