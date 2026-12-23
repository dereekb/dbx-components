import { describe, expect, it } from 'vitest';
import { applyIdempotency, deriveNameTokens, scaffoldArtifact } from './index.js';
import type { ScaffoldArtifactInput } from './types.js';

const COMPONENT_DIR = 'components/demo-firebase';
const API_DIR = 'apps/demo-api';

function input(artifact: ScaffoldArtifactInput['artifact'], name: string, options?: ScaffoldArtifactInput['options']): ScaffoldArtifactInput {
  return { artifact, name, componentDir: COMPONENT_DIR, apiDir: API_DIR, options };
}

describe('deriveNameTokens', () => {
  it('produces camel/Pascal/SCREAMING/kebab from camelCase input', () => {
    const tokens = deriveNameTokens('userLog');
    expect(tokens.camel).toBe('userLog');
    expect(tokens.pascal).toBe('UserLog');
    expect(tokens.screaming).toBe('USER_LOG');
    expect(tokens.kebab).toBe('user-log');
  });

  it('handles kebab-case input', () => {
    const tokens = deriveNameTokens('guestbook-liked');
    expect(tokens.camel).toBe('guestbookLiked');
    expect(tokens.pascal).toBe('GuestbookLiked');
    expect(tokens.screaming).toBe('GUESTBOOK_LIKED');
    expect(tokens.kebab).toBe('guestbook-liked');
  });

  it('handles SCREAMING_SNAKE input', () => {
    const tokens = deriveNameTokens('USER_PING');
    expect(tokens.camel).toBe('userPing');
    expect(tokens.pascal).toBe('UserPing');
    expect(tokens.screaming).toBe('USER_PING');
    expect(tokens.kebab).toBe('user-ping');
  });

  it('throws on empty input', () => {
    expect(() => deriveNameTokens('')).toThrow();
  });
});

describe('scaffoldArtifact — skeleton', () => {
  it('returns a result with the requested artifact and tokens', () => {
    const result = scaffoldArtifact(input('storagefile-purpose', 'userLog'));
    expect(result.artifact).toBe('storagefile-purpose');
    expect(result.tokens.kebab).toBe('user-log');
    expect(result.files.length).toBeGreaterThan(0);
  });

  it('renders for notification-template', () => {
    const result = scaffoldArtifact(input('notification-template', 'guestbookLiked'));
    expect(result.artifact).toBe('notification-template');
    expect(result.tokens.pascal).toBe('GuestbookLiked');
  });

  it('renders for notification-task', () => {
    const result = scaffoldArtifact(input('notification-task', 'userPing'));
    expect(result.artifact).toBe('notification-task');
    expect(result.tokens.camel).toBe('userPing');
  });

  it('substitutes <<componentDir>> / <<apiDir>> in emitted file paths', () => {
    const result = scaffoldArtifact(input('storagefile-purpose', 'userLog'));
    const componentFile = result.files.find((f) => f.path.startsWith(COMPONENT_DIR));
    expect(componentFile?.path).toContain('components/demo-firebase/src/lib/model/storagefile/');
    const apiFile = result.files.find((f) => f.path.startsWith(API_DIR));
    expect(apiFile?.path).toContain('apps/demo-api/src/app/common/model/storagefile/');
  });
});

