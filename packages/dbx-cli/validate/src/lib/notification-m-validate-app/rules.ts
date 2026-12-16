/**
 * Validation rules applied against an {@link ExtractedAppNotifications}.
 * Rules accumulate {@link Violation}s into a mutable buffer; the public
 * entry point is {@link validateAppNotifications} in `./index.ts`.
 */

import { pushIoViolations, type IoViolationCodes, type IoViolationMessages } from '../_core/_validate/io-violations.js';
import { attachRemediation } from '../_core/rule-catalog/index.js';
import { type AppNotificationsInspection, type ExtractedAppNotifications, type ExtractedTaskHandlerEntry, type ExtractedTemplateHandlerEntry, type ExtractedTemplateTypeInfo, type NotificationDeliveryMethodName, type Violation, type ViolationCode, STATIC_DEFAULT_USER_CONFIGURABLE_DELIVERY_METHODS } from './types.js';
import { pushViolation } from './violation.js';
import { checkTaskBots } from './rules.taskbot.js';
import { checkUpstreamTaskHandlers } from './rules.upstream.js';
import { checkNotificationRedirectEntryFirestoreRule } from './rules.redirect.js';

const IO_VIOLATION_CODES: IoViolationCodes<ViolationCode> = {
  componentDirNotFound: 'NOTIF_COMPONENT_DIR_NOT_FOUND',
  componentFolderMissing: 'NOTIF_COMPONENT_NOTIFICATION_FOLDER_MISSING',
  apiDirNotFound: 'NOTIF_API_DIR_NOT_FOUND',
  apiFolderMissing: 'NOTIF_API_NOTIFICATION_FOLDER_MISSING'
};

const IO_VIOLATION_MESSAGES: IoViolationMessages = {
  componentFolderPath: 'src/lib/model/notification/',
  apiFolderPath: 'src/app/common/model/notification/'
};

/**
 * Applies every cross-file notification rule and returns the aggregated
 * diagnostics. I/O-level rules (missing folders) short-circuit the content
 * checks so the report stays focused on the root cause.
 *
 * @param inspection - The on-disk snapshot used for I/O-level rules.
 * @param extracted - The pre-extracted facts the content rules consume.
 * @returns The violations the rules emit for the snapshot.
 */
export function runRules(inspection: AppNotificationsInspection, extracted: ExtractedAppNotifications): readonly Violation[] {
  const violations: Violation[] = [];

  const proceed = pushIoViolations({
    inspection,
    violations,
    codes: IO_VIOLATION_CODES,
    messages: IO_VIOLATION_MESSAGES,
    build: (code, message, side) => buildIoViolation(code, message, side)
  });
  if (!proceed) {
    return violations;
  }

  checkTemplateInfoPairing(extracted, violations);
  checkTemplateInfoRecord(extracted, violations);
  checkTemplateHandlerFactory(extracted, violations);
  checkTemplateDeliveryMethods(extracted, violations);
  checkTemplateForcedDeliveryMethods(extracted, violations);
  checkTemplateTextDefaultDeliveryMethods(extracted, violations);
  checkTasks(extracted, violations);
  checkUpstreamTaskHandlers(extracted, violations);
  checkTaskBots(extracted, violations);
  checkNotificationRedirectEntryFirestoreRule(inspection, violations);
  checkDuplicates(extracted, violations);

  return violations;
}

// MARK: Template info pairing (info-record path)
function checkTemplateInfoPairing(extracted: ExtractedAppNotifications, violations: Violation[]): void {
  const typeConstantNames = new Set(extracted.templateTypeConstants.map((c) => c.symbolName));
  const infoByTypeConstant = new Map<string, ExtractedTemplateTypeInfo>();
  for (const info of extracted.templateTypeInfos) {
    if (info.typeConstantName) infoByTypeConstant.set(info.typeConstantName, info);
  }

  for (const constant of extracted.templateTypeConstants) {
    if (!infoByTypeConstant.has(constant.symbolName)) {
      pushViolation(violations, {
        code: 'NOTIF_TEMPLATE_INFO_MISSING',
        message: `Template type \`${constant.symbolName}\` has no matching \`NotificationTemplateTypeInfo\` object whose \`type:\` property references it. Expected an exported \`${constant.symbolName}_INFO\` (or similar).`,
        side: 'component',
        file: constant.sourceFile
      });
    }
  }

  for (const info of extracted.templateTypeInfos) {
    checkTemplateInfo(info, typeConstantNames, violations);
  }
}

