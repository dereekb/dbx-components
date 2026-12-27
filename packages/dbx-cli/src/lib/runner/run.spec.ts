import { describe, it, expect, vi } from 'vitest';
import type { CommandModule } from 'yargs';
import { createCli, runCli } from './run';
import { getCliContext } from '../context/cli.context';
import type { CliContext } from '../context/cli.context';
import type { CliEnumManifest, CliModelManifest } from '../manifest/types';
import { firestoreModelIdentity, notificationTemplateTypeInfoRecord } from '@dereekb/firebase';
import { createPackageRefsDocsCommand } from '../package-refs/package-refs.command.factory';
import { type EmbeddedPackageRefs } from '../package-refs/package-refs';

const MODEL_MANIFEST: CliModelManifest = [
  {
    modelType: 'profile',
    modelName: 'Profile',
    identityConst: 'profileIdentity',
    collectionPrefix: 'p',
    sourcePackage: 'demo-firebase',
    sourceFile: 'profile.ts',
    fields: []
  }
];

async function getRootHelp(input: Parameters<typeof createCli>[0]): Promise<string> {
  let result = '';
  let captured: Error | undefined;

  await createCli({ ...input, argv: ['--help'] })
    .exitProcess(false)
    .parse(['--help'], (err: Error | undefined, _argv: unknown, output: string) => {
      captured = err;
      result = output;
    });

  if (captured) throw captured;
  return result;
}

describe('createCli() model-info auto-wiring', () => {
  it('registers the built-in model-info command when modelManifest is provided', async () => {
    const help = await getRootHelp({ cliName: 'demo-cli', modelManifest: MODEL_MANIFEST });
    expect(help).toContain('model-info');
  });

  it('does NOT register model-info when modelManifest is omitted', async () => {
    const help = await getRootHelp({ cliName: 'demo-cli' });
    expect(help).not.toContain('model-info');
  });

  it('does NOT register model-info when disableModelInfo is true', async () => {
    const help = await getRootHelp({ cliName: 'demo-cli', modelManifest: MODEL_MANIFEST, disableModelInfo: true });
    expect(help).not.toContain('model-info');
  });
});

describe('createCli() model-decode auto-wiring', () => {
  it('registers the built-in model-decode command when modelManifest is provided', async () => {
    const help = await getRootHelp({ cliName: 'demo-cli', modelManifest: MODEL_MANIFEST });
    expect(help).toContain('model-decode');
  });

  it('does NOT register model-decode when modelManifest is omitted', async () => {
    const help = await getRootHelp({ cliName: 'demo-cli' });
    expect(help).not.toContain('model-decode');
  });

  it('does NOT register model-decode when disableModelDecode is true', async () => {
    const help = await getRootHelp({ cliName: 'demo-cli', modelManifest: MODEL_MANIFEST, disableModelDecode: true });
    expect(help).not.toContain('model-decode');
  });
});