describe('scaffoldArtifact — storagefile-purpose body', () => {
  it('emits component-side constants + helpers with the right tokens', () => {
    const result = scaffoldArtifact(input('storagefile-purpose', 'userPhoto'));
    const componentFile = result.files.find((f) => f.path.endsWith('storagefile.ts'));
    expect(componentFile?.status).toBe('append');
    const text = componentFile?.content ?? '';
    expect(text).toContain('USER_PHOTO_UPLOADED_FILE_TYPE_IDENTIFIER');
    expect(text).toContain('USER_PHOTO_PURPOSE');
    expect(text).toContain('userPhotoUploadsFolderPath');
    expect(text).toContain('userPhotoStoragePath');
    expect(text).toContain('userPhotoFileGroupIds');
  });

  it('emits an upload policy after the constants it reads', () => {
    const result = scaffoldArtifact(input('storagefile-purpose', 'userPhoto'));
    const text = result.files.find((f) => f.path.endsWith('storagefile.ts'))?.content ?? '';
    expect(text).toContain('export const USER_PHOTO_UPLOADS_MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;');
    expect(text).toContain('export const USER_PHOTO_UPLOAD_POLICY: StorageFilePurposeUploadPolicy = {');
    expect(text).toContain('maxFileSizeBytes: USER_PHOTO_UPLOADS_MAX_FILE_SIZE_BYTES');
    expect(text.indexOf('const USER_PHOTO_PURPOSE:')).toBeLessThan(text.indexOf('const USER_PHOTO_UPLOAD_POLICY:'));
  });

  it('sets the upload policy on the initializer', () => {
    const result = scaffoldArtifact(input('storagefile-purpose', 'userPhoto'));
    const text = result.files.find((f) => f.path.includes('handlers/upload.user-photo.ts'))?.content ?? '';
    expect(text).toMatch(/import \{[^}]*\bUSER_PHOTO_UPLOAD_POLICY\b[^}]*\} from 'demo-firebase'/);
    expect(text).toContain('uploadPolicy: USER_PHOTO_UPLOAD_POLICY');
  });

  it('emits a handler file with the bindingName matching the call-site convention', () => {
    const result = scaffoldArtifact(input('storagefile-purpose', 'userPhoto'));
    const handler = result.files.find((f) => f.path.includes('handlers/upload.user-photo.ts'));
    expect(handler?.status).toBe('new');
    const text = handler?.content ?? '';
    // The strict-reachability trace matches by inner var name; this is the convention.
    expect(text).toContain('const userPhotoFileInitializer: StorageFileInitializeFromUploadServiceInitializer');
    expect(text).toContain('return userPhotoFileInitializer;');
    expect(text).toContain('makeUserPhotoFileUploadInitializer(context: DemoFirebaseServerActionsContext)');
    // Imports from the inferred component package name.
    expect(text).toContain("from 'demo-firebase'");
  });

  it('renders wiring instructions naming the call-site binding', () => {
    const result = scaffoldArtifact(input('storagefile-purpose', 'userPhoto'));
    expect(result.wiring).toHaveLength(3);
    const step = result.wiring[0];
    expect(step.file).toBe('apps/demo-api/src/app/common/model/storagefile/storagefile.upload.service.ts');
    expect(step.snippet ?? '').toContain('makeUserPhotoFileUploadInitializer');
    expect(step.snippet ?? '').toContain('userPhotoFileInitializer');
  });

  it('renders wiring instructions for the policy registry and storage.rules', () => {
    const result = scaffoldArtifact(input('storagefile-purpose', 'userPhoto'));
    const [, registryStep, rulesStep] = result.wiring;
    expect(registryStep.file).toBe('components/demo-firebase/src/lib/model/storagefile/storagefile.ts');
    expect(registryStep.snippet ?? '').toContain('STORAGE_FILE_PURPOSE_UPLOAD_POLICIES: readonly StorageFilePurposeUploadPolicy[] = [/* ... */, USER_PHOTO_UPLOAD_POLICY]');
    expect(rulesStep.file).toBe('storage.rules');
    expect(rulesStep.snippet ?? '').toContain('// Mirrors STORAGE_FILE_PURPOSE_UPLOAD_POLICIES[USER_PHOTO_PURPOSE].');
    expect(rulesStep.snippet ?? '').toContain('match /user-photo/{filename=**} {');
  });
});

describe('scaffoldArtifact — notification-template body', () => {
  it('emits component-side type + info + factory with the right tokens', () => {
    const result = scaffoldArtifact(input('notification-template', 'guestbookLiked'));
    const componentFile = result.files.find((f) => f.path.endsWith('notification.ts'));
    expect(componentFile?.status).toBe('append');
    const text = componentFile?.content ?? '';
    expect(text).toContain('GUESTBOOK_LIKED_NOTIFICATION_TEMPLATE_TYPE');
    expect(text).toContain('GUESTBOOK_LIKED_NOTIFICATION_TEMPLATE_TYPE_INFO');
    expect(text).toContain('GuestbookLikedNotificationData');
    expect(text).toContain('guestbookLikedNotificationTemplate');
  });

  it('emits an API-side factory that names the type-config function with the AppPascal prefix', () => {
    const result = scaffoldArtifact(input('notification-template', 'guestbookLiked'));
    const factory = result.files.find((f) => f.path.endsWith('notification.factory.ts'));
    expect(factory?.status).toBe('append');
    const text = factory?.content ?? '';
    expect(text).toContain('demoGuestbookLikedNotificationFactory(_context: DemoFirebaseServerActionsContext)');
    expect(text).toContain('GUESTBOOK_LIKED_NOTIFICATION_TEMPLATE_TYPE');
  });

  it('renders wiring instructions covering both the configs-array factory and the info-record aggregator', () => {
    const result = scaffoldArtifact(input('notification-template', 'guestbookLiked'));
    expect(result.wiring).toHaveLength(1);
    const snippet = result.wiring[0].snippet ?? '';
    expect(snippet).toContain('demoGuestbookLikedNotificationFactory(context)');
    expect(snippet).toContain('GUESTBOOK_LIKED_NOTIFICATION_TEMPLATE_TYPE_INFO');
    expect(snippet).toContain('notificationTemplateTypeInfoRecord');
  });
});