function checkTemplateInfo(info: ExtractedTemplateTypeInfo, typeConstantNames: Set<string>, violations: Violation[]): void {
  if (!info.typeConstantName) {
    pushViolation(violations, {
      code: 'NOTIF_TEMPLATE_INFO_TYPE_MISMATCH',
      message: `Info \`${info.symbolName}\` has no \`type:\` property referencing a declared \`*_NOTIFICATION_TEMPLATE_TYPE\` identifier.`,
      side: 'component',
      file: info.sourceFile
    });
    return;
  }
  if (!typeConstantNames.has(info.typeConstantName)) {
    pushViolation(violations, {
      code: 'NOTIF_TEMPLATE_INFO_TYPE_MISMATCH',
      message: `Info \`${info.symbolName}\` has \`type: ${info.typeConstantName}\` but no matching \`NotificationTemplateType\` constant is declared in the component.`,
      side: 'component',
      file: info.sourceFile
    });
  }
  if (!info.humanName || !info.description) {
    pushViolation(violations, {
      code: 'NOTIF_TEMPLATE_INFO_MISSING_NAME_OR_DESCRIPTION',
      severity: 'warning',
      message: `Info \`${info.symbolName}\` is missing ${info.humanName ? '`description`' : '`name`'} — human-readable metadata is required for the list tool.`,
      side: 'component',
      file: info.sourceFile
    });
  }
}

// MARK: Template info record (aggregator)
function checkTemplateInfoRecord(extracted: ExtractedAppNotifications, violations: Violation[]): void {
  const record = extracted.templateInfoRecord;
  if (!record) {
    if (extracted.templateTypeConstants.length > 0) {
      pushViolation(violations, {
        code: 'NOTIF_TEMPLATE_RECORD_MISSING',
        message: `No \`notificationTemplateTypeInfoRecord([...])\` call found in the component. Aggregate all \`NotificationTemplateTypeInfo\` objects into a single exported constant ending in \`SystemStateStoredDataConverterMap\`-style — e.g. \`<APP>_FIREBASE_NOTIFICATION_TEMPLATE_TYPE_INFO_RECORD\`.`,
        side: 'component',
        file: undefined
      });
    }
    return;
  }

  for (const unresolved of record.unresolvedSpreadIdentifiers) {
    if (extracted.trustedExternalIdentifiers.has(unresolved)) continue;
    pushViolation(violations, {
      code: 'NOTIF_TEMPLATE_SPREAD_UNRESOLVED',
      message: `Spread \`...${unresolved}\` in \`${record.symbolName}\` does not resolve to a declared \`ALL_*_NOTIFICATION_TEMPLATE_TYPE_INFOS\` aggregate. Declare the array or import it from an \`@dereekb/*\` package.`,
      side: 'component',
      file: record.sourceFile
    });
  }

  const resolved = new Set(record.resolvedInfoIdentifiers);
  for (const info of extracted.templateTypeInfos) {
    if (!resolved.has(info.symbolName)) {
      pushViolation(violations, {
        code: 'NOTIF_TEMPLATE_INFO_NOT_IN_RECORD',
        message: `Info \`${info.symbolName}\` is not reachable from the aggregate record \`${record.symbolName}\`. Add it directly or include it in an \`ALL_*_NOTIFICATION_TEMPLATE_TYPE_INFOS\` array referenced by the record.`,
        side: 'component',
        file: info.sourceFile
      });
    }
  }

  const wiring = extracted.templateInfoRecordWiring;
  if (!wiring) {
    pushViolation(violations, {
      code: 'NOTIF_TEMPLATE_RECORD_NOT_WIRED',
      message: `Aggregate record \`${record.symbolName}\` is not passed to \`appNotificationTemplateTypeInfoRecordService(...)\` in the API. Wire it so every registered template info is routable at runtime.`,
      side: 'api',
      file: undefined
    });
    return;
  }
  if (wiring.recordIdentifier !== record.symbolName && !extracted.trustedExternalIdentifiers.has(wiring.recordIdentifier)) {
    pushViolation(violations, {
      code: 'NOTIF_TEMPLATE_RECORD_NOT_WIRED',
      message: `API wires \`appNotificationTemplateTypeInfoRecordService(${wiring.recordIdentifier})\`, but the component declares \`${record.symbolName}\`. Pass the component-declared record constant instead.`,
      side: 'api',
      file: wiring.sourceFile
    });
  }
}

