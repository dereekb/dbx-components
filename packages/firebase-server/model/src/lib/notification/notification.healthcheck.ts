/**
 * @module notification.healthcheck
 *
 * The `healthCheck` server action: a self-serve diagnosis of why a given user is or is not receiving
 * notifications on each delivery method.
 *
 * The check runs in three passes:
 *
 * 1. **Configuration** — mirrors the gates {@link expandNotificationRecipients} applies at send time,
 *    so a finding here corresponds to a real reason a message would be dropped.
 * 2. **Subscriptions** — inspects the user's {@link NotificationBox} documents to confirm they exist,
 *    are initialized, and carry a recipient entry matching the user's own configuration.
 * 3. **Provider** — delegates to each delivery method's optional
 *    {@link NotificationSendServiceHealthCheckService} for provider-specific diagnostics and for
 *    dispatching/resolving a delivery probe.
 *
 * The result is persisted to the user's `hc` field, because delivery confirmation is asynchronous: a
 * probe dispatched by one run is resolved by a later one. That later run is normally a
 * `verifyPendingProbesOnly` VERIFICATION rather than anything the user does — a cheap poll that consults
 * a provider only where a probe is actually in flight, answers to its own short window, and advances
 * `vat` instead of `at` so that watching a test message never consumes the user's run allowance. The
 * client reads the stored check live, so a resolved probe simply appears.
 *
 * A check of the default template type also reports, per delivery method, how many of the counted
 * template types send it to the user (`ec` of `tc`, see {@link NotificationDeliveryHealthCheckResult}).
 * The counted types are the scope given by the caller (`templateTypes`), else the scope stored on the
 * previous check (`hc.tt`), else every known type not hidden from the user's settings.
 *
 * A full run — every delivery method checked at once — stamps the check version (`v`) and its own time
 * (`fat`), so a client can tell a check made by an older server, or one made before the user last
 * changed their settings (`NotificationUser.cuat`), is out of date. See `notificationHealthCheckOutOfDateReason()`.
 */
import {
  type FirebaseAuthUserId,
  type NotificationBoxId,
  type NotificationBoxRecipient,
  NotificationBoxRecipientFlag,
  type NotificationDeliveryHealthCheckResult,
  NotificationDeliveryMethod,
  type NotificationHealthCheck,
  type NotificationHealthCheckIssue,
  type NotificationHealthCheckIssueAutofixResult,
  NotificationHealthCheckIssueAutofixType,
  type NotificationHealthCheckProbe,
  NotificationHealthCheckStatus,
  type NotificationTemplateType,
  type NotificationUser,
  type NotificationUserDocument,
  type NotificationUserHealthCheckAutofixParams,
  type NotificationUserHealthCheckAutofixResult,
  type NotificationUserHealthCheckParams,
  type NotificationUserHealthCheckResult,
  type NotificationUserNotificationBoxRecipientConfig,
  DEFAULT_NOTIFICATION_TEMPLATE_TYPE,
  KnownNotificationHealthCheckIssueCode,
  ALL_NOTIFICATION_DELIVERY_METHODS,
  isNotificationDeliveryMethodDisabled,
  isNotificationUserTextPhoneNumberStopped,
  NotificationDeliveryMethodDecisionSource,
  type NotificationTemplateTypeInfo,
  type AppNotificationTemplateTypeInfoRecordService,
  NOTIFICATION_HEALTH_CHECK_VERSION,
  notificationTemplateTypeInfoDeliveryMethods,
  TEMPLATE_TYPE_ALLOWLISTED_NOTIFICATION_DELIVERY_METHODS,
  notificationTemplateTypeInfoForcedDeliveryMethods,
  effectiveNotificationBoxRecipientTemplateConfigWithoutDeliveryMethods,
  isActiveNotificationBoxRecipient,
  resolveNotificationDeliveryMethodDecisions,
  resolveNotificationUidRecipientDelivery,
  isPendingNotificationHealthCheckProbe,
  notificationDeliveryHealthCheckResultForMethod,
  notificationHealthCheckIssue,
  notificationUserHealthCheckAutofixParamsType,
  notificationUserHealthCheckNextProbeAt,
  notificationUserHealthCheckNextRunAt,
  notificationUserHealthCheckNextVerifyAt,
  notificationUserHealthCheckParamsType,
  rollupNotificationDeliveryHealthCheckResultStatus,
  rollupNotificationHealthCheckResultStatus,
  FcmNotificationHealthCheckIssueCode,
  type NotificationPushDeviceId
} from '@dereekb/firebase';
import { assertSnapshotData } from '@dereekb/firebase-server';
import { type EmailAddress, type E164PhoneNumber, type Maybe, filterMaybeArrayValues, takeFront, unique, toMaybeString } from '@dereekb/util';
import { isAfter } from 'date-fns';
import { type NotificationServerActionsContext } from './notification.action.server';
import { notificationUserHealthCheckAutofixNotAllowedError, notificationUserHealthCheckAutofixUnavailableError, notificationUserHealthCheckProbeThrottledError, notificationUserHealthCheckThrottledError, notificationUserHealthCheckVerifyThrottledError } from './notification.error';
import { type NotificationSendServiceHealthCheckService } from './notification.healthcheck.service';

/**
 * The maximum number of the user's notification boxes to inspect in a single health check.
 *
 * A user can be subscribed to an unbounded number of boxes; a health check is interactive, so it
 * samples rather than walking all of them.
 */
export const DEFAULT_MAX_NOTIFICATION_BOXES_TO_INSPECT_PER_HEALTH_CHECK = 10;

/**
 * Issue codes that describe a delivery probe rather than a configuration finding.
 *
 * A verify-only run refreshes these and carries every other finding forward unchanged.
 */
const PROBE_NOTIFICATION_HEALTH_CHECK_ISSUE_CODES: ReadonlySet<string> = new Set<string>([
  KnownNotificationHealthCheckIssueCode.PROBE_PENDING,
  KnownNotificationHealthCheckIssueCode.PROBE_DELIVERED,
  KnownNotificationHealthCheckIssueCode.PROBE_FAILED,
  KnownNotificationHealthCheckIssueCode.PROBE_DISPATCH_FAILED,
  FcmNotificationHealthCheckIssueCode.PROBE_NOT_ACKNOWLEDGED,
  FcmNotificationHealthCheckIssueCode.PROBE_TARGET_NOT_FOUND
]);

/**
 * Per-delivery-method view of what the server has configured, used to decide what can be checked.
 */
interface NotificationDeliveryMethodContext<T = unknown> {
  readonly method: NotificationDeliveryMethod;
  /**
   * Human-readable name for the method, used in issue messages.
   */
  readonly label: string;
  /**
   * Whether the server has a send service configured for this method at all.
   */
  readonly sendServiceConfigured: boolean;
  /**
   * The method's provider diagnostics, if it exposes any.
   */
  readonly healthCheckService?: Maybe<NotificationSendServiceHealthCheckService<T>>;
  /**
   * The resolved delivery target, if one could be determined.
   */
  readonly target?: Maybe<T>;
  /**
   * Whether the target replied STOP (see `NotificationUser.tso`), so the method is off and the provider is not consulted. Only set for texts.
   */
  readonly targetStopped?: Maybe<boolean>;
}

/**
 * Factory for the `healthCheck` action on a {@link NotificationUser}.
 *
 * @param context - The notification server actions context.
 * @returns A transform-and-validate function that runs a delivery health check for a notification user.
 */
