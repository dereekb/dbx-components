/**
 * The folder, relative to the package root, that holds one `<id>.json` file per shipped service definition.
 */
export const PACKAGE_SERVICES_DIR = 'services';

/**
 * The pattern every service id matches. Mirrors dbx-claude's `services.ts`.
 */
export const PACKAGE_SERVICE_ID_REGEX = /^[a-z0-9][a-z0-9-]*$/;

/**
 * The pattern an `env`-surface item key and an `alsoReads` entry match. Mirrors dbx-claude's `services.ts`.
 */
export const PACKAGE_SERVICE_ENV_KEY_REGEX = /^[A-Z_][A-Z0-9_]*$/;

/**
 * The pattern an `environment`-surface item key (a dot path into an app's `environment*.ts`) matches. Mirrors dbx-claude's `services.ts`.
 */
export const PACKAGE_SERVICE_DOT_PATH_REGEX = /^[A-Za-z_$][A-Za-z0-9_$]*(?:\.[A-Za-z_$][A-Za-z0-9_$]*)*$/;

/**
 * The exported names `validatePackageServices` treats as env-key constants by default: `*_ENV_VAR`, `*_CONFIG_KEY` and `*_ENV_KEY`.
 */
export const DEFAULT_PACKAGE_ENV_KEY_CONSTANT_NAME_REGEX = /_(?:ENV_VAR|CONFIG_KEY|ENV_KEY)$/;

/**
 * The `kind` values a service definition may have. Mirrors dbx-claude's `services.ts`.
 */
export const PACKAGE_SERVICE_KINDS = ['external', 'internal', 'platform'] as const;

/**
 * A service definition's `kind`.
 */
export type PackageServiceKind = (typeof PACKAGE_SERVICE_KINDS)[number];

/**
 * The `surface` values an item may have; `env` is the default. Mirrors dbx-claude's `services.ts`.
 */
export const PACKAGE_SERVICE_ITEM_SURFACES = ['env', 'environment'] as const;

/**
 * An item's `surface`.
 */
export type PackageServiceItemSurface = (typeof PACKAGE_SERVICE_ITEM_SURFACES)[number];

/**
 * The levels an item's `required` may have, directly or per environment. Mirrors dbx-claude's `services.ts`.
 */
export const PACKAGE_SERVICE_REQUIREMENT_LEVELS = ['required', 'optional', 'unused'] as const;

/**
 * An item's requirement level.
 */
export type PackageServiceRequirementLevel = (typeof PACKAGE_SERVICE_REQUIREMENT_LEVELS)[number];

/**
 * The environments a `required` map may name, besides the `*` wildcard. Mirrors dbx-claude's `services.ts`.
 */
export const PACKAGE_SERVICE_ENVIRONMENTS = ['dev', 'test', 'staging', 'prod'] as const;

/**
 * An environment a `required` map may name.
 */
export type PackageServiceEnvironment = (typeof PACKAGE_SERVICE_ENVIRONMENTS)[number];

/**
 * The `required` map key that applies to every environment not named.
 */
export const PACKAGE_SERVICE_ANY_ENVIRONMENT = '*';

/**
 * A module namespace (`import * as entry from '../index'`) whose exported env-key constants `validatePackageServices` checks.
 */
export type PackageServicesModule = object;