// MARK: Template handler factory (coverage)
function checkTemplateHandlerFactory(extracted: ExtractedAppNotifications, violations: Violation[]): void {
  if (extracted.templateTypeConstants.length === 0) return;
  const factory = extracted.templateConfigsArrayFactory;
  if (!factory) {
    pushViolation(violations, {
      code: 'NOTIF_TEMPLATE_FACTORY_ARRAY_MISSING',
      message: `No \`<app>NotificationTemplateServiceConfigsArrayFactory\` found in the API. Declare a factory whose return array assembles every template handler config.`,
      side: 'api',
      file: undefined
    });
    return;
  }

  for (const unresolved of factory.unresolvedSpreadIdentifiers) {
    if (extracted.trustedExternalIdentifiers.has(unresolved)) continue;
    pushViolation(violations, {
      code: 'NOTIF_TEMPLATE_FACTORY_SPREAD_UNRESOLVED',
      severity: 'warning',
      message: `Spread \`...${unresolved}(context)\` inside \`${factory.symbolName}\` does not resolve to a declared function in the API. Declare the sub-factory or import it from a trusted \`@dereekb/*\` package.`,
      side: 'api',
      file: factory.sourceFile
    });
  }

  const typeConstantNames = new Set(extracted.templateTypeConstants.map((c) => c.symbolName));
  const handlerTypeIdentifiers = new Set<string>();
  for (const entry of extracted.templateHandlerEntries) {
    handlerTypeIdentifiers.add(entry.typeIdentifier);
    if (!typeConstantNames.has(entry.typeIdentifier) && !extracted.trustedExternalIdentifiers.has(entry.typeIdentifier)) {
      pushViolation(violations, {
        code: 'NOTIF_TEMPLATE_FACTORY_ORPHAN',
        message: `Template handler factory \`${entry.factoryFunctionName ?? '<anonymous>'}\` references \`type: ${entry.typeIdentifier}\`, but no such \`NotificationTemplateType\` constant is declared in the component.`,
        side: 'api',
        file: entry.sourceFile
      });
    }
  }

  for (const constant of extracted.templateTypeConstants) {
    if (!handlerTypeIdentifiers.has(constant.symbolName)) {
      pushViolation(violations, {
        code: 'NOTIF_TEMPLATE_FACTORY_MISSING',
        message: `Template type \`${constant.symbolName}\` has no \`NotificationTemplateServiceTypeConfig\` handler reachable from \`${factory.symbolName}\`. Add a factory in \`notification.factory.ts\` (or a sibling \`notification.factory.*.ts\`) that returns \`{ type: ${constant.symbolName}, factory: ... }\` and is composed into the top-level configs-array factory.`,
        side: 'api',
        file: factory.sourceFile
      });
    }
  }

  const wiring = extracted.templateConfigsArrayWiring;
  if (!wiring) {
    pushViolation(violations, {
      code: 'NOTIF_TEMPLATE_FACTORY_NOT_WIRED',
      message: `No NestJS provider for \`NOTIFICATION_TEMPLATE_SERVICE_CONFIGS_ARRAY_TOKEN\` found. Wire \`${factory.symbolName}\` as the \`useFactory\` on a provider for the token.`,
      side: 'api',
      file: undefined
    });
    return;
  }
  if (wiring.useFactoryIdentifier !== factory.symbolName) {
    pushViolation(violations, {
      code: 'NOTIF_TEMPLATE_FACTORY_NOT_WIRED',
      message: `NestJS provider for \`NOTIFICATION_TEMPLATE_SERVICE_CONFIGS_ARRAY_TOKEN\` uses \`useFactory: ${wiring.useFactoryIdentifier}\`, but the configs-array factory is \`${factory.symbolName}\`. Bind them together.`,
      side: 'api',
      file: wiring.sourceFile
    });
  }
}