describe('createCli() enum-info auto-wiring', () => {
  const ENUM_MANIFEST: CliEnumManifest = {
    ProfileState: { name: 'ProfileState', values: [{ name: 'ACTIVE', value: 1 }] }
  };
  const ENUM_MODEL_MANIFEST: CliModelManifest = [
    {
      modelType: 'profile',
      modelName: 'Profile',
      identityConst: 'profileIdentity',
      collectionPrefix: 'p',
      sourcePackage: 'demo-firebase',
      sourceFile: 'profile.ts',
      fields: [{ name: 's', longName: 'state', tsType: 'ProfileState', optional: false, enumRef: 'ProfileState' }]
    }
  ];

  async function runJson(input: Parameters<typeof createCli>[0], args: readonly string[]): Promise<any> {
    const lines: string[] = [];
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation((arg: unknown) => {
      lines.push(String(arg));
    });
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((code?: string | number | null): never => {
      throw new Error(`process.exit:${code ?? 0}`);
    });

    try {
      await createCli({ ...input, argv: [...args] })
        .exitProcess(false)
        .parseAsync([...args]);
    } finally {
      consoleSpy.mockRestore();
      exitSpy.mockRestore();
    }

    return JSON.parse(lines.join(''));
  }

  it('registers the built-in enum-info command when enumManifest is provided', async () => {
    expect(await getRootHelp({ cliName: 'demo-cli', enumManifest: ENUM_MANIFEST })).toContain('enum-info');
  });

  it('does NOT register enum-info when enumManifest is omitted', async () => {
    expect(await getRootHelp({ cliName: 'demo-cli', modelManifest: MODEL_MANIFEST })).not.toContain('enum-info');
  });

  it('does NOT register enum-info when disableEnumInfo is true', async () => {
    expect(await getRootHelp({ cliName: 'demo-cli', enumManifest: ENUM_MANIFEST, disableEnumInfo: true })).not.toContain('enum-info');
  });

  it('runs `enum-info` without a login', async () => {
    // a cliName with no config dir, so there are no tokens on disk: the auth middleware would exit if it ran
    const parsed = await runJson({ cliName: 'dbx-cli-enum-info-spec-no-tokens', enumManifest: ENUM_MANIFEST }, ['enum-info', '--json']);
    expect(parsed).toEqual({ ok: true, data: { names: ['ProfileState'], total: 1 } });
  });

  it('threads enumManifest into model-info, even with disableEnumInfo', async () => {
    for (const disableEnumInfo of [false, true]) {
      const parsed = await runJson({ cliName: 'dbx-cli-enum-info-spec-no-tokens', modelManifest: ENUM_MODEL_MANIFEST, enumManifest: ENUM_MANIFEST, disableEnumInfo }, ['model-info', 'profile', '--json']);
      expect(parsed.data.enums).toEqual([ENUM_MANIFEST['ProfileState']]);
    }
  });

  describe('info', () => {
    // `model-info` / `enum-info` also contain "info", so match the bare command at the start of a help line
    const INFO_HELP_LINE = /^\s+\S+ info\b/m;

    it('registers the built-in info command when either manifest is provided', async () => {
      expect(await getRootHelp({ cliName: 'demo-cli', enumManifest: ENUM_MANIFEST })).toMatch(INFO_HELP_LINE);
      expect(await getRootHelp({ cliName: 'demo-cli', modelManifest: ENUM_MODEL_MANIFEST })).toMatch(INFO_HELP_LINE);
    });

    it('does NOT register info without a manifest or with disableInfo', async () => {
      expect(await getRootHelp({ cliName: 'demo-cli' })).not.toMatch(INFO_HELP_LINE);
      expect(await getRootHelp({ cliName: 'demo-cli', modelManifest: ENUM_MODEL_MANIFEST, enumManifest: ENUM_MANIFEST, disableInfo: true })).not.toMatch(INFO_HELP_LINE);
    });

    it('runs `info` without a login', async () => {
      const parsed = await runJson({ cliName: 'dbx-cli-enum-info-spec-no-tokens', modelManifest: ENUM_MODEL_MANIFEST, enumManifest: ENUM_MANIFEST }, ['info', '--enum', 'ProfileState', '--json']);
      expect(parsed.ok).toBe(true);
      expect(parsed.data.enums[0].usedBy).toEqual([{ modelType: 'profile', field: 's', longName: 'state' }]);
    });
  });
});

describe('createCli() external-token opt-in', () => {
  it('registers the external-token command when externalConnectionToken is true', async () => {
    expect(await getRootHelp({ cliName: 'demo-cli', externalConnectionToken: true })).toContain('external-token');
  });

  it('does NOT register external-token by default', async () => {
    expect(await getRootHelp({ cliName: 'demo-cli' })).not.toContain('external-token');
  });
});

describe('createCli() editor-tab opt-in', () => {
  it('registers the editor-tab group when editorTab is true', async () => {
    expect(await getRootHelp({ cliName: 'demo-cli', editorTab: true })).toContain('editor-tab');
  });

  it('does NOT register editor-tab by default', async () => {
    expect(await getRootHelp({ cliName: 'demo-cli' })).not.toContain('editor-tab');
  });
});

