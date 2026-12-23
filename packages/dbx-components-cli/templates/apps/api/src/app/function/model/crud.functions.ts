import { inAuthContext, onCallCreateModel, onCallDeleteModel, onCallInvokeModel, onCallQueryModel, onCallUpdateModel, onCallSpecifierHandler, onCallReadModel, onCallModel, type OnCallModelMap } from '@dereekb/firebase-server';
import { type APP_CODE_PREFIXOnCallCreateModelMap, type APP_CODE_PREFIXOnCallReadModelMap, type APP_CODE_PREFIXOnCallUpdateModelMap, type APP_CODE_PREFIXOnCallDeleteModelMap, type APP_CODE_PREFIXOnCallQueryModelMap, type APP_CODE_PREFIXOnCallInvokeModelMap, onCallWithAPP_CODE_PREFIXNestContext } from '../function';
import { profileUpdate, profileUpdateOnboard } from '../profile/profile.update';
import { notificationBoxRecipient, notificationBoxUpdate } from '../notification/notificationbox.update';
import { notificationUserResync, notificationUserUpdate } from '../notification/notificationuser.update';
import { storageFileUpdate, storageFileProcess } from '../storagefile/storagefile.update';
import { storageFileCreate, storageFileFromUpload, storageFileAllFromUpload } from '../storagefile/storagefile.create';
import { APP_CODE_PREFIX_CAPS_CALL_MODEL_CONFIG } from './crud.config';
// @dbx-addon:oidc:api-crud:imports

// MARK: Create
export const APP_CODE_PREFIX_CAPS_CREATE_MODEL_MAP: APP_CODE_PREFIXOnCallCreateModelMap = {
  storageFile: onCallSpecifierHandler({
    _: storageFileCreate,
    fromUpload: storageFileFromUpload,
    allFromUpload: storageFileAllFromUpload
  })
  // @dbx-addon:oidc:api-crud:create
};

// MARK: Read
export const APP_CODE_PREFIX_CAPS_READ_MODEL_MAP: APP_CODE_PREFIXOnCallReadModelMap = {};

// MARK: Update
export const APP_CODE_PREFIX_CAPS_UPDATE_MODEL_MAP: APP_CODE_PREFIXOnCallUpdateModelMap = {
  profile: onCallSpecifierHandler({
    _: profileUpdate,
    onboard: profileUpdateOnboard
  }),
  notificationUser: onCallSpecifierHandler({
    _: notificationUserUpdate,
    resync: notificationUserResync
  }),
  notificationBox: onCallSpecifierHandler({
    _: notificationBoxUpdate,
    recipient: notificationBoxRecipient
  }),
  storageFile: onCallSpecifierHandler({
    _: storageFileUpdate,
    process: storageFileProcess
  })
  // @dbx-addon:oidc:api-crud:update
};

// MARK: Delete
export const APP_CODE_PREFIX_CAPS_DELETE_MODEL_MAP: APP_CODE_PREFIXOnCallDeleteModelMap = {
  // @dbx-addon:oidc:api-crud:delete
};

// MARK: Query
export const APP_CODE_PREFIX_CAPS_QUERY_MODEL_MAP: APP_CODE_PREFIXOnCallQueryModelMap = {};

// MARK: Invoke
export const APP_CODE_PREFIX_CAPS_INVOKE_MODEL_MAP: APP_CODE_PREFIXOnCallInvokeModelMap = {};

// MARK: Call
export const APP_CODE_PREFIX_CAPS_CALL_MODEL_MAP: OnCallModelMap = {
  create: onCallCreateModel(APP_CODE_PREFIX_CAPS_CREATE_MODEL_MAP),
  read: onCallReadModel(APP_CODE_PREFIX_CAPS_READ_MODEL_MAP),
  update: onCallUpdateModel(APP_CODE_PREFIX_CAPS_UPDATE_MODEL_MAP),
  delete: onCallDeleteModel(APP_CODE_PREFIX_CAPS_DELETE_MODEL_MAP),
  query: onCallQueryModel(APP_CODE_PREFIX_CAPS_QUERY_MODEL_MAP),
  invoke: onCallInvokeModel(APP_CODE_PREFIX_CAPS_INVOKE_MODEL_MAP)
};

/**
 * The raw onCallModel dispatch function (with _apiDetails attached). Split out so
 * the Model API + MCP controllers can dispatch + introspect it directly.
 *
 * OIDC scope enforcement for OIDC-bearer callers is applied at the model-api layer
 * (`ModelApiDispatchConfig`, wired by the `mcp` add-on's `server/model/model.module.ts`),
 * which gates every OIDC call path before invoking this function. Use
 * {@link APP_CODE_PREFIX_CAPS_CALL_MODEL_CONFIG} for any additional callModel config.
 */
export const APP_CODE_PREFIX_CAMELCallModelFn = onCallModel(APP_CODE_PREFIX_CAPS_CALL_MODEL_MAP, APP_CODE_PREFIX_CAPS_CALL_MODEL_CONFIG);

export const APP_CODE_PREFIX_CAMELCallModel = onCallWithAPP_CODE_PREFIXNestContext(inAuthContext(APP_CODE_PREFIX_CAMELCallModelFn));