// MARK: Template delivery methods
/**
 * Build-time counterpart of the send pipeline's unlisted-delivery-method
 * warning (`notificationMessageFunctionWithUnlistedDeliveryMethodsWarning`):
 * flags a handler factory that builds channel content for a delivery method
 * its info's `userConfigurableDeliveryMethods` and `forcedDeliveryMethods`
 * leave out. Infos that set neither list are checked against the default
 * `userConfigurableDeliveryMethods` (email and in-app summary), so `textContent`
 * on a type that is not SMS-ready is flagged. Lists that cannot be read
 * statically are skipped. See {@link staticUserConfigurableDeliveryMethods}.
 *
 * @param extracted - The extraction to inspect.
 * @param violations - Mutable buffer that receives the warnings.
 */
function checkTemplateDeliveryMethods(extracted: ExtractedAppNotifications, violations: Violation[]): void {
  const infoByTypeConstant = new Map<string, ExtractedTemplateTypeInfo>();
  for (const info of extracted.templateTypeInfos) {
    if (info.typeConstantName) infoByTypeConstant.set(info.typeConstantName, info);
  }
  for (const entry of extracted.templateHandlerEntries) {
    const info = infoByTypeConstant.get(entry.typeIdentifier);
    const userConfigurable = info ? staticUserConfigurableDeliveryMethods(info) : undefined;
    if (!info || !userConfigurable) continue;
    const forced = info.forcedDeliveryMethods ?? [];
    const listed = [...userConfigurable, ...forced.filter((method) => !userConfigurable.includes(method))];
    const unlisted = entry.contentDeliveryMethods.filter((method) => !listed.includes(method));
    if (unlisted.length === 0) continue;
    const listedText = listed.length > 0 ? listed.join(', ') : 'none';
    const forcedSuffix = forced.length > 0 ? ' and `forcedDeliveryMethods`' : '';
    let listedIn: string;
    if (info.userConfigurableDeliveryMethodsSource === 'declared') {
      listedIn = `\`userConfigurableDeliveryMethods\`${forcedSuffix}`;
    } else if (forced.length > 0) {
      listedIn = '`forcedDeliveryMethods` (it leaves `userConfigurableDeliveryMethods` out, so it is only sent by its forced methods)';
    } else {
      listedIn = 'the default `userConfigurableDeliveryMethods` (email and in-app summary); list TEXT to make the type SMS-ready';
    }
    pushViolation(violations, {
      code: 'NOTIF_TEMPLATE_FACTORY_UNLISTED_DELIVERY_METHOD',
      severity: 'warning',
      message: `Template handler factory \`${entry.factoryFunctionName ?? '<anonymous>'}\` for \`${entry.typeIdentifier}\` builds content for ${unlisted.join(', ')}, but \`${info.symbolName}\` only lists ${listedText} in ${listedIn}. This is the build-time counterpart of the send pipeline's runtime unlisted-delivery-method warning.`,
      side: 'api',
      file: entry.sourceFile
    });
  }
}

/**
 * Static counterpart of `notificationTemplateTypeInfoUserConfigurableDeliveryMethods()`:
 * the info's declared `userConfigurableDeliveryMethods`, or none when the info
 * leaves them out and forces a method, since forcing a method changes their
 * default to none.
 *
 * @param info - The info to read.
 * @returns The user-configurable delivery methods (the static defaults,
 * {@link STATIC_DEFAULT_USER_CONFIGURABLE_DELIVERY_METHODS}, when the info leaves
 * them out and forces nothing), or `undefined` when either list cannot be read
 * statically.
 */
function staticUserConfigurableDeliveryMethods(info: ExtractedTemplateTypeInfo): readonly NotificationDeliveryMethodName[] | undefined {
  let result: readonly NotificationDeliveryMethodName[] | undefined;
  if (info.forcedDeliveryMethodsSource !== 'unresolved') {
    if (info.userConfigurableDeliveryMethodsSource === 'declared') {
      result = info.userConfigurableDeliveryMethods;
    } else if (info.userConfigurableDeliveryMethodsSource === 'default') {
      result = (info.forcedDeliveryMethods ?? []).some((method) => method !== 'TEXT') ? [] : STATIC_DEFAULT_USER_CONFIGURABLE_DELIVERY_METHODS;
    }
  }
  return result;
}

/**
 * Build-time counterpart of `assertNotificationTemplateTypeInfo()`: flags an
 * info that forces texts, or forces a method while
 * `onlySendToExplicitlyEnabledRecipients` is `true`. Only a statically read
 * `forcedDeliveryMethods` list and a `true` literal are checked.
 *
 * @param extracted - The extraction to inspect.
 * @param violations - Mutable buffer that receives the errors.
 */
