import { describe, expect, it } from 'vitest';
import { extractModelsFromSource } from './extract-models';

const NOTIFICATION_SOURCE = `import { firestoreModelIdentity, snapshotConverterFunctions, firestoreSubObject, firestoreObjectArray, firestoreString, firestoreNumber, firestoreDate, optionalFirestoreString } from '@dereekb/firebase';

/**
 * Recipient embedded inside a NotificationBox entry.
 */
export interface NotificationRecipient {
  /**
   * Email address override.
   * @dbxModelVariable email
   */
  e?: string;
  /**
   * Display name.
   * @dbxModelVariable name
   */
  n?: string;
}

export const firestoreNotificationRecipient = firestoreSubObject<NotificationRecipient>({
  objectField: {
    fields: {
      e: optionalFirestoreString(),
      n: optionalFirestoreString()
    }
  }
});

/**
 * @dbxModel
 */
export interface NotificationBox {
  /**
   * Created at.
   * @dbxModelVariable createdAt
   */
  cat: Date;
  /**
   * Recipients on the box.
   * @dbxModelVariable recipients
   */
  r: NotificationRecipient[];
  /**
   * Inline embedded item.
   * @dbxModelVariable item
   */
  it: { name: string };
}

export const notificationBoxIdentity = firestoreModelIdentity('notificationBox', 'nb');

export const notificationBoxConverter = snapshotConverterFunctions<NotificationBox>({
  fields: {
    cat: firestoreDate(),
    r: firestoreObjectArray({ objectField: firestoreNotificationRecipient }),
    it: firestoreSubObject<{ name: string }>({
      objectField: {
        fields: {
          n: firestoreString({ default: '' })
        }
      }
    })
  }
});
`;

