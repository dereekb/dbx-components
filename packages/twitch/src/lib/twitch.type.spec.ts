import { describe, expect, it } from 'vitest';
import { ALL_TWITCH_FEATURES, isTwitchFeature, twitchScopesForFeatures } from './twitch.type';

describe('twitchScopesForFeatures()', () => {
  it('should return the scopes of the given features', () => {
    expect(twitchScopesForFeatures(['polls', 'chat'])).toEqual(['channel:manage:polls', 'user:read:chat']);
  });

  it('should default to every feature', () => {
    expect(twitchScopesForFeatures()).toEqual(['channel:manage:polls', 'channel:manage:predictions', 'clips:edit', 'channel:manage:clips', 'editor:manage:clips', 'user:read:chat']);
  });

  it('should not repeat a scope', () => {
    expect(twitchScopesForFeatures(['chat', 'chat'])).toEqual(['user:read:chat']);
  });
});

describe('isTwitchFeature()', () => {
  it('should only accept known features', () => {
    expect(ALL_TWITCH_FEATURES.every(isTwitchFeature)).toBe(true);
    expect(isTwitchFeature('whispers')).toBe(false);
  });
});
