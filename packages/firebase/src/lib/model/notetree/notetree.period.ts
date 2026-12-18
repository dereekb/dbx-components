import { type ArrayOrValue, type Maybe, type TimezoneString, UTC_TIMEZONE_STRING, asArray } from '@dereekb/util';
import { dateTimezoneUtcNormal, formatToISO8601DayStringForSystem, formatToISO8601DayStringForUTC, yearWeekCodeFactory } from '@dereekb/date';
import { type FirestoreModelId, FIRESTORE_COLLECTION_NAME_SEPARATOR } from '../../common';
import { type NoteTreePeriod, type NoteTreePeriodSubjectsByType } from './notetree';
import { type NoteTreeNoteTypeCode, type NoteTreePackedSubjects, type NoteTreePeriodCode, type NoteTreeSubjectKey, type NoteTreeSubjectKeyPrefix, NOTE_TREE_SUBJECT_ID_RESERVED_CHARACTERS, isValidNoteTreeSubjectKey } from './notetree.id';

/**
 * @module notetree.period
 *
 * Period codes and the packed subject index stored on NoteTreePeriod documents.
 *
 * A period doc records, per note type, which subjects have notes as one packed string:
 * comma-separated `<prefixIdx>:<id>[.<count>]` entries. `prefixIdx` indexes the doc's append-only `k` table of subject key
 * prefixes, `id` is the subject's last key segment, and `count` is written only when it is not 1.
 *
 * @example
 * ```ts
 * // k = ['gb/abc/gbe'], g = { m: '0:uidA,0:uidB', c: '0:uidA.3' }
 * const expansion = expandNoteTreePeriod(period);
 * noteTreeSubjectNoteCount(expansion, 'gb/abc/gbe/uidA', 'c'); // 3
 * ```
 */

// MARK: Period Codes
/**
 * Length of a note period.
 *
 * - `month`: codes are `yyyy-MM`.
 * - `week`: codes are the string form of a Sunday-start YearWeekCode (e.g. `'202647'`). Not ISO weeks.
 */
export type NoteTreePeriodUnit = 'month' | 'week';

/**
 * Period configuration of a tree. Fixed per tree: the client and server must compute the same code from a subject's
 * creation date, which is why the timezone lives here rather than per owner.
 */
export interface NoteTreePeriodConfig {
  readonly unit: NoteTreePeriodUnit;
  /**
   * Timezone the period boundaries are evaluated in. Defaults to UTC.
   */
  readonly timezone?: Maybe<TimezoneString>;
}

/**
 * Returns the {@link NoteTreePeriodCode} a date falls in.
 */
export type NoteTreePeriodCodeFunction = (date: Date) => NoteTreePeriodCode;

/**
 * Creates a function that computes a tree's period code from a subject's creation date.
 *
 * @param config - The tree's period config.
 * @returns A function computing the period code of a date.
 *
 * @example
 * ```ts
 * const monthCode = noteTreePeriodCodeFactory({ unit: 'month', timezone: 'America/Chicago' });
 * monthCode(new Date('2026-12-01T03:30:00Z')); // '2026-11'
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function noteTreePeriodCodeFactory(config: NoteTreePeriodConfig): NoteTreePeriodCodeFunction {
  const timezone = config.timezone ?? UTC_TIMEZONE_STRING;
  let result: NoteTreePeriodCodeFunction;

  if (config.unit === 'week') {
    const yearWeekCode = yearWeekCodeFactory({ timezone });
    result = (date: Date) => String(yearWeekCode(date));
  } else if (timezone === UTC_TIMEZONE_STRING) {
    result = (date: Date) => formatToISO8601DayStringForUTC(date).slice(0, 7);
  } else {
    const normal = dateTimezoneUtcNormal(timezone);
    result = (date: Date) => formatToISO8601DayStringForSystem(normal.systemDateToTargetDate(date)).slice(0, 7);
  }

  return result;
}

/**
 * Returns the unique period codes to load for a list of subject creation dates, in first-seen order.
 *
 * @param config - The tree's period config.
 * @param dates - Creation dates of the subjects being shown.
 * @returns The unique period codes covering the dates.
 */
export function noteTreePeriodCodesForDates(config: NoteTreePeriodConfig, dates: Date[]): NoteTreePeriodCode[] {
  const periodCode = noteTreePeriodCodeFactory(config);
  return Array.from(new Set(dates.map(periodCode)));
}

