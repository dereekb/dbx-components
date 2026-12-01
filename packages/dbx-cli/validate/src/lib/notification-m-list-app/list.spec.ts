import { describe, expect, it } from 'vitest';
import type { AppNotificationsInspection, InspectedFile } from '../notification-m-validate-app/index.js';
import { formatReportAsJson, formatReportAsMarkdown, listAppNotifications } from './index.js';

const COMPONENT_MAIN = `import { notificationTemplateTypeInfoRecord, type NotificationTemplateType, type NotificationTemplateTypeInfo } from '@dereekb/firebase';

export const TEST_NOTIFICATION_TEMPLATE_TYPE: NotificationTemplateType = 'TEST';
export const TEST_NOTIFICATION_TEMPLATE_TYPE_INFO: NotificationTemplateTypeInfo = {
  type: TEST_NOTIFICATION_TEMPLATE_TYPE,
  name: 'Test',
  description: 'A test notification.',
  notificationModelIdentity: testIdentity
};

export const DEMO_NOTIFICATION_TEMPLATE_TYPE_INFO_RECORD = notificationTemplateTypeInfoRecord([TEST_NOTIFICATION_TEMPLATE_TYPE_INFO]);
`;

const COMPONENT_TASK = `import { type NotificationTaskType } from '@dereekb/firebase';

export const EXAMPLE_NOTIFICATION_TASK_TYPE: NotificationTaskType = 'E';
export type ExampleNotificationTaskCheckpoint = 'part_a' | 'part_b';
export interface ExampleNotificationTaskData { readonly uid: string; }

export const ALL_NOTIFICATION_TASK_TYPES: NotificationTaskType[] = [EXAMPLE_NOTIFICATION_TASK_TYPE];
`;

const API_ACTION_MODULE = `import { appNotificationTemplateTypeInfoRecordService } from '@dereekb/firebase';
import { DEMO_NOTIFICATION_TEMPLATE_TYPE_INFO_RECORD } from 'demo-firebase';

export const demoFirebaseServerActionsContextFactory = () => ({
  appNotificationTemplateTypeInfoRecordService: appNotificationTemplateTypeInfoRecordService(DEMO_NOTIFICATION_TEMPLATE_TYPE_INFO_RECORD)
});
`;

const API_FACTORY = `import { TEST_NOTIFICATION_TEMPLATE_TYPE } from 'demo-firebase';

export function demoTestNotificationFactory(context) {
  return { type: TEST_NOTIFICATION_TEMPLATE_TYPE, factory: async () => null };
}

export const demoNotificationTemplateServiceConfigsArrayFactory = (context) => {
  return [demoTestNotificationFactory(context)];
};
`;

const API_TASK_SERVICE = `import { type NotificationTaskService, type NotificationTaskServiceTaskHandlerConfig, notificationTaskService } from '@dereekb/firebase-server/model';
import { ALL_NOTIFICATION_TASK_TYPES, EXAMPLE_NOTIFICATION_TASK_TYPE, type ExampleNotificationTaskData, type ExampleNotificationTaskCheckpoint } from 'demo-firebase';

export function demoNotificationTaskServiceFactory(context): NotificationTaskService {
  const exampleNotificationTaskHandler: NotificationTaskServiceTaskHandlerConfig<ExampleNotificationTaskData, ExampleNotificationTaskCheckpoint> = {
    type: EXAMPLE_NOTIFICATION_TASK_TYPE,
    flow: [{ checkpoint: 'part_a', fn: async () => null }, { checkpoint: 'part_b', fn: async () => null }]
  };
  const handlers: NotificationTaskServiceTaskHandlerConfig<any>[] = [exampleNotificationTaskHandler];
  return notificationTaskService({ validate: [...ALL_NOTIFICATION_TASK_TYPES], handlers });
}
`;

const API_NOTIFICATION_MODULE = `import { NOTIFICATION_TEMPLATE_SERVICE_CONFIGS_ARRAY_TOKEN } from '@dereekb/firebase-server/model';
import { demoNotificationTemplateServiceConfigsArrayFactory } from './notification.factory';

export const providers = [
  { provide: NOTIFICATION_TEMPLATE_SERVICE_CONFIGS_ARRAY_TOKEN, useFactory: demoNotificationTemplateServiceConfigsArrayFactory }
];
`;

