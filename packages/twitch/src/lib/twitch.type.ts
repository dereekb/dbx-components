/**
 * The client id of a Twitch developer application, from https://dev.twitch.tv/console/apps.
 */
export type TwitchClientId = string;

/**
 * The client secret of a Twitch developer application.
 */
export type TwitchClientSecret = string;

/**
 * A Twitch user access token, without the `Bearer ` / `OAuth ` prefix.
 */
export type TwitchAccessTokenString = string;

/**
 * A numeric Twitch user id. NOT the login or display name.
 */
export type TwitchUserId = string;

/**
 * The {@link TwitchUserId} of the user whose channel is acted on.
 */
export type TwitchBroadcasterId = TwitchUserId;

/**
 * The id (slug) of a clip.
 */
export type TwitchClipId = string;

/**
 * The id of a video, such as the VOD a clip is created from.
 */
export type TwitchVideoId = string;

/**
 * A Twitch OAuth scope, such as `user:read:chat`.
 *
 * @see https://dev.twitch.tv/docs/authentication/scopes/
 */
export type TwitchOAuthScope = string;

// MARK: Scopes
/**
 * Create, read and end polls. The broadcaster must be a Partner or Affiliate.
 */
export const TWITCH_POLL_SCOPES: readonly TwitchOAuthScope[] = ['channel:manage:polls'];

/**
 * Create, read, lock, resolve and cancel predictions. The broadcaster must be a Partner or Affiliate.
 */
export const TWITCH_PREDICTION_SCOPES: readonly TwitchOAuthScope[] = ['channel:manage:predictions'];

/**
 * Create a clip of a live stream. The broadcaster must be live.
 */
export const TWITCH_CLIP_SCOPES: readonly TwitchOAuthScope[] = ['clips:edit'];

/**
 * Create a clip from a VOD.
 *
 * Twitch needs only ONE of these: `channel:manage:clips` when the token's user is the broadcaster, or
 * `editor:manage:clips` when they are an editor of the broadcaster's channel.
 */
export const TWITCH_CLIP_FROM_VOD_SCOPES: readonly TwitchOAuthScope[] = ['channel:manage:clips', 'editor:manage:clips'];

/**
 * Read chat over EventSub. The token's user is the chat reader.
 */
export const TWITCH_CHAT_READ_SCOPES: readonly TwitchOAuthScope[] = ['user:read:chat'];

/**
 * The scopes each feature of this package needs.
 */
export const TWITCH_FEATURE_SCOPES = {
  polls: TWITCH_POLL_SCOPES,
  predictions: TWITCH_PREDICTION_SCOPES,
  clips: TWITCH_CLIP_SCOPES,
  'vod-clips': TWITCH_CLIP_FROM_VOD_SCOPES,
  chat: TWITCH_CHAT_READ_SCOPES
} as const satisfies Readonly<Record<string, readonly TwitchOAuthScope[]>>;

/**
 * A feature of this package that needs its own scopes.
 */
export type TwitchFeature = keyof typeof TWITCH_FEATURE_SCOPES;

/**
 * Every {@link TwitchFeature}.
 */
export const ALL_TWITCH_FEATURES = Object.keys(TWITCH_FEATURE_SCOPES) as readonly TwitchFeature[];

/**
 * Whether the input is a known {@link TwitchFeature}.
 *
 * @param value - The value to check.
 * @returns True when the value names a feature.
 */
export function isTwitchFeature(value: string): value is TwitchFeature {
  return (ALL_TWITCH_FEATURES as readonly string[]).includes(value);
}

/**
 * Returns the scopes a token needs to use the given features.
 *
 * @param features - The features to authorize. Defaults to all of them.
 * @returns The de-duplicated scopes.
 *
 * @example
 * ```ts
 * twitchScopesForFeatures(['polls', 'chat']); // ['channel:manage:polls', 'user:read:chat']
 * ```
 */
export function twitchScopesForFeatures(features: readonly TwitchFeature[] = ALL_TWITCH_FEATURES): TwitchOAuthScope[] {
  return Array.from(new Set(features.flatMap((feature) => TWITCH_FEATURE_SCOPES[feature])));
}
