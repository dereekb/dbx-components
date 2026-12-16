/**
 * Violation codes emitted by `dbx_notification_m_validate_app`.
 *
 * Each member is the source of truth for its rule documentation.
 * `extract-rule-catalog` walks the JSDoc summary + `@dbxRule*` tags
 * off each member and emits the runtime catalog. See
 * `src/tools/rule-catalog/types.ts` for the tag vocabulary.
 *
 * The validator cross-references every declared `NotificationTemplateType`
 * and `NotificationTaskType` constant with two registration paths it
 * must travel through:
 *
 *   1. **Metadata path (templates only)** — a `NotificationTemplateTypeInfo`
 *      reachable from the API's
 *      `appNotificationTemplateTypeInfoRecordService(...)` call.
 *   2. **Handler path** — for templates, a
 *      `NotificationTemplateServiceTypeConfig` reachable from
 *      `<app>NotificationTemplateServiceConfigsArrayFactory`; for tasks,
 *      a `NotificationTaskServiceTaskHandlerConfig` reachable from
 *      `notificationTaskService({ handlers })`.
 *   3. **Upstream task types** — an upstream `ALL_*_NOTIFICATION_TASK_TYPES`
 *      aggregate in `validate` needs the upstream handler factory that
 *      handles it reachable from `handlers` (see `extract.upstream.ts`).
 *
 * Declarations are recognized by their type annotation: `NotificationTemplateType`,
 * `NotificationTemplateTypeInfo` (and `…[]` aggregates), `NotificationTaskType` (and `…[]`),
 * `NotificationTaskServiceTaskHandlerConfig<…>`, and the NotificationTaskBot
 * `NotificationTaskBotScriptType`, `NotificationTaskBotScriptConfig` (and `…[]`) and
 * `NotificationTaskBotScriptGroup`. Each is matched by name, through an `@dereekb/*` import
 * alias (`import { type X as Y }`), or as a member of an `@dereekb/*` namespace import
 * (`ns.X`). Arrays may be written `T[]`, `readonly T[]`, `Array<T>` or `ReadonlyArray<T>`.
 */
export enum NotificationMValidateAppCode {
  /**
   * The component package directory does not exist on disk.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies When the supplied `componentDir` does not resolve to a directory entry.
   * @dbxRuleNotApplies Components intentionally not part of this validation pass — pass `--skip notification_m` to `dbx_app_validate` instead.
   * @dbxRuleFix Verify the path argument resolves to an existing component package root.
   * @dbxRuleSeeAlso tool:dbx_notification_m_validate_folder
   */
  NOTIF_COMPONENT_DIR_NOT_FOUND = 'NOTIF_COMPONENT_DIR_NOT_FOUND',

  /**
   * The API app directory does not exist on disk.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies When the supplied `apiDir` does not resolve to a directory entry.
   * @dbxRuleNotApplies API apps intentionally not validated — pass `--skip notification_m` instead.
   * @dbxRuleFix Verify the path argument resolves to an existing API app root.
   * @dbxRuleSeeAlso tool:dbx_notification_m_validate_folder
   */
  NOTIF_API_DIR_NOT_FOUND = 'NOTIF_API_DIR_NOT_FOUND',

  /**
   * The component root exists but `src/lib/model/notification/` is missing.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies Components that should ship template / task constants but lack the notification model folder.
   * @dbxRuleNotApplies Components that intentionally don't extend the notification group.
   * @dbxRuleFix Add `src/lib/model/notification/notification.ts` and the rest of the notification artefacts.
   * @dbxRuleSeeAlso artifact:notification-template
   * @dbxRuleSeeAlso artifact:notification-task
   */
  NOTIF_COMPONENT_NOTIFICATION_FOLDER_MISSING = 'NOTIF_COMPONENT_NOTIFICATION_FOLDER_MISSING',

  /**
   * The API root exists but `src/app/common/model/notification/` is missing.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies API apps expected to wire the notification module but with no notification folder.
   * @dbxRuleNotApplies API apps that intentionally don't wire notifications — pass `--skip notification_m`.
   * @dbxRuleFix Add `src/app/common/model/notification/` with `notification.module.ts`, `notification.task.service.ts`, and `notification.send.service.ts`.
   * @dbxRuleSeeAlso artifact:notification-template
   */
  NOTIF_API_NOTIFICATION_FOLDER_MISSING = 'NOTIF_API_NOTIFICATION_FOLDER_MISSING',

  /**
   * A `*_NOTIFICATION_TEMPLATE_TYPE` constant has no matching `NotificationTemplateTypeInfo` object.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies Every declared template-type constant in the component.
   * @dbxRuleNotApplies Template types declared in an upstream `@dereekb/*` module — those are detected via the trust list and skipped.
   * @dbxRuleFix Declare `export const <foo>NotificationTemplateTypeInfo: NotificationTemplateTypeInfo = { type: <CONSTANT>, name, description, ... }` adjacent to the constant.
   * @dbxRuleSeeAlso artifact:notification-template
   */
  NOTIF_TEMPLATE_INFO_MISSING = 'NOTIF_TEMPLATE_INFO_MISSING',

  /**
   * A `NotificationTemplateTypeInfo` object's `type:` does not match a declared template-type constant.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies When the info's `type:` references a missing constant or an identifier outside the trust list.
   * @dbxRuleNotApplies Info objects whose `type:` is provided by an imported `@dereekb/*` constant — covered by the trust list.
   * @dbxRuleFix Either declare the missing template-type constant or update the info's `type:` to a real constant in the component.
   */
  NOTIF_TEMPLATE_INFO_TYPE_MISMATCH = 'NOTIF_TEMPLATE_INFO_TYPE_MISMATCH',

  /**
   * A declared `NotificationTemplateTypeInfo` is not reachable from the metadata aggregator record.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies Every info object whose symbol does not appear in the resolved set traced from `notificationTemplateTypeInfoRecord([...])`.
   * @dbxRuleNotApplies Infos intentionally excluded from the runtime record (rare — usually a missed registration step).
   * @dbxRuleFix Add the info symbol (or its containing `ALL_*_NOTIFICATION_TEMPLATE_TYPE_INFOS` aggregate) to the record array.
   */
  NOTIF_TEMPLATE_INFO_NOT_IN_RECORD = 'NOTIF_TEMPLATE_INFO_NOT_IN_RECORD',