function happyInspection(): AppNotificationsInspection {
  const component: InspectedFile[] = [
    { relPath: 'src/lib/model/notification/notification.ts', text: COMPONENT_MAIN },
    { relPath: 'src/lib/model/notification/notification.task.ts', text: COMPONENT_TASK }
  ];
  const api: InspectedFile[] = [
    { relPath: 'src/app/common/firebase/action.module.ts', text: API_ACTION_MODULE },
    { relPath: 'src/app/common/model/notification/notification.factory.ts', text: API_FACTORY },
    { relPath: 'src/app/common/model/notification/notification.task.service.ts', text: API_TASK_SERVICE },
    { relPath: 'src/app/common/model/notification/notification.module.ts', text: API_NOTIFICATION_MODULE }
  ];
  const result: AppNotificationsInspection = {
    component: { rootDir: 'components/demo-firebase', folder: 'src/lib/model/notification', status: 'ok', files: component },
    api: { rootDir: 'apps/demo-api', folder: 'src/app/common/model/notification,src/app/common/firebase', status: 'ok', files: api }
  };
  return result;
}

describe('listAppNotifications', () => {
  it('emits a fully populated report for a complete demo-shaped fixture', () => {
    const report = listAppNotifications(happyInspection(), { componentDir: 'components/demo-firebase', apiDir: 'apps/demo-api' });
    expect(report.aggregatorRecordName).toBe('DEMO_NOTIFICATION_TEMPLATE_TYPE_INFO_RECORD');
    expect(report.aggregatorWiredInApi).toBe(true);
    expect(report.templateConfigsArrayFactoryName).toBe('demoNotificationTemplateServiceConfigsArrayFactory');
    expect(report.templateConfigsArrayWiredInApi).toBe(true);
    expect(report.taskServiceCallCount).toBe(1);

    expect(report.templates).toHaveLength(1);
    const template = report.templates[0];
    expect(template.typeCode).toBe('TEST');
    expect(template.symbolName).toBe('TEST_NOTIFICATION_TEMPLATE_TYPE');
    expect(template.humanName).toBe('Test');
    expect(template.notificationModelIdentity).toBe('testIdentity');
    expect(template.userConfigurableDeliveryMethodsSource).toBe('default');
    expect(template.userConfigurableDeliveryMethods).toBeUndefined();
    expect(template.forcedDeliveryMethodsSource).toBe('default');
    expect(template.forcedDeliveryMethods).toBeUndefined();
    expect(template.factoryContentDeliveryMethods).toEqual([]);
    expect(template.inInfoRecord).toBe(true);
    expect(template.hasFactory).toBe(true);
    expect(template.factoryFunctionName).toBe('demoTestNotificationFactory');

    expect(report.tasks).toHaveLength(1);
    const task = report.tasks[0];
    expect(task.typeCode).toBe('E');
    expect(task.symbolName).toBe('EXAMPLE_NOTIFICATION_TASK_TYPE');
    expect(task.dataInterfaceName).toBe('ExampleNotificationTaskData');
    expect(task.checkpoints).toEqual(['part_a', 'part_b']);
    expect(task.inAllArray).toBe(true);
    expect(task.inValidateList).toBe(true);
    expect(task.hasHandler).toBe(true);
    expect(task.handlerFlowStepCount).toBe(2);
  });

  it('flags a template without a factory', () => {
    const inspection = happyInspection();
    const apiFiles = inspection.api.files.map((f) => (f.relPath.endsWith('notification.factory.ts') ? { ...f, text: API_FACTORY.replace('return [demoTestNotificationFactory(context)];', 'return [];') } : f));
    const patched: AppNotificationsInspection = { ...inspection, api: { ...inspection.api, files: apiFiles } };
    const report = listAppNotifications(patched, { componentDir: 'components/demo-firebase', apiDir: 'apps/demo-api' });
    expect(report.templates[0].hasFactory).toBe(false);
    expect(report.templates[0].factoryFunctionName).toBeUndefined();
  });

  it('flags a task without a handler', () => {
    const inspection = happyInspection();
    const apiFiles = inspection.api.files.map((f) => (f.relPath.endsWith('notification.task.service.ts') ? { ...f, text: API_TASK_SERVICE.replace(/const exampleNotificationTaskHandler[\s\S]*?\};/, '').replace('[exampleNotificationTaskHandler]', '[]') } : f));
    const patched: AppNotificationsInspection = { ...inspection, api: { ...inspection.api, files: apiFiles } };
    const report = listAppNotifications(patched, { componentDir: 'components/demo-firebase', apiDir: 'apps/demo-api' });
    expect(report.tasks[0].hasHandler).toBe(false);
    expect(report.tasks[0].handlerFlowStepCount).toBeUndefined();
  });

  it('reads a validate that names the task aggregate directly', () => {
    const inspection = happyInspection();
    const apiFiles = inspection.api.files.map((f) => (f.relPath.endsWith('notification.task.service.ts') ? { ...f, text: API_TASK_SERVICE.replace('validate: [...ALL_NOTIFICATION_TASK_TYPES]', 'validate: ALL_NOTIFICATION_TASK_TYPES') } : f));
    const patched: AppNotificationsInspection = { ...inspection, api: { ...inspection.api, files: apiFiles } };
    const report = listAppNotifications(patched, { componentDir: 'components/demo-firebase', apiDir: 'apps/demo-api' });
    expect(report.tasks[0].inValidateList).toBe(true);
  });

  it.each<[string, (text: string) => string]>([
    ['under an alias', (text) => text.replace('import { ALL_NOTIFICATION_TASK_TYPES, EXAMPLE_NOTIFICATION_TASK_TYPE,', 'import { ALL_NOTIFICATION_TASK_TYPES as TASK_TYPES, EXAMPLE_NOTIFICATION_TASK_TYPE,').replace('validate: [...ALL_NOTIFICATION_TASK_TYPES]', 'validate: TASK_TYPES')],
    ['as a namespace member', (text) => text.replace('export function demoNotificationTaskServiceFactory', "import * as demoFirebase from 'demo-firebase';\n\nexport function demoNotificationTaskServiceFactory").replace('validate: [...ALL_NOTIFICATION_TASK_TYPES]', 'validate: demoFirebase.ALL_NOTIFICATION_TASK_TYPES')],
    ['through a local const', (text) => text.replace('validate: [...ALL_NOTIFICATION_TASK_TYPES]', 'validate: taskTypes').replace('  return notificationTaskService(', '  const taskTypes = ALL_NOTIFICATION_TASK_TYPES;\n  return notificationTaskService(')]
  ])('reads a validate that names the task aggregate %s', (_label, reshape) => {
    const inspection = happyInspection();
    const apiFiles = inspection.api.files.map((f) => (f.relPath.endsWith('notification.task.service.ts') ? { ...f, text: reshape(API_TASK_SERVICE) } : f));
    const patched: AppNotificationsInspection = { ...inspection, api: { ...inspection.api, files: apiFiles } };
    const report = listAppNotifications(patched, { componentDir: 'components/demo-firebase', apiDir: 'apps/demo-api' });
    expect(report.tasks[0].inValidateList).toBe(true);
  });

  it('handles a missing aggregator record gracefully', () => {
    const inspection = happyInspection();
    const componentFiles = inspection.component.files.map((f) => (f.relPath.endsWith('notification.ts') ? { ...f, text: COMPONENT_MAIN.replace(/export const DEMO_NOTIFICATION_TEMPLATE_TYPE_INFO_RECORD[\s\S]*?;/, '') } : f));
    const patched: AppNotificationsInspection = { ...inspection, component: { ...inspection.component, files: componentFiles } };
    const report = listAppNotifications(patched, { componentDir: 'components/demo-firebase', apiDir: 'apps/demo-api' });
    expect(report.aggregatorRecordName).toBeUndefined();
    expect(report.aggregatorWiredInApi).toBe(false);
    expect(report.templates[0].inInfoRecord).toBe(false);
  });

  it('formats the report as markdown with the expected top-level headers', () => {
    const report = listAppNotifications(happyInspection(), { componentDir: 'components/demo-firebase', apiDir: 'apps/demo-api' });
    const md = formatReportAsMarkdown(report);
    expect(md).toContain('# App notifications — demo-firebase');
    expect(md).toContain('## Notification templates (1)');
    expect(md).toContain('## Notification tasks (1)');
    expect(md).toContain('### TEST — `TEST_NOTIFICATION_TEMPLATE_TYPE`');
    expect(md).toContain('### E — `EXAMPLE_NOTIFICATION_TASK_TYPE`');
    expect(md).toContain('Has factory: yes (`demoTestNotificationFactory`)');
    expect(md).toContain('Handler: yes (2 flow steps)');
  });

  it('lists declared delivery methods and the content the factory returns', () => {
    const inspection = happyInspection();
    const componentFiles = inspection.component.files.map((f) =>
      f.relPath.endsWith('notification.ts') ? { ...f, text: COMPONENT_MAIN.replace('notificationModelIdentity: testIdentity\n', 'notificationModelIdentity: testIdentity,\n  userConfigurableDeliveryMethods: [NotificationDeliveryMethod.EMAIL, NotificationDeliveryMethod.TEXT]\n') } : f
    );
    const apiFiles = inspection.api.files.map((f) => (f.relPath.endsWith('notification.factory.ts') ? { ...f, text: API_FACTORY.replace('factory: async () => null', 'factory: async () => async () => ({ emailContent: {}, textContent: {} })') } : f));
    const patched: AppNotificationsInspection = { component: { ...inspection.component, files: componentFiles }, api: { ...inspection.api, files: apiFiles } };
    const report = listAppNotifications(patched, { componentDir: 'components/demo-firebase', apiDir: 'apps/demo-api' });
    const template = report.templates[0];
    expect(template.userConfigurableDeliveryMethodsSource).toBe('declared');
    expect(template.userConfigurableDeliveryMethods).toEqual(['EMAIL', 'TEXT']);
    expect(template.factoryContentDeliveryMethods).toEqual(['EMAIL', 'TEXT']);
    const md = formatReportAsMarkdown(report);
    expect(md).toContain('- Notification model: `testIdentity`');
    expect(md).toContain('- User-configurable delivery methods: EMAIL, TEXT');
    expect(md).toContain('- Factory returns content for: EMAIL, TEXT');
  });

  it('marks default delivery methods in the markdown', () => {
    const md = formatReportAsMarkdown(listAppNotifications(happyInspection(), { componentDir: 'components/demo-firebase', apiDir: 'apps/demo-api' }));
    expect(md).toContain('- User-configurable delivery methods: default (EMAIL, NOTIFICATION_SUMMARY)');
    expect(md).not.toContain('- Factory returns content for:');
    expect(md).not.toContain('- Forced (always on) delivery methods:');
  });

  it('lists forced delivery methods', () => {
    const inspection = happyInspection();
    const componentFiles = inspection.component.files.map((f) => (f.relPath.endsWith('notification.ts') ? { ...f, text: COMPONENT_MAIN.replace('notificationModelIdentity: testIdentity\n', 'notificationModelIdentity: testIdentity,\n  forcedDeliveryMethods: [NotificationDeliveryMethod.EMAIL]\n') } : f));
    const patched: AppNotificationsInspection = { ...inspection, component: { ...inspection.component, files: componentFiles } };
    const report = listAppNotifications(patched, { componentDir: 'components/demo-firebase', apiDir: 'apps/demo-api' });
    const template = report.templates[0];
    expect(template.forcedDeliveryMethodsSource).toBe('declared');
    expect(template.forcedDeliveryMethods).toEqual(['EMAIL']);
    const md = formatReportAsMarkdown(report);
    expect(md).toContain('- Forced (always on) delivery methods: EMAIL');
    expect(md).toContain('- User-configurable delivery methods: _none_ (the default when the info forces a method)');
  });

  it('formats the report as JSON', () => {
    const report = listAppNotifications(happyInspection(), { componentDir: 'components/demo-firebase', apiDir: 'apps/demo-api' });
    const json = formatReportAsJson(report);
    const parsed = JSON.parse(json);
    expect(parsed.templates).toHaveLength(1);
    expect(parsed.tasks).toHaveLength(1);
    expect(parsed.aggregatorRecordName).toBe('DEMO_NOTIFICATION_TEMPLATE_TYPE_INFO_RECORD');
  });

  it('emits _None found._ when no templates/tasks are declared', () => {
    const inspection: AppNotificationsInspection = {
      component: { rootDir: 'components/empty-firebase', folder: 'src/lib/model/notification', status: 'ok', files: [] },
      api: { rootDir: 'apps/empty-api', folder: 'src/app/common/model/notification', status: 'ok', files: [] }
    };
    const report = listAppNotifications(inspection, { componentDir: inspection.component.rootDir, apiDir: inspection.api.rootDir });
    const md = formatReportAsMarkdown(report);
    expect(md).toContain('## Notification templates (0)');
    expect(md).toContain('_None found._');
  });
});

