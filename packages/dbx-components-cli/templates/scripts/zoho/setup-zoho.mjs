#!/usr/bin/env node
// Scaffold a Zoho integration into a dbx-components project.
//
// Reads dbx.setup.json (written by dbx-components-cli setup) for project naming,
// prompts for which Zoho products to wire up, and renders templates from
// ./templates/ into apps/<api>/src/app/api/zoho/.
//
// Adds the Zoho keys the generated code reads to the project's .env template, one key at a time (never twice). It
// never writes the committed .env.staging / .env.prod overlays: the deploy copies .env.<env> beside the generated
// .env and the Firebase CLI loads it last, so a Zoho key there would replace the CI credential in the deployed
// functions.
//
// Usage:
//   node scripts/zoho/setup-zoho.mjs                       (interactive)
//   node scripts/zoho/setup-zoho.mjs --products=recruit,sign --yes
//
// Supported products: recruit, crm, sign

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { readDbxSetup } from '../_lib/setup-config.mjs';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const TEMPLATES_DIR = join(SCRIPT_DIR, 'templates');
const SUPPORTED_PRODUCTS = ['recruit', 'crm', 'sign'];

// MARK: CLI args
function parseArgs(argv) {
  const args = { products: null, yes: false };

  for (const raw of argv.slice(2)) {
    if (raw === '--yes' || raw === '-y') {
      args.yes = true;
    } else if (raw.startsWith('--products=')) {
      args.products = raw
        .slice('--products='.length)
        .split(',')
        .map((p) => p.trim().toLowerCase())
        .filter(Boolean);
    } else {
      throw new Error(`Unknown arg: ${raw}`);
    }
  }

  return args;
}

function validateProducts(products) {
  const invalid = products.filter((p) => !SUPPORTED_PRODUCTS.includes(p));

  if (invalid.length > 0) {
    throw new Error(`Unsupported products: ${invalid.join(', ')}. Supported: ${SUPPORTED_PRODUCTS.join(', ')}`);
  }

  if (products.length === 0) {
    throw new Error('No products selected. Pick at least one of: ' + SUPPORTED_PRODUCTS.join(', '));
  }

  return products;
}

// MARK: Interactive prompt
async function promptProducts() {
  const rl = createInterface({ input: stdin, output: stdout });
  let result = null;

  try {
    console.log('\nWhich Zoho products do you want to wire up?');
    SUPPORTED_PRODUCTS.forEach((p, i) => console.log(`  ${i + 1}) ${p}`));
    const answer = await rl.question('Enter comma-separated names or numbers (e.g. "recruit,sign" or "1,3"): ');

    result = answer
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .map((s) => {
        const asNum = Number.parseInt(s, 10);
        return Number.isInteger(asNum) && asNum >= 1 && asNum <= SUPPORTED_PRODUCTS.length ? SUPPORTED_PRODUCTS[asNum - 1] : s;
      })
      .filter(Boolean);
  } finally {
    rl.close();
  }

  return result;
}

async function promptConfirm(message) {
  const rl = createInterface({ input: stdin, output: stdout });
  let confirmed = false;

  try {
    const answer = await rl.question(`${message} [y/N]: `);
    confirmed = /^y(es)?$/i.test(answer.trim());
  } finally {
    rl.close();
  }

  return confirmed;
}

