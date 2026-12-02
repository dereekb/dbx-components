/**
 * @module notification.api.error
 *
 * Error code constants thrown by the notification server action service.
 * These codes are returned in Firebase function error responses for client-side handling.
 */

/**
 * Thrown when a notification creation request is missing a required ID.
 */
export const CREATE_NOTIFICATION_ID_REQUIRED_ERROR_CODE = 'CREATE_NOTIFICATION_ID_REQUIRED';

/**
 * Thrown when attempting to initialize a NotificationBox or NotificationSummary that is already initialized.
 */
export const NOTIFICATION_MODEL_ALREADY_INITIALIZED_ERROR_CODE = 'NOTIFICATION_MODEL_ALREADY_INITIALIZED';

/**
 * Thrown when the target NotificationBox does not exist.
 */
export const NOTIFICATION_BOX_DOES_NOT_EXIST_ERROR_CODE = 'NOTIFICATION_BOX_DOES_NOT_EXIST';

/**
 * Thrown when attempting to create a NotificationBox for a model that already has one.
 */
export const NOTIFICATION_BOX_EXISTS_FOR_MODEL_ERROR_CODE = 'NOTIFICATION_BOX_EXISTS_FOR_MODEL';

/**
 * Thrown when the target recipient does not exist in the NotificationBox.
 */
export const NOTIFICATION_BOX_RECIPIENT_DOES_NOT_EXIST_ERROR_CODE = 'NOTIFICATION_BOX_RECIPIENT_DOES_NOT_EXIST';

/**
 * Thrown when an exclusion target is invalid (e.g., user not associated with the box).
 */
export const NOTIFICATION_BOX_EXCLUSION_TARGET_INVALID_ERROR_CODE = 'NOTIFICATION_BOX_EXCLUSION_TARGET_INVALID';

/**
 * Thrown when the UID provided for NotificationUser creation is invalid.
 */
export const NOTIFICATION_USER_INVALID_UID_FOR_CREATE_ERROR_CODE = 'NOTIFICATION_USER_INVALID_UID_FOR_CREATE';

/**
 * Thrown when attempting to add a user who has blocked themselves from being added as a recipient.
 */
export const NOTIFICATION_USER_BLOCKED_FROM_BEING_ADD_TO_RECIPIENTS_ERROR_CODE = 'NOTIFICATION_USER_BLOCKED_FROM_BEING_ADD_TO_RECIPIENTS';

/**
 * Thrown when attempting to update a recipient config that is locked by the user.
 */
export const NOTIFICATION_USER_LOCKED_CONFIG_FROM_BEING_UPDATED_ERROR_CODE = 'NOTIFICATION_USER_LOCKED_CONFIG_FROM_BEING_UPDATED';

/**
 * Thrown when a NotificationUser health check is run again before its throttle window has passed.
 */
export const NOTIFICATION_USER_HEALTH_CHECK_THROTTLED_ERROR_CODE = 'NOTIFICATION_USER_HEALTH_CHECK_THROTTLED';

/**
 * Thrown when a NotificationUser health check test message is dispatched again before its throttle
 * window has passed. Tracked separately from the run throttle, since a probe sends a real message.
 */
export const NOTIFICATION_USER_HEALTH_CHECK_PROBE_THROTTLED_ERROR_CODE = 'NOTIFICATION_USER_HEALTH_CHECK_PROBE_THROTTLED';

/**
 * Thrown when a NotificationUser health check's pending probes are verified again before its throttle
 * window has passed. Tracked separately from the run throttle: verifying an in-flight test message is
 * cheap and meant to be polled, so it neither answers to nor consumes the user's run allowance.
 */
export const NOTIFICATION_USER_HEALTH_CHECK_VERIFY_THROTTLED_ERROR_CODE = 'NOTIFICATION_USER_HEALTH_CHECK_VERIFY_THROTTLED';

/**
 * Thrown when a NotificationUser health check autofix asks for an issue that cannot be fixed: it is not on
 * the stored health check, it is not marked fixable, or the delivery method's provider has no autofix.
 */
export const NOTIFICATION_USER_HEALTH_CHECK_AUTOFIX_UNAVAILABLE_ERROR_CODE = 'NOTIFICATION_USER_HEALTH_CHECK_AUTOFIX_UNAVAILABLE';