export function notificationUserHealthCheckFactory(context: NotificationServerActionsContext) {
  const { firebaseServerActionTransformFunctionFactory, notificationBoxCollection, notificationSendService, authService, notificationUserHealthCheckConfig, appNotificationTemplateTypeInfoRecordService } = context;
  const probeThrottleMinutes = notificationUserHealthCheckConfig?.probeThrottleMinutes;
  const runThrottleMinutes = notificationUserHealthCheckConfig?.runThrottleMinutes;
  const verifyThrottleSeconds = notificationUserHealthCheckConfig?.verifyThrottleSeconds;

  return firebaseServerActionTransformFunctionFactory(notificationUserHealthCheckParamsType, async (params: NotificationUserHealthCheckParams) => {
    const {
      methods: inputMethods,
      sendProbe: inputSendProbe,
      verifyPendingProbesOnly: inputVerifyPendingProbesOnly,
      notificationTemplateType: inputNotificationTemplateType,
      templateTypes: inputTemplateTypes,
      skipSubscriptionChecks: inputSkipSubscriptionChecks,
      force: inputForce,
      returnFullHealthCheck: inputReturnFullHealthCheck,
      probeTargets,
      acknowledgedProbeIds
    } = params;

    const sendProbe = inputSendProbe === true;
    const verifyPendingProbesOnly = inputVerifyPendingProbesOnly === true;
    const skipSubscriptionChecks = inputSkipSubscriptionChecks === true || verifyPendingProbesOnly;
    // Privileged, and unverifiable from here: the action cannot see who is calling, so the API layer is
    // responsible for clearing this unless the caller is an admin. See NotificationUserHealthCheckParams.
    const force = inputForce === true;

    return async (notificationUserDocument: NotificationUserDocument): Promise<NotificationUserHealthCheckResult> => {
      const now = new Date();
      const notificationUser = await assertSnapshotData(notificationUserDocument);
      const { uid, hc: previousHealthCheck } = notificationUser;

      // Runs, test messages and verifications are throttled independently, because they cost different
      // things: a run reads provider state, a probe delivers a real message, and a verification only asks
      // a provider what became of a message already sent. None of them may consume another's allowance —
      // in particular, polling an in-flight test message must not push the user's next run out, which is
      // why a verify-only run answers to its own window and advances `vat` rather than `at` below.
      //
      // The probe window is scoped to the methods being probed, since each method has its own test
      // message action — a test email must not hold the test text message off.
      //
      // `force` skips every window, so an admin diagnosing someone else's delivery does not have to wait
      // out that user's own throttle.
      if (!force) {
        if (sendProbe) {
          const nextProbeAt = notificationUserHealthCheckNextProbeAt({ healthCheck: previousHealthCheck, methods: inputMethods, throttleMinutes: probeThrottleMinutes });

          if (nextProbeAt != null && isAfter(nextProbeAt, now)) {
            throw notificationUserHealthCheckProbeThrottledError(nextProbeAt);
          }
        } else if (verifyPendingProbesOnly) {
          const nextVerifyAt = notificationUserHealthCheckNextVerifyAt({ healthCheck: previousHealthCheck, throttleSeconds: verifyThrottleSeconds });

          // a browser acknowledging a test push it just showed is not throttled: the run that dispatched the probe just set `vat`
          const acknowledgesPendingProbe = notificationHealthCheckAcknowledgesPendingProbe({ healthCheck: previousHealthCheck, methods: inputMethods, acknowledgedProbeIds });

          if (!acknowledgesPendingProbe && nextVerifyAt != null && isAfter(nextVerifyAt, now)) {
            throw notificationUserHealthCheckVerifyThrottledError(nextVerifyAt);
          }
        } else {
          const nextRunAt = notificationUserHealthCheckNextRunAt({ healthCheck: previousHealthCheck, throttleMinutes: runThrottleMinutes });

          if (nextRunAt != null && isAfter(nextRunAt, now)) {
            throw notificationUserHealthCheckThrottledError(nextRunAt);
          }
        }
      }

      const notificationTemplateType = inputNotificationTemplateType || DEFAULT_NOTIFICATION_TEMPLATE_TYPE;
      const { appNotificationTemplateTypeInfoRecord } = appNotificationTemplateTypeInfoRecordService;
      const explicitOptIn: Maybe<NotificationHealthCheckExplicitOptIn> = appNotificationTemplateTypeInfoRecord[notificationTemplateType];

      // The default template type cannot be configured in the notification settings, so a check of it counts, for each method,
      // how many of the in-scope notification types send it to the user instead. A run without a scope inherits the one stored
      // on the previous check, so the admin view, the autofix re-check and verify-only runs keep the denominator the user's
      // settings show.
      const isDefaultTemplateType = notificationTemplateType === DEFAULT_NOTIFICATION_TEMPLATE_TYPE;
      const scope = isDefaultTemplateType ? notificationHealthCheckTemplateTypeScope({ appNotificationTemplateTypeInfoRecordService, templateTypes: inputTemplateTypes, fallbackTemplateTypes: previousHealthCheck?.tt }) : undefined;
      const anyTemplateTypes = scope?.templateTypes;
      const authDetails = await authService
        .userContext(uid)
        .loadDetails()
        .catch(() => undefined);

      const methodContexts = buildNotificationDeliveryMethodContexts({
        notificationUser,
        notificationSendService,
        authEmail: authDetails?.email as Maybe<EmailAddress>,
        uid
      });

      const requestedMethods = inputMethods?.length ? new Set(inputMethods) : undefined;
      const methodContextsToCheck = methodContexts.filter((x) => (requestedMethods ? requestedMethods.has(x.method) : true));

      // MARK: account-wide
      const subscriptions = skipSubscriptionChecks ? undefined : await inspectNotificationUserSubscriptions({ notificationUser, notificationBoxCollection, notificationTemplateType, explicitOptIn });
      const disabledMethodsByBox = subscriptions?.issuesByMethod ?? new Map<NotificationDeliveryMethod, NotificationHealthCheckIssue[]>();

      const accountIssues: NotificationHealthCheckIssue[] = verifyPendingProbesOnly
        ? [...(previousHealthCheck?.is ?? [])]
        : [
            //
            ...notificationUserAccountIssues({ notificationUser, accountDisabled: authDetails?.disabled === true, accountExists: authDetails != null }),
            ...(subscriptions?.sharedIssues ?? [])
          ];

      // MARK: per-method
      let probesDispatched = 0;
      let probesResolved = 0;

      const methodResults: NotificationDeliveryHealthCheckResult[] = await Promise.all(
        methodContextsToCheck.map(async (methodContext) => {
          const { method, target, targetStopped, label, sendServiceConfigured, healthCheckService } = methodContext;
          const previousMethodResult = previousHealthCheck?.m.find((x) => x.me === method);
          const previousProbe = previousMethodResult?.pr;
          const pendingProbe = isPendingNotificationHealthCheckProbe(previousProbe) ? previousProbe : undefined;

          // A verify-only run is a poll of an in-flight test message, so it consults a provider only
          // where there is actually a probe to ask about. With nothing pending it costs no provider
          // calls at all, which is what makes it cheap enough to be polled on a short window.
          const providerHasSomethingToReport = !verifyPendingProbesOnly || pendingProbe != null;

          // A stopped number is reported from the user's own records. Consulting the provider would only repeat it, and a test text to it would fail.
          const canConsultProvider = healthCheckService != null && target != null && !targetStopped;

          // TEXT and PUSH are only sent for template types that list them. A method the checked types are not sent by gets one SKIPPED
          // finding: no box findings, no provider consult and no test message. A verify-only run still consults, so an earlier probe resolves.
          const sendsMethod = notificationHealthCheckSendsMethod({ method, explicitOptIn, anyTemplateTypes });

          // whether the provider will be consulted, and so whether fresh probe findings are coming
          const willConsultProvider = canConsultProvider && providerHasSomethingToReport && (sendsMethod || verifyPendingProbesOnly);

          // A verify-only run carries the previous findings forward. The stale probe findings are only
          // dropped when the provider is actually going to replace them — otherwise the method would
          // lose its probe explanation while still reporting the probe itself.
          // Counted even when a gate (a stopped number, the method switched off, no destination) returns early, since the
          // count still tells the user what they have set up.
          const templateTypeCounts = anyTemplateTypes != null && sendServiceConfigured && !verifyPendingProbesOnly ? countNotificationDeliveryMethodTemplateTypes({ method, notificationUser, templateTypes: anyTemplateTypes }) : undefined;

          const issues: NotificationHealthCheckIssue[] = verifyPendingProbesOnly
            ? (previousMethodResult?.is ?? []).filter((x) => !(willConsultProvider && isProbeIssueCode(x.c)))
            : [...notificationDeliveryMethodConfigIssues({ methodContext, notificationUser, notificationTemplateType, explicitOptIn, anyTemplateTypes, templateTypeCounts }), ...(sendsMethod ? (disabledMethodsByBox.get(method) ?? []) : [])];

          // keep any previously resolved probe visible unless the provider supplies a newer one
          let probe: Maybe<NotificationHealthCheckProbe> = previousProbe;

          if (healthCheckService && target != null && willConsultProvider) {
            try {
              const response = await healthCheckService.runHealthCheck({
                method,
                target,
                uid,
                sendProbe,
                pendingProbe,
                notificationTemplateType,
                now,
                probeTargets,
                acknowledgedProbeIds
              });

              // on a verify-only run only the probe findings are refreshed
              issues.push(...(verifyPendingProbesOnly ? response.issues.filter((x) => isProbeIssueCode(x.c)) : response.issues));

              if (response.probe) {
                probe = response.probe;

                // A probe the provider gave no correlation id for cannot be told apart from the last one
                // by id, so the dispatch time is what settles whether this is a new attempt.
                if (response.probe.id !== previousProbe?.id || response.probe.at.getTime() !== previousProbe?.at.getTime()) {
                  probesDispatched += 1;
                } else if (pendingProbe && !isPendingNotificationHealthCheckProbe(response.probe)) {
                  probesResolved += 1;
                }
              }
            } catch (e) {
              issues.push(
                notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.SEND_SERVICE_HEALTH_CHECK_UNAVAILABLE, NotificationHealthCheckStatus.UNKNOWN, {
                  message: `The ${label.toLowerCase()} provider could not be reached, so its delivery status is unknown.`,
                  fix: 'Try again in a few minutes. If this keeps happening, the delivery provider may be having an outage.',
                  data: { error: `${e}` }
                })
              );
            }
          } else if (sendServiceConfigured && sendsMethod && !healthCheckService && !verifyPendingProbesOnly && target != null && !targetStopped) {
            issues.push(notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.SEND_SERVICE_HEALTH_CHECK_UNAVAILABLE, NotificationHealthCheckStatus.SKIPPED, { message: `${label} delivery could not be verified with the provider, so only your settings were checked.`, data: { method } }));
          }

          const methodResult: NotificationDeliveryHealthCheckResult = {
            me: method,
            s: rollupNotificationDeliveryHealthCheckResultStatus({ is: issues, pr: probe }),
            tg: toMaybeString(target),
            is: issues,
            pr: probe,
            // whether probing is supported is only knowable here, so it is reported for a client that
            // offers a per-method test message action. A supporting provider with nothing to deliver to
            // still cannot be probed.
            pb: healthCheckService?.supportsProbe === true && canConsultProvider && sendsMethod ? true : undefined,
            // a verify-only run does not re-read the configuration, so it carries the previous counts forward
            ec: verifyPendingProbesOnly ? previousMethodResult?.ec : templateTypeCounts?.enabledTemplateTypeCount,
            tc: verifyPendingProbesOnly ? previousMethodResult?.tc : templateTypeCounts?.templateTypeCount
          };

          return methodResult;
        })
      );

      // A run can be scoped to a subset of methods (a probe poll usually is). Carry forward the
      // previous result for every method that was not re-checked so the stored health check stays a
      // complete picture rather than shrinking to whatever was last asked about.
      const freshResultsByMethod = new Map(methodResults.map((x) => [x.me, x]));
      const mergedMethodResults = filterMaybeArrayValues(methodContexts.map((x) => freshResultsByMethod.get(x.method) ?? previousHealthCheck?.m.find((y) => y.me === x.method)));

      // Only a run that checked every delivery method at once refreshes the whole check, so only it stamps the version and
      // `fat`. A run scoped to some methods (a test message, an autofix re-check) moves `at` but must not hide that the other
      // methods' results are older than the user's last settings change.
      const isFullRun = !verifyPendingProbesOnly && methodContextsToCheck.length === methodContexts.length;

      const healthCheck: NotificationHealthCheck = {
        // A verify-only run refreshes the probe findings of the check that is already stored rather than
        // producing a new diagnosis, so it leaves `at` — and with it the user's run window — where it
        // was. Only `vat` moves, which is what a poll paces itself against.
        at: verifyPendingProbesOnly ? (previousHealthCheck?.at ?? now) : now,
        vat: now,
        s: rollupNotificationHealthCheckResultStatus({ is: accountIssues, m: mergedMethodResults }),
        t: notificationTemplateType,
        is: accountIssues,
        m: mergedMethodResults,
        v: isFullRun ? NOTIFICATION_HEALTH_CHECK_VERSION : previousHealthCheck?.v,
        fat: isFullRun ? now : previousHealthCheck?.fat,
        tt: isDefaultTemplateType && !verifyPendingProbesOnly ? scope?.countedTemplateTypes : previousHealthCheck?.tt
      };

      await notificationUserDocument.update({ hc: healthCheck });

      // The complete check is what gets STORED; what comes BACK can be narrower. A probe run is about one
      // method's test message, and a client renders the report from the document anyway, so returning the
      // whole account's diagnosis is payload the caller did not ask for.
      //
      // The same predicate as the `pb` flag, so what is returned matches what the client was told it could
      // test. An empty set means nothing probe-capable was in scope, and then there is no narrower answer
      // to give than the diagnosis explaining why nothing was sent.
      const probedMethods = new Set(sendProbe ? methodContextsToCheck.filter((x) => x.healthCheckService?.supportsProbe === true && x.target != null && !x.targetStopped).map((x) => x.method) : []);
      const returnFullHealthCheck = inputReturnFullHealthCheck === true || !sendProbe || probedMethods.size === 0;
      const returnedHealthCheck = returnFullHealthCheck ? healthCheck : narrowNotificationHealthCheckToMethods(healthCheck, probedMethods);

      return { healthCheck: returnedHealthCheck, probesDispatched, probesResolved };
    };
  });
}