// MARK: Packed Subjects
/**
 * Separator between packed subject entries.
 */
export const NOTE_TREE_PACKED_SUBJECT_ENTRY_SEPARATOR = ',';

/**
 * Separator between an entry's prefix index and its id.
 */
export const NOTE_TREE_PACKED_SUBJECT_PREFIX_SEPARATOR = ':';

/**
 * Separator between an entry's id and its count.
 */
export const NOTE_TREE_PACKED_SUBJECT_COUNT_SEPARATOR = '.';

/**
 * Largest total packed length (characters across `k` and `g`) the server writes to one period doc.
 *
 * A period doc is capped by the 1 MiB document size, about 40k subjects per period per tree at roughly 25 bytes per
 * entry. The server refuses a write past this guard with `NOTE_TREE_PERIOD_FULL` instead of letting Firestore fail opaquely.
 */
export const NOTE_TREE_PERIOD_MAX_PACKED_LENGTH = 900_000;

const NOTE_TREE_PACKED_DECIMAL_REGEX = /^\d+$/;

/**
 * One decoded packed subject entry.
 */
export interface NoteTreePackedSubjectEntry {
  /**
   * Index into the period's `k` table.
   */
  readonly prefixIndex: number;
  /**
   * The subject's id (its last key segment).
   */
  readonly id: FirestoreModelId;
  /**
   * Number of notes of the type on the subject. Always at least 1.
   */
  readonly count: number;
}

/**
 * A subject key split into its collection path prefix and its id.
 */
export interface NoteTreeSubjectKeyParts {
  readonly prefix: NoteTreeSubjectKeyPrefix;
  readonly id: FirestoreModelId;
}

/**
 * Splits a subject key into its collection path prefix and its id.
 *
 * @param subjectKey - The subject's model key.
 * @returns The prefix (everything before the last `/`) and the id.
 * @throws {Error} When the key has an odd segment count, an empty segment, or a reserved character in its id.
 *
 * @example
 * ```ts
 * noteTreeSubjectKeyParts('gb/abc/gbe/xyz'); // { prefix: 'gb/abc/gbe', id: 'xyz' }
 * ```
 */
export function noteTreeSubjectKeyParts(subjectKey: NoteTreeSubjectKey): NoteTreeSubjectKeyParts {
  if (!isValidNoteTreeSubjectKey(subjectKey)) {
    throw new Error(`noteTreeSubjectKeyParts(): invalid NoteTree subject key "${subjectKey}". Subject keys need an even number of non-empty segments and an id without any of "${NOTE_TREE_SUBJECT_ID_RESERVED_CHARACTERS.join('')}".`);
  }

  const lastSeparatorIndex = subjectKey.lastIndexOf(FIRESTORE_COLLECTION_NAME_SEPARATOR);

  return {
    prefix: subjectKey.slice(0, lastSeparatorIndex),
    id: subjectKey.slice(lastSeparatorIndex + 1)
  };
}

/**
 * Decodes one packed entry. Returns undefined for a malformed entry.
 *
 * @param entry - The raw `<prefixIdx>:<id>[.<count>]` entry.
 * @returns The decoded entry, if well-formed.
 */
function decodeNoteTreePackedSubjectEntry(entry: string): Maybe<NoteTreePackedSubjectEntry> {
  const prefixSeparatorIndex = entry.indexOf(NOTE_TREE_PACKED_SUBJECT_PREFIX_SEPARATOR);
  let result: Maybe<NoteTreePackedSubjectEntry>;

  if (prefixSeparatorIndex > 0) {
    const prefixIndexString = entry.slice(0, prefixSeparatorIndex);
    const rest = entry.slice(prefixSeparatorIndex + 1);
    const countSeparatorIndex = rest.lastIndexOf(NOTE_TREE_PACKED_SUBJECT_COUNT_SEPARATOR);
    const id = countSeparatorIndex === -1 ? rest : rest.slice(0, countSeparatorIndex);
    const countString = countSeparatorIndex === -1 ? '1' : rest.slice(countSeparatorIndex + 1);
    const isValid = NOTE_TREE_PACKED_DECIMAL_REGEX.test(prefixIndexString) && NOTE_TREE_PACKED_DECIMAL_REGEX.test(countString) && id.length > 0 && !id.includes(NOTE_TREE_PACKED_SUBJECT_PREFIX_SEPARATOR) && !id.includes(NOTE_TREE_PACKED_SUBJECT_COUNT_SEPARATOR);
    const count = Number(countString);

    if (isValid && count > 0) {
      result = { prefixIndex: Number(prefixIndexString), id, count };
    }
  }

  return result;
}

