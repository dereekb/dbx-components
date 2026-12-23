/**
 * This is a stand-alone tool used to generate .env files for your deployments. It uses the .env file as a template from which to pull keys that need to be defined.
 *
 * The expected usage is:
 *
 * node make-env.js <specifier>
 *
 * Example:
 *
 * node make-env.js staging       // This will copy all values in the current environment using the keys in the root .env value, and also look for those keys with values with a .staging prefix.
 *
 * For example, if MAILGUN_DOMAIN is defined in .env, the program will look at both MAILGUN_DOMAIN.staging and MAILGUN_DOMAIN for a value
 *
 * MAILGUN_DOMAIN_staging=staging.components.dereekb.com
 * MAILGUN_API_KEY=todo
 *
 * The suffixed keys (MAILGUN_DOMAIN_staging) belong in the environment (CircleCI, .env.local), NEVER in the .env template or
 * the .env.<specifier> files. Every template key is written to the generated .env, and the Firebase CLI rejects any key
 * that is not uppercase. A non-secret per-environment value goes in .env.<specifier> under its plain key instead.
 *
 * Never put a secret in .env.<specifier>: the deploy copies it beside the generated .env and the Firebase CLI loads
 * it last, so its value would replace the environment's. This tool refuses a key there that contradicts a
 * KEY_<SPECIFIER> value from the environment.
 *
 * The random secrets (generatedSecretKeys below) are stricter. A staging or prod build takes them only from
 * KEY_<SPECIFIER>, and throws when that is missing: their plain key holds a dev value.
 */
const fs = require('fs');
const { parse, stringify } = require('envfile');

const specifier = process.argv[2] || 'test';

const envSpecifierType = new String(specifier).toUpperCase(); // Also use this to find variables. Always lowercase
const envSpecifierTypeLower = envSpecifierType.toLowerCase();
const envSpecifierSeparator = '_';
const isDeployedSpecifier = envSpecifierTypeLower === 'staging' || envSpecifierTypeLower === 'prod';

const keysToIgnoreFromTemplate = ['PUT_YOUR_REAL_SECRETS_INTO_ENV_SECRET', 'THIS_FILE_IS_COMMITTED_TO_GITHUB']; // these keys are ignored
const keysToIgnore = new Set(keysToIgnoreFromTemplate);

// Random secrets that each deployed environment needs its own value for. Their plain key holds a dev value: this
// machine's, from .env.local, or one committed in .env. Nx loads both files into process.env, so a staging or prod build
// takes these only from KEY_STAGING / KEY_PROD. Add your app's own random secrets here.
const generatedSecretKeys = new Set(['OIDC_JWKS_ENCRYPTION_SECRET', 'USER_EXTERNAL_CONNECTION_ENCRYPTION_SECRET', 'USER_EXTERNAL_CONNECTION_STATE_SECRET', 'ZOHO_ACCESS_TOKEN_ENCRYPTION_SECRET', 'OPENROUTER_TEMPLATE_APPROVAL_SECRET']);

function isSuffixedOnlyKey(key) {
  return isDeployedSpecifier && generatedSecretKeys.has(key);
}

// An empty value is NEVER allowed, in any file this tool reads or in the env it generates.
//
// A key with an empty value is not the same as an absent key: it is a real, present key that erases
// whatever an earlier file defined. The deploy targets copy .env.<specifier> into the dist folder
// beside the .env generated here, and the Firebase CLI merges the two last-file-wins (.env, then
// .env.<projectId> / .env.<alias>), so "KEY=" in the override file silently blanks the resolved
// secret in the deployed environment. Fail here instead.
function isEmptyEnvValue(value) {
  return value == null || String(value).trim().length === 0;
}

function assertHasNoEmptyValues(source, values, ignoreKeys = new Set()) {
  const keysWithEmptyValues = Object.keys(values).filter((key) => !ignoreKeys.has(key) && isEmptyEnvValue(values[key]));

  // throw error with all failed keys.
  if (keysWithEmptyValues.length) {
    throw new Error(`The ${keysWithEmptyValues.length} environment variable(s) ${keysWithEmptyValues.map((x) => `"${x}"`).join(', ')} in ${source} each had an empty value. Empty values are never allowed. Either remove the key entirely or give it a value.`);
  }
}

