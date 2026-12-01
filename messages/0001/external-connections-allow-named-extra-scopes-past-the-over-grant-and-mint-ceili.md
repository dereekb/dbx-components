# External connections: allow named extra scopes past the over-grant and mint-ceiling checks

> Queue item: `external-connections-allow-named-extra-scopes-past-the-over-grant-and-mint-ceili`

## Context

HelloSubs wants `msgraph-cli` to read Teams channel messages (e.g. HelloSubs › Tech talk). That needs `ChannelMessage.Read.All`, a delegated Graph scope that only a tenant admin can consent to. The plan:
- A HelloSubs tenant admin grants **only that scope**, organization-wide (an `AllPrincipals` `oauth2PermissionGrant`).
- It is added to neither Microsoft preset.
- Entra then puts it into **every** token from the app.

Today that breaks every HelloSubs Microsoft connection, because both scope checks are exact allowlists:

1. **Connect over-grant check.** `AbstractUserExternalConnectionOAuthService.assertConnectGrantWithinRequest` refuses any connect or reconnect whose grant carries a scope the preset did not request (`onOverGrant: 'block'`, the default).
2. **Mint ceiling check.** `UserExternalConnectionTokenApiService._assertGrantWithinCeiling` returns 403 `..._SCOPE_FORBIDDEN_ERROR` (`excessScopes`) once the stored grant holds a scope outside the caller's ceiling. After each connection's next refresh, every mint would 403, and msgraph-cli would stop working entirely.

Both checks are deliberate and must keep their promises:
- **Connect:** a "Read" connect never silently becomes Read + Write.
- **Mint:** a `*-msgraph-read` login never hands out a write-capable token.

The gap: there is no way to say "this specific extra scope is expected and harmless". This plan adds that: an app-declared, **read-only**, normalized allowlist read by both checks.

### Codebase facts (verified at HEAD `5f1478f0b`; trust symbol names over line numbers)

**Policy** (`packages/firebase-server/model/src/lib/userexternalconnection/userexternalconnection.policy.ts`)
- `UserExternalConnectionProviderPolicy` is at :34-108. The `onOverGrant` JSDoc is at :94-107.
- `DEFAULT_USER_EXTERNAL_CONNECTION_PROVIDER_POLICY` (:118-126) is typed `Omit<Required<…>, 'providerType'>`, so a new optional field needs a default entry there.
- `UserExternalConnectionResolvedProviderPolicy` is at :141-150. `resolveUserExternalConnectionProviderPolicy` (:161-173) uses a `policy?.x ?? DEFAULT.x ?? <literal>` chain, so an explicit `null` falls back.
- The registry factory (:185-195) already refuses one dangerous combination at construction (`adminOnly && signIn`). That is the precedent for failing at startup.

**Connect check** (`oauth/userexternalconnection.oauth.service.ts`)
- `normalizeUserExternalConnectionProviderScopes(oauthService, scopes)` (:376-378) is `unique(oauthService?.normalizeScopes ? … : [...scopes])`. Both checks already use it.
- `normalizeScopes?` is an optional PROVIDER hook (:583-594), PUBLIC because the mint reaches it through the registry.
- `assertConnectGrantWithinRequest` is at :646-678. It compares normalized granted against normalized requested with `excludeValuesFromArray`. It only checks when `this.policy.onOverGrant === 'block'` and both lists are non-empty, then throws `userExternalConnectionOverGrantedError({ providerType, scopePreset, requestedScopes, grantedScopes, extraScopes })`.
- Its one call site is the connect branch of `handleCallback` (:952), before the refresh-token carry-forward. The `policy` getter (:784) resolves through the injected `userExternalConnectionProviderPolicyRegistry` (:446).

**OAuth provider registry** (`oauth/userexternalconnection.oauth.registry.ts`)
- `userExternalConnectionOAuthProviderRegistry(services)` (:41-71) receives **every** mounted service at startup and already throws on a duplicate provider type.
- Specs call it with object-literal fakes (`{ providerType } as AbstractUserExternalConnectionOAuthService`) in the policy, refresh, registry and token specs.

**Mint** (`token/userexternalconnection.token.service.ts`)
- `policy` is resolved at :191 but not passed to `_assertGrantWithinCeiling` (:260-284).
- That check refuses `scopes == null` (unknown grant) and any normalized scope missing from `new Set(ceiling)`.
- `_ceilingForCaller` (:296-317) refuses an OIDC caller holding none of the mapped scopes. A non-OIDC caller, or a provider with no `providerScopes` entry, has no ceiling.
- The class JSDoc "Scope ceilings" is at :131-144. The config JSDoc is at `token/userexternalconnection.token.config.ts:51-73` and `:112-121`. The error code JSDoc is at `packages/firebase/src/lib/model/userexternalconnection/userexternalconnection.token.ts:63-69`.

**Refresh widens silently.**
- The reader's refresh merges `scopes: refreshed.scopes ?? previous.scopes` (`userexternalconnection.private.ts:326-339`).
- The write sets `ca` from the credentials (`userexternalconnection.action.server.ts:575-620`, `…/firebase/…/userexternalconnection.util.ts:149`).
- There is no refresh-time check. The mint reads (and maybe refreshes) at :218, *before* the ceiling check at :221, so a widened grant is judged by the same mint that refreshed it.

**UI label still holds.**
- `userExternalConnectionScopePresetForCapabilities` (`packages/firebase/…/userexternalconnection.preset.ts:65-80`) returns the largest preset whose scopes are all in `ca`. It is a superset test, so extra capabilities never change the label.
- It is fed raw `ca` at `packages/dbx-firebase/src/lib/modules/externalconnection/service/externalconnection.ts:643`, which works because the server stores canonical scopes.
- **No UI change is needed.** A spec pins it (Phase 6).

**Microsoft scopes** (`packages/microsoft/src/lib/oauth/oauth.scope.ts`)
- `normalizeMicrosoftGraphScope` (:86-94) trims the scope, strips the Graph prefix, and re-cases **known** scopes. Known means `KNOWN_MICROSOFT_GRAPH_SCOPES` (:28-63) plus the OIDC scopes.
- `ChannelMessage.Read.All` is known (:60), so every spelling of it canonicalizes. Unknown scopes keep the caller's casing.
- `normalizeMicrosoftGraphScopes` does not drop OIDC scopes. `microsoftGraphScopesFromScopeString` does, so a stored grant never holds them.
- `MICROSOFT_GRAPH_ADMIN_CONSENT_SCOPES` (:130-139) and `isMicrosoftGraphAdminConsentScope` (:149) exist. There is **no** read/write classifier anywhere.
- The known list's operations (the second dot-segment) are `Read`, `ReadBasic`, `ReadWrite` and `Send`.
- The constant `MICROSOFT_GRAPH_CHANNEL_MESSAGE_READ_SCOPE = 'ChannelMessage.Read.All'` is at `packages/microsoft/src/lib/graph/graph.teams.api.ts:21`.

**Microsoft adapter** (`packages/firebase-server/microsoft/src/lib/microsoft.oauth.connection.service.ts`)
- `normalizeScopes` is `normalizeMicrosoftGraphScopes` (:190).
- `requestedScopesForScopePreset` always adds `User.Read` (:156-158).
- The class JSDoc's over-grant bullet is at :118-120.

**msgraph-cli works once the token carries the scope. No code change is needed for that.**
- Scopes come from the minted bundle's `scopes`, which are the stored `credentials.scopes`.
- `auth show` reports `adminConsent[].available` via `isMicrosoftGraphScopeGranted` (`packages/microsoft/cli/src/lib/util/admin.consent.ts:136-138`).
- `teams channel messages … --replies` is refused before Graph (`ADMIN_CONSENT_REQUIRED`) only when the token lists scopes and lacks `ChannelMessage.Read.All` (:76). `--replies` needs no extra scope.
- A CLI's **cached** token keeps its old scopes until it is minted again.
- The runtime copy that will be stale is at:
  - `admin.consent.ts:11-13` and `:55-57`;
  - `util/output.ts:62` ("a scope outside every preset cannot be minted") and `:64`;
  - `commands/teams.command.ts:444`.
  - Specs assert the phrase `'neither standard preset'` (`admin.consent.spec.ts:40,60`). `msgraph.cli.spec.ts:212` covers `msGraphCliScopeDeniedSuggestion`.