/**
 * Decodes a packed subject list. Malformed entries are skipped.
 *
 * @param packed - The packed string, if any.
 * @returns The decoded entries, in stored order.
 */
export function decodeNoteTreePackedSubjects(packed: Maybe<NoteTreePackedSubjects>): NoteTreePackedSubjectEntry[] {
  const entries: NoteTreePackedSubjectEntry[] = [];

  if (packed) {
    packed.split(NOTE_TREE_PACKED_SUBJECT_ENTRY_SEPARATOR).forEach((x) => {
      const entry = decodeNoteTreePackedSubjectEntry(x);

      if (entry) {
        entries.push(entry);
      }
    });
  }

  return entries;
}

/**
 * Encodes subject entries into a packed subject list. A count of 1 is omitted.
 *
 * @param entries - The entries to encode, in order.
 * @returns The packed string. Empty when there are no entries.
 */
export function encodeNoteTreePackedSubjects(entries: NoteTreePackedSubjectEntry[]): NoteTreePackedSubjects {
  return entries
    .map((x) => {
      const countSuffix = x.count === 1 ? '' : NOTE_TREE_PACKED_SUBJECT_COUNT_SEPARATOR + x.count;
      return `${x.prefixIndex}${NOTE_TREE_PACKED_SUBJECT_PREFIX_SEPARATOR}${x.id}${countSuffix}`;
    })
    .join(NOTE_TREE_PACKED_SUBJECT_ENTRY_SEPARATOR);
}

// MARK: Expansion
/**
 * How many notes of a type a subject has in a period.
 */
export interface NoteTreeSubjectNoteCountEntry {
  readonly subjectKey: NoteTreeSubjectKey;
  readonly count: number;
}

/**
 * Subjects with notes in a period, keyed by subject key.
 */
export type NoteTreeSubjectNoteCountMap = Map<NoteTreeSubjectKey, NoteTreeSubjectNoteCountEntry>;

/**
 * A decoded period doc: per note type, every subject with notes and its count.
 */
export interface NoteTreePeriodExpansion {
  readonly periodCode: NoteTreePeriodCode;
  readonly types: Map<NoteTreeNoteTypeCode, NoteTreeSubjectNoteCountMap>;
}

/**
 * Decodes one type of a period doc into a map of subject key to count. Entries whose prefix index is out of range are skipped.
 *
 * @param period - The period's `k` and `g`.
 * @param type - The note type to decode.
 * @returns The subjects of that type with notes.
 */
export function noteTreePeriodSubjectsForType(period: Pick<NoteTreePeriod, 'k' | 'g'>, type: NoteTreeNoteTypeCode): NoteTreeSubjectNoteCountMap {
  const result: NoteTreeSubjectNoteCountMap = new Map();
  const prefixes = period.k ?? [];

  decodeNoteTreePackedSubjects(period.g?.[type]).forEach((entry) => {
    const prefix = prefixes[entry.prefixIndex];

    if (prefix != null) {
      const subjectKey = `${prefix}${FIRESTORE_COLLECTION_NAME_SEPARATOR}${entry.id}`;
      result.set(subjectKey, { subjectKey, count: entry.count });
    }
  });

  return result;
}

/**
 * Decodes a whole period doc into note type → subject key → count.
 *
 * @param period - The period doc's `p`, `k` and `g`.
 * @returns The expansion.
 */
export function expandNoteTreePeriod(period: Pick<NoteTreePeriod, 'p' | 'k' | 'g'>): NoteTreePeriodExpansion {
  const types = new Map<NoteTreeNoteTypeCode, NoteTreeSubjectNoteCountMap>();

  Object.keys(period.g ?? {}).forEach((type) => {
    const subjects = noteTreePeriodSubjectsForType(period, type);

    if (subjects.size > 0) {
      types.set(type, subjects);
    }
  });

  return { periodCode: period.p, types };
}

