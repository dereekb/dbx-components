import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { reconcile } from './reconcile.js';
import { expectedHandlerNames } from './naming.js';
import { validateAppModelApi, formatValidationAsMarkdown } from './index.js';
import { collectTsFiles } from '../_core/_validate/inspect.js';
import { extractHandlerEntriesFromFiles } from './extract-handlers.js';
import type { HandlerMcpReadOnly, ValidateReport } from './types.js';

const WORKSPACE_ROOT = resolve(fileURLToPath(import.meta.url), '../../../../../../..');
const COMPONENT_DIR = 'components/demo-firebase';
const COMPONENT_ABS = resolve(WORKSPACE_ROOT, COMPONENT_DIR);
const API_DIR = 'apps/demo-api';
const API_ABS = resolve(WORKSPACE_ROOT, API_DIR);

describe('validateAppModelApi (demo-firebase + demo-api)', () => {
  it('reads handler map and produces non-empty entries', async () => {
    const report = await validateAppModelApi({
      componentAbs: COMPONENT_ABS,
      componentDir: COMPONENT_DIR,
      apiAbs: API_ABS,
      apiDir: API_DIR
    });
    expect(report.handlerMapStatus.kind).toBe('ok');
    expect(report.entries.length).toBeGreaterThan(0);
    expect(report.summaries.length).toBeGreaterThan(0);

    const matchedRow = report.entries.find((e) => e.model === 'profile' && e.verb === 'update' && e.specifier === 'username');
    expect(matchedRow?.declared).toBeDefined();
    expect(matchedRow?.handler?.handlerName).toBe('profileUpdateUsername');

    const markdown = formatValidationAsMarkdown(report);
    expect(markdown).toContain('# Model API validation');
    expect(markdown).toContain('`profile`');
  });

  it('reconciles upstream @dereekb/firebase declarations as matched (not orphan handlers)', async () => {
    const report = await validateAppModelApi({
      componentAbs: COMPONENT_ABS,
      componentDir: COMPONENT_DIR,
      apiAbs: API_ABS,
      apiDir: API_DIR
    });

    const upstreamCells: ReadonlyArray<{ readonly model: string; readonly verb: 'create' | 'read' | 'update' | 'delete' | 'query'; readonly specifier: string | undefined; readonly handlerName: string }> = [
      { model: 'oidcEntry', verb: 'create', specifier: 'client', handlerName: 'oidcEntryCreateClient' },
      { model: 'oidcEntry', verb: 'update', specifier: 'client', handlerName: 'oidcEntryUpdateClient' },
      { model: 'oidcEntry', verb: 'update', specifier: 'rotateClientSecret', handlerName: 'oidcEntryRotateClientSecret' },
      { model: 'oidcEntry', verb: 'delete', specifier: 'client', handlerName: 'oidcEntryDeleteClient' },
      { model: 'storageFile', verb: 'create', specifier: '_', handlerName: 'storageFileCreate' },
      { model: 'storageFile', verb: 'read', specifier: 'download', handlerName: 'storageFileDownload' },
      { model: 'storageFileGroup', verb: 'update', specifier: 'regenerateContent', handlerName: 'storageFileGroupRegenerateContent' },
      { model: 'notification', verb: 'update', specifier: 'send', handlerName: 'notificationSend' },
      { model: 'notificationBox', verb: 'update', specifier: '_', handlerName: 'notificationBoxUpdate' },
      { model: 'notificationUser', verb: 'update', specifier: 'resync', handlerName: 'notificationUserResync' }
    ];

    for (const cell of upstreamCells) {
      const row = report.entries.find((e) => e.model === cell.model && e.verb === cell.verb && e.specifier === cell.specifier);
      expect(row, `expected ${cell.model}.${cell.verb}.${cell.specifier ?? '_'} to be reconciled`).toBeDefined();
      expect(row?.declared, `expected upstream declaration for ${cell.model}.${cell.verb}.${cell.specifier ?? '_'}`).toBeDefined();
      expect(row?.handler?.handlerName).toBe(cell.handlerName);
    }

    // Upstream-declared cells must no longer be flagged as orphan handlers.
    // (`notification.create._` is intentionally excluded — that handler is wired in
    //  demo-api but genuinely undeclared upstream, so it remains a real orphan.)
    const reconciledModels = new Set(['oidcEntry', 'storageFile', 'storageFileGroup', 'notificationBox', 'notificationUser']);
    const stillOrphan = report.issues.filter((i) => i.code === 'ORPHAN_HANDLER' && reconciledModels.has(i.model));
    const stillOrphanLabel = stillOrphan
      .map((i) => {
        const suffix = i.specifier ? `.${i.specifier}` : '';
        return `${i.model}.${i.verb}${suffix}`;
      })
      .join(', ');
    expect(stillOrphan, `unexpected upstream orphans: ${stillOrphanLabel}`).toEqual([]);
    const notificationSendOrphan = report.issues.find((i) => i.code === 'ORPHAN_HANDLER' && i.model === 'notification' && i.specifier === 'send');
    expect(notificationSendOrphan).toBeUndefined();
  });

  it('filters by model', async () => {
    const report = await validateAppModelApi({
      componentAbs: COMPONENT_ABS,
      componentDir: COMPONENT_DIR,
      apiAbs: API_ABS,
      apiDir: API_DIR,
      modelFilter: 'Profile'
    });
    expect(report.summaries.every((s) => s.model.toLowerCase() === 'profile')).toBe(true);
  });
});