describe('createCli() docs auto-wiring', () => {
  const BUILT_IN_DOCS_DESCRIBE = "Read the app's docs from its API";
  const PACKAGE_REFS_DESCRIBE = 'Print the agent docs shipped with @acme/pkg';
  const REFS: EmbeddedPackageRefs = { packageName: '@acme/pkg', refs: [{ name: 'alpha', content: '# Alpha\n' }] };

  async function getFlatHelp(input: Parameters<typeof createCli>[0]): Promise<string> {
    return (await getRootHelp(input)).replaceAll(/\s+/g, ' ');
  }

  it('registers the built-in docs group by default', async () => {
    const help = await getFlatHelp({ cliName: 'demo-cli' });
    expect(help).toContain(BUILT_IN_DOCS_DESCRIBE);
    expect(help).toContain('demo-cli docs');
  });

  it('does NOT register the docs group when disableDocs is true', async () => {
    expect(await getFlatHelp({ cliName: 'demo-cli', disableDocs: true })).not.toContain(BUILT_IN_DOCS_DESCRIBE);
  });

  it('registers the docs group under docsCommandName', async () => {
    const help = await getFlatHelp({ cliName: 'demo-cli', docsCommandName: 'app-docs' });
    expect(help).toContain('demo-cli app-docs');
    expect(help).not.toContain('demo-cli docs ');
  });

  it('steps aside for an app config command named docs', async () => {
    const help = await getFlatHelp({ cliName: 'demo-cli', configCommands: [createPackageRefsDocsCommand({ cliName: 'demo-cli', refs: REFS })] });
    expect(help).toContain(PACKAGE_REFS_DESCRIBE);
    expect(help).not.toContain(BUILT_IN_DOCS_DESCRIBE);
  });

  it('runs the app docs config command without a login when the built-in steps aside', async () => {
    const lines: string[] = [];
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation((arg: unknown) => {
      lines.push(String(arg));
    });
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((code?: string | number | null): never => {
      throw new Error(`process.exit:${code ?? 0}`);
    });

    try {
      // a cliName with no config dir, so there are no tokens on disk: the auth middleware would exit if it ran
      await createCli({ cliName: 'dbx-cli-docs-spec-no-tokens', configCommands: [createPackageRefsDocsCommand({ cliName: 'dbx-cli-docs-spec-no-tokens', refs: REFS })], argv: ['docs', '--json'] })
        .exitProcess(false)
        .parseAsync(['docs', '--json']);
    } finally {
      consoleSpy.mockRestore();
      exitSpy.mockRestore();
    }

    const parsed = JSON.parse(lines.join(''));
    expect(parsed.ok).toBe(true);
    expect(parsed.data.packageName).toBe('@acme/pkg');
  });

  it('keeps both when the package refs command is renamed', async () => {
    const help = await getFlatHelp({ cliName: 'demo-cli', configCommands: [createPackageRefsDocsCommand({ cliName: 'demo-cli', refs: REFS, commandName: 'refs' })] });
    expect(help).toContain('demo-cli refs');
    expect(help).toContain(PACKAGE_REFS_DESCRIBE);
    expect(help).toContain(BUILT_IN_DOCS_DESCRIBE);
  });
});

describe('createCli() notification auto-wiring', () => {
  const notification = { templateTypeInfoRecord: notificationTemplateTypeInfoRecord([{ type: 'A', name: 'Alpha', description: 'Alpha notification.', notificationModelIdentity: firestoreModelIdentity('profile', 'pr') }]) };

  it('registers the notification group when notification is provided', async () => {
    expect(await getRootHelp({ cliName: 'demo-cli', notification })).toContain('notification');
  });

  it('does NOT register the notification group when disableNotificationCommands is true', async () => {
    expect(await getRootHelp({ cliName: 'demo-cli', notification, disableNotificationCommands: true })).not.toContain('notification');
  });

  it('runs `notification types` without a login', async () => {
    const lines: string[] = [];
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation((arg: unknown) => {
      lines.push(String(arg));
    });
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((code?: string | number | null): never => {
      throw new Error(`process.exit:${code ?? 0}`);
    });

    try {
      // a cliName with no config dir, so there are no tokens on disk: the auth middleware would exit if it ran
      await createCli({ cliName: 'dbx-cli-notification-spec-no-tokens', notification, argv: ['notification', 'types', '--json'] })
        .exitProcess(false)
        .parseAsync(['notification', 'types', '--json']);
    } finally {
      consoleSpy.mockRestore();
      exitSpy.mockRestore();
    }

    const parsed = JSON.parse(lines.join(''));
    expect(parsed.ok).toBe(true);
    expect(parsed.data.types.map((x: { type: string }) => x.type)).toEqual(['A']);
  });
});

describe('createCli() testCliContext override', () => {
  it('skips the auth middleware and attaches the supplied context for command handlers', async () => {
    const handler = vi.fn(() => undefined);

    const testCliContext: CliContext = {
      cliName: 'demo-cli',
      envName: 'test',
      env: {
        apiBaseUrl: 'http://127.0.0.1:0/api',
        oidcIssuer: 'http://127.0.0.1:0/oidc',
        appClientUrl: 'http://127.0.0.1:0',
        clientId: 'test-client',
        redirectUri: 'http://127.0.0.1:0/callback',
        scopes: 'openid'
      },
      accessToken: 'test-token',
      callModel: handler as never,
      getModel: handler as never,
      getMultipleModels: handler as never
    };

    const observed: CliContext[] = [];

    await createCli({
      cliName: 'demo-cli',
      testCliContext,
      apiCommands: [
        {
          command: 'probe',
          describe: 'capture the live CliContext',
          handler: () => {
            const ctx = getCliContext();
            if (ctx) observed.push(ctx);
          }
        }
      ]
    })
      .exitProcess(false)
      .parse(['probe']);

    expect(observed).toHaveLength(1);
    expect(observed[0].accessToken).toBe('test-token');
    expect(observed[0].envName).toBe('test');
  });
});