// MARK: Autofix
/**
 * Factory for the `healthCheckAutofix` action on a {@link NotificationUser}.
 *
 * Fixes issues the user's stored health check reported as fixable, by handing them to the provider that
 * reported them, then checks that delivery method again so the stored check shows whether the fix worked.
 *
 * Only the stored check is trusted to say what is fixable and how. It was written by the server, and it is
 * what an admin reviewing the report sees, so the fix is limited to the issues on it and is applied to the
 * delivery target it recorded. An {@link NotificationHealthCheckIssueAutofixType.EXPLICIT} fix is refused
 * unless the request explicitly allows it.
 *
 * Privileged, and unverifiable from here: the action cannot see who is calling, so the API layer is
 * responsible for restricting it to admins. See {@link NotificationUserHealthCheckAutofixParams}.
 *
 * @param context - The notification server actions context.
 * @returns A transform-and-validate function that fixes a notification user's delivery issues.
 */
export function notificationUserHealthCheckAutofixFactory(context: NotificationServerActionsContext) {
  const { firebaseServerActionTransformFunctionFactory, notificationSendService } = context;
  const notificationUserHealthCheck = notificationUserHealthCheckFactory(context);

  return firebaseServerActionTransformFunctionFactory(notificationUserHealthCheckAutofixParamsType, async (params: NotificationUserHealthCheckAutofixParams) => {
    const { method, codes: inputCodes, allowExplicitAutofix: inputAllowExplicitAutofix } = params;
    const codes = unique(inputCodes);
    const allowExplicitAutofix = inputAllowExplicitAutofix === true;

    return async (notificationUserDocument: NotificationUserDocument): Promise<NotificationUserHealthCheckAutofixResult> => {
      const now = new Date();
      const { uid, hc: storedHealthCheck } = await assertSnapshotData(notificationUserDocument);
      const storedMethodResult = notificationDeliveryHealthCheckResultForMethod(storedHealthCheck, method);
      const target = storedMethodResult?.tg;
      const healthCheckService = notificationSendServiceHealthCheckServiceForMethod(notificationSendService, method);

      const fixableIssuesByCode = new Map((storedMethodResult?.is ?? []).filter((x) => x.af != null).map((x) => [x.c, x]));
      const unfixableCodes = codes.filter((x) => !fixableIssuesByCode.has(x));

      if (storedMethodResult == null) {
        throw notificationUserHealthCheckAutofixUnavailableError({ method, codes, reason: 'this delivery method has not been checked yet. Run the health check first.' });
      } else if (unfixableCodes.length > 0) {
        throw notificationUserHealthCheckAutofixUnavailableError({ method, codes: unfixableCodes, reason: 'the most recent health check does not report them as fixable.' });
      } else if (healthCheckService?.runAutofix == null || target == null) {
        throw notificationUserHealthCheckAutofixUnavailableError({ method, codes, reason: 'the delivery provider cannot fix them.' });
      }

      const explicitCodes = codes.filter((x) => fixableIssuesByCode.get(x)?.af === NotificationHealthCheckIssueAutofixType.EXPLICIT);

      if (explicitCodes.length > 0 && !allowExplicitAutofix) {
        throw notificationUserHealthCheckAutofixNotAllowedError(explicitCodes);
      }

      const { results: providerResults } = await healthCheckService.runAutofix({ method, target, uid, codes, now });

      // one result per requested code, in the order requested, even if the provider left one out
      const providerResultsByCode = new Map(providerResults.map((x) => [x.code, x]));
      const results: NotificationHealthCheckIssueAutofixResult[] = codes.map((code) => providerResultsByCode.get(code) ?? { code, fixed: false, message: 'The delivery provider did not report an outcome for this fix.' });

      // Check the method again rather than editing the stored findings, so the report shows what the
      // provider says now. Forced because the check was usually run moments ago, and evaluated against
      // the same template type as the stored check so its other findings stay comparable.
      const runHealthCheckForMethod = await notificationUserHealthCheck({ key: notificationUserDocument.key, methods: [method], notificationTemplateType: storedHealthCheck?.t, force: true });
      const { healthCheck } = await runHealthCheckForMethod(notificationUserDocument);

      return { results, healthCheck };
    };
  });
}

