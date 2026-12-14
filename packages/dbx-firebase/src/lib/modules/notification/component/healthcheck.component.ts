import { Component, computed, inject, input, type TemplateRef } from '@angular/core';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { type Maybe } from '@dereekb/util';
import { DbxColorDirective, DbxContentPitDirective, DbxIconTileComponent, DbxTextColorDirective } from '@dereekb/dbx-web';
import { KnownNotificationHealthCheckIssueCode, NotificationDeliveryMethod, type NotificationDeliveryMethodMap, type NotificationHealthCheck, type NotificationHealthCheckOutOfDateReason } from '@dereekb/firebase';
import { DbxFirebaseNotificationHealthCheckPresentationService } from '../service/healthcheck.presentation.service';
import { type DbxFirebaseNotificationHealthCheckTargetLabelFunction, DEFAULT_NOTIFICATION_HEALTH_CHECK_OUT_OF_DATE_MESSAGES } from '../service/healthcheck.presentation';
import { DbxFirebaseNotificationHealthCheckIssueComponent } from './healthcheck.issue.component';
import { type DbxFirebaseNotificationHealthCheckIssueAutofixActionMap, type DbxFirebaseNotificationHealthCheckMethodProbeActionConfig, DbxFirebaseNotificationHealthCheckMethodComponent } from './healthcheck.method.component';

/**
 * The test message action to offer in each delivery method's section, keyed by method.
 *
 * A method with no entry gets no test message action, as does a method the check reports as not
 * probe-capable.
 */
export type DbxFirebaseNotificationHealthCheckProbeActionMap = NotificationDeliveryMethodMap<Maybe<DbxFirebaseNotificationHealthCheckMethodProbeActionConfig>>;

/**
 * The automatic fixes to offer in each delivery method's section, keyed by method and then issue code.
 *
 * Account-wide findings belong to no delivery method, so they are never offered a fix.
 */
export type DbxFirebaseNotificationHealthCheckAutofixActionMap = NotificationDeliveryMethodMap<Maybe<DbxFirebaseNotificationHealthCheckIssueAutofixActionMap>>;

/**
 * Delivery methods this report never renders a section for, whatever the check says about them.
 *
 * The in-app summary channel is the app's own notification page, so the user is looking at the delivery
 * target while they read the report — there is nothing a section could tell them that the page does not
 * already show. The server has no health check service for it either, so it can currently only report
 * "Not Checked", which reads as a broken channel next to a working inbox.
 *
 * The server still checks and stores the method, so an API/callModel consumer keeps the result. Drop the
 * entry here to bring the section back if the server starts contributing findings worth acting on.
 */
const HIDDEN_NOTIFICATION_DELIVERY_METHODS: ReadonlySet<NotificationDeliveryMethod> = new Set([NotificationDeliveryMethod.NOTIFICATION_SUMMARY]);

/**
 * Renders a whole {@link NotificationHealthCheck}: the rolled-up status, then one section per delivery
 * method that this system can actually send through.
 *
 * This is the inlineable report — it takes the check as an input and injects nothing beyond the
 * presentation registry, so it can be dropped anywhere a check is already in hand (a settings page, a
 * dialog, an admin view). The per-method test message actions are an input for the same reason: the
 * report renders them, whoever owns the store supplies them.
 *
 * The view is client-facing, so it shows only what the user can act on. The account-wide findings
 * (`is`) lead, because they are frequently the whole answer and no method section repeats them — a
 * global opt-out or a disabled account leaves every method looking correctly configured. Any method
 * the system has no send service for, and the methods in
 * {@link HIDDEN_NOTIFICATION_DELIVERY_METHODS}, are left out — both remain on the check itself for an
 * API/callModel consumer.
 */
