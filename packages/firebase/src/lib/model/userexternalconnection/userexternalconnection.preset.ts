import { type Maybe } from '@dereekb/util';
import { type UserExternalConnectionCapability } from './userexternalconnection.id';

// MARK: Scope Preset
/**
 * Key that identifies a {@link UserExternalConnectionScopePreset} within one provider, e.g. `read` or `readwrite`.
 *
 * Carried through the connect `state` and the `readAuthorizeState` callable, so keep it short.
 */
export type UserExternalConnectionScopePresetKey = string;

/**
 * A named set of scopes a user picks from when connecting a provider — "Read" or "Read + Write".
 *
 * A provider with presets is connected with exactly one of them: the chosen preset decides which
 * scopes the authorize request asks for, and the connection then records what the provider actually
 * granted. A grant WIDER than the preset is refused unless the provider policy's `onOverGrant` is `allow`, or
 * every extra scope is one the policy tolerates (`allowedExtraScopes`). Switching presets is a reconnect.
 */
export interface UserExternalConnectionScopePreset {
  /**
   * Stable key for this preset, unique within the provider.
   */
  readonly key: UserExternalConnectionScopePresetKey;
  /**
   * Short human-readable label, e.g. `Read + Write`. Shown on the connect and switch actions.
   */
  readonly label: string;
  /**
   * Optional longer description of what the preset lets the app do.
   */
  readonly description?: Maybe<string>;
  /**
   * The provider scopes this preset requests.
   */
  readonly scopes: readonly UserExternalConnectionCapability[];
}

/**
 * Input for {@link userExternalConnectionScopePresetForCapabilities}.
 */
export interface UserExternalConnectionScopePresetForCapabilitiesInput {
  /**
   * The provider's presets.
   */
  readonly presets: Maybe<readonly UserExternalConnectionScopePreset[]>;
  /**
   * The capabilities the connection holds (an entry's `ca`).
   */
  readonly capabilities: Maybe<readonly UserExternalConnectionCapability[]>;
}

/**
 * Returns the largest preset whose scopes the connection's capabilities fully cover — the "current
 * access" a connected row shows.
 *
 * "Largest" is by scope count; on a tie the earlier preset wins. Returns undefined when no preset is
 * fully covered (or there are no presets / capabilities).
 *
 * @param input - The presets and the granted capabilities.
 * @returns The covered preset with the most scopes, if any.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function userExternalConnectionScopePresetForCapabilities(input: UserExternalConnectionScopePresetForCapabilitiesInput): Maybe<UserExternalConnectionScopePreset> {
  const { presets, capabilities } = input;
  let result: Maybe<UserExternalConnectionScopePreset>;

  if (presets?.length && capabilities?.length) {
    const granted = new Set(capabilities);

    for (const preset of presets) {
      if (preset.scopes.every((scope) => granted.has(scope)) && (!result || preset.scopes.length > result.scopes.length)) {
        result = preset;
      }
    }
  }

  return result;
}

// MARK: Microsoft
/**
 * The Microsoft Graph delegated scopes the default "Read" preset requests, in their canonical casing.
 *
 * A custom Microsoft preset should use canonical Graph scope casing too (`Mail.Read`, not `mail.read`): the
 * connect's over-grant check and the mint's ceiling check compare scopes exactly after normalization.
 *
 * Plain strings rather than `@dereekb/microsoft` constants, so the server model and the Angular UI need
 * no dependency on the Microsoft package to declare or render the presets.
 *
 * `Tasks.Read` reads the Planner tasks and plans the user can see — msgraph-cli `planner`.
 */
export const MICROSOFT_GRAPH_READ_SCOPES: readonly UserExternalConnectionCapability[] = ['User.Read', 'Mail.Read', 'Calendars.Read', 'Files.Read.All', 'Sites.Read.All', 'Tasks.Read'];

/**
 * The Microsoft Graph delegated scopes the default "Read + Write" preset requests: the read set plus
 * the mail, calendar and files write scopes, sending mail, mailbox settings, the mail of shared
 * mailboxes the user holds Exchange permissions on, automatic replies, and Teams access (joined teams
 * and their channels, reading/sending/deleting chat messages, posting channel messages, and presence).
 *
 * Every scope here is one a user may consent to without an administrator (per the Graph permissions
 * reference — https://learn.microsoft.com/en-us/graph/permissions-reference), so connecting never
 * needs admin, and so never tenant-wide, consent. That is why `ChannelMessage.Read.All` and
 * `ChannelMessage.ReadWrite` (admin consent required) are left out. An organization that wants channel
 * reads grants `ChannelMessage.Read.All` tenant-wide, and the app tolerates it with the provider policy's
 * `allowedExtraScopes` (see `@dereekb/microsoft` SETUP.md). Editing or deleting channel messages
 * (`ChannelMessage.ReadWrite`) needs a custom preset that requests it. A tenant's own consent policy can
 * still demand approval.
 */
export const MICROSOFT_GRAPH_READ_WRITE_SCOPES: readonly UserExternalConnectionCapability[] = [
  ...MICROSOFT_GRAPH_READ_SCOPES,
  'Mail.ReadWrite',
  'Mail.Send',
  'MailboxSettings.Read',
  'Mail.ReadWrite.Shared',
  'Mail.Send.Shared',
  'Calendars.ReadWrite',
  'Files.ReadWrite.All',
  'Team.ReadBasic.All',
  'Channel.ReadBasic.All',
  'Chat.Read',
  'Presence.Read',
  'MailboxSettings.ReadWrite',
  'Chat.ReadWrite',
  'ChannelMessage.Send'
];

/**
 * Key of the default Microsoft "Read" preset.
 */
export const MICROSOFT_READ_SCOPE_PRESET_KEY: UserExternalConnectionScopePresetKey = 'read';

/**
 * Key of the default Microsoft "Read + Write" preset.
 */
export const MICROSOFT_READ_WRITE_SCOPE_PRESET_KEY: UserExternalConnectionScopePresetKey = 'readwrite';

/**
 * The default Microsoft "Read" preset.
 */
export const MICROSOFT_READ_SCOPE_PRESET: UserExternalConnectionScopePreset = {
  key: MICROSOFT_READ_SCOPE_PRESET_KEY,
  label: 'Read',
  description: 'Read your profile, mail, calendar, files and Planner tasks.',
  scopes: MICROSOFT_GRAPH_READ_SCOPES
};

/**
 * The default Microsoft "Read + Write" preset.
 */
export const MICROSOFT_READ_WRITE_SCOPE_PRESET: UserExternalConnectionScopePreset = {
  key: MICROSOFT_READ_WRITE_SCOPE_PRESET_KEY,
  label: 'Read + Write',
  description: 'Read, change and send your mail (and shared mailboxes you can access), set automatic replies, change your calendar and files, read, send and delete Teams chat messages, post to Teams channels, and read your Planner tasks.',
  scopes: MICROSOFT_GRAPH_READ_WRITE_SCOPES
};

/**
 * The default scope presets a Microsoft connection is made with, smallest first.
 */
export const MICROSOFT_USER_EXTERNAL_CONNECTION_SCOPE_PRESETS: readonly UserExternalConnectionScopePreset[] = [MICROSOFT_READ_SCOPE_PRESET, MICROSOFT_READ_WRITE_SCOPE_PRESET];