/**
 * The provider health check service for a delivery method, if the method's send service has one.
 *
 * @param notificationSendService - The app's configured send service.
 * @param method - The delivery method.
 * @returns The method's health check service, or undefined when it has none.
 */
function notificationSendServiceHealthCheckServiceForMethod(notificationSendService: NotificationServerActionsContext['notificationSendService'], method: NotificationDeliveryMethod): Maybe<NotificationSendServiceHealthCheckService> {
  const healthCheckServices: Record<NotificationDeliveryMethod, Maybe<NotificationSendServiceHealthCheckService>> = {
    [NotificationDeliveryMethod.EMAIL]: notificationSendService.emailSendService?.healthCheckService,
    [NotificationDeliveryMethod.TEXT]: notificationSendService.textSendService?.healthCheckService,
    [NotificationDeliveryMethod.NOTIFICATION_SUMMARY]: notificationSendService.notificationSummarySendService?.healthCheckService,
    [NotificationDeliveryMethod.PUSH]: notificationSendService.pushSendService?.healthCheckService as Maybe<NotificationSendServiceHealthCheckService>
  };

  return healthCheckServices[method];
}

/**
 * Narrows a health check down to a subset of its delivery methods.
 *
 * Used for the result of a test message call, which is about the method it just sent through rather than
 * the whole account. `s` is re-rolled over the methods that are kept so the returned check is
 * self-consistent, and the account-wide findings are dropped — they are not what the call was about. Only
 * ever applied to the RETURNED value; the stored check keeps every method and finding.
 *
 * @param healthCheck - The complete check.
 * @param methods - The delivery methods to keep.
 * @returns The check, covering only those methods.
 */
function narrowNotificationHealthCheckToMethods(healthCheck: NotificationHealthCheck, methods: ReadonlySet<NotificationDeliveryMethod>): NotificationHealthCheck {
  const m = healthCheck.m.filter((x) => methods.has(x.me));
  return { ...healthCheck, is: [], m, s: rollupNotificationHealthCheckResultStatus({ is: [], m }) };
}

// MARK: Delivery Methods
interface BuildNotificationDeliveryMethodContextsInput {
  readonly notificationUser: NotificationUser;
  readonly notificationSendService: NotificationServerActionsContext['notificationSendService'];
  readonly authEmail: Maybe<EmailAddress>;
  readonly uid: FirebaseAuthUserId;
}

/**
 * Builds the per-method view of what is configured and where each method would deliver to.
 *
 * Target resolution mirrors the send pipeline (see {@link resolveNotificationUidRecipientDelivery}): the override on the
 * user's global config wins, otherwise the email on their Firebase Auth record is used. Texts never fall back to the auth
 * phone number, so the text target is only the saved texting number (`gc.t`). The default config's overrides
 * (`dc.e` / `dc.t`) are ignored, since they only apply to a few direct sends.
 *
 * @param input - The user, the configured send service, and their auth contact details.
 * @returns One context per delivery method, in report order.
 */
function buildNotificationDeliveryMethodContexts(input: BuildNotificationDeliveryMethodContextsInput): NotificationDeliveryMethodContext[] {
  const { notificationUser, notificationSendService, authEmail, uid } = input;
  const { gc } = notificationUser;
  const { emailSendService, textSendService, notificationSummarySendService, pushSendService, notificationSummaryIdForUidFunction } = notificationSendService;

  const emailContext: NotificationDeliveryMethodContext<EmailAddress> = {
    method: NotificationDeliveryMethod.EMAIL,
    label: 'Email',
    sendServiceConfigured: emailSendService != null,
    healthCheckService: emailSendService?.healthCheckService,
    target: (gc.e ?? authEmail) as Maybe<EmailAddress>
  };

  const textContext: NotificationDeliveryMethodContext<E164PhoneNumber> = {
    method: NotificationDeliveryMethod.TEXT,
    label: 'Text message',
    sendServiceConfigured: textSendService != null,
    healthCheckService: textSendService?.healthCheckService,
    target: gc.t,
    targetStopped: isNotificationUserTextPhoneNumberStopped(notificationUser, gc.t)
  };

  const summaryContext: NotificationDeliveryMethodContext<string> = {
    method: NotificationDeliveryMethod.NOTIFICATION_SUMMARY,
    label: 'In-app notification',
    sendServiceConfigured: notificationSummarySendService != null,
    healthCheckService: notificationSummarySendService?.healthCheckService,
    target: notificationSummaryIdForUidFunction?.(uid)
  };

  const pushDeviceIds = notificationUser.pd?.map((x) => x.i) ?? [];

  const pushContext: NotificationDeliveryMethodContext<NotificationPushDeviceId[]> = {
    method: NotificationDeliveryMethod.PUSH,
    label: 'Push notification',
    sendServiceConfigured: pushSendService != null,
    healthCheckService: pushSendService?.healthCheckService,
    // the user's registered devices; none means push has nowhere to go
    target: pushDeviceIds.length > 0 ? pushDeviceIds : undefined
  };

  return [emailContext, textContext, summaryContext, pushContext] as NotificationDeliveryMethodContext[];
}