function checkTemplateForcedDeliveryMethods(extracted: ExtractedAppNotifications, violations: Violation[]): void {
  for (const info of extracted.templateTypeInfos) {
    const forced = info.forcedDeliveryMethodsSource === 'declared' ? (info.forcedDeliveryMethods ?? []) : [];
    if (forced.includes('TEXT')) {
      pushViolation(violations, {
        code: 'NOTIF_TEMPLATE_FORCED_TEXT_DELIVERY_METHOD',
        message: `Info \`${info.symbolName}\` lists TEXT in \`forcedDeliveryMethods\`. Texts cannot be forced; the info record throws at startup.`,
        side: 'component',
        file: info.sourceFile
      });
    }
    if (forced.length > 0 && info.onlySendToExplicitlyEnabledRecipients === true) {
      pushViolation(violations, {
        code: 'NOTIF_TEMPLATE_FORCED_DELIVERY_METHOD_EXPLICIT_OPT_IN',
        message: `Info \`${info.symbolName}\` forces ${forced.join(', ')} while \`onlySendToExplicitlyEnabledRecipients\` is true. A forced method is on by default, so the info record throws at startup.`,
        side: 'component',
        file: info.sourceFile
      });
    }
  }
}

/**
 * Build-time counterpart of the `onlyTextExplicitlyEnabledRecipients` check in
 * `assertNotificationTemplateTypeInfo()`: flags an info that sets it to a `false`
 * literal without listing TEXT in its (statically read, or default)
 * `userConfigurableDeliveryMethods`. Such a type is never sent by text.
 *
 * @param extracted - The extraction to inspect.
 * @param violations - Mutable buffer that receives the errors.
 */
function checkTemplateTextDefaultDeliveryMethods(extracted: ExtractedAppNotifications, violations: Violation[]): void {
  for (const info of extracted.templateTypeInfos) {
    const userConfigurable = info.onlyTextExplicitlyEnabledRecipients === false ? staticUserConfigurableDeliveryMethods(info) : undefined;
    if (userConfigurable && !userConfigurable.includes('TEXT')) {
      pushViolation(violations, {
        code: 'NOTIF_TEMPLATE_TEXT_DEFAULT_WITHOUT_TEXT_DELIVERY_METHOD',
        message: `Info \`${info.symbolName}\` sets \`onlyTextExplicitlyEnabledRecipients\` to false but does not list TEXT in \`userConfigurableDeliveryMethods\`, so it is never sent by text; the info record throws at startup.`,
        side: 'component',
        file: info.sourceFile
      });
    }
  }
}

// MARK: Tasks
function checkTasks(extracted: ExtractedAppNotifications, violations: Violation[]): void {
  if (extracted.taskTypeConstants.length === 0) return;

  flagTasksMissingFromAllArrays(extracted, violations);

  if (extracted.taskServiceCalls.length === 0) {
    pushViolation(violations, {
      code: 'NOTIF_TASK_SERVICE_FACTORY_MISSING',
      message: `No \`notificationTaskService({ validate, handlers })\` call found in the API, but the component declares ${extracted.taskTypeConstants.length} task type(s). Wire a \`NotificationTaskService\` factory.`,
      side: 'api',
      file: undefined
    });
    return;
  }
  if (extracted.taskServiceCalls.length > 1) {
    pushViolation(violations, {
      code: 'NOTIF_TASK_MULTIPLE_SERVICES',
      severity: 'warning',
      message: `Found ${extracted.taskServiceCalls.length} \`notificationTaskService({...})\` calls in the API. Prefer one factory per app — the first call's config is what runtime uses.`,
      side: 'api',
      file: undefined
    });
  }

  const lenientHandlerTypeIdentifiers = flagOrphanTaskHandlers(extracted, violations);
  const reachableBindings = collectReachableHandlerBindings(extracted);
  flagTaskHandlerCoverage(extracted, violations);
  flagUnresolvedHandlerIdentifiers({ extracted, violations, reachableBindings });
  flagValidateWithoutHandler({ extracted, violations, lenientHandlerTypeIdentifiers });
}

/**
 * Flags every declared `NotificationTaskType` constant that does not appear in
 * any `ALL_*_NOTIFICATION_TASK_TYPES` aggregate array.
 *
 * @param extracted - The validator extraction.
 * @param violations - The mutable violations buffer to append to.
 */