**Demo**
- The Microsoft policy is at `apps/demo-api/src/app/common/model/userexternalconnection/userexternalconnection.module.ts:125-138` (`tokenExport`, `adminOnly`, `unique`, `onOverGrant: 'block'`). Each value is stated with a comment.
- The ceilings are `DEMO_EXTERNAL_CONNECTION_TOKEN_PROVIDER_SCOPES` (`apps/demo-api/src/app/server/externaltoken/externaltoken.module.ts:76-84`): read maps to `MICROSOFT_GRAPH_READ_SCOPES`, admin to `MICROSOFT_GRAPH_READ_WRITE_SCOPES`.
- demo-api already depends on `@dereekb/microsoft`.

**Docs ownership and gates**
- **msgraph-cli ref:** owned here (`packages/microsoft/refs/msgraph-cli/REF.md` plus `references/teams.md`, declared in `packages/microsoft/package.json` `dbxClaude.refs`).
- **Refs 23 `dbx-external-connection` and 28 `external-connection-token`:** live in the **dbx-claude repo** (`capability/hint/refs/…`). Neither mentions `onOverGrant` today. The precedent for updating them is a separate queue item that commits cross-repo (`update-dbx-claude-refs-external-connection-token-and-dbx-external-connection-for`, dbx-claude `a34d7abb`).
- **Do not hand-edit `VERSION_MIGRATION.md`.** This project's marker has `migrationNotes: {}`, so the `block-migration-doc` hook gates writes to it and the commit gate holds a `feat` commit until `dbx-claude-log` `migrationNotes` is declared.
- **`packages/microsoft/README.md:29` contradicts `SETUP.md:23`.** The README says to press "Grant admin consent for <tenant>"; SETUP.md says "do not press it". Both lines came from the same commit, `7d5e1fe35`.

### Microsoft facts (Microsoft Learn, fetched 2026-11-30; see Sources)

- **Ways to grant tenant-wide consent for a delegated scope:**
  - The portal's **Grant admin consent** button covers every permission configured on the registration.
  - The v1 `/adminconsent` URL has no `scope`. The v2 `/v2.0/adminconsent` requires `scope` and a registered `redirect_uri`.
  - **Graph `POST /oauth2PermissionGrants` or PowerShell `New-MgOauth2PermissionGrant` grant exactly the scopes listed.**
- **`POST /oauth2PermissionGrants` body:**
  - `clientId` is the **object id of the client's service principal** (not the appId).
  - `resourceId` is the object id of the resource's (Microsoft Graph's) service principal.
  - `consentType` is `AllPrincipals`.
  - `scope` is a space-separated list of claim values with no resource prefix.
  - The least privilege needed is `DelegatedPermissionGrant.ReadWrite.All`.
- **Roles that can grant tenant-wide consent:** Privileged Role Administrator for any permission. Cloud Application Administrator, Application Administrator or AI Administrator for any permission except Graph *application* permissions, so they suffice for a delegated Graph scope.
- **`ChannelMessage.Read.All` (delegated)** needs admin consent. It "allows an app to read a channel's messages in Microsoft Teams, on behalf of the signed-in user."
- **Listing channel messages and their replies:** the least-privileged delegated permission is `ChannelMessage.Read.All`; the higher ones are `Group.Read.All` and `Group.ReadWrite.All`.
- **Not verified:** whether a second `AllPrincipals` grant for the same client and resource can be created, or whether the existing grant's `scope` must be PATCHed. The implementer checks the `oauth2permissiongrant-update` page before writing that sentence (Phase 9).

## Design

### Policy: `allowedExtraScopes` (`userexternalconnection.policy.ts`)

Add the field to `UserExternalConnectionProviderPolicy`, after `onOverGrant`:

```ts
  /**
   * Provider scopes a grant may carry WITHOUT the connect having requested them, and without counting against a
   * token-mint ceiling. Defaults to none.
   *
   * For READ-ONLY scopes an organization grants tenant-wide. Microsoft Entra puts every consented Graph scope in
   * every token from the app, whatever a request names. So once a tenant admin grants one admin-consent-only scope
   * organization-wide (e.g. `ChannelMessage.Read.All`, so msgraph-cli can read Teams channel messages), every connect
   * carries it, and so does every connection's next refresh. Without this list the connect's over-grant check
   * ({@link onOverGrant}) refuses those connects, and the token mint refuses every connection whose grant then
   * reaches past the caller's ceiling (403 `USER_EXTERNAL_CONNECTION_TOKEN_SCOPE_FORBIDDEN_ERROR`).
   *
   * A listed scope:
   * - is never an over-grant: the connect's over-grant check ignores it;
   * - counts as inside every token-mint ceiling for this provider (`providerScopes`), so a read-only login can still
   *   mint a token that carries it.
   *
   * List READ-ONLY scopes only. A tolerated scope widens what every minted token can do, including one minted under
   * a read-only ceiling, so a write scope here would quietly break that ceiling. A provider that can classify scopes
   * (`isReadOnlyScope`; Microsoft can) stops the app at startup when an entry is not read-only. Other providers'
   * lists are trusted as declared.
   *
   * Compared after the provider's `normalizeScopes`, like the requested, granted and ceiling scopes. For Microsoft,
   * a scope outside `KNOWN_MICROSOFT_GRAPH_SCOPES` keeps its casing, so spell it as Entra does.
   *
   * Deploy the list BEFORE the organization grants the scope. If the grant comes first, every connect is refused, and
   * so is every mint once a connection's next refresh carries the scope.
   */
  readonly allowedExtraScopes?: Maybe<readonly UserExternalConnectionCapability[]>;
```

- **Import:** add `type UserExternalConnectionCapability` to the existing `@dereekb/firebase` type import.
- **Default:** `DEFAULT_USER_EXTERNAL_CONNECTION_PROVIDER_POLICY.allowedExtraScopes = []`. It is still "the restrictive option": tolerate nothing.
- **Resolved type:** `UserExternalConnectionResolvedProviderPolicy` gains `readonly allowedExtraScopes: readonly UserExternalConnectionCapability[]`.
- **Resolver:** `allowedExtraScopes: policy?.allowedExtraScopes ?? DEFAULT_USER_EXTERNAL_CONNECTION_PROVIDER_POLICY.allowedExtraScopes ?? []`. This is the same chain the other fields use, so an explicit `null` falls back to `[]`.
- **`onOverGrant` JSDoc:** add the sentence "A scope listed in {@link allowedExtraScopes} is never an over-grant."
- **Registry factory:** no change. The policy registry cannot see the provider's `normalizeScopes` or `isReadOnlyScope`, so validation happens where it can (below).

### Framework: connect check (`oauth/userexternalconnection.oauth.service.ts`)

In `assertConnectGrantWithinRequest`, read the policy once and exclude the tolerated scopes before deciding:

```ts
    const { onOverGrant, allowedExtraScopes } = this.policy;

    if (onOverGrant === 'block') {
      // … requested / granted unchanged …
      if (requested?.length && granted?.length) {
        const requestedScopes = normalizeUserExternalConnectionProviderScopes(this, requested);
        const grantedScopes = normalizeUserExternalConnectionProviderScopes(this, granted);
        // a scope the policy tolerates (e.g. an organization's tenant-wide read-only grant) is never an over-grant
        const toleratedScopes = normalizeUserExternalConnectionProviderScopes(this, allowedExtraScopes);
        const extraScopes = excludeValuesFromArray(grantedScopes, [...requestedScopes, ...toleratedScopes]);
        // … refusal unchanged …
```

- **Error data shape is unchanged.** `extraScopes` now lists only **untolerated** extras, and so does the `warn` log. `requestedScopes` stays what was requested.
- **Method JSDoc:** add "Scopes the policy tolerates (`allowedExtraScopes`) are never counted as extra."
- **Everything else is unchanged.** The connect still stores the full grant, tolerated scopes included, so `ca` shows it and the minted bundle carries it to msgraph-cli.

### Framework: read-only guard (new provider hook, assertion, registry call)