// MARK: Account Checks
interface NotificationUserAccountIssuesInput {
  readonly notificationUser: NotificationUser;
  /**
   * Whether the user's Firebase Auth record is disabled.
   */
  readonly accountDisabled: boolean;
  /**
   * Whether the user's Firebase Auth record could be read at all.
   */
  readonly accountExists: boolean;
}

/**
 * Evaluates the checks that suppress every delivery method at once, rather than any single one.
 *
 * Reported at the top level of the health check so a single account-wide problem does not appear once
 * per delivery method.
 *
 * @param input - The user and the state of their auth record.
 * @returns The account-wide findings.
 */
function notificationUserAccountIssues(input: NotificationUserAccountIssuesInput): NotificationHealthCheckIssue[] {
  const { notificationUser, accountDisabled, accountExists } = input;
  const { gc, dc, b, x } = notificationUser;

  const issues: NotificationHealthCheckIssue[] = [];

  if (!accountExists) {
    issues.push(notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.NO_DELIVERY_TARGET, NotificationHealthCheckStatus.ERROR, { message: 'Your sign-in account could not be read, so no contact details could be resolved.', fix: 'Contact support with this report.' }));

    return issues; // nothing else can be determined without the auth record
  }

  if (accountDisabled) {
    issues.push(notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.RECIPIENT_DISABLED, NotificationHealthCheckStatus.ERROR, { message: 'Your account is disabled, so no notifications are being sent to you.', fix: 'Contact support to have your account re-enabled.' }));
  }

  // The global config is applied as a final override at send time, so it is the decisive one.
  const flagScopes: [string, Maybe<NotificationBoxRecipientFlag>][] = [
    ['global', gc.f],
    ['default', dc.f]
  ];

  flagScopes.forEach(([scope, flag]) => {
    if (flag === NotificationBoxRecipientFlag.OPT_OUT) {
      issues.push(notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.RECIPIENT_OPTED_OUT, NotificationHealthCheckStatus.ERROR, { message: 'You have opted out of notifications, so none are being sent to you.', fix: 'Turn notifications back on in your notification settings.', data: { scope } }));
    } else if (flag === NotificationBoxRecipientFlag.DISABLED) {
      issues.push(notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.RECIPIENT_DISABLED, NotificationHealthCheckStatus.ERROR, { message: 'Notifications have been turned off for your account, so none are being sent to you.', fix: 'Contact support to have notifications re-enabled.', data: { scope } }));
    }
  });

  if (!b.length) {
    issues.push(
      notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.NO_NOTIFICATION_BOXES, NotificationHealthCheckStatus.WARNING, {
        message: 'You are not subscribed to notifications for anything yet, so there is nothing to notify you about.',
        fix: 'This usually resolves itself once you are added to a group or record that sends notifications.'
      })
    );
  }

  if (x.length) {
    issues.push(
      notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.NOTIFICATION_BOX_EXCLUSIONS, NotificationHealthCheckStatus.WARNING, {
        message: `Notifications from ${x.length} subscription${x.length === 1 ? '' : 's'} are being suppressed for your account.`,
        fix: 'Contact support if you expect notifications from one of these.',
        data: { exclusions: takeFront(x, 10) }
      })
    );
  }

  return issues;
}

// MARK: Configuration Checks
/**
 * A template type's opt-in rules and forced delivery methods.
 */
type NotificationHealthCheckExplicitOptIn = Pick<NotificationTemplateTypeInfo, 'onlySendToExplicitlyEnabledRecipients' | 'onlyTextExplicitlyEnabledRecipients' | 'forcedDeliveryMethods'> & Partial<Pick<NotificationTemplateTypeInfo, 'userConfigurableDeliveryMethods'>>;

/**
 * A template type and its opt-in rules.
 */
interface NotificationHealthCheckTemplateTypeOptIn {
  readonly notificationTemplateType: NotificationTemplateType;
  readonly explicitOptIn: Maybe<NotificationHealthCheckExplicitOptIn>;
  /**
   * The delivery methods the template type can be sent by (configurable and forced). When unset the type counts for every method.
   */
  readonly deliveryMethods?: Maybe<NotificationDeliveryMethod[]>;
}

interface NotificationHealthCheckTemplateTypeScopeInput {
  readonly appNotificationTemplateTypeInfoRecordService: Pick<AppNotificationTemplateTypeInfoRecordService, 'appNotificationTemplateTypeInfoRecord' | 'getAllKnownTemplateTypeInfo'>;
  /**
   * The requested scope. Unknown types are dropped, and an empty list counts as not given.
   */
  readonly templateTypes?: Maybe<NotificationTemplateType[]>;
  /**
   * The scope to use when `templateTypes` is empty or not given, such as the one stored on the previous check (`hc.tt`).
   */
  readonly fallbackTemplateTypes?: Maybe<NotificationTemplateType[]>;
}

interface NotificationHealthCheckTemplateTypeScope {
  /**
   * The template types a check of the default template type counts each delivery method over.
   */
  readonly templateTypes: NotificationHealthCheckTemplateTypeOptIn[];
  /**
   * The known requested types, when a scope was given. Stored on the check as `tt`. Unset for the default scope.
   */
  readonly countedTemplateTypes: Maybe<NotificationTemplateType[]>;
}

/**
 * Resolves the template types a check of the default template type counts each delivery method over.
 *
 * A requested scope (else the fallback scope) keeps only its known types. Without one (or when none of its types are known) the scope is every known type not
 * marked `hideFromUserSettings`. An app with no known types falls back to the default template type alone.
 *
 * @param input - The app's template type infos and the requested scope.
 * @returns The counted template types and, when a scope was given, the known types it named.
 */
function notificationHealthCheckTemplateTypeScope(input: NotificationHealthCheckTemplateTypeScopeInput): NotificationHealthCheckTemplateTypeScope {
  const { appNotificationTemplateTypeInfoRecordService, templateTypes: inputTemplateTypes, fallbackTemplateTypes } = input;
  const { appNotificationTemplateTypeInfoRecord } = appNotificationTemplateTypeInfoRecordService;
  const requestedTemplateTypes = unique((inputTemplateTypes?.length ? inputTemplateTypes : fallbackTemplateTypes) ?? []).filter((x) => appNotificationTemplateTypeInfoRecord[x] != null);

  let infos: NotificationTemplateTypeInfo[];
  let countedTemplateTypes: Maybe<NotificationTemplateType[]>;

  if (requestedTemplateTypes.length) {
    infos = requestedTemplateTypes.map((x) => appNotificationTemplateTypeInfoRecord[x]);
    countedTemplateTypes = requestedTemplateTypes;
  } else {
    infos = appNotificationTemplateTypeInfoRecordService.getAllKnownTemplateTypeInfo().filter((x) => !x.hideFromUserSettings);
  }

  const templateTypes: NotificationHealthCheckTemplateTypeOptIn[] = infos.length
    ? infos.map((info) => ({ notificationTemplateType: info.type, explicitOptIn: info, deliveryMethods: notificationTemplateTypeInfoDeliveryMethods(info) }))
    : [{ notificationTemplateType: DEFAULT_NOTIFICATION_TEMPLATE_TYPE, explicitOptIn: undefined }];

  return { templateTypes, countedTemplateTypes };
}

/**
 * Returns the template type's forced delivery methods, whose per-type user settings the send pipeline skips.
 *
 * @param explicitOptIn - The template type's opt-in rules and forced delivery methods.
 * @returns The forced delivery methods. Empty when there are none.
 */
function notificationHealthCheckForcedDeliveryMethods(explicitOptIn: Maybe<NotificationHealthCheckExplicitOptIn>): NotificationDeliveryMethod[] {
  return explicitOptIn ? notificationTemplateTypeInfoForcedDeliveryMethods(explicitOptIn) : [];
}