@Component({
  selector: 'dbx-firebase-notification-healthcheck',
  template: `
    @if (healthCheck(); as healthCheckValue) {
      <div class="dbx-flex-bar dbx-pb3">
        <dbx-icon-tile class="dbx-icon-spacer" [icon]="statusIconSignal()" [dbxColor]="statusColorSignal()" [dbxColorTone]="18"></dbx-icon-tile>
        <div class="dbx-flex-fill">
          <div class="dbx-text-label-medium dbx-uppercase dbx-tracked-wide dbx-hint">Notification Delivery</div>
          <div class="dbx-text-title-large">{{ statusLabelSignal() }}</div>
          <div class="dbx-text-body-small dbx-hint">Last checked {{ healthCheckValue.at | date: 'medium' }}</div>
          @if (outOfDateMessageSignal(); as outOfDateMessage) {
            <div class="dbx-text-body-small dbx-pt1" [dbxTextColor]="'warn'">{{ outOfDateMessage }}</div>
          }
        </div>
        @if (headerActionTemplate(); as headerActionTemplateValue) {
          <div class="dbx-firebase-notification-healthcheck-header-action">
            <ng-container *ngTemplateOutlet="headerActionTemplateValue"></ng-container>
          </div>
        }
      </div>

      @if (accountIssuesSignal().length) {
        <dbx-content-pit class="dbx-mb3">
          <div class="dbx-text-label-medium dbx-uppercase dbx-tracked-wide dbx-hint">Your Account</div>
          @for (issue of accountIssuesSignal(); track $index) {
            <div class="dbx-pt2">
              <dbx-firebase-notification-healthcheck-issue [issue]="issue" [showDetails]="showIssueDetails()"></dbx-firebase-notification-healthcheck-issue>
            </div>
          }
        </dbx-content-pit>
      }

      @for (methodSection of methodSectionsSignal(); track methodSection.result.me) {
        <dbx-content-pit class="dbx-mb3">
          <dbx-firebase-notification-healthcheck-method
            [result]="methodSection.result"
            [probeAction]="methodSection.probeAction"
            [currentTargets]="currentTargets()"
            [targetLabel]="targetLabel()"
            [showIssueDetails]="showIssueDetails()"
            [autofixActions]="methodSection.autofixActions"></dbx-firebase-notification-healthcheck-method>
          @if (methodSection.footerTemplate; as footerTemplate) {
            <div class="dbx-pt3 dbx-firebase-notification-healthcheck-method-footer">
              <ng-container *ngTemplateOutlet="footerTemplate"></ng-container>
            </div>
          }
        </dbx-content-pit>
      }
    }
  `,
  host: {
    class: 'd-block dbx-firebase-notification-healthcheck'
  },
  imports: [DatePipe, NgTemplateOutlet, DbxColorDirective, DbxContentPitDirective, DbxIconTileComponent, DbxTextColorDirective, DbxFirebaseNotificationHealthCheckIssueComponent, DbxFirebaseNotificationHealthCheckMethodComponent]
})
export class DbxFirebaseNotificationHealthCheckComponent {
  private readonly _presentationService = inject(DbxFirebaseNotificationHealthCheckPresentationService);

  readonly healthCheck = input<Maybe<NotificationHealthCheck>>();

  /**
   * The test message action to offer in each method's section, keyed by delivery method.
   *
   * Left unset the report is read-only, which is what an admin or historical view wants.
   */
  readonly probeActions = input<Maybe<DbxFirebaseNotificationHealthCheckProbeActionMap>>();

  /**
   * Where each method delivers to now, so a section can show a destination that changed since the check was run. See
   * {@link DbxFirebaseNotificationHealthCheckMethodComponent.currentTargets}.
   *
   * Left unset each section shows the destination the check delivered to.
   */
  readonly currentTargets = input<Maybe<NotificationDeliveryMethodMap<Maybe<string>>>>();

  /**
   * Whether each finding renders its structured detail, for an admin reviewing someone's delivery.
   *
   * Left unset the report shows only what the user can act on.
   */
  readonly showIssueDetails = input<Maybe<boolean>>();