  /**
   * No top-level `notificationTemplateTypeInfoRecord([...])` call was found.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies Components that declare at least one `NotificationTemplateType` constant. The `notificationTemplateTypeInfoRecord(...)` call is matched by name, through an `@dereekb/*` import alias (`import { x as y }`), or as a member of an `@dereekb/*` namespace import (`ns.x(...)`).
   * @dbxRuleNotApplies Components whose record is provided by an upstream `@dereekb/*` module (rare — convention is one record per app).
   * @dbxRuleFix Declare `export const <APP>_FIREBASE_NOTIFICATION_TEMPLATE_TYPE_INFO_RECORD = notificationTemplateTypeInfoRecord([...]);` covering every template info.
   */
  NOTIF_TEMPLATE_RECORD_MISSING = 'NOTIF_TEMPLATE_RECORD_MISSING',

  /**
   * The metadata record exists but is not wired through `appNotificationTemplateTypeInfoRecordService(...)` in the API.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies When `appNotificationTemplateTypeInfoRecordService(...)` is missing or its argument doesn't resolve to the declared record. The `appNotificationTemplateTypeInfoRecordService(...)` call is matched by name, through an `@dereekb/*` import alias (`import { x as y }`), or as a member of an `@dereekb/*` namespace import (`ns.x(...)`).
   * @dbxRuleNotApplies APIs that wire the record indirectly through an imported app-module (rare — extend the scanner's subpaths if so).
   * @dbxRuleFix Add `appNotificationTemplateTypeInfoRecordService(<APP>_FIREBASE_NOTIFICATION_TEMPLATE_TYPE_INFO_RECORD)` to the API's notification module.
   */
  NOTIF_TEMPLATE_RECORD_NOT_WIRED = 'NOTIF_TEMPLATE_RECORD_NOT_WIRED',

  /**
   * The metadata record's `[...]` array spreads an identifier that doesn't resolve to a declared aggregate.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies When `notificationTemplateTypeInfoRecord([...])` spreads a name that isn't a `ALL_*_NOTIFICATION_TEMPLATE_TYPE_INFOS` aggregate or trusted external. The aggregate's `NotificationTemplateTypeInfo[]` annotation (also `readonly …[]`, `Array<…>` or `ReadonlyArray<…>`) is matched by name, through an `@dereekb/*` import alias (`import { type X as Y }`), or as a member of an `@dereekb/*` namespace import (`ns.X`).
   * @dbxRuleNotApplies Spreads from trust-listed `@dereekb/*` modules.
   * @dbxRuleFix Declare the aggregate as `export const ALL_<NAME>_NOTIFICATION_TEMPLATE_TYPE_INFOS: NotificationTemplateTypeInfo[] = [...]` or import it from a trusted module.
   */
  NOTIF_TEMPLATE_SPREAD_UNRESOLVED = 'NOTIF_TEMPLATE_SPREAD_UNRESOLVED',

  /**
   * A `*_NOTIFICATION_TEMPLATE_TYPE` constant has no matching `NotificationTemplateServiceTypeConfig` reachable from the configs-array factory.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies Every declared template-type constant.
   * @dbxRuleNotApplies Template types whose handler config is provided by an upstream module (covered by the trust list).
   * @dbxRuleFix Declare a `<foo>NotificationTemplateFactory` returning the `NotificationTemplateServiceTypeConfig` and call it from the app's configs-array factory.
   * @dbxRuleSeeAlso artifact:notification-template
   */
  NOTIF_TEMPLATE_FACTORY_MISSING = 'NOTIF_TEMPLATE_FACTORY_MISSING',

  /**
   * The configs-array factory exists but no NestJS provider binds it via `NOTIFICATION_TEMPLATE_SERVICE_CONFIGS_ARRAY_TOKEN`.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies When `<app>NotificationTemplateServiceConfigsArrayFactory` exists but no `{ provide: NOTIFICATION_TEMPLATE_SERVICE_CONFIGS_ARRAY_TOKEN, useFactory }` provider exists.
   * @dbxRuleNotApplies APIs that wire the factory indirectly through an imported app-module (rare — extend the scanner's subpaths if so).
   * @dbxRuleFix Add a NestJS provider with `provide: NOTIFICATION_TEMPLATE_SERVICE_CONFIGS_ARRAY_TOKEN, useFactory: <app>NotificationTemplateServiceConfigsArrayFactory`.
   */
  NOTIF_TEMPLATE_FACTORY_NOT_WIRED = 'NOTIF_TEMPLATE_FACTORY_NOT_WIRED',

  /**
   * A `NotificationTemplateServiceTypeConfig` references a `type:` identifier that is not a declared template-type constant.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies When the handler config's `type:` is an identifier outside the component's declared constants and the trust list.
   * @dbxRuleNotApplies Handler configs whose `type:` is imported from a trust-listed module.
   * @dbxRuleFix Either declare the matching template-type constant or remove the orphaned config.
   */
  NOTIF_TEMPLATE_FACTORY_ORPHAN = 'NOTIF_TEMPLATE_FACTORY_ORPHAN',

  /**
   * No top-level `<app>NotificationTemplateServiceConfigsArrayFactory` was found.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies APIs that declare at least one `NotificationTemplateTypeInfo`.
   * @dbxRuleNotApplies APIs whose configs-array factory is provided by an upstream module (rare — convention is one factory per app).
   * @dbxRuleFix Declare `export function <app>NotificationTemplateServiceConfigsArrayFactory(context): NotificationTemplateServiceTypeConfig[] { return [<foo>NotificationTemplateFactory(context), ...]; }`.
   */
  NOTIF_TEMPLATE_FACTORY_ARRAY_MISSING = 'NOTIF_TEMPLATE_FACTORY_ARRAY_MISSING',

  /**
   * The configs-array factory spreads an identifier that doesn't resolve to a declared function.
   *
   * @dbxRuleSeverity warning
   * @dbxRuleApplies When `<app>NotificationTemplateServiceConfigsArrayFactory` spreads (`...fooNotifications(context)`) a function that isn't declared locally or imported.
   * @dbxRuleNotApplies Spreads from trust-listed `@dereekb/*` modules.
   * @dbxRuleFix Declare the missing function or import it from a trusted module.
   */
  NOTIF_TEMPLATE_FACTORY_SPREAD_UNRESOLVED = 'NOTIF_TEMPLATE_FACTORY_SPREAD_UNRESOLVED',