1. **New optional PROVIDER hook on `AbstractUserExternalConnectionOAuthService`.** Put it beside `normalizeScopes?`:
   ```ts
   /**
    * PROVIDER (optional): whether a scope only READS — it cannot create, change, send or delete anything.
    *
    * Checked against the provider policy's `allowedExtraScopes` when the app starts
    * ({@link assertUserExternalConnectionAllowedExtraScopesReadOnly}, run by `userExternalConnectionOAuthProviderRegistry()`).
    * A tolerated scope counts as inside every token-mint ceiling, so a write-capable one would let a read-only login
    * mint a write-capable token.
    *
    * PUBLIC for the same reason as `normalizeScopes`. Receives a scope already passed through `normalizeScopes`.
    * Absent means the provider cannot tell, and the list is trusted as declared.
    *
    * @param scope - The normalized scope.
    * @returns True when the scope is read-only.
    */
   isReadOnlyScope?(scope: UserExternalConnectionCapability): boolean;
   ```
2. **New exported function**, beside `normalizeUserExternalConnectionProviderScopes`:
   ```ts
   /**
    * Asserts a provider policy's `allowedExtraScopes` holds only read-only scopes, when the provider can tell
    * (`isReadOnlyScope`). A provider without the hook is trusted as declared.
    *
    * Run at startup by `userExternalConnectionOAuthProviderRegistry()`, so a misconfigured app fails to boot instead of
    * quietly letting a read-only login mint a write-capable token.
    *
    * @param oauthService - The provider's OAuth service; its resolved policy supplies the list.
    * @throws {Error} When an entry is not read-only.
    */
   export function assertUserExternalConnectionAllowedExtraScopesReadOnly(oauthService: AbstractUserExternalConnectionOAuthService): void {
     if (oauthService.isReadOnlyScope != null) {
       const notReadOnly = normalizeUserExternalConnectionProviderScopes(oauthService, oauthService.policy.allowedExtraScopes).filter((scope) => !oauthService.isReadOnlyScope?.(scope));

       if (notReadOnly.length > 0) {
         throw new Error(`The "${oauthService.providerType}" provider policy's allowedExtraScopes lists scopes that are not read-only: ${notReadOnly.join(' ')}. A tolerated scope counts as inside every token-mint ceiling, so only read-only scopes may be listed.`);
       }
     }
   }
   ```
   - **Do NOT tag it `@__NO_SIDE_EFFECTS__`.** It returns nothing, so a bundler would drop the call.
   - **Check `isReadOnlyScope` first.** The object-literal fakes in existing specs have no `policy` getter, and this keeps them untouched.
3. **In `userExternalConnectionOAuthProviderRegistry()`'s `forEach`,** call `assertUserExternalConnectionAllowedExtraScopesReadOnly(service)` after the duplicate check. Add it to the factory's `@throws` JSDoc.
   - This is the one place every mounted service passes through at startup, after DI has injected the policy registry. It follows the boot-time-refusal precedents in this module (duplicate provider, `adminOnly && signIn`).
   - It adds one value import from `./userexternalconnection.oauth.service`. `oauth.service.ts` does not import the registry, so there is no cycle.

### Mint ceiling (`token/userexternalconnection.token.service.ts`)

- **Pass the tolerated list in.** At :221-223 call `this._assertGrantWithinCeiling({ providerType, oauthService, credentials, ceiling, allowedExtraScopes: policy.allowedExtraScopes })`.
- **In `_assertGrantWithinCeiling`:**
  - Add the input field and its `@param input.allowedExtraScopes` JSDoc ("the provider policy's tolerated scopes; they count as inside the ceiling").
  - Build the ceiling set as `new Set([...ceiling, ...normalizeUserExternalConnectionProviderScopes(oauthService, allowedExtraScopes)])`, with a comment: "a scope the provider policy tolerates counts as inside every ceiling".
- **Unchanged on purpose:**
  - An **unknown grant is still refused.**
  - Tolerance **never creates a ceiling.** An OIDC caller holding none of the mapped scopes is still refused in `_ceilingForCaller`. A non-OIDC caller, or a provider with no `providerScopes` entry, is still unchecked.
  - `excessScopes` lists only untolerated scopes.
  - The 403 message is unchanged.
- **JSDoc:**
  - Class "Scope ceilings": add the bullet "A scope the provider policy tolerates (`allowedExtraScopes`) counts as inside every ceiling, so an organization's tenant-wide read-only grant (e.g. `ChannelMessage.Read.All`) rides along in every token without refusing the mint."
  - `UserExternalConnectionTokenProviderScopeConfig` (token.config.ts :52-60) and `providerScopes` (:113-120): add the same rule in one sentence.
  - `USER_EXTERNAL_CONNECTION_TOKEN_SCOPE_FORBIDDEN_ERROR_CODE` (firebase `userexternalconnection.token.ts:63-68`): the first bullet becomes "the connection's grant reaches past the ceiling (data `{ providerType, excessScopes }`, never naming a scope the provider policy tolerates)".

### Microsoft

**`@dereekb/microsoft` (`oauth.scope.ts`): new `// MARK: Read-only` section after `// MARK: Admin consent`.**

```ts
/**
 * Returns whether a Graph scope only READS. Graph names a delegated permission `Resource.Operation[.Constraint]`, and the
 * scope is read-only when its operation is `Read` or a `Read…` variant other than `ReadWrite…` (`ReadBasic`,
 * `ReadForUser`). The OIDC scopes count as read-only: they read the identity, and a stored grant never carries them.
 *
 * An allow-list by operation, so every other operation — `ReadWrite`, `Send`, `Create`, `Manage`, `FullControl`,
 * `AccessAsUser`, `Selected` — is not read-only, and neither is a scope for another resource or `.default`.
 *
 * @param scope - The scope, in any casing, with or without the Graph resource prefix.
 * @returns True when the scope can only read.
 */
export function isMicrosoftGraphReadOnlyScope(scope: MicrosoftGraphScope): boolean {
  const normalized = normalizeMicrosoftGraphScope(scope);
  const operation = normalized.split('.')[1];
  return isMicrosoftOidcScope(normalized) || (operation != null && MICROSOFT_GRAPH_READ_ONLY_OPERATION_REGEX.test(operation));
}
```

- **The regex:** `MICROSOFT_GRAPH_READ_ONLY_OPERATION_REGEX = /^read(?!write)/i` is a module-level const, documented as read-only operation names.
- **`MICROSOFT_GRAPH_ADMIN_CONSENT_SCOPES` JSDoc (:130-137):** append "A read-only one an organization grants tenant-wide reaches every connection; an app tolerates it with the provider policy's `allowedExtraScopes` (see SETUP.md)."

**Adapter (`microsoft.oauth.connection.service.ts`):**
- Override the hook next to `normalizeScopes`:
  ```ts
  /**
   * Graph scopes whose operation only reads (`isMicrosoftGraphReadOnlyScope()`), so a write-capable scope in the
   * policy's `allowedExtraScopes` stops the app at startup.
   *
   * @param scope - The normalized scope.
   * @returns True when the scope is read-only.
   */
  override isReadOnlyScope(scope: UserExternalConnectionCapability): boolean {
    return isMicrosoftGraphReadOnlyScope(scope);
  }
  ```
- Extend the class JSDoc over-grant bullet (:118-120): "…unless every extra scope is one the policy tolerates (`allowedExtraScopes`: read-only scopes an organization grants tenant-wide, such as `ChannelMessage.Read.All`; a write-capable entry stops the app at startup)."

### `@dereekb/firebase` JSDoc (`userexternalconnection.preset.ts`, JSDoc only)

- **`UserExternalConnectionScopePreset` (:17):** "A grant WIDER than the preset is refused unless the provider policy's `onOverGrant` is `allow`, or every extra scope is one the policy tolerates (`allowedExtraScopes`)."
- **`MICROSOFT_GRAPH_READ_WRITE_SCOPES` (:100-105):** replace "…belongs to a separate admin-only preset" with: "…are left out. An organization that wants channel reads grants `ChannelMessage.Read.All` tenant-wide, and the app tolerates it with the provider policy's `allowedExtraScopes` (see `@dereekb/microsoft` SETUP.md). Editing or deleting channel messages (`ChannelMessage.ReadWrite`) needs a custom preset that requests it."