interface NotificationDeliveryMethodConfigIssuesInput extends NotificationHealthCheckTemplateTypeOptIn {
  readonly methodContext: NotificationDeliveryMethodContext;
  readonly notificationUser: NotificationUser;
  /**
   * When set, the per-type configuration is evaluated against each of these template types instead of `notificationTemplateType`,
   * and is only reported when none of them sends the method.
   */
  readonly anyTemplateTypes?: Maybe<NotificationHealthCheckTemplateTypeOptIn[]>;
  /**
   * The counts over `anyTemplateTypes`, when already computed. Computed from `anyTemplateTypes` when absent.
   */
  readonly templateTypeCounts?: Maybe<NotificationDeliveryMethodTemplateTypeCounts>;
}

/**
 * Input for {@link notificationHealthCheckSendsMethod}.
 */
interface NotificationHealthCheckSendsMethodInput {
  readonly method: NotificationDeliveryMethod;
  /**
   * The checked template type's opt-in rules and delivery methods. Unset for an unknown template type.
   */
  readonly explicitOptIn: Maybe<NotificationHealthCheckExplicitOptIn>;
  /**
   * The in-scope template types of a check of the default template type. When set, `explicitOptIn` is ignored.
   */
  readonly anyTemplateTypes?: Maybe<NotificationHealthCheckTemplateTypeOptIn[]>;
}

/**
 * Whether the checked template type, or for a check of the default type any in-scope template type, is sent by the method.
 *
 * Only the allowlisted methods (TEXT, PUSH, see `TEMPLATE_TYPE_ALLOWLISTED_NOTIFICATION_DELIVERY_METHODS`) depend on the template type;
 * email and in-app summaries are always sent.
 *
 * @param input - The method, and the checked template type or in-scope template types.
 * @returns True if the method is sent for the checked template type(s).
 */
function notificationHealthCheckSendsMethod(input: NotificationHealthCheckSendsMethodInput): boolean {
  const { method, explicitOptIn, anyTemplateTypes } = input;
  let result = true;

  if (TEMPLATE_TYPE_ALLOWLISTED_NOTIFICATION_DELIVERY_METHODS.includes(method)) {
    result = anyTemplateTypes ? anyTemplateTypes.some((x) => x.deliveryMethods == null || x.deliveryMethods.includes(method)) : explicitOptIn != null && notificationTemplateTypeInfoDeliveryMethods(explicitOptIn).includes(method);
  }

  return result;
}

/**
 * Evaluates the user's own configuration for a single delivery method.
 *
 * Resolves the method the same way {@link expandNotificationRecipients} does for a direct send (see
 * {@link resolveNotificationUidRecipientDelivery}), so each finding corresponds to a real reason the send pipeline would drop a message.
 *
 * With `anyTemplateTypes`, the per-type configuration is only reported when the method is on for none of the template types that
 * can be sent by it ({@link KnownNotificationHealthCheckIssueCode.METHOD_NOT_ENABLED_FOR_ANY_TEMPLATE}, with the counts in its data).
 * See {@link countNotificationDeliveryMethodTemplateTypes}.
 *
 * A TEXT or PUSH method the checked template type (or every in-scope type) is not sent by gets a single SKIPPED finding instead of every
 * other finding after `SEND_SERVICE_NOT_CONFIGURED`: {@link KnownNotificationHealthCheckIssueCode.METHOD_NOT_SENT_BY_ANY_TEMPLATE} with
 * `anyTemplateTypes`, otherwise {@link KnownNotificationHealthCheckIssueCode.METHOD_DISABLED_FOR_TEMPLATE} with `notSentByTemplateType`.
 * See {@link notificationHealthCheckSendsMethod}.
 *
 * @param input - The delivery method context, the user, the template type being evaluated and its opt-in rules.
 * @returns The findings for the method.
 */
function notificationDeliveryMethodConfigIssues(input: NotificationDeliveryMethodConfigIssuesInput): NotificationHealthCheckIssue[] {
  const { methodContext, notificationUser, notificationTemplateType, explicitOptIn, anyTemplateTypes, templateTypeCounts: inputTemplateTypeCounts } = input;
  const { method, label, sendServiceConfigured, target, targetStopped } = methodContext;
  const { gc, dc, tso } = notificationUser;

  const issues: NotificationHealthCheckIssue[] = [];

  if (!sendServiceConfigured) {
    issues.push(notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.SEND_SERVICE_NOT_CONFIGURED, NotificationHealthCheckStatus.SKIPPED, { message: `${label} notifications are not enabled on this system.`, data: { method } }));

    return issues; // nothing else about this method is meaningful
  }

  if (!notificationHealthCheckSendsMethod({ method, explicitOptIn, anyTemplateTypes })) {
    issues.push(
      anyTemplateTypes
        ? notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.METHOD_NOT_SENT_BY_ANY_TEMPLATE, NotificationHealthCheckStatus.SKIPPED, {
            message: `None of your notifications are sent by ${label.toLowerCase()}.`,
            data: { method }
          })
        : notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.METHOD_DISABLED_FOR_TEMPLATE, NotificationHealthCheckStatus.SKIPPED, {
            message: `This kind of notification is not sent by ${label.toLowerCase()}.`,
            data: { method, notificationTemplateType, notSentByTemplateType: true }
          })
    );

    return issues; // the user's settings for the method do not matter
  }

  // reported before the disabled check, since only a START from the number turns texts back on, whatever the settings say
  if (targetStopped) {
    issues.push(
      notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.TEXT_PHONE_NUMBER_STOPPED, NotificationHealthCheckStatus.ERROR, {
        message: `Your texting number replied STOP, so no ${label.toLowerCase()}s are being sent to it.`,
        fix: 'Reply START to any of our texts to turn them back on, or save a different texting number in your notification settings.',
        data: { method }
      })
    );

    return issues;
  }

  // reported before the destination check, so someone who switched the method off is not asked to add a destination for it
  if (isNotificationDeliveryMethodDisabled(gc, method)) {
    issues.push(
      notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.METHOD_DISABLED_GLOBALLY, NotificationHealthCheckStatus.ERROR, {
        message: `You have switched off ${label.toLowerCase()} notifications.`,
        fix: `Turn ${label.toLowerCase()} back on in your notification settings.`,
        data: { method, scope: 'global', disabledDeliveryMethod: true }
      })
    );

    return issues;
  }

  if (target == null) {
    issues.push(
      notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.NO_DELIVERY_TARGET, NotificationHealthCheckStatus.ERROR, {
        ...noDeliveryTargetIssueContent(method, label),
        data: { method }
      })
    );

    return issues; // every remaining check is about a destination that does not exist
  }

  if (isNotificationDeliveryMethodDisabled(dc, method)) {
    issues.push(
      notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.METHOD_DISABLED_GLOBALLY, NotificationHealthCheckStatus.WARNING, {
        message: `${label} is switched off in your default settings, so notifications sent to you directly will not use it.`,
        fix: `Turn ${label.toLowerCase()} back on in your default notification settings.`,
        data: { method, scope: 'default', disabledDeliveryMethod: true }
      })
    );

    return issues;
  }

  if (anyTemplateTypes) {
    const { enabledTemplateTypeCount, templateTypeCount } = inputTemplateTypeCounts ?? countNotificationDeliveryMethodTemplateTypes({ method, notificationUser, templateTypes: anyTemplateTypes });

    // with no notification that can be sent this way there is nothing the user could turn on
    if (templateTypeCount > 0 && enabledTemplateTypeCount === 0) {
      issues.push(
        notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.METHOD_NOT_ENABLED_FOR_ANY_TEMPLATE, NotificationHealthCheckStatus.WARNING, {
          message: `${label} is on, but 0 of your ${templateTypeCount} notification${templateTypeCount === 1 ? ' is' : 's are'} set to use it.`,
          fix: `Turn ${label.toLowerCase()} on for the notifications you want to receive that way in your notification settings.`,
          data: { method, enabledTemplateTypeCount, templateTypeCount }
        })
      );
    }

    return issues;
  }

  // the opt-out flags are reported with the account findings, so only the method's own decision is evaluated here
  const { decisions } = resolveNotificationUidRecipientDelivery({
    notificationTemplateType,
    explicitOptIn,
    forcedDeliveryMethods: explicitOptIn?.forcedDeliveryMethods,
    templateTypeDeliveryMethods: explicitOptIn ? notificationTemplateTypeInfoDeliveryMethods(explicitOptIn) : undefined,
    notificationUser: { gc, dc, x: [], tso }
  });
  const decision = decisions[method];

  if (!decision.send) {
    if (decision.source === NotificationDeliveryMethodDecisionSource.CONFIG && decision.configIndex === 0) {
      issues.push(
        notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.METHOD_DISABLED_GLOBALLY, NotificationHealthCheckStatus.ERROR, {
          message: `${label} is switched off for you across every notification, which overrides all other settings.`,
          fix: `Turn ${label.toLowerCase()} back on in your notification settings.`,
          data: { method, notificationTemplateType, scope: 'global' }
        })
      );
    } else if (decision.source === NotificationDeliveryMethodDecisionSource.CONFIG) {
      issues.push(
        notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.METHOD_DISABLED_FOR_TEMPLATE, NotificationHealthCheckStatus.WARNING, {
          message: `${label} is switched off in your default settings for this kind of notification.`,
          fix: `Turn ${label.toLowerCase()} back on for this notification type.`,
          data: { method, notificationTemplateType, scope: 'default' }
        })
      );
    } else if (decision.source === NotificationDeliveryMethodDecisionSource.DEFAULT) {
      issues.push(
        notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.METHOD_DISABLED_FOR_TEMPLATE, NotificationHealthCheckStatus.WARNING, {
          message: `${label} is only sent for this kind of notification to people who have turned it on for it, and you have not.`,
          fix: `Turn ${label.toLowerCase()} on for this notification type in your notification settings.`,
          data: { method, notificationTemplateType, requiresExplicitOptIn: true }
        })
      );
    }
  }

  return issues;
}