describe('validateAppModelApi (downstream project with installed packages)', () => {
  const DOWNSTREAM_COMPONENT_DIR = 'components/myapp-firebase';
  const DOWNSTREAM_API_DIR = 'apps/myapp-api';

  // Shaped like a scaffolded project: `paths` maps only its own library, the library's package.json lists no `@dereekb/*`
  // package, and `@dereekb/firebase` is installed, so it ships declaration files.
  const DOWNSTREAM_FILES: Readonly<Record<string, string>> = {
    'tsconfig.base.json': JSON.stringify({ compilerOptions: { paths: { 'myapp-firebase': [`${DOWNSTREAM_COMPONENT_DIR}/src/index.ts`] } } }),
    [`${DOWNSTREAM_COMPONENT_DIR}/package.json`]: JSON.stringify({ name: 'myapp-firebase', dependencies: { tslib: '^2.3.0' } }),
    [`${DOWNSTREAM_COMPONENT_DIR}/src/lib/functions.ts`]: `import { storageFileFunctionMap, StorageFileFunctions } from '@dereekb/firebase';\n`,
    'node_modules/@dereekb/firebase/src/lib/model/storagefile/storagefile.api.d.ts': `import { type ModelFirebaseCrudFunctionConfigMap } from '../../client';
/**
 * Parameters for creating a StorageFile.
 */
export interface CreateStorageFileParams {
  readonly key?: string;
}
/**
 * Parameters for deleting a StorageFile.
 */
export interface DeleteStorageFileParams {
  readonly key: string;
}
export type StorageFileFunctionTypeMap = {};
export type StorageFileModelCrudFunctionsConfig = {
  readonly storageFile: {
    readonly create: {
      /**
       * Creates a StorageFile.
       */
      _: CreateStorageFileParams;
    };
    /**
     * Deletes a StorageFile.
     */
    readonly delete: DeleteStorageFileParams;
  };
};
export declare const storageFileModelCrudFunctionsConfig: ModelFirebaseCrudFunctionConfigMap<StorageFileModelCrudFunctionsConfig, StorageFileTypes>;
export declare const storageFileFunctionMap: import("../..").ModelFirebaseFunctionMapFactory<StorageFileFunctionTypeMap, StorageFileModelCrudFunctionsConfig>;
`,
    [`${DOWNSTREAM_API_DIR}/src/app/function/model/crud.functions.ts`]: `import { onCallCreateModel, onCallSpecifierHandler, type OnCallModelMap } from '@dereekb/firebase-server';
import { storageFileCreate, storageFileCreateUndeclared } from '../storagefile/storagefile.create';

export const MYAPP_CREATE_MODEL_MAP: MyappOnCallCreateModelMap = {
  storageFile: onCallSpecifierHandler({
    _: storageFileCreate,
    undeclared: storageFileCreateUndeclared
  })
};

export const MYAPP_CALL_MODEL_MAP: OnCallModelMap = {
  create: onCallCreateModel(MYAPP_CREATE_MODEL_MAP)
};
`
  };

  let workspaceRoot: string;
  let report: ValidateReport;

  beforeAll(async () => {
    workspaceRoot = await mkdtemp(join(tmpdir(), 'dbx-model-api-downstream-'));

    for (const [path, text] of Object.entries(DOWNSTREAM_FILES)) {
      const absPath = join(workspaceRoot, path);
      await mkdir(dirname(absPath), { recursive: true });
      await writeFile(absPath, text);
    }

    report = await validateAppModelApi({
      componentAbs: join(workspaceRoot, DOWNSTREAM_COMPONENT_DIR),
      componentDir: DOWNSTREAM_COMPONENT_DIR,
      apiAbs: join(workspaceRoot, DOWNSTREAM_API_DIR),
      apiDir: DOWNSTREAM_API_DIR
    });
  });

  afterAll(async () => {
    await rm(workspaceRoot, { recursive: true, force: true });
  });

  it('matches a wired handler with the installed declaration', () => {
    const row = report.entries.find((e) => e.model === 'storageFile' && e.verb === 'create' && e.specifier === '_');
    expect(row?.handler?.handlerName).toBe('storageFileCreate');
    expect(row?.declared?.sourceFile).toBe('node_modules/@dereekb/firebase/src/lib/model/storagefile/storagefile.api.d.ts');
    expect(row?.declared?.description).toBe('Creates a StorageFile.');
  });

  it('does not report an installed call the app leaves unwired', () => {
    expect(report.entries.filter((e) => e.verb === 'delete')).toEqual([]);
    expect(report.issues.filter((i) => i.code === 'MISSING_HANDLER')).toEqual([]);
  });

  it('keeps a handler no package declares as an orphan', () => {
    expect(report.issues.map((i) => `${i.code} ${i.model}.${i.verb}.${i.specifier}`)).toEqual(['ORPHAN_HANDLER storageFile.create.undeclared']);
  });
});