  /**
   * A declared `*_NOTIFICATION_TASK_TYPE` is not present in any `ALL_*_NOTIFICATION_TASK_TYPES` aggregate array.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies Every declared task-type constant (annotated `NotificationTaskType`). An array counts as an aggregate when it is named `ALL_*_NOTIFICATION_TASK_TYPES` or annotated `NotificationTaskType[]` (also `readonly …[]`, `Array<…>` or `ReadonlyArray<…>`); both annotations are matched by name, through an `@dereekb/*` import alias (`import { type X as Y }`), or as a member of an `@dereekb/*` namespace import (`ns.X`).
   * @dbxRuleNotApplies Task-type constants intentionally held outside any aggregate (rare — most apps centralise the list).
   * @dbxRuleFix Add the constant to `ALL_<NAME>_NOTIFICATION_TASK_TYPES: NotificationTaskType[]` so the aggregate stays comprehensive.
   */
  NOTIF_TASK_NOT_IN_ALL_ARRAY = 'NOTIF_TASK_NOT_IN_ALL_ARRAY',

  /**
   * A declared `*_NOTIFICATION_TASK_TYPE` is not reachable from any `notificationTaskService({ handlers })` call.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies Every declared task-type constant that no typed `NotificationTaskServiceTaskHandlerConfig` in the scanned API files declares as its `type:`. A declared config that no `handlers` element leads to is `NOTIF_TASK_HANDLER_NAME_MISMATCH` instead.
   * @dbxRuleNotApplies Task-type constants whose handler is provided by an upstream module (covered by the trust list).
   * @dbxRuleFix Add a `NotificationTaskServiceTaskHandlerConfig<...>` for the task and include its binding in `notificationTaskService({ handlers: [...] })`.
   * @dbxRuleSeeAlso artifact:notification-task
   * @dbxRuleSeeAlso doc:dbx__guide__notification-task
   */
  NOTIF_TASK_NOT_REGISTERED_IN_SERVICE = 'NOTIF_TASK_NOT_REGISTERED_IN_SERVICE',

  /**
   * A `NotificationTaskServiceTaskHandlerConfig` references a `type:` identifier that is not a declared task-type constant.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies When the handler's `type:` is an identifier outside the component's declared constants and the trust list.
   * @dbxRuleNotApplies Handler configs whose `type:` is imported from a trust-listed module.
   * @dbxRuleFix Either declare the matching task-type constant or remove the orphaned handler config.
   */
  NOTIF_TASK_HANDLER_ORPHAN = 'NOTIF_TASK_HANDLER_ORPHAN',

  /**
   * A typed `NotificationTaskServiceTaskHandlerConfig` is declared for a task type, but no `notificationTaskService({ handlers })` element leads to it.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies Every declared task-type constant whose typed handler configs (`const <name>: NotificationTaskServiceTaskHandlerConfig<...> = { type: <constant>, ... }`) are all unreached: no `handlers` element leads to one, through the local variable it names or a function's return. The declaration is matched, not its name, so a reached config doesn't count for another config of the same name (in another function of the file, or in another file). Usually a rename drift (the element names something else) or a wrapper call missing from `handlers`.
   * @dbxRuleNotApplies Inline / anonymous handler literals (no binding to reach). A task type with no typed handler config at all (that is `NOTIF_TASK_NOT_REGISTERED_IN_SERVICE`).
   * @dbxRuleFix Reference the handler config from `notificationTaskService({ handlers: [...] })`, directly or through the function that returns it: add the missing element or wrapper call, or rename the element or the binding so they agree.
   */
  NOTIF_TASK_HANDLER_NAME_MISMATCH = 'NOTIF_TASK_HANDLER_NAME_MISMATCH',

  /**
   * No `notificationTaskService({ ... })` call was found in the API.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies Apps whose component declares at least one `NotificationTaskType` constant. The `notificationTaskService(...)` call is matched by name, through an `@dereekb/*` import alias (`import { x as y }`), or as a member of an `@dereekb/*` namespace import (`ns.x(...)`).
   * @dbxRuleNotApplies APIs whose task service is provided by an upstream module (rare — extend the scanner's subpaths if so).
   * @dbxRuleFix Add `notificationTaskService({ validate: [...], handlers: [...] })` and bind it through the notification module.
   */
  NOTIF_TASK_SERVICE_FACTORY_MISSING = 'NOTIF_TASK_SERVICE_FACTORY_MISSING',

  /**
   * The `handlers:` array spreads an identifier that doesn't resolve to a declared array binding.
   * An unresolved identifier also skips `NOTIF_TASK_UPSTREAM_HANDLER_NOT_REGISTERED` (and `NOTIF_TASK_BOT_HANDLER_NOT_REGISTERED`) for that task service.
   *
   * @dbxRuleSeverity warning
   * @dbxRuleApplies When `notificationTaskService({ handlers: [...spread] })` spreads an identifier that isn't a typed `NotificationTaskServiceTaskHandlerConfig[]` binding or trusted external. A handler config counts when its `NotificationTaskServiceTaskHandlerConfig<...>` annotation is matched by name, through an `@dereekb/*` import alias (`import { type X as Y }`), or as a member of an `@dereekb/*` namespace import (`ns.X`). Each name is reported once per task service. A name is followed through what it is bound to where it is used: a local, a function its file declares, or a function it imports from another scanned API file; a parameter, or a function only another file declares, is not.
   * @dbxRuleNotApplies Identifiers from trust-listed `@dereekb/*` modules (e.g. `storageFileProcessingNotificationTaskHandler`), and values the scanner can't see through (a conditional, a local holding a function that can return from more than one place, a name with more than one declaration in scope where it is used, a property read, `obj.fn(...)`, `fn(...)(...)`, a namespace call into a module other than `@dereekb/*`), including the locals and functions that lead to them. Such a value only makes the upstream handler checks skip the service. A local or function the scanner already followed, reached again: the second visit reads what the first one found.
   * @dbxRuleFix Declare the spread as `const <name>: NotificationTaskServiceTaskHandlerConfig<...>[] = [...]` or import it from a trusted module.
   */
  NOTIF_TASK_HANDLER_SPREAD_UNRESOLVED = 'NOTIF_TASK_HANDLER_SPREAD_UNRESOLVED',

  /**
   * A declared `NotificationTemplateTypeInfo` is unused — its symbol isn't reachable from the metadata aggregator.
   *
   * @dbxRuleSeverity warning
   * @dbxRuleApplies When the info's symbol does not appear in any aggregate array or the resolved record set.
   * @dbxRuleNotApplies Infos kept around for documentation / future wiring (rare — usually rename drift).
   * @dbxRuleFix Either remove the orphan info or add it to the appropriate `ALL_*_NOTIFICATION_TEMPLATE_TYPE_INFOS` aggregate.
   */
  NOTIF_TEMPLATE_INFO_UNUSED = 'NOTIF_TEMPLATE_INFO_UNUSED',

