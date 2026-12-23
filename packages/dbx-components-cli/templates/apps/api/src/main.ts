import { environment } from './environments/environment';
import { onRequest } from 'firebase-functions/v2/https';
import admin from 'firebase-admin';
import { allAppFunctions, allScheduledAppFunctions, initNestServer } from './app/app';
import { APP_CODE_PREFIX_CAPS_DEVELOPMENT_FUNCTION_MAP } from './app/function/model/development.functions';
import { firebaseServerDevFunctions } from '@dereekb/firebase-server';
import { onCallWithAPP_CODE_PREFIXNestContext } from './app/function/function';

const app = admin.initializeApp();

const { server, nest } = initNestServer(app, { environment });

export const api = onRequest({}, server);

// App Functions
export const { exampleSetUsername, callModel } = allAppFunctions(nest);

// Scheduled Functions
const allScheduledFunctions = allScheduledAppFunctions(nest);
export const { exampleSchedule } = allScheduledFunctions;

// Admin/Developer Functions
export const { dev } = firebaseServerDevFunctions({
  // `dev` accepts any signed-in user and runs the scheduled functions, so deployed builds get a stub that answers `unavailable`
  enabled: !environment.production,
  nest,
  developerFunctionsMap: APP_CODE_PREFIX_CAPS_DEVELOPMENT_FUNCTION_MAP,
  onCallFactory: onCallWithAPP_CODE_PREFIXNestContext,
  allScheduledFunctions
});
