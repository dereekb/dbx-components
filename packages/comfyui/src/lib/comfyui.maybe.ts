/**
 * A null/undefined value.
 */
// eslint-disable-next-line dereekb-util/prefer-maybe-type -- this package imports no @dereekb/* package (see eslint.config.mjs), so it declares the alias itself
export type MaybeNot = null | undefined;

/**
 * A value that might exist, or be null/undefined instead. The same type as `Maybe` of `@dereekb/util`; the package's index does not export it.
 */
export type Maybe<T> = T | MaybeNot;