function flagTasksMissingFromAllArrays(extracted: ExtractedAppNotifications, violations: Violation[]): void {
  const aggregateMembers = new Set<string>();
  for (const agg of extracted.taskAllTypesAggregates) {
    for (const id of agg.taskTypeIdentifiers) aggregateMembers.add(id);
  }
  for (const constant of extracted.taskTypeConstants) {
    if (!aggregateMembers.has(constant.symbolName)) {
      pushViolation(violations, {
        code: 'NOTIF_TASK_NOT_IN_ALL_ARRAY',
        message: `Task type \`${constant.symbolName}\` is not an element of any \`ALL_*_NOTIFICATION_TASK_TYPES\` array. Add it so the task-service \`validate: [...]\` spread picks it up.`,
        side: 'component',
        file: constant.sourceFile
      });
    }
  }
}

/**
 * Records every handler config whose `type:` does not match a declared
 * `NotificationTaskType` constant or a trust-listed identifier, and returns
 * the lenient set of every extracted handler's `type:` identifier (used by
 * the validate-vs-handlers parity warning).
 *
 * @param extracted - The validator extraction.
 * @param violations - The mutable violations buffer to append to.
 * @returns The lenient set of all handler-config type identifiers.
 */
function flagOrphanTaskHandlers(extracted: ExtractedAppNotifications, violations: Violation[]): Set<string> {
  const taskConstantNames = new Set(extracted.taskTypeConstants.map((c) => c.symbolName));
  const lenientHandlerTypeIdentifiers = new Set<string>();
  for (const entry of extracted.taskHandlerEntries) {
    lenientHandlerTypeIdentifiers.add(entry.typeIdentifier);
    if (!taskConstantNames.has(entry.typeIdentifier) && !extracted.trustedExternalIdentifiers.has(entry.typeIdentifier)) {
      pushViolation(violations, {
        code: 'NOTIF_TASK_HANDLER_ORPHAN',
        message: `Task handler config references \`type: ${entry.typeIdentifier}\`, but no such \`NotificationTaskType\` constant is declared in the component.`,
        side: 'api',
        file: entry.sourceFile
      });
    }
  }
  return lenientHandlerTypeIdentifiers;
}

/**
 * Collects the union of every binding name resolved from
 * `notificationTaskService({ handlers })` array elements, for the
 * unresolved-name warning. Which declared configs are wired is matched by
 * declaration instead (`collectReachableTypeIdentifiers`).
 *
 * @param extracted - The validator extraction.
 * @returns The reachable-binding set.
 */
function collectReachableHandlerBindings(extracted: ExtractedAppNotifications): Set<string> {
  const reachableBindings = new Set<string>();
  for (const c of extracted.taskServiceCalls) {
    for (const name of c.resolvedHandlerBindings) reachableBindings.add(name);
  }
  return reachableBindings;
}

/**
 * Flags each declared task type whose handler config is either missing or
 * present-but-unreachable. A config is reachable when a `handlers` trace
 * reached its declaration (`ExtractedTaskServiceCall.reachedTaskHandlerEntries`),
 * so a reached config doesn't vouch for an unreached one of the same name.
 *
 * @param extracted - The validator extraction.
 * @param violations - The mutable violations buffer to append to.
 */
function flagTaskHandlerCoverage(extracted: ExtractedAppNotifications, violations: Violation[]): void {
  const reachableTypeIdentifiers = collectReachableTypeIdentifiers(extracted);
  const entriesByType = groupTaskHandlerEntriesByType(extracted.taskHandlerEntries);

  for (const constant of extracted.taskTypeConstants) {
    if (reachableTypeIdentifiers.has(constant.symbolName)) continue;
    flagUnreachableTaskType(constant, entriesByType.get(constant.symbolName), violations);
  }
}

/**
 * The task types the `handlers` traces register: the `type:` of every declared handler config a trace reached
 * (`ExtractedTaskServiceCall.reachedTaskHandlerEntries`).
 *
 * @param extracted - The validator extraction.
 * @returns The reachable task-type identifiers.
 */
function collectReachableTypeIdentifiers(extracted: ExtractedAppNotifications): Set<string> {
  const reachableTypeIdentifiers = new Set<string>();
  for (const call of extracted.taskServiceCalls) {
    for (const entry of call.reachedTaskHandlerEntries) reachableTypeIdentifiers.add(entry.typeIdentifier);
  }
  return reachableTypeIdentifiers;
}