// The Firebase CLI refuses to deploy an env file with any key outside this pattern.
const FIREBASE_ENV_KEY_REGEX = /^[A-Z_][A-Z0-9_]*$/;

function assertHasOnlyValidKeys(source, values) {
  const invalidKeys = Object.keys(values).filter((key) => !FIREBASE_ENV_KEY_REGEX.test(key));

  // throw error with all failed keys.
  if (invalidKeys.length) {
    throw new Error(
      `The ${invalidKeys.length} environment variable key(s) ${invalidKeys.map((x) => `"${x}"`).join(', ')} in ${source} are not valid Firebase env keys. Keys must start with an uppercase letter or underscore and contain only uppercase letters, digits, and underscores. Environment-specific values (KEY_prod) belong in the environment, or under the plain key in .env.<specifier>.`
    );
  }
}

// A committed .env.<specifier> must never contradict a value the deploy environment sets for this specifier
// (KEY_PROD / KEY_prod). The deploy copies .env.<specifier> beside the generated .env and the Firebase CLI loads
// it last, so the committed value would silently replace the environment's in the deployed functions. Plain KEY
// values are not compared: CI shares them with test runs, and .env.<specifier> may override them on purpose.
function assertHasNoShadowedEnvironmentValues(source, overrides) {
  const shadowedKeys = Object.keys(overrides).filter((key) => {
    const environmentValue = process.env[`${key}${envSpecifierSeparator}${envSpecifierType}`] || process.env[`${key}${envSpecifierSeparator}${envSpecifierTypeLower}`];
    return !isEmptyEnvValue(environmentValue) && environmentValue !== overrides[key];
  });

  // throw error with all failed keys. Never print a value.
  if (shadowedKeys.length) {
    throw new Error(
      `The ${shadowedKeys.length} key(s) ${shadowedKeys.map((x) => `"${x}"`).join(', ')} in ${source} contradict the ${envSpecifierTypeLower} value the environment sets for each (KEY_${envSpecifierType} / KEY_${envSpecifierTypeLower}). The deploy copies ${source} beside the generated .env and the Firebase CLI loads it last, so the committed value would replace the environment's. Remove each key from ${source} (secrets never belong there) or make the two values agree.`
    );
  }
}

// NOTE: If run within nx, remember that nx adds all variables within .env to the environment and, thus, process.env.
// Variables that are within bash take prority.
const templateFilePath = '.env';
const templateEnv = fs.readFileSync(templateFilePath).toString();
const template = parse(templateEnv);

assertHasOnlyValidKeys(templateFilePath, template);
assertHasNoEmptyValues(templateFilePath, template, keysToIgnore);

// Also attempt to read an overriding template file with the name .env.<environment>
// Any variables from here are not added to the template; they're just used for overriding variables in the template.
// They are the lowest level of defaults.
const specifierTemplateOverridesFilePath = `.env.${envSpecifierTypeLower}`;
let specifierTemplateOverrides = {};

if (fs.existsSync(specifierTemplateOverridesFilePath)) {
  const specifierTemplateOverridesEnv = fs.readFileSync(specifierTemplateOverridesFilePath).toString();
  specifierTemplateOverrides = parse(specifierTemplateOverridesEnv);

  assertHasOnlyValidKeys(specifierTemplateOverridesFilePath, specifierTemplateOverrides);
  assertHasNoEmptyValues(specifierTemplateOverridesFilePath, specifierTemplateOverrides, keysToIgnore);
  assertHasNoShadowedEnvironmentValues(specifierTemplateOverridesFilePath, specifierTemplateOverrides);
}

const env = {}; // this is the object that is exported

Object.keys(template)
  .filter((x) => !keysToIgnore.has(x))
  .forEach((key) => (env[key] = ''));

