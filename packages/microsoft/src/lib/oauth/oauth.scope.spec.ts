import { describe, expect, it } from 'vitest';
import { isMicrosoftGraphReadOnlyScope, KNOWN_MICROSOFT_GRAPH_SCOPES, microsoftGraphScopesFromScopeString, normalizeMicrosoftGraphScope, normalizeMicrosoftGraphScopes } from './oauth.scope';

describe('normalizeMicrosoftGraphScope()', () => {
  it('strips the graph resource prefix', () => {
    expect(normalizeMicrosoftGraphScope('https://graph.microsoft.com/Mail.Read')).toBe('Mail.Read');
  });

  it('maps a known scope to its canonical casing', () => {
    expect(normalizeMicrosoftGraphScope('mail.readwrite')).toBe('Mail.ReadWrite');
    expect(normalizeMicrosoftGraphScope('HTTPS://GRAPH.MICROSOFT.COM/files.read.all')).toBe('Files.Read.All');
  });

  it('keeps an unknown scope as given', () => {
    expect(normalizeMicrosoftGraphScope('Custom.Scope')).toBe('Custom.Scope');
  });
});

describe('normalizeMicrosoftGraphScopes()', () => {
  it('dedupes after normalising, keeping first-seen order', () => {
    expect(normalizeMicrosoftGraphScopes(['mail.read', 'User.Read', 'https://graph.microsoft.com/Mail.Read', ''])).toEqual(['Mail.Read', 'User.Read']);
  });
});

describe('microsoftGraphScopesFromScopeString()', () => {
  it('normalises, drops the OIDC scopes and dedupes', () => {
    expect(microsoftGraphScopesFromScopeString('https://graph.microsoft.com/User.Read https://graph.microsoft.com/Mail.Read openid profile email offline_access mail.read')).toEqual(['User.Read', 'Mail.Read']);
  });

  it('returns an empty list for no scope string', () => {
    expect(microsoftGraphScopesFromScopeString(undefined)).toEqual([]);
  });
});

describe('isMicrosoftGraphReadOnlyScope()', () => {
  const READ_ONLY_SCOPES = ['User.Read', 'ChannelMessage.Read.All', 'channelmessage.read.all', 'https://graph.microsoft.com/ChannelMessage.Read.All', 'Chat.ReadBasic', 'Mail.Read.Shared', 'Files.Read.All', 'TeamsAppInstallation.ReadForUser', 'openid', 'offline_access'];
  const NOT_READ_ONLY_SCOPES = [
    'Mail.ReadWrite',
    'Mail.Send',
    'ChannelMessage.Send',
    'ChannelMessage.ReadWrite',
    'Calendars.ReadWrite.Shared',
    'MailboxSettings.ReadWrite',
    'Sites.Manage.All',
    'Sites.FullControl.All',
    'Directory.AccessAsUser.All',
    'Sites.Selected',
    'Chat.Create',
    'TeamsAppInstallation.ReadWriteForUser',
    '.default',
    'https://outlook.office.com/Mail.Read'
  ];

  READ_ONLY_SCOPES.forEach((scope) => {
    it(`returns true for ${scope}`, () => {
      expect(isMicrosoftGraphReadOnlyScope(scope)).toBe(true);
    });
  });

  NOT_READ_ONLY_SCOPES.forEach((scope) => {
    it(`returns false for ${scope}`, () => {
      expect(isMicrosoftGraphReadOnlyScope(scope)).toBe(false);
    });
  });

  it('treats every scope of the default Read set as read-only', () => {
    ['User.Read', 'Mail.Read', 'Calendars.Read', 'Files.Read.All', 'Sites.Read.All'].forEach((scope) => {
      expect(isMicrosoftGraphReadOnlyScope(scope)).toBe(true);
    });
  });

  it('treats every known ReadWrite or Send scope as not read-only', () => {
    const writeScopes = KNOWN_MICROSOFT_GRAPH_SCOPES.filter((scope) => {
      const operation = scope.split('.')[1];
      return operation === 'ReadWrite' || operation === 'Send';
    });

    expect(writeScopes.length).toBeGreaterThan(0);

    writeScopes.forEach((scope) => {
      expect(isMicrosoftGraphReadOnlyScope(scope)).toBe(false);
    });
  });
});