  /**
   * Turns each method's raw target into readable text. See {@link DbxFirebaseNotificationHealthCheckMethodComponent.targetLabel}.
   */
  readonly targetLabel = input<Maybe<DbxFirebaseNotificationHealthCheckTargetLabelFunction>>();

  /**
   * The automatic fixes to offer in each method's section, keyed by delivery method and then issue code.
   *
   * Left unset no fixes are offered, which is what a user-facing report wants: a fix is an admin action.
   */
  readonly autofixActions = input<Maybe<DbxFirebaseNotificationHealthCheckAutofixActionMap>>();

  /**
   * Why the check no longer reflects the user's current state, if it does not. Shown as a notice under "Last checked".
   *
   * Left unset the report reads as current, which is what an admin or historical view without the live user wants.
   */
  readonly outOfDateReason = input<Maybe<NotificationHealthCheckOutOfDateReason>>();

  /**
   * Rendered at the right end of the report's header, aligned with the status and "Last checked", such as the "Run Check" button.
   *
   * A template rather than projected content, so its owner can render the same declaration in more than one place.
   */
  readonly headerActionTemplate = input<Maybe<TemplateRef<unknown>>>();

  /**
   * Rendered at the end of a delivery method's section, inside its pit, keyed by method. Such as the push devices below the push findings.
   *
   * A method whose section is not shown does not render its template.
   */
  readonly methodFooterTemplates = input<Maybe<NotificationDeliveryMethodMap<TemplateRef<unknown>>>>();

  readonly outOfDateMessageSignal = computed(() => {
    const reason = this.outOfDateReason();
    return reason ? DEFAULT_NOTIFICATION_HEALTH_CHECK_OUT_OF_DATE_MESSAGES[reason] : undefined;
  });

  /**
   * The account-wide findings, which apply however each individual method is configured.
   *
   * Shown in full rather than filtered: unlike a method section there is no "this channel is off"
   * noise here, and an account-level finding is often the only explanation the report has — a global
   * opt-out, a disabled account, or an unreadable auth record leaves every method looking fine.
   */
  readonly accountIssuesSignal = computed(() => this.healthCheck()?.is ?? []);

  readonly statusColorSignal = computed(() => {
    const status = this.healthCheck()?.s;
    return status ? this._presentationService.colorForStatus(status) : 'grey';
  });

  readonly statusIconSignal = computed(() => {
    const status = this.healthCheck()?.s;
    return status ? this._presentationService.iconForStatus(status) : 'help';
  });

  readonly statusLabelSignal = computed(() => {
    const status = this.healthCheck()?.s;
    return status ? this._presentationService.labelForStatus(status) : '';
  });

  /**
   * The method results worth showing the user.
   *
   * A method the server has no send service for is not something the user can do anything about, so it
   * is dropped rather than rendered as a "Not Checked" section, as is any method this report does not
   * render at all — see {@link HIDDEN_NOTIFICATION_DELIVERY_METHODS}.
   */
  readonly methodResultsSignal = computed(() => (this.healthCheck()?.m ?? []).filter((result) => !HIDDEN_NOTIFICATION_DELIVERY_METHODS.has(result.me) && !result.is.some((issue) => issue.c === KnownNotificationHealthCheckIssueCode.SEND_SERVICE_NOT_CONFIGURED)));

  /**
   * Each method section to render, paired with the test message action for its method.
   *
   * Paired up here rather than indexed in the template so the map lookup stays out of the view.
   */
  readonly methodSectionsSignal = computed(() => {
    const probeActions = this.probeActions();
    const autofixActions = this.autofixActions();
    const footerTemplates = this.methodFooterTemplates();
    return this.methodResultsSignal().map((result) => ({ result, probeAction: probeActions?.[result.me], autofixActions: autofixActions?.[result.me], footerTemplate: footerTemplates?.[result.me] }));
  });
}