describe('HANDLER_MCP_READ_ONLY_UNSET (demo-firebase + demo-api)', () => {
  const HEALTH_CHECK_REL = 'src/app/function/notification/notificationuser.update.ts';
  const HEALTH_CHECK_HANDLER_DECLARATION = /^export const notificationUserHealthCheck(?:Autofix)?:/;

  function render(status: HandlerMcpReadOnly | undefined): string {
    return status?.kind === 'declared' ? `declared(${status.value ?? '?'})` : (status?.kind ?? 'none');
  }

  it('reads every demo invoke handler as declared', async () => {
    const report = await validateAppModelApi({ componentAbs: COMPONENT_ABS, componentDir: COMPONENT_DIR, apiAbs: API_ABS, apiDir: API_DIR });
    const invokes = report.entries.filter((e) => e.verb === 'invoke').map((e) => `${e.model}.${e.specifier ?? '_'}: ${render(e.handler?.mcpReadOnly)}`);
    expect(invokes).toEqual([
      'editorTabUser.ask: declared(false)',
      'editorTabUser.tell: declared(false)',
      'guestbookEntry.allPublishedEntries: declared(true)',
      'guestbookEntry.entryDetails: declared(true)',
      'notificationUser.healthCheck: declared(false)',
      'notificationUser.healthCheckAutofix: declared(false)',
      'openRouterPrompt.previewTemplate: declared(true)'
    ]);
    expect(report.issues.filter((x) => x.code === 'HANDLER_MCP_READ_ONLY_UNSET')).toHaveLength(0);
    expect(report.warningCount).toBe(0);
    expect(report.errorCount).toBe(4);
    expect(formatValidationAsMarkdown(report)).not.toContain('MCP read/write classification not checked');
  });

  it('flags exactly the two healthCheck handlers when they leave readOnly unset', async () => {
    const files = await collectTsFiles(resolve(API_ABS, 'src/app/function'), API_ABS);
    let replacements = 0;
    const patched = files.map((file) => {
      let result = file;
      if (file.relPath === HEALTH_CHECK_REL) {
        // Only strip readOnly from the two healthCheck handlers; other handlers in this file (e.g. the push device updates) also declare `readOnly: false`.
        const text = file.text
          .split(/^(?=export const )/m)
          .map((block) =>
            HEALTH_CHECK_HANDLER_DECLARATION.test(block)
              ? block.replaceAll(/^[ \t]*readOnly: false,?\n/gm, () => {
                  replacements += 1;
                  return '';
                })
              : block
          )
          .join('');
        result = { relPath: file.relPath, text };
      }
      return result;
    });
    expect(replacements).toBe(2);

    const { entries } = extractHandlerEntriesFromFiles({ files: patched, apiAbs: API_ABS, apiDir: API_DIR });
    const { issues } = reconcile({ declared: [], handlers: entries });
    const patchedLines = (patched.find((x) => x.relPath === HEALTH_CHECK_REL)?.text ?? '').split('\n');
    const lineOf = (name: string) => patchedLines.findIndex((x) => x.startsWith(`export const ${name}:`)) + 1;
    expect(issues.filter((x) => x.code === 'HANDLER_MCP_READ_ONLY_UNSET').map((x) => `${x.model}.${x.verb}.${x.specifier} @ ${x.source}`)).toEqual([
      `notificationUser.invoke.healthCheck @ ${API_DIR}/${HEALTH_CHECK_REL}:${lineOf('notificationUserHealthCheck')}`,
      `notificationUser.invoke.healthCheckAutofix @ ${API_DIR}/${HEALTH_CHECK_REL}:${lineOf('notificationUserHealthCheckAutofix')}`
    ]);
  });
});