function groupTaskHandlerEntriesByType(entries: readonly ExtractedTaskHandlerEntry[]): Map<string, ExtractedTaskHandlerEntry[]> {
  const entriesByType = new Map<string, ExtractedTaskHandlerEntry[]>();
  for (const entry of entries) {
    const list = entriesByType.get(entry.typeIdentifier);
    if (list) {
      list.push(entry);
    } else {
      entriesByType.set(entry.typeIdentifier, [entry]);
    }
  }
  return entriesByType;
}

function flagUnreachableTaskType(constant: { readonly symbolName: string; readonly sourceFile: string }, entries: ExtractedTaskHandlerEntry[] | undefined, violations: Violation[]): void {
  if (entries && entries.length > 0) {
    const entry = entries[0];
    const bindingHint = entry.bindingName ? `\`${entry.bindingName}\`` : '<anonymous>';
    pushViolation(violations, {
      code: 'NOTIF_TASK_HANDLER_NAME_MISMATCH',
      message: `Handler ${bindingHint} (${entry.sourceFile}:${entry.line}) declares \`type: ${constant.symbolName}\` but is not reachable from \`notificationTaskService({ handlers })\`: no \`handlers\` element leads to this declaration. The trace follows each element through the local variable it names and through function returns; a reached handler config of the same name elsewhere doesn't count.`,
      side: 'api',
      file: entry.sourceFile
    });
    return;
  }
  pushViolation(violations, {
    code: 'NOTIF_TASK_NOT_REGISTERED_IN_SERVICE',
    message: `Task type \`${constant.symbolName}\` has no \`NotificationTaskServiceTaskHandlerConfig\` declared in the API. Add a handler config typed \`NotificationTaskServiceTaskHandlerConfig<${handlerDataHint(constant.symbolName)}>\` and include it in \`notificationTaskService({ handlers })\`.`,
    side: 'api',
    file: undefined
  });
}

interface FlagUnresolvedHandlerIdentifiersOptions {
  readonly extracted: ExtractedAppNotifications;
  readonly violations: Violation[];
  readonly reachableBindings: Set<string>;
}

/**
 * Flags handler-array identifiers that the binding tracer could not follow
 * locally, are not reachable as bindings, and aren't trust-listed.
 *
 * @param options - Extraction, violations buffer, and reachable bindings set.
 */
function flagUnresolvedHandlerIdentifiers(options: FlagUnresolvedHandlerIdentifiersOptions): void {
  const { extracted, violations, reachableBindings } = options;
  for (const c of extracted.taskServiceCalls) {
    for (const unresolved of c.unresolvedHandlerBindings) {
      if (extracted.trustedExternalIdentifiers.has(unresolved)) continue;
      if (reachableBindings.has(unresolved)) continue;
      pushViolation(violations, {
        code: 'NOTIF_TASK_HANDLER_SPREAD_UNRESOLVED',
        severity: 'warning',
        message: `Identifier \`${unresolved}\` inside \`notificationTaskService({ handlers })\` does not resolve to a declared \`NotificationTaskServiceTaskHandlerConfig\` literal or a trust-listed upstream factory. Declare the handler locally or import the factory from a trusted \`@dereekb/*\` package.`,
        side: 'api',
        file: c.sourceFile
      });
    }
  }
}

interface FlagValidateWithoutHandlerOptions {
  readonly extracted: ExtractedAppNotifications;
  readonly violations: Violation[];
  readonly lenientHandlerTypeIdentifiers: Set<string>;
}

/**
 * Emits the validate-vs-handlers parity error for the first
 * `notificationTaskService` call: every task type its `validate` lists, directly or through the app's own component
 * aggregates (followed through any nesting, `ExtractedTaskServiceCall.nestedValidateIdentifiers`), needs a handler.
 * `notificationTaskService()` throws at startup when a `validate` type has no handler, so this is an error. Uses the
 * lenient handler-type set so a declared-but-unreachable handler still counts as "exists" here; strict
 * reachability is covered separately.
 *
 * @param options - Extraction, violations buffer, and lenient handler-type set.
 */