  /**
   * Two `*_NOTIFICATION_TEMPLATE_TYPE` constants share the same string literal value.
   *
   * @dbxRuleSeverity warning
   * @dbxRuleApplies When more than one template-type constant resolves to the same `'<value>'` literal.
   * @dbxRuleNotApplies Constants intentionally aliased — but this defeats persisted-document discrimination, so almost always a copy-paste.
   * @dbxRuleFix Rename one of the literals so each template code is unique.
   */
  NOTIF_TEMPLATE_TYPE_CODE_DUPLICATE = 'NOTIF_TEMPLATE_TYPE_CODE_DUPLICATE',

  /**
   * Two `*_NOTIFICATION_TASK_TYPE` constants share the same string literal value.
   *
   * @dbxRuleSeverity warning
   * @dbxRuleApplies When more than one task-type constant resolves to the same `'<value>'` literal.
   * @dbxRuleNotApplies Constants intentionally aliased — but this defeats runtime task discrimination, so almost always a copy-paste.
   * @dbxRuleFix Rename one of the literals so each task code is unique.
   */
  NOTIF_TASK_TYPE_CODE_DUPLICATE = 'NOTIF_TASK_TYPE_CODE_DUPLICATE',

  /**
   * A task type appears in `validate:` but has no matching `handlers:` registration.
   * `notificationTaskService()` throws at startup for this.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies When the first `notificationTaskService({ validate, handlers })` call lists a task type in `validate:`, directly or inside one of the app's own `ALL_*_NOTIFICATION_TASK_TYPES` aggregates it spreads (component aggregates nested in it are followed too), and no `NotificationTaskServiceTaskHandlerConfig` in the scanned API files declares it as its `type:`. A `validate` that names one of the app's component aggregates directly is read as a spread of it: `validate: ALL_NOTIFICATION_TASK_TYPES` imported from the component by name, under an alias (`validate: TASK_TYPES`) or as a namespace member (`validate: demoFirebase.ALL_NOTIFICATION_TASK_TYPES`), written directly or through a local `const` (`const validate = ALL_NOTIFICATION_TASK_TYPES; notificationTaskService({ validate, handlers })`), reads as `[...ALL_NOTIFICATION_TASK_TYPES]`.
   * @dbxRuleNotApplies Task types from upstream `@dereekb/*` modules. The StorageFile and FormSpace aggregates are checked by `NOTIF_TASK_UPSTREAM_HANDLER_NOT_REGISTERED`, the NotificationTaskBot types by `NOTIF_TASK_BOT_HANDLER_NOT_REGISTERED`; other upstream types are trusted. A task type whose handler config is declared but not reachable from `handlers:` (for the component's own task types that is `NOTIF_TASK_HANDLER_NAME_MISMATCH`). Values the scanner can't read: a `validate` that is neither an array literal nor an aggregate the scan can pin (see `NOTIF_TASK_UPSTREAM_HANDLER_NOT_REGISTERED`), an element or spread that is not an identifier, and component aggregates outside `src/lib/model/notification/`. Task services after the first, and apps whose component declares no `NotificationTaskType` constant.
   * @dbxRuleFix Add the matching `NotificationTaskServiceTaskHandlerConfig` for the task and include it in `handlers:`.
   */
  NOTIF_TASK_IN_VALIDATE_WITHOUT_HANDLER = 'NOTIF_TASK_IN_VALIDATE_WITHOUT_HANDLER',

  /**
   * A `NotificationTemplateTypeInfo` object is missing the `name` and/or `description` field.
   *
   * @dbxRuleSeverity warning
   * @dbxRuleApplies Every declared `NotificationTemplateTypeInfo` whose `name` or `description` is empty / missing.
   * @dbxRuleNotApplies Infos whose human-readable fields are intentionally blank (rare — most consumers surface them in admin UI).
   * @dbxRuleFix Populate `name: '...'` and `description: '...'` on the info object so admin / tooling surfaces have something to render.
   */
  NOTIF_TEMPLATE_INFO_MISSING_NAME_OR_DESCRIPTION = 'NOTIF_TEMPLATE_INFO_MISSING_NAME_OR_DESCRIPTION',

  /**
   * Multiple `notificationTaskService({ ... })` calls were found.
   *
   * @dbxRuleSeverity warning
   * @dbxRuleApplies When more than one `notificationTaskService(...)` call exists in the API, counting aliased and namespaced calls (see `NOTIF_TASK_SERVICE_FACTORY_MISSING`).
   * @dbxRuleNotApplies Apps that intentionally compose multiple task services (rare — only the first call's config takes effect at runtime).
   * @dbxRuleFix Consolidate the calls into one — the second call's handlers are unused at runtime.
   */
  NOTIF_TASK_MULTIPLE_SERVICES = 'NOTIF_TASK_MULTIPLE_SERVICES',

  /**
   * A template's message factory returns channel content for a delivery method its `NotificationTemplateTypeInfo` does not list in `userConfigurableDeliveryMethods` or `forcedDeliveryMethods`.
   *
   * @dbxRuleSeverity warning
   * @dbxRuleApplies Template types whose handler factory (or the function its `factory:` names) builds an object literal with `emailContent`, `textContent` or `notificationSummaryContent` for a method the info does not list: in its `userConfigurableDeliveryMethods` (the defaults list email and notification summary; TEXT and PUSH must be listed, and a spread of `DEFAULT_USER_CONFIGURABLE_NOTIFICATION_DELIVERY_METHODS` is read as those defaults) or `forcedDeliveryMethods` (forcing a method changes the `userConfigurableDeliveryMethods` default to none). So `textContent` on a type that is not SMS-ready is flagged.
   * @dbxRuleNotApplies Lists the scanner cannot read statically (including a `forcedDeliveryMethods` it cannot read), and content built outside the factory's own source — the send pipeline's runtime warning (`notificationMessageFunctionWithUnlistedDeliveryMethodsWarning`) still covers those.
   * @dbxRuleFix Stop returning the unlisted content from the factory, or add the delivery method to the info's `userConfigurableDeliveryMethods` (or `forcedDeliveryMethods`).
   * @dbxRuleSeeAlso artifact:notification-template
   */
  NOTIF_TEMPLATE_FACTORY_UNLISTED_DELIVERY_METHOD = 'NOTIF_TEMPLATE_FACTORY_UNLISTED_DELIVERY_METHOD',