### msgraph-cli runtime copy (`packages/microsoft/cli`)

Read-only admin-consent scopes now have a second route, and the copy should name it.

- **`admin.consent.ts`**
  - Interface JSDoc (:11-13): "Neither standard preset (Read, Read + Write) carries one. A read-only one runs once a tenant admin grants it organization-wide and the app tolerates it (`allowedExtraScopes`). A write one needs a connection made with a preset that requests it."
  - `adminConsentExplanation` keeps its current sentence, which the specs assert with `'neither standard preset'`. When `isMicrosoftGraphReadOnlyScope(requirement.scope)` holds, append: ` A tenant admin can grant ${scope} to the whole organization once the app lists it in its Microsoft provider policy's allowedExtraScopes (see @dereekb/microsoft SETUP.md).`
- **`util/output.ts` `msGraphCliScopeDeniedSuggestion`**
  - :62: replace "a scope outside every preset cannot be minted" with "a scope outside every preset is minted only when a tenant admin granted it organization-wide and the app tolerates it (allowedExtraScopes)".
  - :64 (every required scope needs admin consent): when `required.some(isMicrosoftGraphReadOnlyScope)`, append the same organization-wide sentence.
- **`commands/teams.command.ts:444` example:** `'Graph search; needs ChannelMessage.Read.All (organization admin consent)'`.

### Demo

**Demo policy** (`userexternalconnection.module.ts:125-138`): add a commented line after `onOverGrant: 'block'`:

```ts
        // a tenant admin may grant ChannelMessage.Read.All organization-wide, so msgraph-cli can read Teams channel
        // messages. Entra then puts it in every token, so the over-grant check and every mint ceiling tolerate it.
        // Read-only: the Microsoft adapter refuses a write scope here at startup
        allowedExtraScopes: [MICROSOFT_GRAPH_CHANNEL_MESSAGE_READ_SCOPE]
```

- Import the constant from `@dereekb/microsoft`.
- The setting is inert unless the demo tenant grants the scope.
- It exercises the read-only startup check with real wiring.
- It gives the demo-api specs a real configuration to test both checks end to end.
- The demo Angular app needs nothing.

### Docs

**`packages/microsoft/SETUP.md`: add a section before `## Opting out`.**

Title: `## Optional: grant one read-only scope to the whole organization (e.g. Teams channel reads)`. It covers, in this order:
1. **When.** An organization wants every connection to carry an admin-consent-only **read** scope the presets leave out. The motivating example is `ChannelMessage.Read.All`, which `msgraph-cli teams channel messages <team> <channel> --replies` needs. The default presets stay user-consentable on purpose.
2. **Why the app must opt in.** Entra adds a tenant-wide grant to every token. Without the opt-in, the over-grant check refuses connects (`USER_EXTERNAL_CONNECTION_OVER_GRANTED`), and the mint refuses every connection after its next refresh (403 `SCOPE_FORBIDDEN`, `excessScopes: ["ChannelMessage.Read.All"]`). Show the policy:
   ```ts
   providerPolicies: [{ providerType: 'microsoft', tokenExport: true, adminOnly: true, unique: true, onOverGrant: 'block', allowedExtraScopes: ['ChannelMessage.Read.All'] }]
   ```
   or use `MICROSOFT_GRAPH_CHANNEL_MESSAGE_READ_SCOPE` from `@dereekb/microsoft`. Use your provider type (e.g. `ms_graph`).
3. **Order matters.**
   1. Deploy the app change.
   2. Then grant.
   3. Then verify.

   Granting first breaks every connection at its next token refresh.
4. **Grant exactly that scope, and nothing else.**
   - Not the portal's **Grant admin consent** button (every configured permission).
   - Not the consent screen's checkbox (the whole requested preset).
   - Use Graph (Graph Explorer) or PowerShell:
     - Look up the client service principal's object id: `GET /servicePrincipals(appId='<MICROSOFT_OAUTH_CLIENT_ID>')?$select=id`.
     - Look up Microsoft Graph's: `GET /servicePrincipals(appId='00000003-0000-0000-c000-000000000000')?$select=id`.
     - `POST /oauth2PermissionGrants` with `{ "clientId": "<client SP id>", "consentType": "AllPrincipals", "resourceId": "<Graph SP id>", "scope": "ChannelMessage.Read.All" }`, or `New-MgOauth2PermissionGrant -BodyParameter @{ … }`.
   - It needs `DelegatedPermissionGrant.ReadWrite.All` and a Privileged Role, Cloud Application, or Application Administrator.
   - If Step 4's listing already shows an `AllPrincipals` grant for Graph, say what to do, but only after checking the `oauth2permissiongrant-update` page: add the scope to that grant's `scope` (`PATCH /oauth2PermissionGrants/{id}`) rather than creating a second grant.
   - Keep the org-wide grant to exactly what every user should have.
5. **Verify.**
   - Step 4's `GET` shows the grant with `scope: "ChannelMessage.Read.All"`.
   - Each connection picks it up at its next token refresh (about an hour) or on reconnect.
   - `msgraph-cli auth show` then lists `teams channel messages` as `available: true`, once a freshly minted token carries it (a cached token keeps its old scopes until it is minted again).
6. **Never a write scope.** `allowedExtraScopes` refuses a write-capable Graph scope at startup, because a tolerated scope passes every mint ceiling, read-only ones included.
7. **Undo, in reverse order.**
   1. Revoke: remove the scope from the grant, or delete a grant that holds only it (Step 4).
   2. Then remove it from `allowedExtraScopes`.

**Also amend in SETUP.md:**
- Step 2's consent bullets (:20-26): one line noting the exception and linking the new section.
- Step 3 (:36-37): "a wider org grant refuses Read connects, unless every extra scope is listed in `allowedExtraScopes`".
- "Opting out" (:66-74): point to `allowedExtraScopes` as the narrow alternative to `onOverGrant: 'allow'`, which also leaves the mint refusing.
- Sources: add `grant-admin-consent`, `oauth2permissiongrant-post`, `channel-list-messages` and the permissions reference.

**`packages/microsoft/README.md`**
- **Fix :29.** Replace "Then choose **Grant admin consent for <tenant>**, so connecting is not stopped by the tenant's user-consent policy." with: "Do **not** choose **Grant admin consent for <tenant>**. It consents every listed permission for every user, and the over-grant check then refuses every connect made with a smaller preset. If the tenant's user-consent policy stops users from consenting, read SETUP.md before granting anything organization-wide."
- **:15:** soften "a Global Administrator or Privileged Role Administrator to grant admin consent" to "…only for the optional organization-wide grants in SETUP.md".
- **:11:** add one link to the new SETUP.md section.

**msgraph-cli ref (`packages/microsoft/refs/msgraph-cli/`)**
- **`REF.md`**
  - :171 (the channel row in the scope table) and "### Commands that need organization (admin) consent" (:173-196): say that read commands (`teams channel messages`, `teams chat search` via Graph) work on **any** connection once a tenant admin grants `ChannelMessage.Read.All` organization-wide and the app tolerates it (`allowedExtraScopes`). Write commands (`teams channel edit`/`delete`, which need `ChannelMessage.ReadWrite`) still need a preset that requests it. `auth show` then reports `available: true`.
  - "## Error Codes" (:205-243):
    - `ADMIN_CONSENT_REQUIRED` remedy: add the organization-wide route.
    - `AUTH_FORBIDDEN` (server `SCOPE_FORBIDDEN`) with `excessScopes` naming an admin-consent read scope: the organization granted it, but the app has not tolerated it yet (`allowedExtraScopes`), so reconnecting will not help.
  - "## Known Rough Edges" (:253-254): reword.
- **`references/teams.md`** (:17, :27-29, :56-62): replace "no standard preset" with the organization-wide route, motivated by the Tech talk channel case.

### Migration notes and ref impact (recorded through `dbx-claude-log`, not `VERSION_MIGRATION.md`)