/**
 * Thrown when a NotificationUser health check autofix asks for an issue whose autofix is
 * {@link NotificationHealthCheckIssueAutofixType.EXPLICIT} without setting `allowExplicitAutofix`.
 */
export const NOTIFICATION_USER_HEALTH_CHECK_AUTOFIX_NOT_ALLOWED_ERROR_CODE = 'NOTIFICATION_USER_HEALTH_CHECK_AUTOFIX_NOT_ALLOWED';

/**
 * Thrown when a NotificationTaskBot or one of its entries does not exist.
 */
export const NOTIFICATION_TASK_BOT_ENTRY_DOES_NOT_EXIST_ERROR_CODE = 'NOTIFICATION_TASK_BOT_ENTRY_DOES_NOT_EXIST';

/**
 * Thrown when a NotificationTaskBot entry is asked to run while it is disabled or paused. A FORCED run is the one
 * exception: it resumes an entry paused with the `'failed'` reason and runs it.
 */
export const NOTIFICATION_TASK_BOT_ENTRY_NOT_RUNNABLE_ERROR_CODE = 'NOTIFICATION_TASK_BOT_ENTRY_NOT_RUNNABLE';

/**
 * Thrown when a NotificationTaskBot entry is asked to run or resume while the bot's owner has opted out of its script
 * group. Only the owner can undo an opt-out.
 */
export const NOTIFICATION_TASK_BOT_ENTRY_OPTED_OUT_ERROR_CODE = 'NOTIFICATION_TASK_BOT_ENTRY_OPTED_OUT';

/**
 * Thrown when a NotificationTaskBot opt-out update names a group the owner can't change: one not listed by
 * `read:optOuts`, or a group that appears in both the opt-out and the opt-in lists.
 */
export const NOTIFICATION_TASK_BOT_OPT_OUT_NOT_ALLOWED_ERROR_CODE = 'NOTIFICATION_TASK_BOT_OPT_OUT_NOT_ALLOWED';

/**
 * Thrown when someone other than the bot's owner tries to change a NotificationTaskBot's opt-outs. Admins included: an
 * admin has no way to undo an owner's opt-out, so only the owner may change it, in both directions.
 */
export const NOTIFICATION_TASK_BOT_OPT_OUT_REQUIRES_OWNER_ERROR_CODE = 'NOTIFICATION_TASK_BOT_OPT_OUT_REQUIRES_OWNER';

/**
 * Thrown when `update:entry` patches the data of an entry whose script accepts no data patches, because its
 * `NotificationTaskBotScriptConfig` sets no `dataType` (or the script is not registered).
 */
export const NOTIFICATION_TASK_BOT_ENTRY_DATA_PATCH_NOT_ALLOWED_ERROR_CODE = 'NOTIFICATION_TASK_BOT_ENTRY_DATA_PATCH_NOT_ALLOWED';

/**
 * Thrown when `update:entry` patches an entry's data and the data after the patch does not satisfy the script's
 * `dataType`. The message lists the problems.
 */
export const NOTIFICATION_TASK_BOT_ENTRY_DATA_PATCH_INVALID_ERROR_CODE = 'NOTIFICATION_TASK_BOT_ENTRY_DATA_PATCH_INVALID';

/**
 * Thrown when a push device is registered or refreshed for any user but the caller. Push devices are self-only, admins included,
 * so a browser can't be bound to another user.
 */
export const NOTIFICATION_USER_PUSH_DEVICE_NOT_SELF_ERROR_CODE = 'NOTIFICATION_USER_PUSH_DEVICE_NOT_SELF';

/**
 * Thrown when a push device to refresh does not exist or belongs to another user. The browser registers again.
 */
export const NOTIFICATION_USER_PUSH_DEVICE_NOT_FOUND_ERROR_CODE = 'NOTIFICATION_USER_PUSH_DEVICE_NOT_FOUND';

/**
 * Thrown when a push device is registered but the server has no push send service configured.
 */
export const NOTIFICATION_PUSH_NOT_CONFIGURED_ERROR_CODE = 'NOTIFICATION_PUSH_NOT_CONFIGURED';