describe('scaffoldArtifact — notification-task body', () => {
  it('emits component-side type + checkpoint + data + template with the right tokens', () => {
    const result = scaffoldArtifact(input('notification-task', 'userPing'));
    const componentFile = result.files.find((f) => f.path.endsWith('notification.task.ts'));
    expect(componentFile?.status).toBe('append');
    const text = componentFile?.content ?? '';
    expect(text).toContain('USER_PING_NOTIFICATION_TASK_TYPE');
    expect(text).toContain('UserPingNotificationTaskCheckpoint');
    expect(text).toContain('UserPingNotificationTaskData');
    expect(text).toContain('userPingNotificationTaskTemplate');
    expect(text).not.toContain('unique: true');
  });

  it('emits a handler file with the inner var matching the strict-reachability convention', () => {
    const result = scaffoldArtifact(input('notification-task', 'userPing'));
    const handler = result.files.find((f) => f.path.includes('handlers/task.handler.user-ping.ts'));
    expect(handler?.status).toBe('new');
    const text = handler?.content ?? '';
    expect(text).toContain('const userPingHandler: NotificationTaskServiceTaskHandlerConfig');
    expect(text).toContain('return userPingHandler;');
    expect(text).toContain('demoUserPingNotificationTaskHandler(_context: DemoFirebaseServerActionsContext)');
  });

  it('emits `unique: true` when the option is set', () => {
    const result = scaffoldArtifact(input('notification-task', 'userPing', { unique: true }));
    const componentFile = result.files.find((f) => f.path.endsWith('notification.task.ts'));
    expect(componentFile?.content).toContain('unique: true');
  });

  it('renders wiring instructions covering both the handlers array and ALL_NOTIFICATION_TASK_TYPES', () => {
    const result = scaffoldArtifact(input('notification-task', 'userPing'));
    const snippet = result.wiring[0].snippet ?? '';
    expect(snippet).toContain('demoUserPingNotificationTaskHandler');
    expect(snippet).toContain('userPingHandler');
    expect(snippet).toContain('ALL_NOTIFICATION_TASK_TYPES');
  });
});

describe('applyIdempotency', () => {
  it('rewrites `new` files whose paths are reported as existing to `exists-skipped` and clears their content', async () => {
    const result = scaffoldArtifact(input('storagefile-purpose', 'userPhoto'));
    const handlerPath = result.files.find((f) => f.status === 'new')?.path;
    expect(handlerPath).toBeDefined();
    const checked = await applyIdempotency(result, (path) => path === handlerPath);
    const handler = checked.files.find((f) => f.path === handlerPath);
    expect(handler?.status).toBe('exists-skipped');
    expect(handler?.content).toBe('');
  });

  it('leaves `new` files alone when the checker reports they do not exist', async () => {
    const result = scaffoldArtifact(input('storagefile-purpose', 'userPhoto'));
    const checked = await applyIdempotency(result, () => false);
    const newFiles = checked.files.filter((f) => f.status === 'new');
    expect(newFiles.length).toBeGreaterThan(0);
    for (const f of newFiles) {
      expect(f.content.length).toBeGreaterThan(0);
    }
  });

  it('always passes `append` files through unchanged', async () => {
    const result = scaffoldArtifact(input('notification-template', 'guestbookLiked'));
    const checked = await applyIdempotency(result, () => true);
    const appendFiles = checked.files.filter((f) => f.status === 'append');
    expect(appendFiles.length).toBeGreaterThan(0);
    for (const f of appendFiles) {
      expect(f.content.length).toBeGreaterThan(0);
    }
  });

  it('is stable on a second pass (running again with the same checker leaves the result unchanged)', async () => {
    const result = scaffoldArtifact(input('notification-task', 'userPing'));
    const handlerPath = result.files.find((f) => f.status === 'new')?.path;
    const exists = (path: string): boolean => path === handlerPath;
    const first = await applyIdempotency(result, exists);
    const second = await applyIdempotency(first, exists);
    expect(second.files.map((f) => f.status)).toEqual(first.files.map((f) => f.status));
  });
});