function flagValidateWithoutHandler(options: FlagValidateWithoutHandlerOptions): void {
  const { extracted, violations, lenientHandlerTypeIdentifiers } = options;
  const call = extracted.taskServiceCalls[0];
  if (!call) return;
  const validateNames = new Set<string>([...call.validateIdentifiers, ...call.nestedValidateIdentifiers]);
  for (const name of validateNames) {
    if (!lenientHandlerTypeIdentifiers.has(name) && !extracted.trustedExternalIdentifiers.has(name)) {
      pushViolation(violations, {
        code: 'NOTIF_TASK_IN_VALIDATE_WITHOUT_HANDLER',
        message: `Task type \`${name}\` appears in \`notificationTaskService({ validate })\` but has no matching handler in the \`handlers\` array. \`notificationTaskService()\` throws at startup for this.`,
        side: 'api',
        file: call.sourceFile
      });
    }
  }
}

// MARK: Duplicates
function checkDuplicates(extracted: ExtractedAppNotifications, violations: Violation[]): void {
  flagDuplicates(extracted.templateTypeConstants, 'NOTIF_TEMPLATE_TYPE_CODE_DUPLICATE', violations);
  flagDuplicates(extracted.taskTypeConstants, 'NOTIF_TASK_TYPE_CODE_DUPLICATE', violations);

  if (extracted.templateInfoRecord) {
    flagUnusedInfoAggregates(extracted, violations);
  }
}

function flagUnusedInfoAggregates(extracted: ExtractedAppNotifications, violations: Violation[]): void {
  const declaredInfoNames = new Set(extracted.templateTypeInfos.map((i) => i.symbolName));
  for (const agg of extracted.templateInfoAggregates) {
    for (const id of agg.infoIdentifiers) {
      if (declaredInfoNames.has(id)) continue;
      if (extracted.trustedExternalIdentifiers.has(id)) continue;
      pushViolation(violations, {
        code: 'NOTIF_TEMPLATE_INFO_UNUSED',
        severity: 'warning',
        message: `Aggregate \`${agg.symbolName}\` references \`${id}\`, but that identifier is not a declared \`NotificationTemplateTypeInfo\` in the component.`,
        side: 'component',
        file: agg.sourceFile
      });
    }
  }
}

function flagDuplicates(entries: readonly { readonly symbolName: string; readonly typeCode: string | undefined; readonly sourceFile: string }[], code: 'NOTIF_TEMPLATE_TYPE_CODE_DUPLICATE' | 'NOTIF_TASK_TYPE_CODE_DUPLICATE', violations: Violation[]): void {
  const seen = new Map<string, string>();
  for (const entry of entries) {
    if (!entry.typeCode) continue;
    const previous = seen.get(entry.typeCode);
    if (previous) {
      pushViolation(violations, {
        code,
        severity: 'warning',
        message: `Type code \`'${entry.typeCode}'\` is shared by \`${previous}\` and \`${entry.symbolName}\`. Runtime aggregators reject duplicates — change one of the string literals.`,
        side: 'component',
        file: entry.sourceFile
      });
    } else {
      seen.set(entry.typeCode, entry.symbolName);
    }
  }
}

// MARK: Helpers
function handlerDataHint(taskConstantName: string): string {
  const stem = taskConstantName.endsWith('_NOTIFICATION_TASK_TYPE') ? taskConstantName.slice(0, -'_NOTIFICATION_TASK_TYPE'.length) : taskConstantName;
  return pascalize(stem) + 'TaskData';
}

function pascalize(screaming: string): string {
  const parts = screaming.split('_').filter((p) => p.length > 0);
  let out = '';
  for (const p of parts) {
    out += p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
  }
  return out;
}

function buildIoViolation(code: ViolationCode, message: string, side: 'component' | 'api'): Violation {
  const result: Violation = {
    code,
    severity: 'error',
    message,
    side,
    file: undefined,
    remediation: attachRemediation(code)
  };
  return result;
}

/**
 * Exported only so the list-app-notifications tool can share the
 * trusted-handler matcher logic when computing `hasFactory` /
 * `hasHandler` booleans without re-running rules.
 *
 * @param entries - The resolved template-handler entries to scan.
 * @param typeIdentifier - The template-type identifier to look for coverage of.
 * @returns `true` when at least one entry handles the type.
 */
export function templateHandlerCoversType(entries: readonly ExtractedTemplateHandlerEntry[], typeIdentifier: string): boolean {
  return entries.some((e) => e.typeIdentifier === typeIdentifier);
}