describe('MISSING_DESCRIPTION (demo-firebase + demo-api)', () => {
  it('finds a description on every demo entry, including the upstream @dereekb/firebase ones', async () => {
    const report = await validateAppModelApi({ componentAbs: COMPONENT_ABS, componentDir: COMPONENT_DIR, apiAbs: API_ABS, apiDir: API_DIR });
    expect(report.issues.filter((x) => x.code === 'MISSING_DESCRIPTION').map((x) => `${x.model}.${x.verb}.${x.specifier ?? '_'} @ ${x.source}`)).toEqual([]);
  });

  it('reads the config member and params interface summaries off the declarations', async () => {
    const report = await validateAppModelApi({ componentAbs: COMPONENT_ABS, componentDir: COMPONENT_DIR, apiAbs: API_ABS, apiDir: API_DIR });
    const declaredFor = (model: string, verb: string, specifier?: string) => report.entries.find((e) => e.model === model && e.verb === verb && e.specifier === specifier)?.declared;
    expect(declaredFor('guestbookEntry', 'delete')?.description).toContain("caller's own entry");
    expect(declaredFor('guestbookEntry', 'query', '_')?.paramsTypeDescription).toContain('guestbook entries');
  });
});

describe('reconcile (synthetic)', () => {
  const baseDeclared = [
    { model: 'profile', verb: 'update' as const, specifier: 'username', paramsTypeName: 'SetProfileUsernameParams', resultTypeName: undefined, sourceFile: 'src/lib/model/profile/profile.api.ts', line: 96 },
    { model: 'profile', verb: 'update' as const, specifier: '_', paramsTypeName: 'UpdateProfileParams', resultTypeName: undefined, sourceFile: 'src/lib/model/profile/profile.api.ts', line: 95 }
  ];

  it('flags MISSING_HANDLER when handler is absent', () => {
    const result = reconcile({ declared: baseDeclared, handlers: [{ model: 'profile', verb: 'update', specifier: '_', handlerName: 'profileUpdate', sourceFile: 'crud.functions.ts', line: 65 }] });
    expect(result.issues.find((i) => i.code === 'MISSING_HANDLER' && i.specifier === 'username')).toBeDefined();
    expect(result.issues.find((i) => i.code === 'MISSING_HANDLER' && i.specifier === '_')).toBeUndefined();
  });

  it('flags ORPHAN_HANDLER when handler has no declaration', () => {
    const result = reconcile({
      declared: baseDeclared,
      handlers: [
        { model: 'profile', verb: 'update', specifier: 'username', handlerName: 'profileUpdateUsername', sourceFile: 'crud.functions.ts', line: 66 },
        { model: 'profile', verb: 'update', specifier: '_', handlerName: 'profileUpdate', sourceFile: 'crud.functions.ts', line: 65 },
        { model: 'profile', verb: 'update', specifier: 'legacyMigrate', handlerName: 'profileLegacyMigrate', sourceFile: 'crud.functions.ts', line: 99 }
      ]
    });
    const orphan = result.issues.find((i) => i.code === 'ORPHAN_HANDLER');
    expect(orphan?.specifier).toBe('legacyMigrate');
    expect(result.issues.find((i) => i.code === 'MISSING_HANDLER')).toBeUndefined();
  });

  it('summarises declared / handled / matched / errors per model', () => {
    const result = reconcile({
      declared: baseDeclared,
      handlers: [{ model: 'profile', verb: 'update', specifier: 'username', handlerName: 'profileUpdateUsername', sourceFile: 'crud.functions.ts', line: 66 }]
    });
    const profile = result.summaries.find((s) => s.model === 'profile');
    expect(profile?.declaredCount).toBe(2);
    expect(profile?.handledCount).toBe(1);
    expect(profile?.matchedCount).toBe(1);
    expect(profile?.errorCount).toBe(1);
  });
});