// MARK: inValidateList through nested component aggregates
const LIST_OPTIONS = { componentDir: 'components/demo-firebase', apiDir: 'apps/demo-api' };
const APP_TASK_AGGREGATE_ELEMENTS = '= [EXAMPLE_NOTIFICATION_TASK_TYPE];';
const NESTED_TASK_TYPE_DECLARATION = "export const NESTED_NOTIFICATION_TASK_TYPE: NotificationTaskType = 'N';";

// Returns the happy inspection with `files` added to the component and `elements` appended to ALL_NOTIFICATION_TASK_TYPES.
function inspectionWithComponentAggregates(files: readonly InspectedFile[], elements: string | undefined): AppNotificationsInspection {
  const inspection = happyInspection();
  const component = inspection.component.files.map((f) => {
    let result = f;
    if (elements !== undefined && f.relPath.endsWith('notification.task.ts')) {
      if (!f.text.includes(APP_TASK_AGGREGATE_ELEMENTS)) throw new Error(`\`${APP_TASK_AGGREGATE_ELEMENTS}\` not found in ${f.relPath}`);
      result = { ...f, text: f.text.replace(APP_TASK_AGGREGATE_ELEMENTS, `= [EXAMPLE_NOTIFICATION_TASK_TYPE, ${elements}];`) };
    }
    return result;
  });
  const result: AppNotificationsInspection = { ...inspection, component: { ...inspection.component, files: [...component, ...files] } };
  return result;
}