  /**
   * A `NotificationTemplateTypeInfo` lists the text delivery method in `forcedDeliveryMethods`. Texts cannot be forced, and the app throws at startup when the info record is built.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies Infos whose statically read `forcedDeliveryMethods` array contains `NotificationDeliveryMethod.TEXT`.
   * @dbxRuleNotApplies Infos without `forcedDeliveryMethods`, and lists the scanner cannot read statically.
   * @dbxRuleFix Remove `NotificationDeliveryMethod.TEXT` from `forcedDeliveryMethods`. Texts stay opt-in for the recipient.
   * @dbxRuleSeeAlso artifact:notification-template
   */
  NOTIF_TEMPLATE_FORCED_TEXT_DELIVERY_METHOD = 'NOTIF_TEMPLATE_FORCED_TEXT_DELIVERY_METHOD',

  /**
   * A `NotificationTemplateTypeInfo` forces a delivery method while `onlySendToExplicitlyEnabledRecipients` is `true`. A forced method is on by default, which an opt-in only type cannot be, and the app throws at startup when the info record is built.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies Infos with a non-empty statically read `forcedDeliveryMethods` array and `onlySendToExplicitlyEnabledRecipients: true`.
   * @dbxRuleNotApplies Infos without `forcedDeliveryMethods`, lists the scanner cannot read statically, and `onlySendToExplicitlyEnabledRecipients` values other than a `true` literal.
   * @dbxRuleFix Remove `forcedDeliveryMethods`, or remove `onlySendToExplicitlyEnabledRecipients` from the info.
   * @dbxRuleSeeAlso artifact:notification-template
   */
  NOTIF_TEMPLATE_FORCED_DELIVERY_METHOD_EXPLICIT_OPT_IN = 'NOTIF_TEMPLATE_FORCED_DELIVERY_METHOD_EXPLICIT_OPT_IN',

  /**
   * A `NotificationTemplateTypeInfo` sets `onlyTextExplicitlyEnabledRecipients: false` but does not list TEXT in `userConfigurableDeliveryMethods`. A type is only sent by text when it lists TEXT, so it would never text, and the app throws at startup when the info record is built.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies Infos with `onlyTextExplicitlyEnabledRecipients: false` whose statically read (or default) `userConfigurableDeliveryMethods` leaves TEXT out.
   * @dbxRuleNotApplies Infos without a `false` literal, and lists the scanner cannot read statically.
   * @dbxRuleFix Add `NotificationDeliveryMethod.TEXT` to `userConfigurableDeliveryMethods` (for example `[...DEFAULT_USER_CONFIGURABLE_NOTIFICATION_DELIVERY_METHODS, NotificationDeliveryMethod.TEXT]`) to make the type SMS-ready, or remove `onlyTextExplicitlyEnabledRecipients`.
   * @dbxRuleSeeAlso artifact:notification-template
   */
  NOTIF_TEMPLATE_TEXT_DEFAULT_WITHOUT_TEXT_DELIVERY_METHOD = 'NOTIF_TEMPLATE_TEXT_DEFAULT_WITHOUT_TEXT_DELIVERY_METHOD',

  // MARK: NotificationTaskBot
  /**
   * The app uses NotificationTaskBots but declares no `notificationTaskBotScriptConfigRecord([...])` script registry.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies Apps with a `NotificationTaskBotScriptConfig`, or an NTBR handler (`notificationTaskBotRunNotificationTaskHandler`) that has processors.
   * @dbxRuleNotApplies Apps without bots. A registry built inline in `appNotificationTaskBotScriptConfigService(notificationTaskBotScriptConfigRecord([...]))` counts as declared.
   * @dbxRuleFix Declare `export const <APP>_FIREBASE_NOTIFICATION_TASK_BOT_SCRIPT_CONFIG_RECORD = notificationTaskBotScriptConfigRecord(<APP>_NOTIFICATION_TASK_BOT_SCRIPT_CONFIGS);` in `src/lib/model/notification/notification.taskbot.ts`.
   * @dbxRuleSeeAlso artifact:notification-task-bot-script
   */
  NOTIF_TASK_BOT_REGISTRY_MISSING = 'NOTIF_TASK_BOT_REGISTRY_MISSING',

  /**
   * The NotificationTaskBot script registry is not passed to `appNotificationTaskBotScriptConfigService(...)`: there is no call, the call has no argument (an empty registry), or it passes another identifier. `notificationServerActions()` then falls back to an empty registry, and the NTBR handler throws at startup.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies Apps that declare a `notificationTaskBotScriptConfigRecord(...)` registry.
   * @dbxRuleNotApplies Wirings that pass a registry identifier imported from a trust-listed `@dereekb/*` module.
   * @dbxRuleFix Add `AppNotificationTaskBotScriptConfigServiceRef` to the server actions context class, and set `appNotificationTaskBotScriptConfigService: appNotificationTaskBotScriptConfigService(<RECORD>)` in its factory (e.g. `action.module.ts`).
   * @dbxRuleSeeAlso artifact:notification-task-bot-script
   */
  NOTIF_TASK_BOT_REGISTRY_NOT_WIRED = 'NOTIF_TASK_BOT_REGISTRY_NOT_WIRED',

  /**
   * The app uses NotificationTaskBots, but no `notificationTaskBotRunNotificationTaskHandler(...)` is reachable from `notificationTaskService({ handlers })`. Every `NTBR` run fails until its task is deleted; when `validate` lists the NotificationTaskBot task types, `notificationTaskService()` also throws at startup.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies Every app that uses bots (a script config, a registry, a registry service with an argument, an NTBR handler call, or the NotificationTaskBot task types in `validate`, directly or through a component aggregate). The `notificationTaskService(...)` and `notificationTaskBotRunNotificationTaskHandler(...)` calls are matched by name, through an `@dereekb/*` import alias, or as an `@dereekb/*` namespace member.
   * @dbxRuleNotApplies Apps without bots. Task services whose `handlers` the scanner can't follow completely (see `NOTIF_TASK_UPSTREAM_HANDLER_NOT_REGISTERED`). The handler could be hidden there, and `notificationTaskService()`'s startup check still applies.
   * @dbxRuleFix Add the handler (e.g. `<app>NotificationTaskBotRunNotificationTaskHandler(context)`) to the `handlers` of `notificationTaskService(...)`.
   * @dbxRuleSeeAlso artifact:notification-task-bot-script
   */
  NOTIF_TASK_BOT_HANDLER_NOT_REGISTERED = 'NOTIF_TASK_BOT_HANDLER_NOT_REGISTERED',