describe('handler naming convention', () => {
  it('accepts <model><Verb> for default specifiers', () => {
    expect(expectedHandlerNames('profile', 'update', undefined)).toEqual(['profileUpdate']);
    expect(expectedHandlerNames('profile', 'update', '_')).toEqual(['profileUpdate']);
  });

  it('accepts both <model><Verb><Specifier> and <model><Specifier> forms', () => {
    expect(expectedHandlerNames('guestbookEntry', 'update', 'insert')).toEqual(['guestbookEntryUpdateInsert', 'guestbookEntryInsert']);
  });

  it('flags HANDLER_NAMING_MISMATCH when handler does not follow the convention', () => {
    const declared = [{ model: 'guestbookEntry', verb: 'update' as const, specifier: 'insert', paramsTypeName: 'InsertGuestbookEntryParams', resultTypeName: undefined, sourceFile: 'src/lib/model/guestbook/guestbookentry.api.ts', line: 42 }];
    const handlers = [{ model: 'guestbookEntry', verb: 'update' as const, specifier: 'insert', handlerName: 'insertGuestbookEntry', sourceFile: 'crud.functions.ts', line: 65 }];
    const result = reconcile({ declared, handlers });
    const naming = result.issues.find((i) => i.code === 'HANDLER_NAMING_MISMATCH');
    expect(naming).toBeDefined();
    expect(naming?.message).toContain('guestbookEntryUpdateInsert');
    expect(naming?.message).toContain('guestbookEntryInsert');
  });

  it('does not flag handlers that already follow the convention', () => {
    const declared = [
      { model: 'profile', verb: 'update' as const, specifier: 'username', paramsTypeName: 'SetProfileUsernameParams', resultTypeName: undefined, sourceFile: 'src/lib/model/profile/profile.api.ts', line: 96 },
      { model: 'profile', verb: 'update' as const, specifier: '_', paramsTypeName: 'UpdateProfileParams', resultTypeName: undefined, sourceFile: 'src/lib/model/profile/profile.api.ts', line: 95 }
    ];
    const handlers = [
      { model: 'profile', verb: 'update' as const, specifier: 'username', handlerName: 'profileUpdateUsername', sourceFile: 'crud.functions.ts', line: 66 },
      { model: 'profile', verb: 'update' as const, specifier: '_', handlerName: 'profileUpdate', sourceFile: 'crud.functions.ts', line: 65 }
    ];
    const result = reconcile({ declared, handlers });
    expect(result.issues.find((i) => i.code === 'HANDLER_NAMING_MISMATCH')).toBeUndefined();
  });

  it('accepts the verb-omitted shorthand', () => {
    const declared = [{ model: 'storageFile', verb: 'read' as const, specifier: 'download', paramsTypeName: 'DownloadStorageFileParams', resultTypeName: undefined, sourceFile: 'src/lib/model/storagefile/storagefile.api.ts', line: 50 }];
    const handlers = [{ model: 'storageFile', verb: 'read' as const, specifier: 'download', handlerName: 'storageFileDownload', sourceFile: 'crud.functions.ts', line: 52 }];
    const result = reconcile({ declared, handlers });
    expect(result.issues.find((i) => i.code === 'HANDLER_NAMING_MISMATCH')).toBeUndefined();
  });
});