// MARK: Template processing
function applyConditionalBlocks(text, products) {
  const lines = text.split('\n');
  const out = [];
  let skipDepth = 0;

  for (const line of lines) {
    const ifMatch = line.match(/^\s*\/\/#if\s+(\w+)\s*$/);
    const endifMatch = line.match(/^\s*\/\/#endif\s*$/);

    if (ifMatch) {
      const product = ifMatch[1];

      if (skipDepth > 0 || !products.includes(product)) {
        skipDepth += 1;
      }
    } else if (endifMatch) {
      if (skipDepth > 0) {
        skipDepth -= 1;
      }
    } else if (skipDepth === 0) {
      out.push(line);
    }
  }

  return out.join('\n');
}

function substituteTokens(text, tokens) {
  let result = text;

  for (const [key, value] of Object.entries(tokens)) {
    result = result.split(key).join(value);
  }

  return result;
}

function collapseBlankLines(text) {
  return text.replace(/\n{3,}/g, '\n\n');
}

async function renderTemplate(templateName, products, tokens) {
  const path = join(TEMPLATES_DIR, templateName);
  const raw = await readFile(path, 'utf8');
  const filtered = applyConditionalBlocks(raw, products);
  const substituted = substituteTokens(filtered, tokens);
  return collapseBlankLines(substituted);
}

// MARK: api.module.ts patching
function importPathFor(className) {
  return className.endsWith('SignWebhookModule') ? './zoho/zoho.sign.webhook.module' : './zoho/zoho.module';
}

async function patchApiModule(apiModulePath, classNames) {
  if (!existsSync(apiModulePath)) {
    const modules = classNames.map((name) => `${name} (./api/${importPathFor(name).slice(2)})`).join(' and ');
    return { changed: false, reason: `file does not exist; import ${modules} in app.module.ts by hand` };
  }

  const original = await readFile(apiModulePath, 'utf8');
  const missing = classNames.filter((name) => !original.includes(`import { ${name} }`));
  const lines = original.split('\n');
  const lastImportIdx = lines.reduce((acc, line, idx) => (line.startsWith('import ') ? idx : acc), -1);

  if (lastImportIdx === -1) {
    throw new Error(`No import statements found in ${apiModulePath}.`);
  }

  const newImportLines = missing.map((name) => `import { ${name} } from '${importPathFor(name)}';`);
  const withImports = [...lines.slice(0, lastImportIdx + 1), ...newImportLines, ...lines.slice(lastImportIdx + 1)].join('\n');

  // Inject into imports: [...] array of @Module decorator
  const updated = withImports.replace(/imports:\s*\[([^\]]*)\]/, (match, inner) => {
    const trimmed = inner.trim();
    const additions = classNames.filter((name) => !inner.includes(name)).join(', ');

    if (additions.length === 0) {
      return match;
    }

    return trimmed.length === 0 ? `imports: [${additions}]` : `imports: [${trimmed}, ${additions}]`;
  });

  if (updated === original) {
    return { changed: false, reason: 'no changes needed' };
  }

  await writeFile(apiModulePath, updated, 'utf8');
  return { changed: true };
}

// MARK: env file patching
// The only env file this script writes. .env.staging / .env.prod are committed overlays the deploy loads last; a
// Zoho key there replaces the CI credential in the deployed functions, so they are never touched.
const ENV_FILE = '.env';

// A line that declares a key: KEY=value, or the commented-out "# KEY=value" form env.tmpl uses for an optional key.
const ENV_KEY_LINE_REGEX = /^\s*(?:#\s*)?(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/;

function envLineKey(line) {
  const match = ENV_KEY_LINE_REGEX.exec(line);
  return match ? match[1] : null;
}

function isEnvCommentLine(line) {
  return line.trim().startsWith('#') && envLineKey(line) == null;
}

// Returns the part of the rendered env block that existingText does not declare yet: { text, addedKeys }.
//
// Keys are compared one at a time, active or commented out, so a key is never declared twice, and a key the user
// commented out is never re-added. The block is read as blank-line-separated paragraphs. A paragraph keeps its
// missing key lines plus the comment lines existingText does not already hold, and drops out when none of its keys
// is missing. A comment-only paragraph (the header) is kept only alongside one that adds a key. text is null when
// every key is already declared.
function missingEnvBlock(existingText, envBlock) {
  const existingLines = existingText.split(/\r?\n/);
  const existingKeys = new Set(existingLines.map(envLineKey).filter((key) => key != null));
  const existingComments = new Set(existingLines.filter(isEnvCommentLine).map((line) => line.trim()));
  const paragraphs = envBlock
    .split(/\r?\n[ \t]*\r?\n/)
    .map((paragraph) => paragraph.split(/\r?\n/).filter((line) => line.trim().length > 0))
    .filter((lines) => lines.length > 0);

  const keptParagraphs = [];
  const addedKeys = [];

  for (const lines of paragraphs) {
    const declaresKeys = lines.some((line) => envLineKey(line) != null);
    const kept = lines.filter((line) => {
      const key = envLineKey(line);
      return key == null ? !existingComments.has(line.trim()) : !existingKeys.has(key);
    });
    const keptKeyLines = kept.filter((line) => envLineKey(line) != null);

    if (kept.length > 0 && (!declaresKeys || keptKeyLines.length > 0)) {
      keptParagraphs.push(kept);
      keptKeyLines.forEach((line) => addedKeys.push({ key: envLineKey(line), commentedOut: line.trim().startsWith('#') }));
    }
  }

  const text = addedKeys.length === 0 ? null : keptParagraphs.map((lines) => lines.join('\n')).join('\n\n');
  return { text, addedKeys };
}

async function appendMissingEnvKeys(envPath, envBlock) {
  let result;

  if (!existsSync(envPath)) {
    result = { changed: false, addedKeys: [], reason: 'file does not exist; copy the keys from scripts/zoho/templates/env.tmpl by hand' };
  } else {
    const original = await readFile(envPath, 'utf8');
    const { text, addedKeys } = missingEnvBlock(original, envBlock);

    if (text == null) {
      result = { changed: false, addedKeys, reason: 'it already declares every Zoho key' };
    } else {
      const separator = original.length === 0 || original.endsWith('\n') ? '' : '\n';
      await writeFile(envPath, `${original}${separator}\n${text}\n`, 'utf8');
      result = { changed: true, addedKeys };
    }
  }

  return result;
}

// MARK: services.json
// The services each app uses, which `dbx-claude services status` checks the env files against. Only a project with the
// dbx-claude add-on has it.
const SERVICES_FILE = join('.dbx-claude', 'services.json');

async function declareZohoServices(projectRoot, apiAppName, products) {
  const servicesPath = join(projectRoot, SERVICES_FILE);
  let result;

  if (!existsSync(servicesPath)) {
    result = { added: [], reason: 'the project has no dbx-claude add-on' };
  } else {
    const servicesFile = JSON.parse(await readFile(servicesPath, 'utf8'));
    const uses = servicesFile.consumers?.[apiAppName]?.uses;

    if (Array.isArray(uses)) {
      const declared = new Set(uses.map((use) => (typeof use === 'string' ? use : use.service)));
      const added = products.map((product) => `zoho-${product}`).filter((service) => !declared.has(service));

      if (added.length > 0) {
        uses.push(...added.map((service) => ({ service, wiredAt: `apps/${apiAppName}/src/app/api/zoho/zoho.module.ts` })));
        await writeFile(servicesPath, `${JSON.stringify(servicesFile, null, 2)}\n`, 'utf8');
      }

      result = { added, reason: 'it already declares them' };
    } else {
      result = { added: [], reason: `it has no "${apiAppName}" entry; add ${products.map((product) => `zoho-${product}`).join(', ')} by hand` };
    }
  }

  return result;
}

// MARK: Main
async function main() {
  const args = parseArgs(process.argv);
  const config = await readDbxSetup();
  const products = validateProducts(args.products ?? (await promptProducts()));

  const tokens = {
    __APP_PASCAL__: config.appCodePrefix.pascal,
    __APP_CAMEL__: config.appCodePrefix.camel,
    __FIREBASE_COMPONENTS__: config.components.firebase
  };

  const apiAppName = config.apps.api;
  const zohoDir = join(config.projectRoot, 'apps', apiAppName, 'src', 'app', 'api', 'zoho');
  const apiModulePath = join(config.projectRoot, 'apps', apiAppName, 'src', 'app', 'api', 'api.module.ts');

  // Plan files to write
  const filesToWrite = [
    { tmpl: 'zoho.module.ts.tmpl', out: 'zoho.module.ts' },
    { tmpl: 'zoho.service.ts.tmpl', out: 'zoho.service.ts' }
  ];

  if (products.includes('recruit')) {
    filesToWrite.push({ tmpl: 'zoho.recruit.service.ts.tmpl', out: 'zoho.recruit.service.ts' });
  }
  if (products.includes('crm')) {
    filesToWrite.push({ tmpl: 'zoho.crm.service.ts.tmpl', out: 'zoho.crm.service.ts' });
  }
  if (products.includes('sign')) {
    filesToWrite.push({ tmpl: 'zoho.sign.service.ts.tmpl', out: 'zoho.sign.service.ts' }, { tmpl: 'zoho.sign.webhook.module.ts.tmpl', out: 'zoho.sign.webhook.module.ts' });
  }

  // Show plan
  console.log('\nProject:', config.projectName);
  console.log('Prefix:', config.appCodePrefix.pascal, '/', config.appCodePrefix.camel);
  console.log('API app:', apiAppName);
  console.log('Products:', products.join(', '));
  console.log('\nWill write:');
  filesToWrite.forEach((f) => console.log(`  + ${join(zohoDir, f.out)}`));
  console.log(`\nWill patch:\n  ~ ${apiModulePath}`);
  console.log(`\nWill add any missing Zoho keys to:\n  ~ ${join(config.projectRoot, ENV_FILE)}  (never .env.staging / .env.prod)`);

  const confirmed = args.yes || (await promptConfirm('\nProceed?'));

  if (!confirmed) {
    console.log('Aborted.');
    return;
  }

  // Refuse to clobber
  await mkdir(zohoDir, { recursive: true });
  const existing = [];

  for (const { out } of filesToWrite) {
    const path = join(zohoDir, out);
    if (existsSync(path)) {
      existing.push(out);
    }
  }

  if (existing.length > 0) {
    throw new Error(`Refusing to overwrite existing files in ${zohoDir}: ${existing.join(', ')}. Remove them first to re-run.`);
  }

  // Render & write
  for (const { tmpl, out } of filesToWrite) {
    const content = await renderTemplate(tmpl, products, tokens);
    await writeFile(join(zohoDir, out), content, 'utf8');
    console.log(`  wrote ${out}`);
  }

  // Patch api.module.ts
  const moduleClasses = [`${tokens.__APP_PASCAL__}ApiZohoModule`];

  if (products.includes('sign')) {
    moduleClasses.push(`${tokens.__APP_PASCAL__}ApiZohoSignWebhookModule`);
  }

  const apiResult = await patchApiModule(apiModulePath, moduleClasses);
  console.log(apiResult.changed ? `  patched api.module.ts` : `  api.module.ts unchanged (${apiResult.reason})`);

  // Add the missing Zoho keys to the .env template only
  const envBlock = await renderTemplate('env.tmpl', products, tokens);
  const envResult = await appendMissingEnvKeys(join(config.projectRoot, ENV_FILE), envBlock);

  if (envResult.changed) {
    console.log(`  added to ${ENV_FILE}: ${envResult.addedKeys.map(({ key, commentedOut }) => (commentedOut ? `${key} (commented out)` : key)).join(', ')}`);
  } else {
    console.log(`  ${ENV_FILE} unchanged (${envResult.reason})`);
  }

  console.log('  .env.staging / .env.prod untouched (committed overlays never hold Zoho credentials)');

  const servicesResult = await declareZohoServices(config.projectRoot, apiAppName, products);
  console.log(servicesResult.added.length > 0 ? `  added to ${SERVICES_FILE}: ${servicesResult.added.join(', ')}` : `  ${SERVICES_FILE} unchanged (${servicesResult.reason})`);

  console.log('\nDone. Next steps:');
  console.log('  1. Set a real value for every Zoho key in .env that holds `placeholder`: in .env.local (gitignored) for local');
  console.log('     dev and tests, and in your CI environment for deploys (KEY, or KEY_PROD / KEY_STAGING). Never in .env,');
  console.log('     .env.staging or .env.prod: they are committed.');
  console.log('  2. To give one product its own OAuth client, uncomment its ZOHO_<PRODUCT>_ACCOUNTS_* lines in .env and set');
  console.log('     their real values in .env.local and CI at the same time.');
  console.log(`  3. Run \`npx nx build ${apiAppName}\` to verify the generated code compiles.`);
  console.log('  4. If you selected Sign, configure the webhook URL in your Zoho Sign console.');
}

try {
  await main();
} catch (err) {
  console.error('\n[setup-zoho] Error:', err.message);
  process.exit(1);
}
