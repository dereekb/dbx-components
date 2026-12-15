import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type PackageServicesModule } from './package-services';
import { type PackageServicesFindingCode, validatePackageServices, type ValidatePackageServicesConfig } from './package-services.validate';

const ROLLUP_CONFIG = "module.exports = { assets: [\n  { glob: '*.json', input: 'packages/acme/services', output: 'services' }\n] };\n";

function item(key: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { key, description: `The ${key} value.`, secret: false, required: { dev: 'optional', prod: 'required' }, ...extra };
}

function definition(id: string, items: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { id, title: 'Twilio', kind: 'external', purpose: 'SMS and voice.', items, ...extra };
}

const TWILIO_DEFINITION = definition('twilio', [item('TWILIO_ACCOUNT_SID'), item('TWILIO_AUTH_TOKEN', { secret: true })]);

describe('validatePackageServices()', () => {
  let workspaceRoot: string;
  let packageRoot: string;

  function write(path: string, content: string): void {
    const file = join(packageRoot, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }

  function writePackageJson(dbxClaude: unknown): void {
    write('package.json', JSON.stringify({ name: '@acme/pkg', ...(dbxClaude === undefined ? {} : { dbxClaude }) }));
  }

  function writeService(id: string, value: unknown): void {
    write(`services/${id}.json`, JSON.stringify(value));
  }

  function writeCleanPackage(): void {
    writePackageJson({ services: ['twilio'] });
    writeService('twilio', TWILIO_DEFINITION);
    write('rollup.config.cjs', ROLLUP_CONFIG);
  }

  function codes(config: Omit<ValidatePackageServicesConfig, 'packageRoot'> = {}): PackageServicesFindingCode[] {
    return validatePackageServices({ packageRoot, ...config }).map((x) => x.code);
  }

  function shapeCodes(items: unknown, extra: Record<string, unknown> = {}): PackageServicesFindingCode[] {
    writeCleanPackage();
    writeService('twilio', definition('twilio', items, extra));
    return codes();
  }

  beforeEach(() => {
    workspaceRoot = mkdtempSync(join(tmpdir(), 'dbx-cli-package-services-'));
    writeFileSync(join(workspaceRoot, 'nx.json'), '{}');
    packageRoot = join(workspaceRoot, 'packages', 'acme');
    mkdirSync(packageRoot, { recursive: true });
  });

  afterEach(() => {
    rmSync(workspaceRoot, { recursive: true, force: true });
  });

  describe('clean packages', () => {
    it('should return no findings for a clean rollup package', () => {
      writeCleanPackage();
      expect(validatePackageServices({ packageRoot })).toEqual([]);
    });

    it('should return no findings for an ng-package.json object asset entry', () => {
      writeCleanPackage();
      rmSync(join(packageRoot, 'rollup.config.cjs'));
      write('ng-package.json', JSON.stringify({ assets: ['./src/**/*.scss', { glob: '*.json', input: 'services', output: 'services' }] }));
      expect(validatePackageServices({ packageRoot })).toEqual([]);
    });

    it('should return no findings for an ng-package.json string asset entry', () => {
      writeCleanPackage();
      write('ng-package.json', JSON.stringify({ assets: ['services/*.json'] }));
      expect(validatePackageServices({ packageRoot })).toEqual([]);
    });

    it('should return no findings for a package that declares nothing and has no services folder', () => {
      writePackageJson(undefined);
      expect(validatePackageServices({ packageRoot })).toEqual([]);
    });
  });

  describe('declaration and ids', () => {
    it('should report an unreadable package.json', () => {
      write('package.json', '{ nope');
      expect(codes()).toEqual(['PACKAGE_JSON_UNREADABLE']);
    });

    it('should report a dbxClaude value that is not an object, or services that is not an array', () => {
      writePackageJson('services');
      expect(codes()).toEqual(['DECLARATION_INVALID']);
      writePackageJson({ services: { twilio: true } });
      expect(codes()).toEqual(['DECLARATION_INVALID']);
    });

    it('should report declared ids that are not valid id strings', () => {
      writeCleanPackage();
      writePackageJson({ services: ['twilio', 42, 'Bad_Id'] });
      expect(codes()).toEqual(['SERVICE_ID_INVALID', 'SERVICE_ID_INVALID']);
    });

    it('should report an id declared twice', () => {
      writeCleanPackage();
      writePackageJson({ services: ['twilio', 'twilio'] });
      expect(codes()).toEqual(['SERVICE_ID_DUPLICATE']);
    });
  });

  describe('files', () => {
    it('should report a declared service without a file', () => {
      writeCleanPackage();
      writePackageJson({ services: ['twilio', 'stripe'] });
      expect(codes()).toEqual(['SERVICE_FILE_MISSING']);
    });

    it('should report a file that does not parse or is not an object', () => {
      writeCleanPackage();
      write('services/twilio.json', '{ nope');
      expect(codes()).toEqual(['SERVICE_JSON_INVALID']);
      writeService('twilio', [TWILIO_DEFINITION]);
      expect(codes()).toEqual(['SERVICE_JSON_INVALID']);
    });

    it('should report a file whose id differs from its name or is missing', () => {
      writeCleanPackage();
      writeService('twilio', { ...TWILIO_DEFINITION, id: 'stripe' });
      expect(codes()).toEqual(['SERVICE_ID_MISMATCH']);
      writeService('twilio', { ...TWILIO_DEFINITION, id: undefined });
      expect(codes()).toEqual(['SERVICE_ID_MISMATCH']);
    });

    it('should report an undeclared service file', () => {
      writeCleanPackage();
      writeService('stripe', definition('stripe', [item('STRIPE_SECRET', { secret: true })]));
      expect(codes()).toEqual(['SERVICE_FILE_UNDECLARED']);
    });

    it('should report entries under services/ that are not flat <id>.json files', () => {
      writeCleanPackage();
      write('services/notes.md', '# Notes\n');
      write('services/nested/x.json', '{}');
      write('services/Bad_Id.json', '{}');
      expect(codes().sort()).toEqual(['SERVICE_FILE_INVALID', 'SERVICE_FILE_INVALID', 'SERVICE_FILE_INVALID']);
    });
  });

  describe('definition shape', () => {
    it('should report a missing title', () => {
      writeCleanPackage();
      writeService('twilio', { ...TWILIO_DEFINITION, title: undefined });
      expect(codes()).toEqual(['SERVICE_DEFINITION_INVALID']);
    });

    it('should report an unknown kind', () => {
      writeCleanPackage();
      writeService('twilio', { ...TWILIO_DEFINITION, kind: 'saas' });
      expect(codes()).toEqual(['SERVICE_DEFINITION_INVALID']);
    });

    it('should report items that is not an array', () => {
      expect(shapeCodes({ TWILIO_ACCOUNT_SID: item('TWILIO_ACCOUNT_SID') })).toEqual(['SERVICE_DEFINITION_INVALID']);
    });

    it('should report an env key that is not upper snake case', () => {
      expect(shapeCodes([item('twilio_sid')])).toEqual(['SERVICE_DEFINITION_INVALID']);
    });

    it('should accept a dot-path key on the environment surface, and reject it on env', () => {
      expect(shapeCodes([item('twilio.accountSid', { surface: 'environment' })])).toEqual([]);
      expect(shapeCodes([item('twilio.accountSid')])).toEqual(['SERVICE_DEFINITION_INVALID']);
    });

    it('should report a required map with an unknown environment', () => {
      expect(shapeCodes([item('TWILIO_ACCOUNT_SID', { required: { production: 'required' } })])).toEqual(['SERVICE_DEFINITION_INVALID']);
      expect(shapeCodes([item('TWILIO_ACCOUNT_SID', { required: {} })])).toEqual(['SERVICE_DEFINITION_INVALID']);
    });

    it('should report a secret environment item', () => {
      expect(shapeCodes([item('twilio.accountSid', { surface: 'environment', secret: true })])).toEqual(['SERVICE_DEFINITION_INVALID']);
    });

    it('should report a default on a secret item', () => {
      expect(shapeCodes([item('TWILIO_AUTH_TOKEN', { secret: true, default: 'x' })])).toEqual(['SERVICE_DEFINITION_INVALID']);
    });

    it('should report alsoReads that is not a list of env keys', () => {
      expect(shapeCodes([item('TWILIO_ACCOUNT_SID')], { alsoReads: ['twilio.accountSid'] })).toEqual(['SERVICE_DEFINITION_INVALID']);
    });

    it('should name the field at fault in the message', () => {
      writeCleanPackage();
      writeService('twilio', definition('twilio', [item('TWILIO_ACCOUNT_SID'), item('twilio_sid')]));
      const [finding] = validatePackageServices({ packageRoot });
      expect(finding.message).toContain('items[1].key');
      expect(finding.path).toBe('services/twilio.json');
    });
  });

  describe('duplicate keys', () => {
    it('should report an item key declared twice in one file', () => {
      expect(shapeCodes([item('TWILIO_ACCOUNT_SID'), item('TWILIO_ACCOUNT_SID')])).toEqual(['ITEM_KEY_DUPLICATE']);
    });

    it('should report an item key declared by two of the package services', () => {
      writeCleanPackage();
      writePackageJson({ services: ['twilio', 'sms'] });
      writeService('sms', definition('sms', [item('TWILIO_ACCOUNT_SID')]));
      expect(codes()).toEqual(['ITEM_KEY_DUPLICATE']);
    });
  });

  describe('asset line', () => {
    it('should report a rollup config without the services entry', () => {
      writeCleanPackage();
      write('rollup.config.cjs', "module.exports = { assets: [{ glob: '**/*.md', input: 'packages/acme/refs', output: 'refs' }] };");
      expect(codes()).toEqual(['SERVICES_ASSET_MISSING']);
      rmSync(join(packageRoot, 'rollup.config.cjs'));
      expect(codes()).toEqual(['SERVICES_ASSET_MISSING']);
    });

    it('should report a services entry with the wrong output', () => {
      writeCleanPackage();
      write('rollup.config.cjs', "module.exports = { assets: [{ glob: '*.json', input: 'packages/acme/services', output: '.' }] };");
      expect(codes()).toEqual(['SERVICES_ASSET_MISSING']);
    });

    it('should report a services entry whose glob does not copy json files', () => {
      writeCleanPackage();
      write('rollup.config.cjs', "module.exports = { assets: [{ glob: '**/*.md', input: 'packages/acme/services', output: 'services' }] };");
      expect(codes()).toEqual(['SERVICES_ASSET_MISSING']);
    });

    it('should report an ng-package.json without the services entry, naming that file', () => {
      writeCleanPackage();
      write('ng-package.json', JSON.stringify({ assets: ['./src/**/*.scss'] }));
      const findings = validatePackageServices({ packageRoot });
      expect(findings.map((x) => x.code)).toEqual(['SERVICES_ASSET_MISSING']);
      expect(findings[0].path).toBe('ng-package.json');
      expect(findings[0].message).toContain('{ "glob": "*.json", "input": "services", "output": "services" }');
    });

    it('should accept a rollup services entry in double quotes over several lines', () => {
      writeCleanPackage();
      write('rollup.config.cjs', 'module.exports = { assets: [\n  {\n    glob: "**/*.json",\n    input: "packages/acme/services",\n    output: "services"\n  }\n] };');
      expect(codes()).toEqual([]);
    });
  });

  describe('constants', () => {
    it('should report an exported env-key constant no service declares', () => {
      writeCleanPackage();
      const modules: PackageServicesModule[] = [{ TWILIO_ACCOUNT_SID_ENV_VAR: 'TWILIO_ACCOUNT_SID', TWILIO_PHONE_NUMBER_ENV_VAR: 'TWILIO_PHONE_NUMBER' }];
      const findings = validatePackageServices({ packageRoot, modules });
      expect(findings.map((x) => x.code)).toEqual(['ENV_KEY_UNDECLARED']);
      expect(findings[0].message).toContain('TWILIO_PHONE_NUMBER_ENV_VAR ("TWILIO_PHONE_NUMBER")');
      expect(findings[0].message).toContain('@acme/pkg (services: twilio)');
      expect(findings[0].path).toBe('services');
    });

    it('should report a constant once when two modules export it', () => {
      writeCleanPackage();
      const constants = { TWILIO_PHONE_NUMBER_ENV_VAR: 'TWILIO_PHONE_NUMBER' };
      expect(codes({ modules: [constants, { ...constants }] })).toEqual(['ENV_KEY_UNDECLARED']);
    });

    it('should accept a constant listed in alsoReads', () => {
      writeCleanPackage();
      writeService('twilio', { ...TWILIO_DEFINITION, alsoReads: ['TWILIO_PHONE_NUMBER'] });
      expect(codes({ modules: [{ TWILIO_PHONE_NUMBER_ENV_VAR: 'TWILIO_PHONE_NUMBER' }] })).toEqual([]);
    });

    it('should not count an environment dot path as an env key', () => {
      writeCleanPackage();
      writeService('twilio', definition('twilio', [item('twilio.phone', { surface: 'environment' })]));
      expect(codes({ modules: [{ TWILIO_PHONE_ENV_VAR: 'twilio.phone' }] })).toEqual(['ENV_KEY_UNDECLARED']);
    });

    it('should skip non-string values and names that do not match', () => {
      writeCleanPackage();
      expect(codes({ modules: [{ TWILIO_PHONE_NUMBER_ENV_VAR: 42, TWILIO_TEMPLATE_CONFIG_KEY: { sms: 'x' }, TWILIO_PHONE_NUMBER: 'TWILIO_PHONE_NUMBER' }] })).toEqual([]);
    });

    it('should use a custom constantNameRegex', () => {
      writeCleanPackage();
      expect(codes({ modules: [{ TWILIO_PHONE_NUMBER_KEY: 'TWILIO_PHONE_NUMBER' }], constantNameRegex: /_KEY$/ })).toEqual(['ENV_KEY_UNDECLARED']);
    });

    it('should skip an ignored constant', () => {
      writeCleanPackage();
      expect(codes({ modules: [{ TWILIO_REGION_CONFIG_KEY: 'REGION' }], ignoreConstants: { TWILIO_REGION_CONFIG_KEY: 'suffix fragment the code prefixes at runtime' } })).toEqual([]);
    });

    it('should report a stale or reasonless ignoreConstants entry', () => {
      writeCleanPackage();
      expect(codes({ modules: [{ TWILIO_REGION_CONFIG_KEY: 'REGION' }], ignoreConstants: { TWILIO_REGION_CONFIG_KEY: ' ', TWILIO_GONE_ENV_VAR: 'removed' } })).toEqual(['IGNORE_CONSTANT_INVALID', 'IGNORE_CONSTANT_INVALID']);
    });

    it('should return no findings for a declared package with modules but no env-key constants', () => {
      writeCleanPackage();
      expect(codes({ modules: [{ twilioServiceConfigFactory: () => undefined }] })).toEqual([]);
    });
  });
});