interface CountNotificationDeliveryMethodTemplateTypesInput {
  readonly method: NotificationDeliveryMethod;
  readonly notificationUser: Pick<NotificationUser, 'gc' | 'dc' | 'bc'>;
  readonly templateTypes: NotificationHealthCheckTemplateTypeOptIn[];
}

/**
 * How many of the counted template types send a delivery method to the user.
 */
interface NotificationDeliveryMethodTemplateTypeCounts {
  /**
   * How many of the template types that can be sent by the method send it to the user.
   */
  readonly enabledTemplateTypeCount: number;
  /**
   * How many of the template types can be sent by the method at all.
   */
  readonly templateTypeCount: number;
}

/**
 * Counts how many of the template types send the delivery method to the user, either directly (`gc`, then `dc`) or through one of
 * their active subscriptions (`gc`, then the subscription's config), out of the template types that can be sent by the method.
 *
 * A forced delivery method always counts as on. The method being switched off account-wide (`gc.dm`, `dc.dm`) and the user's opt-outs
 * are not applied, since they are reported separately.
 *
 * @param input - The method, the user and the template types to count.
 * @returns The number of template types that send the method, and the number that can be sent by it.
 */
function countNotificationDeliveryMethodTemplateTypes(input: CountNotificationDeliveryMethodTemplateTypesInput): NotificationDeliveryMethodTemplateTypeCounts {
  const { method, notificationUser, templateTypes } = input;
  const { gc, dc, bc } = notificationUser;
  const scopeConfigs = [dc, ...bc.filter((x) => !x.rm && isActiveNotificationBoxRecipient(x))];
  const methodTemplateTypes = templateTypes.filter((x) => x.deliveryMethods == null || x.deliveryMethods.includes(method));

  const enabledTemplateTypeCount = methodTemplateTypes.filter(({ notificationTemplateType, explicitOptIn }) => {
    const forcedDeliveryMethods = notificationHealthCheckForcedDeliveryMethods(explicitOptIn);
    const gcConfig = effectiveNotificationBoxRecipientTemplateConfigWithoutDeliveryMethods(gc.c?.[notificationTemplateType], forcedDeliveryMethods);
    return scopeConfigs.some((scopeConfig) => resolveNotificationDeliveryMethodDecisions({ configs: [gcConfig, effectiveNotificationBoxRecipientTemplateConfigWithoutDeliveryMethods(scopeConfig.c?.[notificationTemplateType], forcedDeliveryMethods)], explicitOptIn })[method].send);
  }).length;

  return { enabledTemplateTypeCount, templateTypeCount: methodTemplateTypes.length };
}

// MARK: Subscription Checks
interface InspectNotificationUserSubscriptionsInput {
  readonly notificationUser: NotificationUser;
  readonly notificationBoxCollection: NotificationServerActionsContext['notificationBoxCollection'];
  readonly notificationTemplateType: NotificationTemplateType;
  readonly explicitOptIn: Maybe<NotificationHealthCheckExplicitOptIn>;
}

interface InspectNotificationUserSubscriptionsResult {
  /**
   * Findings that apply regardless of delivery method.
   */
  readonly sharedIssues: NotificationHealthCheckIssue[];
  /**
   * Findings scoped to a single delivery method.
   */
  readonly issuesByMethod: Map<NotificationDeliveryMethod, NotificationHealthCheckIssue[]>;
}

/**
 * Inspects the user's notification box subscriptions.
 *
 * This catches the failure modes that live between the user's own settings and the boxes that actually
 * drive delivery: a config that never synced across, a box that was never initialized, or a recipient
 * entry that was disabled or excluded on the box side.
 *
 * @param input - The user, the notification box collection, and the template type being evaluated.
 * @returns The account-wide findings plus any findings scoped to a single delivery method.
 */
