import {
  firestoreModelKey,
  type ReadUserExternalConnectionDataParams,
  type ReadUserExternalConnectionDataResult,
  readUserExternalConnectionDataParamsType,
  type UpdateUserExternalConnectionDataParams,
  type UpdateUserExternalConnectionDataResult,
  updateUserExternalConnectionDataParamsType,
  userExternalConnectionIdentity
} from '@dereekb/firebase';
import { authRolesInRequest, withApiDetails } from '@dereekb/firebase-server';
import { assertUserExternalConnectionProviderConnectable, isUserExternalConnectionProviderConnectableFunction } from '@dereekb/firebase-server/model';
import { type DemoReadModelFunction, type DemoUpdateModelFunction } from '../function.context';

/**
 * Reads the caller's own stored connection data (`UserExternalConnectionData`), decrypted server-side, plus the data
 * types the caller may store.
 *
 * Always the caller's own uid, from their auth: the params take no `key`, and one sent anyway fails validation, admins
 * included. A named provider must be connectable by the caller (its connect policy decides from the caller's auth roles,
 * and a refused provider looks exactly like an unmounted one); with no provider named, the result is filtered to the
 * providers that are. The `data` role is asserted on the caller's `/uec` document, which therefore has to exist.
 */
export const userExternalConnectionReadData: DemoReadModelFunction<ReadUserExternalConnectionDataParams, ReadUserExternalConnectionDataResult> = withApiDetails({
  inputType: readUserExternalConnectionDataParamsType,
  mcp: { readOnly: true },
  fn: async (request) => {
    const { nest, data, auth } = request;
    const key = firestoreModelKey(userExternalConnectionIdentity, auth.uid);
    const connectable = { oauthRegistry: nest.userExternalConnectionOAuthRegistry, policyRegistry: nest.userExternalConnectionProviderPolicyRegistry, authRoles: authRolesInRequest(request) };

    if (data.providerType != null) {
      assertUserExternalConnectionProviderConnectable({ ...connectable, providerType: data.providerType });
    }

    const readUserExternalConnectionData = await nest.userExternalConnectionActions.readUserExternalConnectionData(data);

    return nest.useModel('userExternalConnection', {
      request,
      key,
      roles: 'data',
      use: (x) => readUserExternalConnectionData({ userExternalConnectionDocument: x.document, isProviderAllowed: isUserExternalConnectionProviderConnectableFunction(connectable) })
    });
  }
});

/**
 * Saves or removes the caller's own stored connection data for one provider, encrypted at rest.
 *
 * Always the caller's own uid, from their auth: the params take no `key`, and one sent anyway fails validation, admins
 * included.
 *
 * A `set` is a reversible preference, so it stays on the write surface; `unset` and `clear` escalate to destructive.
 * Every value is validated against the data type the demo registered (`DEMO_USER_EXTERNAL_CONNECTION_DATA_TYPES`).
 */
export const userExternalConnectionUpdateData: DemoUpdateModelFunction<UpdateUserExternalConnectionDataParams, UpdateUserExternalConnectionDataResult> = withApiDetails({
  inputType: updateUserExternalConnectionDataParamsType,
  mcp: {
    destructive: false,
    escalatingParams: { unset: { destructive: true }, clear: { destructive: true } }
  },
  fn: async (request) => {
    const { nest, data, auth } = request;
    const key = firestoreModelKey(userExternalConnectionIdentity, auth.uid);

    assertUserExternalConnectionProviderConnectable({
      oauthRegistry: nest.userExternalConnectionOAuthRegistry,
      policyRegistry: nest.userExternalConnectionProviderPolicyRegistry,
      providerType: data.providerType,
      authRoles: authRolesInRequest(request)
    });

    const updateUserExternalConnectionData = await nest.userExternalConnectionActions.updateUserExternalConnectionData(data);

    return nest.useModel('userExternalConnection', {
      request,
      key,
      roles: 'data',
      use: (x) => updateUserExternalConnectionData(x.document)
    });
  }
});
