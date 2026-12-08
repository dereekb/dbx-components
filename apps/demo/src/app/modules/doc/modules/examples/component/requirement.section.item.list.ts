import { type Type } from '@angular/core';
import { type DbxListSectionsFactory, type DbxListTitleGroupData, type DbxListTitleGroupTitleDelegate, type DbxThemeColor, type DbxValueAsListItem, dbxListSectionsFactory } from '@dereekb/dbx-web';
import { type Maybe } from '@dereekb/util';

/**
 * Section a requirement is listed under. `other` collects requirements that have no section.
 */
export type RequirementSectionKey = 'paperwork' | 'clearances' | 'fingerprints' | 'training' | 'physical' | 'after_hire' | 'other';

/**
 * Status of a requirement.
 *
 * - `action_required` — the user has to fix something (for example a rejected upload).
 * - `in_progress` — started but not done.
 * - `not_started` — not started yet.
 * - `handled` — completed for the user; counts as done.
 * - `complete` — done.
 */
export type RequirementStatus = 'action_required' | 'in_progress' | 'not_started' | 'handled' | 'complete';

export interface RequirementSectionItemValue {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /**
   * Section the requirement belongs to. Requirements without a section go to the "Other" section.
   */
  readonly section?: Maybe<RequirementSectionKey>;
  readonly status: RequirementStatus;
}

export type RequirementSectionItemValueWithSelection = DbxValueAsListItem<RequirementSectionItemValue>;

// MARK: Sections
export interface RequirementSectionData {
  readonly title: string;
  readonly hint: string;
  readonly icon?: Maybe<string>;
  readonly sort: number;
}

export const REQUIREMENT_SECTION_DATA: Record<RequirementSectionKey, RequirementSectionData> = {
  paperwork: { title: 'Paperwork', hint: 'Online · about 15 min', icon: 'description', sort: 0 },
  clearances: { title: 'Clearances', hint: 'Online · 1–2 weeks to process', icon: 'verified_user', sort: 1 },
  fingerprints: { title: 'Fingerprints', hint: 'In person · about 30 min', icon: 'fingerprint', sort: 2 },
  training: { title: 'Training', hint: 'Online · about 3 hours', icon: 'school', sort: 3 },
  physical: { title: 'Physical', hint: 'Doctor visit · about 1 hour', icon: 'medical_services', sort: 4 },
  after_hire: { title: 'After hire', hint: 'Due within 30 days of your start date', icon: 'event_available', sort: 5 },
  other: { title: 'Other', hint: 'Extra requirements for your placement', icon: 'more_horiz', sort: 6 }
};

/**
 * Whether the requirement counts as done. Requirements handled for the user count as done.
 *
 * @param value - The requirement.
 * @returns True when the requirement is complete or handled.
 */
export function isRequirementDone(value: Pick<RequirementSectionItemValue, 'status'>): boolean {
  return value.status === 'complete' || value.status === 'handled';
}

/**
 * Section key of the requirement, falling back to `other`.
 *
 * @param value - The requirement.
 * @returns The section key used to place the requirement.
 */
export function requirementSectionKey(value: RequirementSectionItemValue): RequirementSectionKey {
  return value.section ?? 'other';
}

// MARK: Status Groups
export interface RequirementStatusData {
  readonly title: string;
  readonly color: DbxThemeColor;
  readonly sort: number;
}

export const REQUIREMENT_STATUS_DATA: Record<RequirementStatus, RequirementStatusData> = {
  action_required: { title: 'Action Required', color: 'warn', sort: 0 },
  in_progress: { title: 'In Progress', color: 'notice', sort: 1 },
  not_started: { title: 'Not Started', color: 'grey', sort: 2 },
  handled: { title: 'Handled for You', color: 'primary', sort: 3 },
  complete: { title: 'Complete', color: 'ok', sort: 4 }
};

export interface RequirementStatusGroupData extends DbxListTitleGroupData<RequirementStatus> {
  readonly sort: number;
}

/**
 * Groups requirements by status, titled with the number of requirements in each group. The headers use the `card` appearance.
 */
export const REQUIREMENT_STATUS_LIST_GROUP_DELEGATE: DbxListTitleGroupTitleDelegate<RequirementSectionItemValue, RequirementStatus, RequirementStatusGroupData> = {
  appearance: 'card',
  groupValueForItem: (item) => item.itemValue.status,
  dataForGroupValue: (value, items) => {
    const data = REQUIREMENT_STATUS_DATA[value];
    return { value, title: `${data.title} (${items.length})`, sort: data.sort };
  },
  sortGroupsByData: (a, b) => a.sort - b.sort
};

export interface RequirementSectionGroupData extends DbxListTitleGroupData<RequirementSectionKey> {
  readonly sort: number;
}

/**
 * Groups requirements by section on a standard list, drawn as outlined cards (`appearance: 'card'`). Each header shows the
 * section's title and hint, with an "X of Y done" detail at the right.
 */