async function inspectNotificationUserSubscriptions(input: InspectNotificationUserSubscriptionsInput): Promise<InspectNotificationUserSubscriptionsResult> {
  const { notificationUser, notificationBoxCollection, notificationTemplateType, explicitOptIn } = input;
  const { uid, bc, ns, gc } = notificationUser;

  const sharedIssues: NotificationHealthCheckIssue[] = [];
  const issuesByMethod = new Map<NotificationDeliveryMethod, NotificationHealthCheckIssue[]>();

  if (ns) {
    sharedIssues.push(notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.NEEDS_CONFIG_SYNC, NotificationHealthCheckStatus.WARNING, { message: 'Your notification settings have not finished saving everywhere yet.', fix: 'This usually clears itself within a few minutes. Re-run this check to confirm.' }));
  }

  const activeConfigs = bc.filter((x) => !x.rm);
  const configsToInspect = takeFront(activeConfigs, DEFAULT_MAX_NOTIFICATION_BOXES_TO_INSPECT_PER_HEALTH_CHECK);

  if (!configsToInspect.length) {
    return { sharedIssues, issuesByMethod };
  }

  const documentAccessor = notificationBoxCollection.documentAccessor();
  const boxPairs = await Promise.all(
    configsToInspect.map(async (config) => {
      const box = await documentAccessor
        .loadDocumentForId(config.nb)
        .snapshotData()
        .catch(() => undefined);
      return { config, box };
    })
  );

  const uninitializedBoxIds: NotificationBoxId[] = [];
  const invalidBoxIds: NotificationBoxId[] = [];
  const unsyncedBoxIds: NotificationBoxId[] = [];
  const disabledBoxIdsByMethod = new Map<NotificationDeliveryMethod, NotificationBoxId[]>();

  boxPairs.forEach(({ config, box }) => {
    if (!box) {
      return; // a box that has never been created simply has nothing to send
    }

    if (box.fi) {
      invalidBoxIds.push(config.nb);
    } else if (box.s) {
      uninitializedBoxIds.push(config.nb);
    }

    const boxRecipient = box.r.find((x) => x.uid === uid);

    if (!boxRecipient || config.ns) {
      unsyncedBoxIds.push(config.nb);
    }

    collectDisabledMethodsForBoxRecipient({ boxRecipient, config, gc, notificationTemplateType, explicitOptIn }).forEach((method) => {
      const existing = disabledBoxIdsByMethod.get(method) ?? [];
      existing.push(config.nb);
      disabledBoxIdsByMethod.set(method, existing);
    });
  });

  if (invalidBoxIds.length) {
    sharedIssues.push(
      notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.SUBSCRIPTION_BROKEN, NotificationHealthCheckStatus.ERROR, {
        message: `${invalidBoxIds.length} of your subscriptions are broken and will not send notifications.`,
        fix: 'Contact support with this report so the subscription can be repaired.',
        data: { notificationBoxIds: invalidBoxIds }
      })
    );
  }

  if (uninitializedBoxIds.length) {
    sharedIssues.push(
      notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.SUBSCRIPTION_NOT_READY, NotificationHealthCheckStatus.WARNING, {
        message: `${uninitializedBoxIds.length} of your subscriptions are still being set up, so their notifications are delayed.`,
        fix: 'This usually clears itself within a few minutes.',
        data: { notificationBoxIds: uninitializedBoxIds }
      })
    );
  }

  if (unsyncedBoxIds.length) {
    sharedIssues.push(
      notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.NEEDS_CONFIG_SYNC, NotificationHealthCheckStatus.WARNING, {
        message: `Your settings for ${unsyncedBoxIds.length} subscription${unsyncedBoxIds.length === 1 ? '' : 's'} have not been applied yet.`,
        fix: 'Re-run this check in a few minutes. If it persists, contact support with this report.',
        data: { notificationBoxIds: unsyncedBoxIds }
      })
    );
  }

  disabledBoxIdsByMethod.forEach((notificationBoxIds, method) => {
    issuesByMethod.set(method, [
      notificationHealthCheckIssue(KnownNotificationHealthCheckIssueCode.METHOD_DISABLED_FOR_BOX, NotificationHealthCheckStatus.WARNING, {
        message: `This delivery method is switched off for ${notificationBoxIds.length} of your subscriptions.`,
        fix: 'Check the per-subscription settings in your notification settings.',
        data: { method, notificationBoxIds }
      })
    ]);
  });

  return { sharedIssues, issuesByMethod };
}

interface CollectDisabledMethodsForBoxRecipientInput {
  readonly boxRecipient: Maybe<NotificationBoxRecipient>;
  readonly config: NotificationUserNotificationBoxRecipientConfig;
  readonly gc: NotificationUser['gc'];
  readonly notificationTemplateType: NotificationTemplateType;
  readonly explicitOptIn: Maybe<NotificationHealthCheckExplicitOptIn>;
}

/**
 * Determines which delivery methods are switched off for a user within a single notification box.
 *
 * Reads the box's own recipient entry when present, since that is what the send pipeline consults,
 * and falls back to the user's mirrored config otherwise. Only methods the box entry decides are
 * reported: a method the user's global config sets overrides the box entry at send time.
 *
 * @param input - The box's recipient entry, the user's mirrored config, their global config, and the template type.
 * @returns The delivery methods switched off for the user in this box.
 */
function collectDisabledMethodsForBoxRecipient(input: CollectDisabledMethodsForBoxRecipientInput): NotificationDeliveryMethod[] {
  const { boxRecipient, config, gc, notificationTemplateType, explicitOptIn } = input;
  const effectiveRecipient = boxRecipient ?? config;

  // a flagged or excluded recipient receives nothing at all from this box, which is reported
  // separately rather than as a per-method finding
  if (effectiveRecipient.f || effectiveRecipient.x) {
    return [];
  }

  const forcedDeliveryMethods = notificationHealthCheckForcedDeliveryMethods(explicitOptIn);
  const decisions = resolveNotificationDeliveryMethodDecisions({
    configs: [effectiveNotificationBoxRecipientTemplateConfigWithoutDeliveryMethods(gc.c?.[notificationTemplateType], forcedDeliveryMethods), effectiveNotificationBoxRecipientTemplateConfigWithoutDeliveryMethods(effectiveRecipient.c?.[notificationTemplateType], forcedDeliveryMethods)],
    explicitOptIn
  });

  return ALL_NOTIFICATION_DELIVERY_METHODS.filter((method) => {
    const decision = decisions[method];
    return !decision.send && decision.source === NotificationDeliveryMethodDecisionSource.CONFIG && decision.configIndex === 1;
  });
}

/**
 * The message and fix for a delivery method with no destination.
 *
 * @param method - The delivery method.
 * @param label - The method's label.
 * @returns The issue content.
 */
function noDeliveryTargetIssueContent(method: NotificationDeliveryMethod, label: string): { readonly message: string; readonly fix: string } {
  let result: { readonly message: string; readonly fix: string };

  switch (method) {
    case NotificationDeliveryMethod.EMAIL:
      result = { message: `There is no ${label.toLowerCase()} destination on your account, so nothing can be delivered.`, fix: 'Add an email address to your account.' };
      break;
    case NotificationDeliveryMethod.PUSH:
      result = { message: "Push notifications aren't turned on for any of your devices.", fix: 'Turn them on from the device you want them on.' };
      break;
    default:
      result = { message: `There is no ${label.toLowerCase()} destination on your account, so nothing can be delivered.`, fix: 'Add a phone number to your notification settings.' };
      break;
  }

  return result;
}

/**
 * Input for {@link notificationHealthCheckAcknowledgesPendingProbe}.
 */
interface NotificationHealthCheckAcknowledgesPendingProbeInput {
  readonly healthCheck: Maybe<NotificationHealthCheck>;
  readonly methods: Maybe<NotificationDeliveryMethod[]>;
  readonly acknowledgedProbeIds: Maybe<string[]>;
}

/**
 * Whether the acknowledged probe ids name the pending probe of one of the requested methods (every method when none are requested).
 *
 * @param input - The stored check, the requested methods and the acknowledged ids.
 * @returns True when a pending probe is acknowledged.
 */
function notificationHealthCheckAcknowledgesPendingProbe(input: NotificationHealthCheckAcknowledgesPendingProbeInput): boolean {
  const { healthCheck, methods, acknowledgedProbeIds } = input;
  let result = false;

  if (healthCheck && acknowledgedProbeIds?.length) {
    const acknowledged = new Set(acknowledgedProbeIds);
    const requested = methods?.length ? new Set(methods) : undefined;
    result = healthCheck.m.some((x) => (requested == null || requested.has(x.me)) && isPendingNotificationHealthCheckProbe(x.pr) && x.pr?.id != null && x.pr.id !== '' && acknowledged.has(x.pr.id));
  }

  return result;
}

/**
 * True if the issue code describes a delivery probe rather than a configuration finding.
 *
 * @param code - The issue code to test.
 * @returns True if the code is one of the probe lifecycle codes.
 */
function isProbeIssueCode(code: string): boolean {
  return PROBE_NOTIFICATION_HEALTH_CHECK_ISSUE_CODES.has(code);
}

// MARK: Internal
/**
 * The module's private checks, exposed only so they can be unit tested without a full {@link NotificationServerActionsContext}.
 *
 * Not part of the public API.
 *
 * @internal
 */
export const NOTIFICATION_HEALTH_CHECK_INTERNAL = {
  buildNotificationDeliveryMethodContexts,
  notificationDeliveryMethodConfigIssues,
  countNotificationDeliveryMethodTemplateTypes,
  notificationHealthCheckTemplateTypeScope,
  notificationHealthCheckSendsMethod,
  collectDisabledMethodsForBoxRecipient
} as const;