/**
 * Returns how many notes a subject has across one or more expanded periods. The "does this subject have notes?" answer.
 *
 * @param expansions - The expanded periods to search.
 * @param subjectKey - The subject to count.
 * @param type - Count only this note type. Counts every type when omitted.
 * @returns The total number of notes. 0 when the subject has none.
 */
export function noteTreeSubjectNoteCount(expansions: ArrayOrValue<NoteTreePeriodExpansion>, subjectKey: NoteTreeSubjectKey, type?: Maybe<NoteTreeNoteTypeCode>): number {
  let total = 0;

  asArray(expansions).forEach((expansion) => {
    if (type == null) {
      Array.from(expansion.types.values()).forEach((subjects) => {
        total += subjects.get(subjectKey)?.count ?? 0;
      });
    } else {
      total += expansion.types.get(type)?.get(subjectKey)?.count ?? 0;
    }
  });

  return total;
}

// MARK: Count Change
/**
 * Input for {@link applyNoteTreePeriodSubjectCountChange}.
 */
export interface ApplyNoteTreePeriodSubjectCountChangeInput {
  /**
   * The current period doc's `k` and `g`. Undefined when the period doc does not exist yet.
   */
  readonly period: Maybe<Pick<NoteTreePeriod, 'k' | 'g'>>;
  readonly type: NoteTreeNoteTypeCode;
  readonly subjectKey: NoteTreeSubjectKey;
  /**
   * Amount to add to the subject's count. Negative to remove notes.
   */
  readonly change: number;
}

/**
 * Result of {@link applyNoteTreePeriodSubjectCountChange}. The server writes the whole `k` and `g`.
 */
export interface NoteTreePeriodSubjectCountChangeResult {
  readonly k: NoteTreeSubjectKeyPrefix[];
  readonly g: NoteTreePeriodSubjectsByType;
  /**
   * The subject's new count of notes of the type. 0 when its entry was removed.
   */
  readonly count: number;
  /**
   * Total characters across `k` and `g` (keys and values). Checked against {@link NOTE_TREE_PERIOD_MAX_PACKED_LENGTH}.
   */
  readonly packedLength: number;
}

/**
 * Applies a count change for one subject and type to a period's packed index.
 *
 * - Appends the subject's prefix to `k` when it is missing (and the subject keeps notes). `k` only ever grows.
 * - A new subject appends at the end of its type's list; a count change rewrites its entry in place.
 * - A count of 0 or less removes the entry, and an emptied type removes its key from `g`.
 *
 * @param input - The current period, type, subject and change.
 * @returns The new `k` and `g`, the subject's new count, and the packed length.
 * @throws {Error} When the subject key is invalid (see {@link noteTreeSubjectKeyParts}).
 */
export function applyNoteTreePeriodSubjectCountChange(input: ApplyNoteTreePeriodSubjectCountChangeInput): NoteTreePeriodSubjectCountChangeResult {
  const { period, type, subjectKey, change } = input;
  const { prefix, id } = noteTreeSubjectKeyParts(subjectKey);
  const k = [...(period?.k ?? [])];
  const g: NoteTreePeriodSubjectsByType = { ...period?.g };

  let prefixIndex = k.indexOf(prefix);
  const entries = decodeNoteTreePackedSubjects(g[type]);
  const existingIndex = prefixIndex === -1 ? -1 : entries.findIndex((x) => x.prefixIndex === prefixIndex && x.id === id);
  const count = Math.max(0, (existingIndex === -1 ? 0 : entries[existingIndex].count) + change);

  if (count > 0) {
    if (prefixIndex === -1) {
      prefixIndex = k.length;
      k.push(prefix);
    }

    const entry: NoteTreePackedSubjectEntry = { prefixIndex, id, count };

    if (existingIndex === -1) {
      entries.push(entry);
    } else {
      entries[existingIndex] = entry;
    }
  } else if (existingIndex !== -1) {
    entries.splice(existingIndex, 1);
  }

  const packed = encodeNoteTreePackedSubjects(entries);

  if (packed) {
    g[type] = packed;
  } else {
    delete g[type];
  }

  let packedLength = 0;
  k.forEach((x) => (packedLength += x.length));
  Object.entries(g).forEach(([key, value]) => (packedLength += key.length + (value?.length ?? 0)));

  return { k, g, count, packedLength };
}