export const REQUIREMENT_SECTION_CARD_LIST_GROUP_DELEGATE: DbxListTitleGroupTitleDelegate<RequirementSectionItemValue, RequirementSectionKey, RequirementSectionGroupData> = {
  appearance: 'card',
  groupValueForItem: (item) => requirementSectionKey(item.itemValue),
  dataForGroupValue: (value, items) => {
    const data = REQUIREMENT_SECTION_DATA[value];
    const done = items.filter((x) => isRequirementDone(x.itemValue)).length;
    return { value, title: data.title, hint: data.hint, detail: `${done} of ${items.length} done`, sort: data.sort };
  },
  sortGroupsByData: (a, b) => a.sort - b.sort
};

// MARK: Factory
export interface RequirementSectionsFactoryConfig {
  /**
   * Content component of each section. Receives the section's values through `injectDbxListSectionContentContext()`.
   */
  readonly contentComponentClass: Type<unknown>;
}

/**
 * Creates the sections factory of the requirements example. Create one per list so each section's content is created once.
 *
 * Each section's detail reads "X of Y completed", and only the first unfinished section (in sort order) starts expanded.
 *
 * @param config - The content component used for every section.
 * @returns Function that groups the requirements into sections.
 */
export function requirementSectionsFactory(config: RequirementSectionsFactoryConfig): DbxListSectionsFactory<RequirementSectionItemValue> {
  const { contentComponentClass } = config;
  let firstUnfinishedSectionKey: Maybe<RequirementSectionKey>;

  const factory = dbxListSectionsFactory<RequirementSectionItemValue, RequirementSectionKey>({
    sectionKeysForValue: (x) => x.section,
    otherSectionKey: 'other',
    sectionInfoForKey: (key, values) => {
      const data = REQUIREMENT_SECTION_DATA[key];
      const done = values.filter(isRequirementDone).length;
      return { title: data.title, hint: data.hint, detail: `${done} of ${values.length} completed`, expanded: key === firstUnfinishedSectionKey };
    },
    contentConfigForSection: () => ({ componentClass: contentComponentClass }),
    sortSections: (a, b) => REQUIREMENT_SECTION_DATA[a.key].sort - REQUIREMENT_SECTION_DATA[b.key].sort
  });

  return (values) => {
    const unfinishedKeys = values.filter((x) => !isRequirementDone(x)).map(requirementSectionKey);
    firstUnfinishedSectionKey = unfinishedKeys.sort((a, b) => REQUIREMENT_SECTION_DATA[a].sort - REQUIREMENT_SECTION_DATA[b].sort)[0];
    return factory(values);
  };
}

// MARK: Values
/**
 * Seed requirements with mixed statuses. One requirement has no section and goes to the "Other" section.
 *
 * @returns The seed requirements.
 */
export function makeRequirementSectionItemValues(): RequirementSectionItemValue[] {
  return [
    { id: 'tax-forms', section: 'paperwork', name: 'Tax forms', description: 'Fill out your federal and state withholding forms.', status: 'complete' },
    { id: 'direct-deposit', section: 'paperwork', name: 'Direct deposit', description: 'Add the bank account your pay goes to.', status: 'in_progress' },
    { id: 'employment-eligibility', section: 'paperwork', name: 'Employment eligibility', description: 'Confirm you can work in the US and upload your documents.', status: 'action_required' },
    { id: 'handbook', section: 'paperwork', name: 'Employee handbook', description: 'Read the handbook and sign the acknowledgment.', status: 'complete' },
    { id: 'background-check', section: 'clearances', name: 'Background check', description: 'Authorize the state background check.', status: 'not_started' },
    { id: 'child-abuse-clearance', section: 'clearances', name: 'Child abuse clearance', description: 'Apply for your child abuse history clearance.', status: 'not_started' },
    { id: 'federal-clearance', section: 'clearances', name: 'Federal clearance', description: 'Ordered for you once your fingerprints are taken.', status: 'handled' },
    { id: 'fingerprint-appointment', section: 'fingerprints', name: 'Fingerprint appointment', description: 'Book and attend a fingerprinting appointment.', status: 'not_started' },
    { id: 'safety-training', section: 'training', name: 'Workplace safety training', description: 'Complete the online safety course.', status: 'in_progress' },
    { id: 'reporter-training', section: 'training', name: 'Mandated reporter training', description: 'Complete the mandated reporter course and upload the certificate.', status: 'not_started' },
    { id: 'health-exam', section: 'physical', name: 'Health exam', description: 'Have a doctor fill out the health assessment form.', status: 'not_started' },
    { id: 'tb-test', section: 'physical', name: 'TB test', description: 'Upload a negative TB test result.', status: 'not_started' },
    { id: 'first-aid', section: 'after_hire', name: 'First aid / CPR', description: 'Get certified in pediatric first aid and CPR.', status: 'not_started' },
    { id: 'site-orientation', name: 'Site orientation', description: 'An extra requirement added for your placement. It has no section, so it is listed under "Other".', status: 'not_started' }
  ];
}