  /**
   * The NTBR handler is registered, but that `notificationTaskService({ validate })` does not list `...ALL_NOTIFICATION_TASK_BOT_NOTIFICATION_TASK_TYPES`, so startup no longer fails if the handler is ever removed.
   *
   * @dbxRuleSeverity warning
   * @dbxRuleApplies Task services that reach the NTBR handler and whose `validate` the scanner can read completely (the same guard as `NOTIF_TASK_UPSTREAM_TASK_TYPES_NOT_IN_VALIDATE`, which runs this check for the StorageFile and FormSpace task types).
   * @dbxRuleNotApplies Task services without `validate` (it is optional), or whose `validate` the scanner can't read completely: a value that is neither an array literal nor an aggregate the scan can pin (see `NOTIF_TASK_UPSTREAM_HANDLER_NOT_REGISTERED`), an element that is not an identifier, a spread of an aggregate it doesn't know, or a spread of one of the app's own aggregates that holds something it can't place (an unreadable value, a spread it doesn't know, or an upstream name not imported from `@dereekb/*`). A `validate` that lists them inside a component `ALL_*_NOTIFICATION_TASK_TYPES` aggregate it spreads or names directly counts as listing them, and so does `validate: ALL_NOTIFICATION_TASK_BOT_NOTIFICATION_TASK_TYPES` itself.
   * @dbxRuleFix Add `...ALL_NOTIFICATION_TASK_BOT_NOTIFICATION_TASK_TYPES` (from `@dereekb/firebase`) to `validate`. When `validate` names a component aggregate, add it to that aggregate, or write `validate: [...ALL_NOTIFICATION_TASK_TYPES, ...ALL_NOTIFICATION_TASK_BOT_NOTIFICATION_TASK_TYPES]`. When it names an upstream aggregate (`validate: ALL_STORAGE_FILE_NOTIFICATION_TASK_TYPES`), write `validate: [...ALL_STORAGE_FILE_NOTIFICATION_TASK_TYPES, ...ALL_NOTIFICATION_TASK_BOT_NOTIFICATION_TASK_TYPES]`.
   * @dbxRuleSeeAlso artifact:notification-task-bot-script
   */
  NOTIF_TASK_BOT_TASK_TYPES_NOT_IN_VALIDATE = 'NOTIF_TASK_BOT_TASK_TYPES_NOT_IN_VALIDATE',

  /**
   * A NotificationTaskBot script type that is registered in the script registry, or listed in the NTBR handler's `validate`, has no processor in the handler's `processors`. The handler throws at startup.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies Every registered or validated script type, when every processor in that handler resolves to a declared script type.
   * @dbxRuleNotApplies Handlers with a processor the scanner cannot resolve — that gap is reported as `NOTIF_TASK_BOT_SCRIPT_TRACE_UNRESOLVED` instead.
   * @dbxRuleFix Add a processor with `target: <SCRIPT_TYPE>` (`dbx_artifact_scaffold` `notification-task-bot-script` emits one), or remove the script.
   * @dbxRuleSeeAlso artifact:notification-task-bot-script
   */
  NOTIF_TASK_BOT_SCRIPT_WITHOUT_PROCESSOR = 'NOTIF_TASK_BOT_SCRIPT_WITHOUT_PROCESSOR',

  /**
   * An NTBR handler processor targets a script type that is not in the script registry. The handler throws at startup.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies Every resolved processor, when the registry resolves fully.
   * @dbxRuleNotApplies Registries holding entries the scanner cannot resolve, or configs imported from `@dereekb/*`.
   * @dbxRuleFix Add a `NotificationTaskBotScriptConfig` for the script to `<APP>_NOTIFICATION_TASK_BOT_SCRIPT_CONFIGS`, or remove the processor.
   * @dbxRuleSeeAlso artifact:notification-task-bot-script
   */
  NOTIF_TASK_BOT_PROCESSOR_NOT_REGISTERED = 'NOTIF_TASK_BOT_PROCESSOR_NOT_REGISTERED',

  /**
   * A NotificationTaskBot registry entry, a processor's `target` or the NTBR handler's `validate` can't be resolved statically, so the registry ↔ processor check skips it. The handler's runtime check at startup still applies.
   *
   * @dbxRuleSeverity warning
   * @dbxRuleApplies Any unresolved registry entry, config `scriptType`, processor or handler `validate`. Script types, script configs (and arrays of them) and script groups are recognized by their `NotificationTaskBotScriptType`, `NotificationTaskBotScriptConfig` and `NotificationTaskBotScriptGroup` annotations, matched by name, through an `@dereekb/*` import alias (`import { type X as Y }`), or as a member of an `@dereekb/*` namespace import (`ns.X`).
   * @dbxRuleNotApplies Configs, processors and script types imported from `@dereekb/*`.
   * @dbxRuleFix Declare script types and configs under `src/lib/model/notification/`. Give each processor `target: <SCRIPT_TYPE_CONSTANT>`, or a parameter that defaults to one. Build `validate` as `<CONFIGS>.map((x) => x.scriptType)`.
   * @dbxRuleSeeAlso artifact:notification-task-bot-script
   */
  NOTIF_TASK_BOT_SCRIPT_TRACE_UNRESOLVED = 'NOTIF_TASK_BOT_SCRIPT_TRACE_UNRESOLVED',

  /**
   * Two processors in one NTBR handler target the same script type. Processors are indexed by target, so only the last one runs.
   *
   * @dbxRuleSeverity warning
   * @dbxRuleApplies Resolved processors in the same `notificationTaskBotRunNotificationTaskHandler(...)` call.
   * @dbxRuleNotApplies Processors whose target the scanner cannot resolve.
   * @dbxRuleFix Remove the duplicate, or merge the two processors.
   */
  NOTIF_TASK_BOT_PROCESSOR_DUPLICATE_TARGET = 'NOTIF_TASK_BOT_PROCESSOR_DUPLICATE_TARGET',

