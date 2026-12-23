/**
 * Where this package reports what it cannot throw, such as a subscription Twitch revoked.
 *
 * Both `console` and a NestJS `Logger` fit.
 */
export interface TwitchLogger {
  readonly log: (message: string) => void;
  readonly warn: (message: string) => void;
  readonly error: (message: string) => void;
}

/**
 * The query parameters of Twitch's OAuth requests that carry credentials.
 */
const TWITCH_SECRET_QUERY_PARAM_REGEX = /\b(client_secret|refresh_token|access_token|device_code|code|token)=[^&\s"']+/gi;

/**
 * Removes credentials from a message.
 *
 * Twurple's HTTP errors quote the full request URL, and Twitch takes the client secret and the refresh token as query
 * parameters, so a failed login or refresh would otherwise print both.
 *
 * @param message - The message to clean.
 * @returns The message with each credential replaced by `[redacted]`.
 */
export function redactTwitchSecrets(message: string): string {
  return message.replaceAll(TWITCH_SECRET_QUERY_PARAM_REGEX, '$1=[redacted]');
}

/**
 * Reads the message of a thrown value, without any credentials it quotes.
 *
 * @param error - The thrown value.
 * @returns The cleaned message.
 */
export function twitchErrorMessage(error: unknown): string {
  return redactTwitchSecrets(error instanceof Error ? error.message : String(error));
}