const TEST_CLI_CONTEXT: CliContext = {
  cliName: 'demo-cli',
  envName: 'test',
  env: {
    apiBaseUrl: 'http://127.0.0.1:0/api',
    oidcIssuer: 'http://127.0.0.1:0/oidc',
    appClientUrl: 'http://127.0.0.1:0',
    clientId: 'test-client',
    redirectUri: 'http://127.0.0.1:0/callback',
    scopes: 'openid'
  },
  accessToken: 'test-token',
  callModel: (() => undefined) as never,
  getModel: (() => undefined) as never,
  getMultipleModels: (() => undefined) as never
};

/**
 * A single-level command, for the cases where the nesting is not what is under test.
 */
function probeCommand(onHandler: () => unknown): CommandModule {
  return {
    command: 'probe',
    describe: 'probe command',
    handler: () => {
      onHandler();
    }
  };
}

/**
 * A two-level command (`parent child`), which is what makes the per-command-level middleware re-run
 * observable — the shape a real `action <model> <action>` command has.
 */
function nestedCommand(onHandler: () => unknown): CommandModule {
  const child: CommandModule = {
    command: 'child',
    describe: 'child command',
    handler: () => {
      onHandler();
    }
  };

  return {
    command: 'parent <sub>',
    describe: 'parent command',
    builder: (y) => y.command(child),
    handler: () => undefined
  };
}

describe('createCli() setup hook', () => {
  it('runs the setup hook once for a NESTED command, not once per command level', async () => {
    const calls: string[] = [];
    const setup = vi.fn(() => {
      calls.push('setup');
    });

    await createCli({
      cliName: 'demo-cli',
      testCliContext: TEST_CLI_CONTEXT,
      setup,
      apiCommands: [nestedCommand(() => calls.push('handler'))]
    })
      .exitProcess(false)
      .parse(['parent', 'child']);

    expect(calls).toEqual(['setup', 'handler']);
  });

  it('hands the setup hook the live context', async () => {
    const observed: (CliContext | null | undefined)[] = [];

    await createCli({
      cliName: 'demo-cli',
      testCliContext: TEST_CLI_CONTEXT,
      setup: ({ context }) => {
        observed.push(context);
      },
      apiCommands: [{ command: 'probe', describe: 'probe', handler: () => undefined }]
    })
      .exitProcess(false)
      .parse(['probe']);

    expect(observed).toHaveLength(1);
    expect(observed[0]?.accessToken).toBe('test-token');
  });

  it('a throwing setup aborts the command: the handler never runs', async () => {
    const handler = vi.fn(() => undefined);
    let captured: unknown;

    try {
      await createCli({
        cliName: 'demo-cli',
        testCliContext: TEST_CLI_CONTEXT,
        setup: () => {
          throw new Error('setup blew up');
        },
        apiCommands: [{ command: 'probe', describe: 'probe', handler }]
      })
        .exitProcess(false)
        .parse(['probe']);
    } catch (e) {
      captured = e;
    }

    expect((captured as Error | undefined)?.message).toBe('setup blew up');
    expect(handler).not.toHaveBeenCalled();
  });
});

describe('runCli() teardown hook', () => {
  it('runs teardown once, AFTER the command handler', async () => {
    const calls: string[] = [];

    await runCli({
      cliName: 'demo-cli',
      testCliContext: TEST_CLI_CONTEXT,
      argv: ['probe'],
      setup: () => {
        calls.push('setup');
      },
      teardown: () => {
        calls.push('teardown');
      },
      apiCommands: [probeCommand(() => calls.push('handler'))]
    });

    expect(calls).toEqual(['setup', 'handler', 'teardown']);
  });

  it('a throwing teardown does not fail the invocation', async () => {
    const calls: string[] = [];

    await runCli({
      cliName: 'demo-cli',
      testCliContext: TEST_CLI_CONTEXT,
      argv: ['probe'],
      teardown: () => {
        calls.push('teardown');
        throw new Error('teardown blew up');
      },
      apiCommands: [probeCommand(() => calls.push('handler'))]
    });

    expect(calls).toEqual(['handler', 'teardown']);
  });
});