**`migrationNotes`** (all under feature name `external connection allowed extra scopes`):
- `new`, `@dereekb/firebase-server`:
  - `UserExternalConnectionProviderPolicy.allowedExtraScopes`: scopes the connect's over-grant check ignores and every `providerScopes` mint ceiling counts as inside. It is for read-only scopes an organization grants tenant-wide.
  - The `isReadOnlyScope?()` provider hook.
  - `assertUserExternalConnectionAllowedExtraScopesReadOnly()`, which `userExternalConnectionOAuthProviderRegistry()` runs at startup.
- `new`, `@dereekb/microsoft` and `@dereekb/firebase-server`: `isMicrosoftGraphReadOnlyScope()`. The Microsoft adapter implements `isReadOnlyScope`, so a write-capable Graph scope in `allowedExtraScopes` fails app startup.
- `adopt`, `@dereekb/firebase-server`: to let msgraph-cli read Teams channel messages:
  1. Add `allowedExtraScopes: ['ChannelMessage.Read.All']` (or `MICROSOFT_GRAPH_CHANNEL_MESSAGE_READ_SCOPE`) to the Microsoft provider policy.
  2. Deploy.
  3. Then have a tenant admin grant only that scope organization-wide (`packages/microsoft/SETUP.md`). Granting first refuses every connect and, after each connection's next refresh, every mint.
