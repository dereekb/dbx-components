import { type ReadUserExternalConnectionAuthorizeStateParams, type UserExternalConnectionAuthorizeStateResult, firestoreModelKey, readUserExternalConnectionAuthorizeStateParamsType, userExternalConnectionIdentity } from '@dereekb/firebase';
import { authRolesInRequest, withApiDetails } from '@dereekb/firebase-server';
import { assertUserExternalConnectionProviderConnectable } from '@dereekb/firebase-server/model';
import { type DemoReadModelFunction } from '../function.context';

/**
 * Mints the short-lived `state` that begins a provider's OAuth connect handoff.
 *
 * The state is what lets the provider's redirect back to us be attributed to a user: the authorize
 * request is a top-level browser navigation and carries no credentials of its own. Minting it here,
 * on an authenticated call, is why the client never needs to put its ID token on the redirect.
 *
 * Which providers are offered comes from the registry of mounted OAuth services rather than a list
 * maintained here, so a provider absent from the app's modules cannot be handed an unusable state.
 * A provider whose policy is `adminOnly` (`zoho_admin`) is offered only to callers the module's `adminRule`
 * (`demoUserExternalConnectionAdminRule`) admits, judged from the caller's auth roles: anyone else is
 * refused with the same error as an unmounted provider, so the call does not reveal it exists. This is
 * the one place the check is needed — every later step of the handoff is bound to the state minted
 * here — and it covers both modes.
 *
 * The state is always minted for the caller's own document, built here from their uid: the params take no
 * `key`, and one sent anyway fails validation, admins included. The `connect` role is asserted against that document, which
 * therefore has to exist — a user creates it before connecting anything.
 *
 * A `connect` may name a `scopePreset` ("Read" / "Read + Write"). It is checked against the mounted
 * provider's declared presets before the state is minted, and the state carries only the key — the
 * `/authorize` route resolves it (or the provider's default) to the scopes to request.
 *
 * The same role gates BOTH modes. A `link` state begins an identity-scoped handoff rather than a data
 * one, but it is still the caller attaching their own third-party account, and the server independently
 * refuses a link for a provider whose policy has not enabled sign-in. An app that wants the two
 * separable asserts `unlink` for the link mode instead.
 */
export const userExternalConnectionReadAuthorizeState: DemoReadModelFunction<ReadUserExternalConnectionAuthorizeStateParams, UserExternalConnectionAuthorizeStateResult> = withApiDetails({
  inputType: readUserExternalConnectionAuthorizeStateParamsType,
  fn: async (request) => {
    const { nest, data, auth } = request;
    const { providerType, mode } = data;
    // a preset only applies to a connect; a link runs the provider's sign-in scopes
    const scopePreset = mode === 'link' ? undefined : (data.scopePreset ?? undefined);

    assertUserExternalConnectionProviderConnectable({
      oauthRegistry: nest.userExternalConnectionOAuthRegistry,
      policyRegistry: nest.userExternalConnectionProviderPolicyRegistry,
      providerType,
      authRoles: authRolesInRequest(request),
      scopePreset
    });

    const uid = auth.uid;

    return nest.useModel('userExternalConnection', {
      request,
      key: firestoreModelKey(userExternalConnectionIdentity, uid),
      roles: 'connect',
      use: () => ({ state: mode === 'link' ? nest.userExternalConnectionStateCoder.mintState({ mode: 'link', uid, providerType }) : nest.userExternalConnectionStateCoder.mintState({ uid, providerType, scopePreset }) })
    });
  }
});
