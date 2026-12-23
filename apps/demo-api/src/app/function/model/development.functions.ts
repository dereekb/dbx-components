import { DEMO_APP_BACKFILL_USER_EXTERNAL_CONNECTION_KEYS_DEVELOPMENT_FUNCTION_SPECIFIER, DEMO_APP_BACKFILL_USER_EXTERNAL_CONNECTION_LOGINS_DEVELOPMENT_FUNCTION_SPECIFIER, DEMO_APP_EXAMPLE_DEVELOPMENT_FUNCTION_SPECIFIER, DEMO_APP_SEED_OPENROUTER_PROMPTS_DEVELOPMENT_FUNCTION_SPECIFIER } from 'demo-firebase';
import { exampleDevelopmentFunction } from '../example/example.development';
import { seedOpenRouterPromptsDevelopmentFunction } from '../openrouter/openrouter.development';
import { backfillUserExternalConnectionExternalAccountKeysDevelopmentFunction, backfillUserExternalConnectionLoginsDevelopmentFunction } from '../userexternalconnection/userexternalconnection.development';
import { type DemoOnCallDevelopmentFunctionMap } from '../function.context';

export const DEMO_DEVELOPMENT_FUNCTION_MAP: DemoOnCallDevelopmentFunctionMap = {
  [DEMO_APP_EXAMPLE_DEVELOPMENT_FUNCTION_SPECIFIER]: exampleDevelopmentFunction,
  [DEMO_APP_SEED_OPENROUTER_PROMPTS_DEVELOPMENT_FUNCTION_SPECIFIER]: seedOpenRouterPromptsDevelopmentFunction,
  // one-off operator jobs that walk the whole collection. `dev` is disabled in production, so these only run against a local API
  [DEMO_APP_BACKFILL_USER_EXTERNAL_CONNECTION_KEYS_DEVELOPMENT_FUNCTION_SPECIFIER]: backfillUserExternalConnectionExternalAccountKeysDevelopmentFunction,
  [DEMO_APP_BACKFILL_USER_EXTERNAL_CONNECTION_LOGINS_DEVELOPMENT_FUNCTION_SPECIFIER]: backfillUserExternalConnectionLoginsDevelopmentFunction
};