- `check`, `@dereekb/firebase-server`:
  - A hand-built `UserExternalConnectionResolvedProviderPolicy` (a test fake, or a custom `UserExternalConnectionProviderPolicyRegistry`) must add `allowedExtraScopes` (`[]` keeps today's behavior).
  - A custom OAuth service that implements `isReadOnlyScope` is now checked against its policy at startup.

**`refImpact`:**
- `dbx-external-connection` (ref 23): the policy-registry interface needs `allowedExtraScopes`, plus the stale fields it omits. The `handleCallback` connect branch needs the over-grant check and its tolerance. The adapter contract needs `isReadOnlyScope` and `requestedScopesForScopePreset`. This is done in dbx-claude by Follow-up 1.
- `external-connection-token` (ref 28): gate 9 and "Ceilings" in `server.md` (tolerated scopes count inside every ceiling), and the Microsoft section of `providers.md` (the tenant-wide read-scope recipe, pointing to SETUP.md). This is done in dbx-claude by Follow-up 1.
- `msgraph-cli`: updated in this commit.
- `packages/microsoft/SETUP.md`: updated in this commit.

## Phases

**Phase 0: preflight** (read-only, except for an optional wait).
1. Run `git fetch origin && git status --short && git log --oneline -10 origin/develop`, and fast-forward `develop` if it is behind.
2. Run `dbx-claude-queue-list` with `tags: ["microsoft"]`. Check whether `composable-microsoft-graph-scope-arrays-for-building-app-presets` is in progress. It edits `userexternalconnection.preset.ts`, `oauth.scope.ts` and the msgraph-cli ref, so it overlaps this item's JSDoc and doc edits.
3. **Never co-edit a file another session has left dirty.**
   - If any file this plan edits is dirty and not yours, wait with `Monitor`, using an until-loop on `git status --porcelain -- <files>`, for up to 60 minutes until it is committed. Then re-read the file.
   - If it is still dirty, stop without editing and park the item with ONE `dbx-claude-queue-ask`. Question: "<files> are mid-edit by another session; wait for it to commit?" Recommendation: "Wait; resume once it commits."
   - Never stage the foreign-dirty `package-lock.json`.

**Phase 1: `@dereekb/microsoft`.** Add `isMicrosoftGraphReadOnlyScope` and its regex constant, plus the `MICROSOFT_GRAPH_ADMIN_CONSENT_SCOPES` JSDoc line and `oauth.scope.spec.ts` cases.

**Phase 2: policy.** Add the field, default, resolved field and resolver line, and the `onOverGrant` JSDoc sentence. In `userexternalconnection.policy.spec.ts`, update the 7 full-shape `toEqual`s (:12, :35-44, :48-57, :70, :79, :83, :90; the :35 input also gets `allowedExtraScopes: null`) and add new cases.

**Phase 3: framework.**
- Add the `isReadOnlyScope?` hook and the connect-check tolerance.
- Add `assertUserExternalConnectionAllowedExtraScopesReadOnly` and call it from the registry factory.
- Add specs in `oauth/userexternalconnection.oauth.service.spec.ts` and `oauth/userexternalconnection.oauth.registry.spec.ts`.

**Phase 4: mint.** Add the `_assertGrantWithinCeiling` input and ceiling union, the JSDoc in the service, config and `@dereekb/firebase` error code, and the `token/userexternalconnection.token.service.spec.ts` cases.

**Phase 5: Microsoft adapter.** Add the `isReadOnlyScope` override, the class JSDoc, and the `microsoft.oauth.connection.service.spec.ts` cases.

**Phase 6: `@dereekb/firebase`.** Make the preset JSDoc edits and add the `userexternalconnection.preset.spec.ts` label case.

**Phase 7: demo.** Add the policy line, the `microsoft.connection.spec.ts` cases and the `externaltoken.api.e2e.spec.ts` cases.

**Phase 8: msgraph-cli copy.** Update `admin.consent.ts`, `output.ts` and `teams.command.ts`, and add cases to `admin.consent.spec.ts` and `msgraph.cli.spec.ts`.

**Phase 9: docs.**
- SETUP.md section and amendments.
- README fixes.
- msgraph-cli ref (`REF.md`, `references/teams.md`).
- Before writing SETUP.md's existing-grant sentence, fetch https://learn.microsoft.com/en-us/graph/api/oauth2permissiongrant-update?view=graph-rest-1.0 (and, if it is unclear, the `oauth2permissiongrant` resource page). If neither settles create-vs-PATCH, phrase it as "check Step 4's listing first; if an `AllPrincipals` grant for Graph exists, add the scope to it".

**Phase 10: verify, record, commit.**
1. **Tests** with `dbx-claude-test` (see Tests below). If anything is red, fix it before going on.
2. **Lint:** `dbx-claude-lint-run` with `fix: true` on the touched projects.
3. **Log:** call `dbx-claude-log` with the `migrationNotes` and `refImpact` above.
4. **Follow-ups:**
   - File Follow-ups 1–3 with `dbx-claude-followup` (level mode; Follow-up 2 with `project: "hellosubs"`).
   - Re-file Follow-up 4 under its existing title, `Refresh-time over-grant detection for external connections`, at level 3. Re-filing updates the record.
   - Dismiss the Organization-preset follow-up: `dbx-claude followup dismiss microsoft-organization-connection-preset-flagged-as-needing-admin-consent --reason "Superseded by allowedExtraScopes (external-connections-allow-named-extra-scopes-…): a tenant-wide ChannelMessage.Read.All grant plus the app's tolerance gives every connection channel reads with no third preset. The only remaining case, admin-consent WRITE scopes (ChannelMessage.ReadWrite for channel edit/delete), has no app need."`
5. **Commit ONCE:** `dbx-claude-commit { auto: true, queueDone: true, queueComplete: true }`.
   - Header: `feat(firebase-server): add allowedExtraScopes to provider policies` (66 characters).
   - The body lists the changes per package: firebase-server model, firebase-server microsoft, microsoft, microsoft-cli, firebase JSDoc, demo-api, docs.
   - If the concurrency block names another session on one of your files, do not force. Wait for it (up to 60 minutes), else park with the Phase 0 question.

## Tests

| Spec | Cases |
|---|---|
| `packages/microsoft/src/lib/oauth/oauth.scope.spec.ts` (new `describe('isMicrosoftGraphReadOnlyScope()')`) | **Read-only:** `User.Read`, `ChannelMessage.Read.All`, `channelmessage.read.all`, `https://graph.microsoft.com/ChannelMessage.Read.All`, `Chat.ReadBasic`, `Mail.Read.Shared`, `Files.Read.All`, `TeamsAppInstallation.ReadForUser`, `openid`, `offline_access`. **Not read-only:** `Mail.ReadWrite`, `Mail.Send`, `ChannelMessage.Send`, `ChannelMessage.ReadWrite`, `Calendars.ReadWrite.Shared`, `MailboxSettings.ReadWrite`, `Sites.Manage.All`, `Sites.FullControl.All`, `Directory.AccessAsUser.All`, `Sites.Selected`, `Chat.Create`, `TeamsAppInstallation.ReadWriteForUser`, `.default`, `https://outlook.office.com/Mail.Read`. **Invariants:** every scope of the default Read set (literal list: `User.Read Mail.Read Calendars.Read Files.Read.All Sites.Read.All`) is read-only; every `KNOWN_MICROSOFT_GRAPH_SCOPES` entry whose operation is `ReadWrite` or `Send` is not. |
| `packages/firebase-server/model/.../userexternalconnection.policy.spec.ts` | The default resolves `allowedExtraScopes` to `[]`. A declared list is kept. An explicit `null` falls back to `[]`. The 7 existing full-shape `toEqual`s gain `allowedExtraScopes: []`. |
| `.../oauth/userexternalconnection.oauth.service.spec.ts`, inside `describe('AbstractUserExternalConnectionOAuthService over-grant')` (use `makeOverGrantService(captured, { policyRegistry })`, `connectState`, `grant`) | (1) `read` with `grant(['read','extra'])` and `allowedExtraScopes: ['extra']` connects, and the stored scopes include `extra`. (2) `grant(['read','extra','write'])` with the same policy is refused. The redirect carries `OVER_GRANTED`, and `connects` and `errors` are empty. Through a small subclass exposing the protected `assertConnectGrantWithinRequest`, the thrown error's `details.data.extraScopes` equals `['write']`. (3) `allowedExtraScopes: []` still refuses `['read','write']` (unchanged behavior). (4) The `NormalizingService` pattern (lowercasing `normalizeScopes`), passing `undefined, registry` as arguments 5–6 with `allowedExtraScopes: ['EXTRA']`, connects `grant(['read','extra'])`: both sides are normalized. **New `describe('assertUserExternalConnectionAllowedExtraScopesReadOnly()')`:** (5) a service with `isReadOnlyScope = (s) => s !== 'write'` and policy `['write']` throws, naming `write`; (6) policy `['extra']` passes; (7) a service without `isReadOnlyScope` and policy `['write']` passes (trusted); (8) entries are normalized before classifying (`['WRITE']` with the lowercasing subclass throws). |
| `.../oauth/userexternalconnection.oauth.registry.spec.ts` | `userExternalConnectionOAuthProviderRegistry()` throws for a fake `{ providerType, isReadOnlyScope: (s) => s !== 'write', policy: { allowedExtraScopes: ['write'] } }` and accepts the read-only variant. Existing fakes without the hook are unaffected; the existing cases stay green. |
| `.../token/userexternalconnection.token.service.spec.ts`, inside `describe('… scope ceilings')` | Extend `makeCeilingService` with `allowedExtraScopes?: readonly string[]`, applied to the GRAPH policy entry (:183-186). Add `TENANT_SCOPE = 'ChannelMessage.Read.All'` to the fake's `canonical` map (:178). (1) A read-ceiling caller with grant `[...READ_SCOPES, TENANT_SCOPE]` and the scope tolerated mints the stored token. (2) The same grant without tolerance is refused, with `excessScopes` `[TENANT_SCOPE]` (pins the old behavior). (3) Grant `[...READ_SCOPES, TENANT_SCOPE, ...WRITE_SCOPES]` with `TENANT_SCOPE` tolerated is refused, with `excessScopes` equal to `WRITE_SCOPES` only. (4) Tolerating `'channelmessage.read.all'` still mints (normalization). (5) An OIDC caller holding none of the mapped scopes is refused even when the whole extra grant is tolerated; the connection is not read. (6) An unknown grant (`grantedScopes: null`) is still refused under tolerance. (7) A held empty ceiling still refuses `[...READ_SCOPES, TENANT_SCOPE]` with `TENANT_SCOPE` tolerated, because the read scopes remain excess. |
| `packages/firebase-server/microsoft/src/lib/microsoft.oauth.connection.service.spec.ts` (nested describe with its own testing module adding `{ provide: UserExternalConnectionProviderPolicyRegistry, useValue: userExternalConnectionProviderPolicyRegistry([{ providerType: <the spec's provider type>, allowedExtraScopes: ['ChannelMessage.Read.All'] }]) }`) | (1) A `read` connect whose raw `scope` is `READ_SCOPE_STRING` plus `https://graph.microsoft.com/ChannelMessage.Read.All` connects, and the stored scopes include `ChannelMessage.Read.All`. (2) The same with the tolerated entry spelled `channelmessage.read.all` connects. (3) Adding `https://graph.microsoft.com/Mail.ReadWrite` is refused (`OVER_GRANTED`; no connect, no mark). (4) `service.isReadOnlyScope('ChannelMessage.Read.All')` is true and `('Mail.Send')` is false. `assertUserExternalConnectionAllowedExtraScopesReadOnly(service)` passes for the tolerated list and throws for a module declaring `['Mail.Send']`. (5) The existing over-grant cases (:290, :301) stay green. |
| `packages/firebase/src/lib/model/userexternalconnection/userexternalconnection.preset.spec.ts` | `userExternalConnectionScopePresetForCapabilities` returns the Read preset for `[...MICROSOFT_GRAPH_READ_SCOPES, 'ChannelMessage.Read.All']` and the Read + Write preset for `[...MICROSOFT_GRAPH_READ_WRITE_SCOPES, 'ChannelMessage.Read.All']`. A tolerated extra never changes the label. |
| `apps/demo-api/src/app/api/microsoft/microsoft.connection.spec.ts`, inside `describe('over-grant (the default onOverGrant: block)')` (:158) | (1) "accepts a read connect that also carries the organization-wide ChannelMessage.Read.All the demo tolerates": `connect(au.uid, 'read', [...MICROSOFT_GRAPH_READ_SCOPES, 'ChannelMessage.Read.All'])` succeeds, the entry is `connected`, and `ca`/`credentials.scopes` include it. (2) "still refuses a read connect carrying the tolerated scope plus Mail.ReadWrite": `expectOverGrantRefusal(…)`. (3) The existing cases stay green. |
| `apps/demo-api/src/app/server/externaltoken/externaltoken.api.e2e.spec.ts`, inside `describe('admin caller holding the microsoft_read ceiling')` (:274) | (1) **New `describe('and a read connection that also carries the tolerated ChannelMessage.Read.All')`:** a mint is 200, `result.scopes` includes it, and `refreshInputs` is empty. (2) **New `describe('and a read connection carrying the tolerated scope plus Mail.ReadWrite')`:** 403 `SCOPE_FORBIDDEN`, `excessScopes` is `['Mail.ReadWrite']`, and the token is not returned. (3) **Refresh widening (the production scenario):** make the refresh stub's scopes a per-test variable (`refreshedScopes`, default `MICROSOFT_GRAPH_READ_WRITE_SCOPES`, so existing cases are unchanged) and give `microsoftCredentials` an optional `expiresAt`. Seed an **expired** read connection, set `refreshedScopes = [...MICROSOFT_GRAPH_READ_SCOPES, 'ChannelMessage.Read.All']`, then mint: 200 with `microsoft-refreshed-access-token`, `refreshInputs` length 1, and the stored entry's `ca` now includes `ChannelMessage.Read.All`. |
| `packages/microsoft/cli/src/lib/util/admin.consent.spec.ts` and `packages/microsoft/cli/src/lib/msgraph.cli.spec.ts` | The `teams channel messages` and `teams chat search` suggestions still contain `'neither standard preset'` and now contain `allowedExtraScopes`. The `teams channel delete` suggestion does not mention `allowedExtraScopes`. `msGraphCliScopeDeniedSuggestion("…API requires one of 'ChannelMessage.Read.All, Group.Read.All'.")` mentions it; the existing :212 case (`ChannelMessage.Send, Group.ReadWrite.All`, both write) does not. |

**Run** each with `dbx-claude-test`:
- `microsoft`
- `firebase-server-model`
- `firebase-server-microsoft`
- `firebase`
- `microsoft-cli`
- `demo-api` with `testFile: "microsoft.connection.spec.ts"`
- `demo-api` with `testFile: "externaltoken.api.e2e.spec.ts"`

The demo-api runs need the emulator in Docker. A Docker "no space left on device" is an infra failure: report it, do not skip.

## Out of scope

- **Refresh-time over-grant detection.** This is the existing L3 follow-up. This item only records that it must honor `allowedExtraScopes` (Follow-up 4).
- **An "Organization" preset for admin-consent scopes.** Superseded for reads, and dismissed in Phase 10.
- **Tolerating write scopes.** Refused by design. An app that truly needs one must use `onOverGrant: 'allow'` and list the scope in its `oidcScopeCeilings` explicitly, where reviewers can see it.
- **Read-only classifiers for non-Microsoft providers.** Zoho, Discord and Trello issue what was requested; no app needs tolerance there. Their lists are trusted as declared.
- **Adding admin-consent scopes (`Group.Read.All`, `Directory.Read.All`, `OnlineMeeting*`) to `KNOWN_MICROSOFT_GRAPH_SCOPES`.** HelloSubs's scope is already known. The JSDoc and SETUP.md tell apps to spell unknown scopes as Entra does. A mis-cased entry fails closed (still refused).
- **The generic dbx-cli `SCOPE_FORBIDDEN` suggestion** ("reconnect with a narrower access level"). It stays as is.
- **The empty-`scope` fail-open in the mint.** Pre-existing, recorded as Follow-up 3.
- **Editing dbx-claude refs 23/28 and the `teams-url-paste` hint.** These live in another repo and this item gets one commit, so they are Follow-up 1.
- **HelloSubs adoption.** Release-gated, with a human admin step: Follow-up 2.

## Coordination

- **`composable-microsoft-graph-scope-arrays-for-building-app-presets` (P300, pending, not yet planned).**
  - Its prompt assumes HelloSubs will put `ChannelMessage.Read.All` into its presets, and asks for a rollout caveat: "never grant org-wide anything wider than the smallest preset".
  - After this item, that caveat has an exception: a read-only scope the app tolerates with `allowedExtraScopes`.
  - Its planner will find it in SETUP.md and the policy JSDoc, so this item does not touch that queue item.
- **`msgraph-cli-teams-channel-dump`** (L1, the `teams channel dump` follow-up) becomes usable once a tenant grants channel reads. No action here.
- **The dbx-claude `teams-url-paste` hint** (`dbx-claude/capability/hint/src/teams-url-paste.ts:9-13, :332`) already routes a pasted channel link to `auth show` before `teams channel messages`, so it keeps working. Only its "normally NOT readable" wording needs a tweak, which is folded into Follow-up 1.

## Follow-ups

1. **Level 5 (project `dbx-components`, tags `dbx-claude`, `refs`, `userexternalconnection`): document `allowedExtraScopes`, and the missing `onOverGrant` coverage, in dbx-claude refs 23 and 28.**
   - **Where:** commit cross-repo in `/Users/dereekb/development/git/dbx-claude` (`dbx-claude-commit { cwd }`), then deploy the refs, as the earlier ref item did (dbx-claude `a34d7abb`).
   - **Ref 23** (`capability/hint/refs/dbx-external-connection/`):
     - `references/model.md:184-197`: the policy interface. Add `adminOnly`, `tokenExport`, `signInConnects`, `onOverGrant` and `allowedExtraScopes`.
     - `references/oauth.md:94-109`: the connect branch's over-grant check and its tolerance.
     - `references/oauth.md:158-170`: adapter-contract rows for `requestedScopesForScopePreset` and `isReadOnlyScope`.
     - `REF.md:111`, plus `config.ts` trigger words (`onOverGrant`, `OVER_GRANTED`, `allowedExtraScopes`).
     - Fix the stale Read + Write list at `references/model.md:151`.
   - **Ref 28** (`capability/hint/refs/external-connection-token/`):
     - `references/server.md` gate 9 (:81) and "Ceilings" (:100-149): tolerated scopes count inside every ceiling.
     - The `providers.md` Microsoft section (:251-321): the tenant-wide read-scope recipe, pointing to SETUP.md; also fix the stale presets table at :268-272.
     - The `REF.md` traps and rough edges (:167-168, :251-255).
     - `references/oidc.md:53` "an empty ceiling mints the full grant" contradicts `server.md:119-122`, which fails closed. Fix it to fail closed.
     - `references/testing.md`: the new pins.
   - **Also reword `teams-url-paste.ts`'s** "channel messages are normally NOT readable" so it allows for an organization-wide grant, with its spec.
   - **Use case:** an agent in hellosubs adding `allowedExtraScopes` to the `ms_graph` policy is shown refs 23/28 on its first external-connection edit. Today neither mentions the over-grant policy or tolerance, so the agent may grant before deploying, or reach for `onOverGrant: 'allow'`.
   - **Why:** the item's objective includes these refs. They are what agents read when touching external connections, and their policy interface listing is already stale.
2. **Level 3 (project `hellosubs`): adopt `allowedExtraScopes` for `ChannelMessage.Read.All` once the dbx-components release that carries it is installed.**
   - **Steps, in this order:**
     1. Bump `@dereekb/*`.
     2. Add `allowedExtraScopes: [MICROSOFT_GRAPH_CHANNEL_MESSAGE_READ_SCOPE]` to the `ms_graph` policy (`apps/hellosubs-api/src/app/common/model/userexternalconnection/userexternalconnection.module.ts:50-62`), and update its JSDoc (:28-40).
     3. Deploy.
     4. **Only then** does the tenant admin grant just that scope organization-wide (SETUP.md recipe).
     5. Verify after each connection's next refresh, or a reconnect, with a fresh mint: `msgraph-cli auth show` shows the `teams channel messages` row `available: true`, and `teams channel messages <team> <channel> --replies` succeeds.
     6. Update `apps/hellosubs-api/src/assets/docs/admin/hellosubs/microsoft/msgraph-cli-setup.md`: "What each preset can run" (:206-214), "Production gates" (:284-290) and Troubleshooting (:301-319).
   - **Use case:** HelloSubs agents read the HelloSubs › Tech talk channel threads users link them, through msgraph-cli.
   - **Why:** the feature does nothing for HelloSubs until it is adopted. Granting before deploying breaks every HelloSubs Microsoft connection at its next refresh. It is level 3, not auto-queued, because it waits on a release and a human tenant-admin action.
3. **Level 2 (project `dbx-components`): treat a Microsoft token response with no `scope` as an unknown grant, not an empty one.**
   - **The defect:** `microsoftGraphScopesFromScopeString(undefined)` returns `[]`. A refresh then merges `[]` over the known grant (`refreshed.scopes ?? previous.scopes` keeps the `[]`). That empties `credentials.scopes` and `ca`. `_assertGrantWithinCeiling` refuses only `scopes == null`, so `[]` passes every ceiling.
   - **Fix:** return `undefined` for a missing `scope`, so the merge keeps the stored grant and the connect check still skips. Alternatively, have the mint treat an empty grant as unknown.
   - **Use case:** if Entra ever omits `scope` on a refresh of a HelloSubs Read + Write connection, a `ms_graph_read` login would mint that write-capable token, and the row would lose its preset label.
   - **Why:** a fail-open corner of the read-ceiling guarantee. Its precondition (Entra omitting `scope`) has not been observed.
4. **Update the existing Level 3 record "Refresh-time over-grant detection for external connections"** (re-file the same title and level). Append to its description: "Must exclude the provider policy's `allowedExtraScopes`, like the connect check and the mint ceiling: a refresh that adds only tolerated scopes is not an over-grant." Keep its use case and why.
   - **Why:** without that sentence, a future implementation would flag every HelloSubs connection after the tenant-wide `ChannelMessage.Read.All` grant.

## Questions

- [x] What is the field called and where does it live? (assumed: `allowedExtraScopes` on `UserExternalConnectionProviderPolicy`, matching the downstream HelloSubs wording and pairing with `onOverGrant`; it resolves to `[]`, and an explicit `null` falls back) — (auto) proceeded with the default
- [x] Where is the list normalized? (assumed: at each check, through the existing `normalizeUserExternalConnectionProviderScopes(oauthService, …)`, the same as the requested, granted and ceiling scopes; the policy registry cannot see the provider's hooks) — (auto) proceeded with the default
- [x] What exactly does the connect check do with it? (assumed: excludes tolerated scopes before computing `extraScopes`; the error data shape is unchanged, and `extraScopes` and the warn log name only untolerated scopes; the stored grant keeps the tolerated scope) — (auto) proceeded with the default
- [x] What exactly does the mint do with it? (assumed: tolerated scopes join the ceiling set in `_assertGrantWithinCeiling`; they never create a ceiling, so an OIDC caller holding no mapped scope is still refused and no-ceiling callers stay unchecked; an unknown grant is still refused; `excessScopes` names only untolerated scopes; the 403 message is unchanged) — (auto) proceeded with the default
- [x] Warn on or refuse write-capable scopes? (assumed: refuse at startup — `assertUserExternalConnectionAllowedExtraScopesReadOnly()` throws from `userExternalConnectionOAuthProviderRegistry()`, following the module's duplicate-provider and `adminOnly && signIn` precedents; CI and the emulator catch it before deploy) — (auto) proceeded with the default
- [x] How does the framework know what is read-only? (assumed: a new optional PROVIDER hook `isReadOnlyScope?(scope)` beside `normalizeScopes?`; Microsoft implements it with a new `@dereekb/microsoft` `isMicrosoftGraphReadOnlyScope()`) — (auto) proceeded with the default
- [x] Which Microsoft heuristic? (assumed: an allow-list by operation — the second dot-segment matches `/^read(?!write)/i` (`Read`, `ReadBasic`, `ReadFor…`), plus the OIDC scopes; everything else, including `Selected`, `Create`, `Manage`, `FullControl`, `AccessAsUser`, `.default` and non-Graph resources, fails closed. This is stricter than a write-verb deny-list) — (auto) proceeded with the default
- [x] What about providers without a classifier? (assumed: their list is trusted as declared, with no warning; documented on the field. Only Entra's issue-everything behavior creates the need today) — (auto) proceeded with the default
- [x] Offer an escape hatch for a non-read scope? (assumed: no; an app that truly needs one uses `onOverGrant: 'allow'` and lists the scope in its `oidcScopeCeilings` explicitly, where reviewers can see it) — (auto) proceeded with the default
- [x] Does tolerance depend on `onOverGrant`? (assumed: no; the connect check is skipped entirely under `allow`, and the mint tolerance applies whatever `onOverGrant` is) — (auto) proceeded with the default
- [x] Does an empty ceiling admit a grant made only of tolerated scopes? (assumed: yes by the "inside every ceiling" rule, but it is unreachable for Microsoft, since `User.Read` is always requested and is excess under an empty ceiling; a spec pins that an empty ceiling still refuses a grant with untolerated scopes) — (auto) proceeded with the default
- [x] Does the UI preset label need a change? (assumed: no — `userExternalConnectionScopePresetForCapabilities` is a superset test on canonical `ca`; a new preset spec pins that a tolerated extra never changes the label) — (auto) proceeded with the default
- [x] Should the demo exercise it? (assumed: yes — the demo Microsoft policy lists `MICROSOFT_GRAPH_CHANNEL_MESSAGE_READ_SCOPE`, which is inert unless the tenant grants it; demo-api specs cover connect tolerance, connect refusal, the mint (200 and 403) and refresh widening, and app startup runs the read-only check with real wiring) — (auto) proceeded with the default
- [x] Edit `VERSION_MIGRATION.md`? (assumed: no — the `block-migration-doc` gate is on here (`migrationNotes: {}`); migration notes go through `dbx-claude-log` `migrationNotes`, and the commit gate requires them) — (auto) proceeded with the default
- [x] Update dbx-claude refs 23 and 28 in this item? (assumed: no — they live in the dbx-claude repo and a session gets one autonomous commit; `refImpact` is declared and a Level 5 follow-up does the cross-repo edit, following the precedent item. The msgraph-cli ref, owned by dbx-components, is updated here) — (auto) proceeded with the default
- [x] Update msgraph-cli's runtime copy too? (assumed: yes, minimally — the `ADMIN_CONSENT_REQUIRED` and `SCOPE_DENIED` suggestions and one example name the organization-wide route for read-only scopes; the spec-asserted phrase `neither standard preset` is kept; no behavior change, since msgraph-cli already reads the minted `scopes`) — (auto) proceeded with the default
- [x] How does SETUP.md tell an admin to grant only one scope? (assumed: Graph `POST /oauth2PermissionGrants`, or `New-MgOauth2PermissionGrant`, with `AllPrincipals` and `scope: "ChannelMessage.Read.All"`; not the portal button or the checkbox; not the v2 `/adminconsent` URL, which needs a registered redirect the API callback does not handle. Create-vs-PATCH for an existing grant is verified against the update page before it is written) — (auto) proceeded with the default
- [x] Fix the README's "Grant admin consent" instruction (:29), which contradicts SETUP.md? (assumed: yes, in this item's docs phase, since it directly undermines the tenant-wide guidance this item writes) — (auto) proceeded with the default
- [x] Reassess the L2 "Organization preset" follow-up? (assumed: dismiss it with a reason — a tenant-wide grant plus `allowedExtraScopes` covers channel reads on every preset; admin-consent write scopes have no app need) — (auto) proceeded with the default
- [x] What about the existing L3 refresh-time over-grant follow-up? (assumed: re-file the same title at L3 with one sentence requiring it to honor `allowedExtraScopes`) — (auto) proceeded with the default
- [x] How is the HelloSubs downstream tracked? (assumed: a Level 3 follow-up in project `hellosubs`, not auto-queued, because it waits on a dbx-components release and a human tenant-admin step and order matters) — (auto) proceeded with the default
- [x] Fix the empty-`scope` fail-open found during research? (assumed: no — out of scope, and its precondition has not been observed; recorded as a Level 2 follow-up) — (auto) proceeded with the default
- [x] Add the admin-consent read scopes to `KNOWN_MICROSOFT_GRAPH_SCOPES` for case-insensitive matching? (assumed: no; `ChannelMessage.Read.All` is already known, others must be spelled as Entra does (documented), and a mis-cased entry fails closed) — (auto) proceeded with the default
- [x] Log tolerated scopes on connect or mint? (assumed: no extra logging; existing success logs are enough) — (auto) proceeded with the default
- [x] Tag the new assertion `@__NO_SIDE_EFFECTS__`? (assumed: no — it returns nothing, so a bundler could drop the call; `isMicrosoftGraphReadOnlyScope` follows its file, which does not tag predicates) — (auto) proceeded with the default
- [x] Touch the `composable-microsoft-graph-scope-arrays-…` queue item? (assumed: no; noted under Coordination — its planner will find `allowedExtraScopes` in SETUP.md and the policy JSDoc) — (auto) proceeded with the default
- [x] Commit header? (assumed: `feat(firebase-server): add allowedExtraScopes to provider policies`, one commit with `auto`, `queueDone` and `queueComplete`) — (auto) proceeded with the default

## Sources

- Grant tenant-wide admin consent (ways to grant; roles: Privileged Role Administrator; Cloud Application, Application or AI Administrator for everything except Graph application permissions): https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/grant-admin-consent
- Create oAuth2PermissionGrant (`clientId` is the client service principal's object id, `resourceId`, `consentType`, space-separated `scope`; `DelegatedPermissionGrant.ReadWrite.All`; `New-MgOauth2PermissionGrant`): https://learn.microsoft.com/en-us/graph/api/oauth2permissiongrant-post?view=graph-rest-1.0
- Update oAuth2PermissionGrant (to check before writing the existing-grant sentence): https://learn.microsoft.com/en-us/graph/api/oauth2permissiongrant-update?view=graph-rest-1.0
- Admin consent endpoint v2 (`scope` required, `redirect_uri`): https://learn.microsoft.com/en-us/entra/identity-platform/v2-admin-consent
- Graph permissions reference (`ChannelMessage.Read.All`, delegated, admin consent required): https://learn.microsoft.com/en-us/graph/permissions-reference
- List channel messages and list replies (least-privileged delegated `ChannelMessage.Read.All`): https://learn.microsoft.com/en-us/graph/api/channel-list-messages?view=graph-rest-1.0 and https://learn.microsoft.com/en-us/graph/api/chatmessage-list-replies?view=graph-rest-1.0
- Prior plan (the two checks' intent, SETUP.md, follow-ups 1–4): `~/.claude/plans/microsoft-block-org-wide-consent-by-default.md`
