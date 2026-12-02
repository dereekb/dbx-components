import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runDbxFirebaseAuthBeforeLogOutHooks, type DbxFirebaseAuthBeforeLogOutHook } from './firebase.auth.service';

describe('runDbxFirebaseAuthBeforeLogOutHooks()', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('should run the hooks in parallel with the context', async () => {
    const started: string[] = [];
    const a: DbxFirebaseAuthBeforeLogOutHook = async (context) => {
      started.push(`a:${context.uid}`);
      await new Promise((resolve) => setTimeout(resolve, 100));
    };
    const b: DbxFirebaseAuthBeforeLogOutHook = async (context) => {
      started.push(`b:${context.uid}`);
      await new Promise((resolve) => setTimeout(resolve, 100));
    };

    const result = runDbxFirebaseAuthBeforeLogOutHooks([a, b], { uid: 'u1' }, 1000);
    await vi.advanceTimersByTimeAsync(0);
    expect(started).toEqual(['a:u1', 'b:u1']);

    let done = false;
    void result.then(() => (done = true));
    await vi.advanceTimersByTimeAsync(100);
    expect(done).toBe(true);
  });

  it('should cut a slow hook at the timeout', async () => {
    const slow: DbxFirebaseAuthBeforeLogOutHook = () => new Promise(() => undefined);
    let done = false;

    void runDbxFirebaseAuthBeforeLogOutHooks([slow], { uid: 'u1' }, 500).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(499);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
  });

  it('should not block on a throwing hook', async () => {
    const throwing: DbxFirebaseAuthBeforeLogOutHook = () => {
      throw new Error('fail');
    };
    const rejecting: DbxFirebaseAuthBeforeLogOutHook = () => Promise.reject(new Error('fail'));
    const ok = vi.fn(() => Promise.resolve());

    const result = runDbxFirebaseAuthBeforeLogOutHooks([throwing, rejecting, ok], { uid: undefined }, 500);
    await vi.advanceTimersByTimeAsync(0);
    await expect(result).resolves.toBeUndefined();
    expect(ok).toHaveBeenCalledTimes(1);
  });

  it('should resolve immediately with no hooks', async () => {
    await expect(runDbxFirebaseAuthBeforeLogOutHooks([], { uid: 'u1' })).resolves.toBeUndefined();
  });
});
