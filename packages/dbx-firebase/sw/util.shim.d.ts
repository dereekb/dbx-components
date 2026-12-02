/**
 * Worker-only stand-in for the `@dereekb/util` types push.worker.ts imports, so typechecking the service worker (lib webworker) does not
 * pull in the whole `@dereekb/util` source tree (which needs node and dom types). Keep in sync with `@dereekb/util`'s `Maybe`.
 */
export type Maybe<T> = T | null | undefined;