function taskAggregateFile(level: string, declarations: string, elements: string): InspectedFile {
  return { relPath: `src/lib/model/notification/notification.${level}.task.ts`, text: `import { type NotificationTaskType } from '@dereekb/firebase';\n${declarations}\nexport const ALL_${level.toUpperCase()}_NOTIFICATION_TASK_TYPES: NotificationTaskType[] = [${elements}];\n` };
}

// Declares NESTED_NOTIFICATION_TASK_TYPE `depth` component aggregates below `validate`: in the deepest of `depth - 1`
// files `ALL_LEVEL<k>_NOTIFICATION_TASK_TYPES`, each spreading the next. With `spread` the outermost is spread into
// ALL_NOTIFICATION_TASK_TYPES.
function nestedTaskInspection(depth: number, spread = true): AppNotificationsInspection {
  const files: InspectedFile[] = [];
  for (let level = 2; level <= depth; level += 1) {
    const deepest = level === depth;
    files.push(taskAggregateFile(`level${level}`, deepest ? NESTED_TASK_TYPE_DECLARATION : '', deepest ? 'NESTED_NOTIFICATION_TASK_TYPE' : `...ALL_LEVEL${level + 1}_NOTIFICATION_TASK_TYPES`));
  }
  return inspectionWithComponentAggregates(files, spread ? '...ALL_LEVEL2_NOTIFICATION_TASK_TYPES' : undefined);
}

