import { type CreateUserExternalConnectionParams, createUserExternalConnectionParamsType, onCallCreateModelResultWithDocs } from '@dereekb/firebase';
import { authRolesInRequest, withApiDetails } from '@dereekb/firebase-server';
import { assertHasConnectableUserExternalConnectionProvider } from '@dereekb/firebase-server/model';
import { type DemoCreateModelFunction } from '../function.context';

/**
 * Creates the calling user's connection document.
 *
 * This is where "may this user have external connections at all?" belongs. Every other
 * client-reachable operation asserts a role against the document, and a role map is only consulted
 * for a document that exists — so gating creation gates the whole feature for a user, and neither
 * the connect handoff nor the disconnect write has to carry an entry policy of its own.
 *
 * `assertHasConnectableUserExternalConnectionProvider()` admits exactly the callers who may connect at least one
 * mounted provider, judged by the same provider policies (and `adminRule`) as the connect gate, so `create` and the
 * connect gate never disagree about who may use the feature. In the demo that is every user, because `calcom`, `zoho`
 * and `trello` are open to anyone. An app with a further rule of its own (a plan tier, an admin-granted flag) asserts
 * it here too.
 */
export const userExternalConnectionCreate: DemoCreateModelFunction<CreateUserExternalConnectionParams> = withApiDetails({
  inputType: createUserExternalConnectionParamsType,
  fn: async (request) => {
    const { nest, auth } = request;
    const uid = auth.uid;

    assertHasConnectableUserExternalConnectionProvider({
      oauthRegistry: nest.userExternalConnectionOAuthRegistry,
      policyRegistry: nest.userExternalConnectionProviderPolicyRegistry,
      authRoles: authRolesInRequest(request)
    });

    const document = await nest.userExternalConnectionActions.createUserExternalConnection({ uid });
    return onCallCreateModelResultWithDocs(document);
  }
});