describe('scaffoldArtifact — notification-task-bot-script body', () => {
  const input: ScaffoldArtifactInput = { artifact: 'notification-task-bot-script', name: 'followUp', componentDir: 'components/demo-firebase', apiDir: 'apps/demo-api' };
  const result = scaffoldArtifact(input);
  const [scriptFile, registryFile, processorFile, handlerFile] = result.files;
  const registryPath = 'components/demo-firebase/src/lib/model/notification/notification.taskbot.ts';
  const handlerPath = 'apps/demo-api/src/app/common/model/notification/handlers/taskbot/task.handler.taskbot.ts';

  it('emits the script, registry, processor and handler files', () => {
    expect(result.files.map((f) => [f.path, f.status])).toEqual([
      ['components/demo-firebase/src/lib/model/notification/notification.taskbot.follow-up.ts', 'new'],
      [registryPath, 'new'],
      ['apps/demo-api/src/app/common/model/notification/handlers/taskbot/task.handler.taskbot.follow-up.ts', 'new'],
      [handlerPath, 'new']
    ]);
  });

  it('renders the script config with its dataType', () => {
    expect(scriptFile.content).toContain("FOLLOW_UP_NOTIFICATION_TASK_BOT_SCRIPT_TYPE: NotificationTaskBotScriptType = 'follow_up'");
    expect(scriptFile.content).toContain("FOLLOW_UP_NOTIFICATION_TASK_BOT_ENTRY_ID: NotificationTaskBotEntryId = 'follow-up'");
    expect(scriptFile.content).toContain('export interface FollowUpNotificationTaskBotEntryData');
    expect(scriptFile.content).toContain("}).onUndeclaredKey('reject') as Type<FollowUpNotificationTaskBotEntryData>;");
    expect(scriptFile.content).toContain('export const FOLLOW_UP_NOTIFICATION_TASK_BOT_SCRIPT_CONFIG: NotificationTaskBotScriptConfig = {');
    expect(scriptFile.content).toContain('dataType: followUpNotificationTaskBotEntryDataType');
  });

  it('renders the registry with the app stem', () => {
    expect(registryFile.content).toContain('export const DEMO_NOTIFICATION_TASK_BOT_SCRIPT_CONFIGS: NotificationTaskBotScriptConfig[] = [FOLLOW_UP_NOTIFICATION_TASK_BOT_SCRIPT_CONFIG];');
    expect(registryFile.content).toContain('DEMO_FIREBASE_NOTIFICATION_TASK_BOT_SCRIPT_CONFIG_RECORD = notificationTaskBotScriptConfigRecord(');
  });

  it('renders the processor', () => {
    expect(processorFile.content).toContain('demoFollowUpNotificationTaskBotScriptProcessor(_context: DemoFirebaseServerActionsContext): NotificationTaskBotScriptProcessorConfig<FollowUpNotificationTaskBotEntryData>');
    expect(processorFile.content).toContain('target: FOLLOW_UP_NOTIFICATION_TASK_BOT_SCRIPT_TYPE');
    expect(processorFile.content).toContain('notificationTaskBotDelayUntilDue');
    expect(processorFile.content).toContain('markSubmitted()');
    expect(processorFile.content).toContain("from 'demo-firebase'");
    expect(processorFile.content).toContain("from '../../../../firebase/action.context'");
  });

  it('renders the NTBR handler', () => {
    expect(handlerFile.content).toContain('demoNotificationTaskBotRunNotificationTaskHandler(');
    expect(handlerFile.content).toContain('processors: [demoFollowUpNotificationTaskBotScriptProcessor(');
    expect(handlerFile.content).toContain('validate: DEMO_NOTIFICATION_TASK_BOT_SCRIPT_CONFIGS.map((x) => x.scriptType)');
  });

  it('lists nine wiring steps before idempotency', () => {
    expect(result.wiring).toHaveLength(9);
  });

  it('keeps the first-script steps when nothing exists', async () => {
    const applied = await applyIdempotency(result, () => false);
    const kept = applied.wiring.map((step) => result.wiring.indexOf(step) + 1);
    expect(kept).toEqual([1, 2, 5, 6, 7, 8, 9]);
  });

  it('keeps the extend steps when the registry and handler exist', async () => {
    const applied = await applyIdempotency(result, (path) => path === registryPath || path === handlerPath);
    expect(applied.files.map((f) => f.status)).toEqual(['new', 'exists-skipped', 'new', 'exists-skipped']);
    const kept = applied.wiring.map((step) => result.wiring.indexOf(step) + 1);
    expect(kept).toEqual([1, 3, 4, 9]);
  });

  it('throws when the entry id is longer than 40 characters', () => {
    expect(() => scaffoldArtifact({ ...input, name: 'aVeryLongNotificationTaskBotScriptNameThatOverflows' })).toThrow('Scaffold failed');
  });

  it('keeps every wiring step for existing artifacts', async () => {
    const task = scaffoldArtifact({ artifact: 'notification-task', name: 'workerPaid', componentDir: 'components/demo-firebase', apiDir: 'apps/demo-api' });
    const applied = await applyIdempotency(task, () => true);
    expect(applied.wiring).toEqual(task.wiring);
  });
});