function copyToEnvFromProcessEnv(key, defaultValue = '') {
  const envSpecificKey = `${key}${envSpecifierSeparator}${envSpecifierType}`; // MY_ENV_VARIABLE_TEST
  const envSpecificKeyLower = `${key}${envSpecifierSeparator}${envSpecifierTypeLower}`; // MY_ENV_VARIABLE_test
  const sharedValue = isSuffixedOnlyKey(key) ? undefined : process.env[key] || specifierTemplateOverrides[key];

  env[key] = process.env[envSpecificKey] || process.env[envSpecificKeyLower] || sharedValue || defaultValue;
}

function initWithProcessEnv(defaultValue, keysSource = env) {
  Object.keys(keysSource).forEach((key) => copyToEnvFromProcessEnv(key, defaultValue));
}

function assertHasNoPlaceholderValues(defaultValue, ignoreKeys = new Set()) {
  const keysWithPlaceholderValues = [];

  Object.keys(env)
    .filter((x) => !ignoreKeys.has(x))
    .forEach((key) => {
      const value = env[key];

      if (value === defaultValue) {
        keysWithPlaceholderValues.push(key);
      }
    });

  // throw error with all failed keys.
  if (keysWithPlaceholderValues.length) {
    const suffixedKeys = keysWithPlaceholderValues.filter((key) => isSuffixedOnlyKey(key)).map((key) => `"${key}${envSpecifierSeparator}${envSpecifierType}"`);
    const suffixedKeysNote = suffixedKeys.length ? ` Set ${suffixedKeys.join(', ')} for the generated secrets: their plain keys hold dev values, which are never deployed. If ${envSpecifierTypeLower} already runs on a value, set that one: a new one breaks the data stored with it.` : '';

    throw new Error(`The ${keysWithPlaceholderValues.length} environment variable(s) ${keysWithPlaceholderValues.map((x) => `"${x}"`).join(', ')} each had a placeholder value set. Ensure each exists in the environment.${suffixedKeysNote}`);
  }
}

// Copies the resolved value from sourceKey to targetKey if targetKey is still the placeholder
function copyEnvValueIfUnset(targetKey, sourceKey, defaultValue) {
  if (env[targetKey] === defaultValue && env[sourceKey] && env[sourceKey] !== defaultValue) {
    env[targetKey] = env[sourceKey];
  }
}

// Processes an array of env fallback configs. Each entry has a source key and one or more target keys.
// For each target that is still unset (placeholder), copies the resolved value from source.
//
// Example usage (place after initWithProcessEnv):
//
//   applyEnvFallbacks(
//     [
//       { target: 'SERVICE_CRM_REFRESH_TOKEN', source: 'SERVICE_ACCOUNTS_REFRESH_TOKEN' },
//       { target: ['SERVICE_CRM_CLIENT_ID', 'SERVICE_SIGN_CLIENT_ID'], source: 'SERVICE_ACCOUNTS_CLIENT_ID' }
//     ],
//     defaultPlaceholderValue
//   );
//
function applyEnvFallbacks(fallbacks, defaultValue) {
  fallbacks.forEach(({ target, source }) => {
    const targets = Array.isArray(target) ? target : [target];
    targets.forEach((t) => copyEnvValueIfUnset(t, source, defaultValue));
  });
}

// ======================================
// Configure Here using JS
// ======================================
const defaultPlaceholderValue = 'placeholder'; // This is the default value to use if an environment variable that is requested is not defined.
initWithProcessEnv(defaultPlaceholderValue); // Init with process.env, copying values from process.env onto the existing keys of our env variable

// Explicit Declaration
copyToEnvFromProcessEnv('MAILGUN_DOMAIN', defaultPlaceholderValue);

// ======================================
// Finish Configuration
// ======================================

// Check no value ended up empty. This runs for every specifier, and after every explicit declaration above.
assertHasNoEmptyValues('the generated env', env);

// Check there are no placeholder values remaining when targeting either staging or prod.
if (isDeployedSpecifier) {
  assertHasNoPlaceholderValues(defaultPlaceholderValue);
}

console.log(stringify(env)); // output to console/stdout to allow piping.