describe('extractModelsFromSource()', () => {
  const result = extractModelsFromSource({ name: 'notification.ts', text: NOTIFICATION_SOURCE });

  it('detects exported firestoreModelIdentity declarations', () => {
    expect(result.identities).toHaveLength(1);
    expect(result.identities[0]).toEqual({
      identityConst: 'notificationBoxIdentity',
      modelType: 'notificationBox',
      collectionPrefix: 'nb',
      parentIdentityConst: undefined
    });
  });

  it('captures @dbxModel interfaces with per-property @dbxModelVariable tags', () => {
    const box = result.interfaces.find((i) => i.name === 'NotificationBox');
    expect(box?.hasDbxModelTag).toBe(true);
    const cat = box?.props.find((p) => p.name === 'cat');
    expect(cat?.longName).toBe('createdAt');
    const r = box?.props.find((p) => p.name === 'r');
    expect(r?.longName).toBe('recipients');
  });

  it('captures sibling interfaces without @dbxModel for nested-converter resolution', () => {
    const recipient = result.interfaces.find((i) => i.name === 'NotificationRecipient');
    expect(recipient?.hasDbxModelTag).toBe(false);
    const e = recipient?.props.find((p) => p.name === 'e');
    expect(e?.longName).toBe('email');
  });

  it('captures top-level converters (snapshotConverterFunctions and firestoreSubObject) by name', () => {
    const names = result.converters.map((c) => c.converterConst);
    expect(names).toContain('notificationBoxConverter');
    expect(names).toContain('firestoreNotificationRecipient');
  });

  it('records nestedConverterRef when objectField is a converter const reference', () => {
    const box = result.converters.find((c) => c.converterConst === 'notificationBoxConverter');
    const r = box?.fields.find((f) => f.key === 'r');
    expect(r?.nestedConverterRef).toBe('firestoreNotificationRecipient');
    expect(r?.nestedIsArray).toBe(true);
    expect(r?.nestedConverterInline).toBeUndefined();
  });

  it('records nestedConverterInline when objectField is an inline literal', () => {
    const box = result.converters.find((c) => c.converterConst === 'notificationBoxConverter');
    const it = box?.fields.find((f) => f.key === 'it');
    expect(it?.nestedConverterInline).toBeDefined();
    expect(it?.nestedConverterInline?.factory).toBe('firestoreSubObject');
    expect(it?.nestedConverterInline?.fields.map((f) => f.key)).toEqual(['n']);
    expect(it?.nestedIsArray).toBe(false);
  });

  it('returns empty arrays for files with no model artifacts', () => {
    const empty = extractModelsFromSource({ name: 'helper.ts', text: 'export const x = 1;' });
    expect(empty.identities).toHaveLength(0);
    expect(empty.interfaces).toHaveLength(0);
    expect(empty.converters).toHaveLength(0);
  });

  describe('declaration files', () => {
    // What a `.d.ts` in node_modules retains: the identity survives only as the declared TYPE, and every
    // import is rewritten as an inline `import("…").` qualifier.
    const DECLARATION_SOURCE = `
export declare const openRouterPromptIdentity: import("@dereekb/firebase").RootFirestoreModelIdentity<"openRouterPrompt", "orp">;
export declare const openRouterPromptVersionIdentity: import("@dereekb/firebase").FirestoreModelIdentityWithParent<import("@dereekb/firebase").RootFirestoreModelIdentity<"openRouterPrompt", "orp">, "openRouterPromptVersion", "orpv">;
export declare const plainIdentity: import("@dereekb/firebase").FirestoreModelIdentity<"worker", "wk">;
export declare const notAnIdentity: string;
`;

    const declared = extractModelsFromSource({ name: 'openrouter.model.d.ts', text: DECLARATION_SOURCE });

    it('reads a root identity from its declared type', () => {
      expect(declared.identities.find((x) => x.identityConst === 'openRouterPromptIdentity')).toEqual({
        identityConst: 'openRouterPromptIdentity',
        modelType: 'openRouterPrompt',
        collectionPrefix: 'orp',
        parentIdentityConst: undefined,
        parentModelType: undefined
      });
    });

    it('reads a parented identity, reporting the parent by model type', () => {
      // the const name is not in the type, so the orchestrator links it against the identity registry
      expect(declared.identities.find((x) => x.identityConst === 'openRouterPromptVersionIdentity')).toEqual({
        identityConst: 'openRouterPromptVersionIdentity',
        modelType: 'openRouterPromptVersion',
        collectionPrefix: 'orpv',
        parentIdentityConst: undefined,
        parentModelType: 'openRouterPrompt'
      });
    });

    it('reads the unqualified FirestoreModelIdentity form', () => {
      expect(declared.identities.find((x) => x.identityConst === 'plainIdentity')?.collectionPrefix).toBe('wk');
    });

    it('reads the plain TypeReference form, which a hand-written declaration leaves', () => {
      // the non-inlined shape: a .d.ts that imported the type normally rather than via `import("…")`
      const result = extractModelsFromSource({ name: 'x.d.ts', text: 'export declare const workerIdentity: RootFirestoreModelIdentity<"worker", "wk">;\n' });
      expect(result.identities[0]).toEqual({
        identityConst: 'workerIdentity',
        modelType: 'worker',
        collectionPrefix: 'wk',
        parentIdentityConst: undefined,
        parentModelType: undefined
      });
    });

    it('ignores a declaration that is not an identity', () => {
      expect(declared.identities.map((x) => x.identityConst)).not.toContain('notAnIdentity');
    });

    it('ignores a default-parameterized identity, which names no model', () => {
      const result = extractModelsFromSource({ name: 'x.d.ts', text: 'export declare const anyIdentity: import("@dereekb/firebase").FirestoreModelIdentity;\n' });
      expect(result.identities).toHaveLength(0);
    });

    it('still captures interfaces and their @dbxModelVariable tags from a declaration', () => {
      // the half a .d.ts DOES keep — which is what lets a converter-less model still carry its fields
      const source = `
/**
 * A prompt.
 *
 * @dbxModel
 * @dbxModelServerOnly
 */
export interface OpenRouterPrompt {
    /**
     * Human-readable name.
     *
     * @dbxModelVariable name
     */
    n: string;
}
export declare const openRouterPromptIdentity: import("@dereekb/firebase").RootFirestoreModelIdentity<"openRouterPrompt", "orp">;
`;
      const result = extractModelsFromSource({ name: 'openrouter.model.d.ts', text: source });
      const iface = result.interfaces.find((x) => x.name === 'OpenRouterPrompt');

      expect(iface?.hasDbxModelTag).toBe(true);
      expect(iface?.dbxModelServerOnly).toBe(true);
      expect(iface?.props.find((p) => p.name === 'n')?.longName).toBe('name');
    });
  });

  describe('@dbxModelMcpToolNameSegment tag', () => {
    it('captures the first token as the tool-name segment', () => {
      const source = `
        /**
         * A worker.
         * @dbxModel
         * @dbxModelMcpToolNameSegment wk
         */
        export interface Worker { name: string; }
      `;
      const { interfaces } = extractModelsFromSource({ name: 'worker.ts', text: source });
      expect(interfaces.find((i) => i.name === 'Worker')?.mcpToolNameSegment).toBe('wk');
    });

    it('omits the segment when the tag is absent', () => {
      const source = `
        /** @dbxModel */
        export interface Worker { name: string; }
      `;
      const { interfaces } = extractModelsFromSource({ name: 'worker.ts', text: source });
      expect(interfaces.find((i) => i.name === 'Worker')).not.toHaveProperty('mcpToolNameSegment');
    });

    it('ignores an invalid (non-identifier) segment value', () => {
      const source = `
        /**
         * @dbxModel
         * @dbxModelMcpToolNameSegment 9bad-value
         */
        export interface Worker { name: string; }
      `;
      const { interfaces } = extractModelsFromSource({ name: 'worker.ts', text: source });
      expect(interfaces.find((i) => i.name === 'Worker')).not.toHaveProperty('mcpToolNameSegment');
    });
  });

  describe('@dbxModelCompositeKey tag', () => {
    it('captures a single-source one-way declaration', () => {
      const source = `
        /**
         * Geographic summary of a district.
         * @dbxModel
         * @dbxModelCompositeKey from=District encoding=one-way
         */
        export interface JobDistrict { d: string; }
      `;
      const { interfaces } = extractModelsFromSource({ name: 'job.ts', text: source });
      expect(interfaces.find((i) => i.name === 'JobDistrict')?.compositeKey).toEqual({ from: ['District'], encoding: 'one-way' });
    });

    it('captures a multi-source list and the wildcard form', () => {
      const source = `
        /**
         * @dbxModel
         * @dbxModelCompositeKey from=Region,District encoding=two-way
         */
        export interface WorkerRegion { r: string; }
        /**
         * @dbxModel
         * @dbxModelCompositeKey from=* encoding=two-way
         */
        export interface NotificationBox { m: string; }
      `;
      const { interfaces } = extractModelsFromSource({ name: 'x.ts', text: source });
      expect(interfaces.find((i) => i.name === 'WorkerRegion')?.compositeKey).toEqual({ from: ['Region', 'District'], encoding: 'two-way' });
      expect(interfaces.find((i) => i.name === 'NotificationBox')?.compositeKey).toEqual({ from: '*', encoding: 'two-way' });
    });

    it('omits the declaration when the tag is absent or malformed', () => {
      const source = `
        /** @dbxModel */
        export interface Plain { n: string; }
        /**
         * @dbxModel
         * @dbxModelCompositeKey encoding=one-way
         */
        export interface MissingFrom { n: string; }
        /**
         * @dbxModel
         * @dbxModelCompositeKey from=District encoding=sideways
         */
        export interface BadEncoding { n: string; }
      `;
      const { interfaces } = extractModelsFromSource({ name: 'x.ts', text: source });
      expect(interfaces.find((i) => i.name === 'Plain')).not.toHaveProperty('compositeKey');
      expect(interfaces.find((i) => i.name === 'MissingFrom')).not.toHaveProperty('compositeKey');
      expect(interfaces.find((i) => i.name === 'BadEncoding')).not.toHaveProperty('compositeKey');
    });
  });

  describe('firestoreField nested converter resolution', () => {
    const SOURCE = `import { firestoreModelIdentity, snapshotConverterFunctions, firestoreSubObject, firestoreObjectArray, firestoreNumber } from '@dereekb/firebase';

export interface TimesheetDay {
  h: number;
}

export const workerTimesheetDay = firestoreSubObject<TimesheetDay>({
  objectField: { fields: { h: firestoreNumber({ default: 0 }) } }
});

/** @dbxModel */
export interface WorkerTimesheet {
  days: TimesheetDay[];
  weeks: TimesheetDay[];
}

export const workerTimesheetIdentity = firestoreModelIdentity('workerTimesheet', 'wt');

export const workerTimesheetConverter = snapshotConverterFunctions<WorkerTimesheet>({
  fields: {
    days: firestoreObjectArray({ filterUnique: true, firestoreField: workerTimesheetDay }),
    weeks: firestoreObjectArray({ firestoreField: firestoreSubObject<TimesheetDay>({ objectField: { fields: { h: firestoreNumber({ default: 0 }) } } }) })
  }
});
`;

    const result = extractModelsFromSource({ name: 'timesheet.ts', text: SOURCE });
    const converter = result.converters.find((c) => c.converterConst === 'workerTimesheetConverter');

    it('resolves firestoreObjectArray({ firestoreField: <const> }) to a nestedConverterRef (even behind sibling props)', () => {
      const days = converter?.fields.find((f) => f.key === 'days');
      expect(days?.nestedConverterRef).toBe('workerTimesheetDay');
      expect(days?.nestedIsArray).toBe(true);
      expect(days?.nestedConverterInline).toBeUndefined();
    });

    it('resolves inline firestoreField: firestoreSubObject<T>({...}) to an inline converter carrying the outer array-ness', () => {
      const weeks = converter?.fields.find((f) => f.key === 'weeks');
      expect(weeks?.nestedConverterInline).toBeDefined();
      expect(weeks?.nestedConverterInline?.factory).toBe('firestoreSubObject');
      expect(weeks?.nestedConverterInline?.interfaceName).toBe('TimesheetDay');
      expect(weeks?.nestedConverterInline?.fields.map((f) => f.key)).toEqual(['h']);
      expect(weeks?.nestedIsArray).toBe(true);
      expect(weeks?.nestedConverterRef).toBeUndefined();
    });
  });

  describe('shared fields const resolution', () => {
    const SOURCE = `import { snapshotConverterFunctions, firestoreSubObject, firestoreObjectArray, firestoreString, optionalFirestoreString } from '@dereekb/firebase';
import { importedFields } from './imported';

export const eventFields = {
  id: firestoreString(),
  n: firestoreString({ default: '' })
};

const calendarFields = {
  e: firestoreObjectArray({ objectField: event }),
  i: firestoreObjectArray({ objectField: { fields: eventFields } })
} as const;

export const event = firestoreSubObject<Event>({
  objectField: { fields: eventFields }
});

export const recurringEvent = firestoreSubObject<RecurringEvent>({
  objectField: { fields: { ...eventFields, rr: firestoreString(), n: optionalFirestoreString() } }
});

export const importedSpreadEvent = firestoreSubObject<Event>({
  objectField: { fields: { ...importedFields, rr: firestoreString() } }
});

export const importedEvent = firestoreSubObject<Event>({
  objectField: { fields: importedFields }
});

export const calendarConverter = snapshotConverterFunctions<Calendar>({ fields: calendarFields });
`;

    const { converters } = extractModelsFromSource({ name: 'calendar.ts', text: SOURCE });
    const findFields = (converterConst: string) => converters.find((c) => c.converterConst === converterConst)?.fields;

    it('reads the fields of a const declared in the same file', () => {
      expect(findFields('event')?.map((f) => f.key)).toEqual(['id', 'n']);
    });

    it('reads a const behind an assertion, keeping its nested converters', () => {
      const fields = findFields('calendarConverter');
      expect(fields?.map((f) => f.key)).toEqual(['e', 'i']);
      expect(fields?.[0].nestedConverterRef).toBe('event');
      expect(fields?.[1].nestedConverterInline?.fields.map((f) => f.key)).toEqual(['id', 'n']);
    });

    it('expands a spread in place, letting a later key override the spread value', () => {
      const fields = findFields('recurringEvent');
      expect(fields?.map((f) => f.key)).toEqual(['id', 'n', 'rr']);
      expect(fields?.find((f) => f.key === 'n')?.converter).toBe('optionalFirestoreString()');
    });

    it('skips what it cannot resolve from another file', () => {
      expect(findFields('importedSpreadEvent')?.map((f) => f.key)).toEqual(['rr']);
      expect(findFields('importedEvent')).toBeUndefined();
    });
  });

  describe('extends-name peeling for utility-type wrappers', () => {
    it('returns a bare extends identifier unchanged', () => {
      const source = `
        export interface Base { a: string; }
        export interface Child extends Base {}
      `;
      const { interfaces } = extractModelsFromSource({ name: 'x.ts', text: source });
      const child = interfaces.find((i) => i.name === 'Child');
      expect(child?.extendsNames).toEqual(['Base']);
    });

    it('peels Partial<Base> to Base', () => {
      const source = `
        export interface Base { a: string; }
        export interface Child extends Partial<Base> {}
      `;
      const { interfaces } = extractModelsFromSource({ name: 'x.ts', text: source });
      const child = interfaces.find((i) => i.name === 'Child');
      expect(child?.extendsNames).toEqual(['Base']);
    });

    it('peels nested Partial<MaybeMap<Omit<Base, "k">>> to Base', () => {
      const source = `
        export interface Base { a: string; b: string; }
        export interface Child extends Partial<MaybeMap<Omit<Base, 'b'>>> {}
      `;
      const { interfaces } = extractModelsFromSource({ name: 'x.ts', text: source });
      const child = interfaces.find((i) => i.name === 'Child');
      expect(child?.extendsNames).toEqual(['Base']);
    });

    it('peels Partial<MaybeMap<Omit<Base,…>>>, Pick<Base,…> to two Base entries', () => {
      const source = `
        export interface Base { a: string; b: string; c: string; }
        export interface Child extends
          Partial<MaybeMap<Omit<Base, 'a' | 'b'>>>,
          Pick<Base, 'a' | 'b'> {}
      `;
      const { interfaces } = extractModelsFromSource({ name: 'x.ts', text: source });
      const child = interfaces.find((i) => i.name === 'Child');
      expect(child?.extendsNames).toEqual(['Base', 'Base']);
    });

    it('leaves an unknown wrapper as the leftmost identifier', () => {
      const source = `
        export interface Base { a: string; }
        export interface Child extends UnknownWrapper<Base> {}
      `;
      const { interfaces } = extractModelsFromSource({ name: 'x.ts', text: source });
      const child = interfaces.find((i) => i.name === 'Child');
      expect(child?.extendsNames).toEqual(['UnknownWrapper']);
    });

    it('falls back to the wrapper name when its type argument is not a type reference', () => {
      const source = `
        export interface Child extends Partial<{ a: string }> {}
      `;
      const { interfaces } = extractModelsFromSource({ name: 'x.ts', text: source });
      const child = interfaces.find((i) => i.name === 'Child');
      expect(child?.extendsNames).toEqual(['Partial']);
    });
  });
});