  /**
   * Nothing in the scanned API folders calls `repairAllNotificationTaskBots()`. Lost runs are never noticed, and their entries stall.
   *
   * @dbxRuleSeverity warning
   * @dbxRuleApplies Apps that use bots. The scan accepts `<x>.repairAllNotificationTaskBots(...)` and `repairAllNotificationTaskBotsFactory(...)`, also through an `@dereekb/*` import alias, as an `@dereekb/*` namespace member, or through a local `const` holding one of those.
   * @dbxRuleNotApplies Apps that run the repair from outside `src/app/common/model/notification/`, `src/app/common/firebase/` and `src/app/function/notification/` — allow the warning (`--allow-warning`) or move the call.
   * @dbxRuleFix Call `request.nest.notificationActions.repairAllNotificationTaskBots()` from the notification schedule, after `sendQueuedNotifications`.
   * @dbxRuleSeeAlso artifact:notification-task-bot-script
   */
  NOTIF_TASK_BOT_REPAIR_NOT_SCHEDULED = 'NOTIF_TASK_BOT_REPAIR_NOT_SCHEDULED',

  /**
   * `firestore.rules` has no `match /ntb/{...}` block for the NotificationTaskBot collection, or the file could not be read.
   *
   * @dbxRuleSeverity warning
   * @dbxRuleApplies Apps that use bots, when a rules file is given (the tool and the manifest generator default to the workspace's `firestore.rules`).
   * @dbxRuleNotApplies Bots that are deliberately server-only: allowlist `notificationTaskBot` in `require-firestore-rule-for-service-model` and allow this warning.
   * @dbxRuleFix Add `match /ntb/{notificationTaskBot} { allow get, list: if userClaimsIsSysAdmin(); }`. Keep it admin-only; owners read their opt-outs through `read:optOuts`.
   * @dbxRuleSeeAlso artifact:notification-task-bot-script
   * @dbxRuleSeeAlso tool:dbx_firestore_rules_scan
   */
  NOTIF_TASK_BOT_FIRESTORE_RULE_MISSING = 'NOTIF_TASK_BOT_FIRESTORE_RULE_MISSING',

  /**
   * The `match /nre/{...}` block in `firestore.rules` grants reads of NotificationRedirectEntry short links, but never lets a signed-in user read
   * a missing entry (no `resource == null`). The short link page (`DbxFirebaseNotificationRedirectComponent`) then gets permission-denied for
   * every expired or deleted link, and shows its "belongs to a different account" message instead of the expired message and fallback page.
   *
   * @dbxRuleSeverity warning
   * @dbxRuleApplies Apps whose rules file (given, or the workspace's `firestore.rules` by default) has a `match /nre/{...}` block with an `allow get` or `allow read` that is not literally `false`. The check is a text heuristic on the comment-stripped block.
   * @dbxRuleNotApplies A block that deliberately denies reads of missing entries (allow the warning with `--allow-warning`), a `resource == null` grant made through a helper function defined outside the block (allow the warning), and a missing block (the ESLint rule `require-firestore-rule-for-service-model` reports that).
   * @dbxRuleFix Grant missing entries to signed-in users: `allow get: if request.auth != null && (resource == null || resource.data.get('o', null) == null || <owner check>); allow list: if false;`. Check it with `describeNotificationRedirectEntryFirestoreRulesTests()` from `@dereekb/firebase/test`.
   * @dbxRuleSeeAlso tool:dbx_firestore_rules_scan
   * @dbxRuleSeeAlso tool:dbx_ui_lookup
   */
  NOTIF_REDIRECT_ENTRY_RULE_DENIES_MISSING_ENTRY = 'NOTIF_REDIRECT_ENTRY_RULE_DENIES_MISSING_ENTRY',

  /**
   * `firestore.indexes.json` has a `fieldOverrides` entry for `ntb.nat` that drops its COLLECTION / ASCENDING single-field index. The repair sweep's `notificationTaskBotsDueForRepairQuery` then fails with FAILED_PRECONDITION.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies Apps that use bots, when the indexes file is given and parses.
   * @dbxRuleNotApplies Indexes files without an `ntb.nat` override (the automatic single-field index covers the query), and missing or invalid files (the firebase_index cluster reports invalid JSON).
   * @dbxRuleFix Remove that `fieldOverrides` entry, or add `{ "queryScope": "COLLECTION", "order": "ASCENDING" }` to its `indexes`.
   * @dbxRuleSeeAlso artifact:notification-task-bot-script
   * @dbxRuleSeeAlso tool:dbx_model_firebase_index_validate_app
   */
  NOTIF_TASK_BOT_NAT_INDEX_MISSING = 'NOTIF_TASK_BOT_NAT_INDEX_MISSING',

