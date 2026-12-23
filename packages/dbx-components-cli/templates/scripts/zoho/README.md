# Zoho Integration Setup Script

Generates the NestJS modules and services needed to wire `@dereekb/zoho/nestjs` (Recruit / CRM / Sign) into a dbx-components-derived app, and adds the Zoho keys they read to your `.env` template.

The script reads `dbx.setup.json` (written to the project root by `dbx-components-cli setup`) for the project's app prefix, api app name, and firebase components package — so you don't have to pass them in.

## Usage (in a downstream project)

After `dbx-components-cli setup` has run, this folder lives at `<project>/scripts/zoho/`. From the project root:

```bash
# Interactive — prompts for which products to wire up
node scripts/zoho/setup-zoho.mjs

# Non-interactive
node scripts/zoho/setup-zoho.mjs --products=recruit,crm,sign --yes
```

Supported products: `recruit`, `crm`, `sign`.

The script will:

1. Generate files under `apps/<api-app>/src/app/api/zoho/`:
   - `zoho.module.ts` — dependency module (3-tier OAuth token cache: memory → file → Firestore) + per-product modules + aggregate module
   - `zoho.service.ts` — facade injecting the selected product APIs
   - `zoho.<product>.service.ts` — per-product domain service shell (one per selected product)
   - `zoho.sign.webhook.module.ts` — only if Sign is selected
2. Patch `apps/<api-app>/src/app/api/api.module.ts` — add the aggregate module (and Sign webhook module) to its `imports` array. If that file does not exist, the script names the modules to import in `app.module.ts` by hand.
3. Add the Zoho keys the generated code reads to `.env` (see [Env keys](#env-keys)). It checks keys one at a time, so a key `.env` already declares (active or commented out) is never added twice. `.env.staging` and `.env.prod` are never touched.
4. Declare the selected products in `.dbx-claude/services.json`, when the project has the dbx-claude add-on.

After running, give every Zoho key in `.env` that holds `placeholder` a real value in `.env.local` and in your CI environment (see [Env keys](#env-keys)), then run `npx nx build <api-app>` to verify the generated code compiles.

## Env keys

`.env` is the committed template `make-env.js` builds the deploy env from. Every active key in it needs a real value in your CI environment before a staging or prod deploy: `make-env` refuses a build while one still holds `placeholder`. The script adds two kinds of keys.

**Active keys:**

- `ZOHO_ACCOUNTS_URL` and `ZOHO_API_URL`.
- The shared OAuth client: `ZOHO_ACCOUNTS_REFRESH_TOKEN`, `ZOHO_ACCOUNTS_CLIENT_ID` and `ZOHO_ACCOUNTS_CLIENT_SECRET`.
- `ZOHO_SIGN_WEBHOOK_SECRET_TOKEN`, when Sign is selected.

**Commented-out keys:** the per-product OAuth client, `ZOHO_<PRODUCT>_ACCOUNTS_REFRESH_TOKEN`, `_CLIENT_ID` and `_CLIENT_SECRET`, for each selected product.

- The Zoho reader uses a per-product key instead of the shared one whenever it is set (`ZOHO_<PRODUCT>_<KEY> ?? ZOHO_<KEY>`), even while it holds `placeholder`. So these stay commented out until a product really has its own client.
- To use one, uncomment that product's lines and set their real values in `.env.local` and CI at the same time.

**Real values never go in a committed file:**

- **Local dev and tests:** `.env.local` (gitignored). Nx loads it before `.env`, so its values win.
- **Deploys:** your CI environment, as `KEY`, or as `KEY_PROD` / `KEY_STAGING` for a value that belongs to one environment.
- **Never `.env.staging` / `.env.prod`.** The deploy copies `.env.<env>` beside the generated `.env`, and the Firebase CLI loads it last. A Zoho key there replaces your CI credential in the deployed functions, and a `placeholder` there breaks every Zoho call in that environment.

## Re-running

The script refuses to overwrite existing files. To re-run with a different product set, delete the `apps/<api-app>/src/app/api/zoho/` folder first. Env keys are checked one at a time, so a re-run with another product set adds only the keys `.env` does not declare yet.

## File layout

```
scripts/
├── _lib/
│   └── setup-config.mjs           # shared manifest reader (dbx.setup.json + prefix variant deriver)
└── zoho/
    ├── setup-zoho.mjs             # this script
    └── templates/                 # .tmpl files rendered via token substitution + //#if blocks
        ├── zoho.module.ts.tmpl
        ├── zoho.service.ts.tmpl
        ├── zoho.recruit.service.ts.tmpl
        ├── zoho.crm.service.ts.tmpl
        ├── zoho.sign.service.ts.tmpl
        ├── zoho.sign.webhook.module.ts.tmpl
        └── env.tmpl
```

## How template rendering works

`.tmpl` files are TypeScript with two preprocessor conventions:

- **Tokens** — replaced by string substitution:
  - `__APP_PASCAL__` → e.g. `MyApp`
  - `__APP_CAMEL__` → e.g. `myApp`
  - `__FIREBASE_COMPONENTS__` → e.g. `myapp-firebase` (from `dbx.setup.json` → `components.firebase`)
- **Conditional blocks** — `//#if <product>` … `//#endif`. Lines inside the block are kept only if `<product>` is in the selected set; the marker lines themselves are stripped. Use this for product-specific imports / providers / env vars.
- **`env.tmpl`** is read as blank-line-separated paragraphs. Keep each comment in the same paragraph as the keys it describes: a paragraph is written only with its missing keys, and comment lines `.env` already holds are skipped. An active `KEY=value` line is a required template key. A commented-out `# KEY=value` line is an optional key, which `make-env.js`, Nx and the Firebase CLI all ignore until it is uncommented.

## Editing this folder upstream (in the dbx-components repo)

Source of truth lives at `packages/dbx-components-cli/templates/scripts/zoho/` in the dbx-components repo. The CLI's `integrations` module scaffolds the whole `scripts/` subtree out of the bundled template archive, so a **new** file dropped in this folder is picked up with no registration step — just rebuild the CLI (`nx build dbx-components-cli`) so it lands in `templates.zip`.

The same applies to any new `.mjs` files alongside `setup-zoho.mjs`.

## Adding a new integration script (OIDC, Stripe, etc.)

1. Create a sibling folder `packages/dbx-components-cli/templates/scripts/<integration>/` with its own `setup-<integration>.mjs` and (optionally) `templates/`.
2. Import the shared helper: `import { readDbxSetup } from '../_lib/setup-config.mjs';`
3. Add a bullet in `setup/setup-project-readme.md` under "Per-integration Setup Scripts".
4. Add env keys to `.env` only, one key at a time as `setup-zoho.mjs` does. Never write `.env.staging` or `.env.prod`.
5. Declare the service in `.dbx-claude/services.json` when that file exists, as `declareZohoServices` does.