function taskSummaryOf(inspection: AppNotificationsInspection, symbolName: string) {
  return listAppNotifications(inspection, LIST_OPTIONS).tasks.find((t) => t.symbolName === symbolName);
}

describe('listAppNotifications — inValidateList through nested component aggregates', () => {
  it.each([2, 3])('reports inValidateList for a task type %i component aggregates below validate', (depth) => {
    const inspection = nestedTaskInspection(depth);
    expect(taskSummaryOf(inspection, 'NESTED_NOTIFICATION_TASK_TYPE')).toMatchObject({ inAllArray: true, inValidateList: true, hasHandler: false });
    expect(taskSummaryOf(inspection, 'EXAMPLE_NOTIFICATION_TASK_TYPE')).toMatchObject({ inValidateList: true });
  });

  it('reports inValidateList false for a task type in a component aggregate validate never reaches', () => {
    expect(taskSummaryOf(nestedTaskInspection(2, false), 'NESTED_NOTIFICATION_TASK_TYPE')).toMatchObject({ inAllArray: true, inValidateList: false });
  });

  it('terminates on component aggregates that spread each other', () => {
    const inspection = inspectionWithComponentAggregates([taskAggregateFile('cycle', NESTED_TASK_TYPE_DECLARATION, '...ALL_NOTIFICATION_TASK_TYPES, NESTED_NOTIFICATION_TASK_TYPE')], '...ALL_CYCLE_NOTIFICATION_TASK_TYPES');
    const report = listAppNotifications(inspection, LIST_OPTIONS);
    expect(report.tasks.map((t) => [t.symbolName, t.inValidateList])).toEqual(
      expect.arrayContaining([
        ['EXAMPLE_NOTIFICATION_TASK_TYPE', true],
        ['NESTED_NOTIFICATION_TASK_TYPE', true]
      ])
    );
    expect(report.tasks).toHaveLength(2);
  });
});