  // MARK: Upstream task handlers
  /**
   * `notificationTaskService({ validate })` lists an upstream task-type aggregate (`...ALL_STORAGE_FILE_NOTIFICATION_TASK_TYPES` or `...ALL_FORM_SPACE_NOTIFICATION_TASK_TYPES`, or one of their task-type constants), directly or inside one of the app's own `ALL_*_NOTIFICATION_TASK_TYPES` aggregates it spreads (or names it as `validate` itself, `validate: ALL_STORAGE_FILE_NOTIFICATION_TASK_TYPES`), but its upstream handler (`storageFileProcessingNotificationTaskHandler(...)` or `formSpaceSubmissionNotificationTaskHandler(...)`) is not reachable from that call's `handlers`. `notificationTaskService()` throws at startup for this.
   *
   * @dbxRuleSeverity error
   * @dbxRuleApplies Every `notificationTaskService({ validate, handlers })` call whose `validate` spreads an upstream aggregate from the validator's upstream handler table (or lists one of its task-type constants, or is the aggregate itself: `validate: ALL_STORAGE_FILE_NOTIFICATION_TASK_TYPES`, read as `[...ALL_STORAGE_FILE_NOTIFICATION_TASK_TYPES]`), directly or inside a component `ALL_*_NOTIFICATION_TASK_TYPES` aggregate it spreads or names directly (`validate: ALL_NOTIFICATION_TASK_TYPES`, read as `[...ALL_NOTIFICATION_TASK_TYPES]`; component aggregates nested in it are followed too), when the scanner can follow every value of its `handlers`. An aggregate `validate` names directly is read by name, under an alias, as a namespace member, or through a local `const` that is the only declaration of its name in scope at the call. The upstream handler factory is matched by name, through an `@dereekb/*` import alias (`import { x as y }`), or as a member of an `@dereekb/*` namespace import (`ns.x(...)`), as long as no other declaration of `y` or `ns` is in scope at the call. It is also matched when one of those is held in a local `const` and called through it (`const create = x; create(...)`), as long as that `const` is the only declaration of the name in scope at the call. The scan sees through parentheses, `!`, `as` / `<T>` casts and `satisfies` around a value, and follows a local holding an arrow function or function expression that returns from one place (a concise body, or a single `return`) like a function declaration. Wrappers and helpers are followed to the function each name is bound to where it is used: one its file declares (or a top-level `const` of the file holds), or one another scanned API file exports to it through an import, so same-named functions of different files are told apart. An import of a module the scan can't read (a path alias, a file outside the scanned folders, a re-export) reads as the one scanned API function exported under that name.
   * @dbxRuleNotApplies Task services whose `handlers` the scanner can't follow completely: an unreadable `handlers` value, an identifier it can't resolve (a parameter, a name only another function or file declares, or an import it can't pin to one API function; reported as `NOTIF_TASK_HANDLER_SPREAD_UNRESOLVED`, unless it also names a resolved handler config), a cycle of locals or functions, or a value it can't see through (a conditional, a local holding a function that can return from more than one place, a name with more than one declaration in scope where it is used, a call through a property access that is not an `@dereekb/*` namespace member, a call through an `@dereekb/*` alias or namespace with another declaration of its name in scope, a `@dereekb/*` helper that is not an upstream handler factory, or an upstream handler factory passed along as a value, or held in a variable the scan can't pin to one `const` (a `let` or `var`, a parameter, a destructured name, a `const` a `namespace` exports, a `const` in another file, or a name with another declaration in scope) and called through it). `notificationTaskService()`'s own startup check still applies. Inside a component aggregate, only an upstream name imported from `@dereekb/*` and spread (or listed) by identifier counts. Component aggregates outside `src/lib/model/notification/` are not read. Nor is a `validate` that is neither an array literal nor an aggregate the scan can pin. That covers an import whose local name the file also declares as a value somewhere, an aggregate imported from a relative path (or an upstream name imported from outside `@dereekb/*`), a `const` in another file, a `let` or `var`, a local with another declaration of its name in scope, a call, a conditional, `satisfies`, … The NotificationTaskBot task types are reported by `NOTIF_TASK_BOT_HANDLER_NOT_REGISTERED` instead.
   * @dbxRuleFix Add the upstream handler to `handlers`: e.g. `<app>StorageFileProcessingNotificationTaskHandler(context)`, built with `storageFileProcessingNotificationTaskHandler({ processors, storageFileFirestoreCollections, storageAccessor })`, or `<app>FormSpaceSubmissionNotificationTaskHandler(context)`, built with `formSpaceSubmissionNotificationTaskHandler({ processors, validate, formSpaceFirestoreCollections })` (both from `@dereekb/firebase-server/model`). Or remove the aggregate from `validate`, or from the component aggregate that holds it. When `validate` is the aggregate itself (`validate: ALL_STORAGE_FILE_NOTIFICATION_TASK_TYPES`), add the handler or stop passing it as `validate`.
   * @dbxRuleSeeAlso artifact:storagefile-processor
   * @dbxRuleSeeAlso artifact:notification-task
   * @dbxRuleSeeAlso doc:dbx-formspace
   */
  NOTIF_TASK_UPSTREAM_HANDLER_NOT_REGISTERED = 'NOTIF_TASK_UPSTREAM_HANDLER_NOT_REGISTERED',

  /**
   * A `notificationTaskService(...)` call's `handlers` reach an upstream handler (`storageFileProcessingNotificationTaskHandler(...)` or `formSpaceSubmissionNotificationTaskHandler(...)`), but its `validate` does not list that feature's task types (`...ALL_STORAGE_FILE_NOTIFICATION_TASK_TYPES` or `...ALL_FORM_SPACE_NOTIFICATION_TASK_TYPES`), so startup no longer fails if the handler is ever removed.
   *
   * @dbxRuleSeverity warning
   * @dbxRuleApplies Task services whose `handlers` reach an upstream handler factory from the validator's upstream handler table and whose `validate` the scanner can read completely: an array literal of identifiers and spreads of known aggregates (the upstream ones, and the app's own `ALL_*_NOTIFICATION_TASK_TYPES`, followed through any nesting), or an aggregate named directly, one of the app's own (`validate: ALL_NOTIFICATION_TASK_TYPES`) or an upstream one (`validate: ALL_STORAGE_FILE_NOTIFICATION_TASK_TYPES`), by name, under an alias, as a namespace member or through a local `const`, read as a spread of it. A spread of the aggregate, or one of its task-type constants, written directly in `validate` or inside a component aggregate it spreads, counts as listed.
   * @dbxRuleNotApplies Task services without `validate` (it is optional), or whose `validate` the scanner can't read completely, because the task types could be in a value it doesn't see. That covers a value that is neither an array literal nor an aggregate the scan can pin (see `NOTIF_TASK_UPSTREAM_HANDLER_NOT_REGISTERED`), an element that is not an identifier (a string literal, a call, a property access, …), a spread of an aggregate it doesn't know (one from another library, or imported under an alias), and a spread of one of the app's own aggregates that holds something the scanner can't place (an unreadable value, a spread of an aggregate it doesn't know, or an upstream aggregate or task-type constant not imported from `@dereekb/*`). The NotificationTaskBot task types are reported by `NOTIF_TASK_BOT_TASK_TYPES_NOT_IN_VALIDATE` instead.
   * @dbxRuleFix Add the aggregate (`...ALL_STORAGE_FILE_NOTIFICATION_TASK_TYPES` or `...ALL_FORM_SPACE_NOTIFICATION_TASK_TYPES`, from `@dereekb/firebase`) to that call's `validate`. When `validate` names a component aggregate (`validate: ALL_NOTIFICATION_TASK_TYPES`), add it to that aggregate, or write `validate: [...ALL_NOTIFICATION_TASK_TYPES, ...<aggregate>]`. When it names an upstream aggregate, write `validate: [...ALL_STORAGE_FILE_NOTIFICATION_TASK_TYPES, ...<aggregate>]`.
   * @dbxRuleSeeAlso artifact:storagefile-processor
   * @dbxRuleSeeAlso artifact:notification-task
   * @dbxRuleSeeAlso doc:dbx-formspace
   */
  NOTIF_TASK_UPSTREAM_TASK_TYPES_NOT_IN_VALIDATE = 'NOTIF_TASK_UPSTREAM_TASK_TYPES_NOT_IN_VALIDATE'
}

/**
 * String-literal union derived from {@link NotificationMValidateAppCode}.
 */
export type NotificationMValidateAppCodeString = `${NotificationMValidateAppCode}`;
