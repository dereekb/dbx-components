/**
 * @module snapshot.field
 *
 * Provides pre-built Firestore field mapping configurations for converting between application model types and
 * their Firestore-stored representations. Each field converter is a factory function that returns a
 * {@link FirestoreModelFieldMapFunctionsConfig}, which plugs into the snapshot converter system
 * (see {@link snapshotConverterFunctions} in `snapshot.ts`).
 *
 * ## Pattern
 *
 * Every field type has a required variant (e.g., `firestoreString()`) and an optional variant
 * (e.g., `optionalFirestoreString()`). Required variants provide a default value when the field
 * is missing from Firestore; optional variants return `null`/`undefined`.
 *
 * ## Storage Optimization
 *
 * Optional fields support `dontStoreIf` / `dontStoreValueIf` to skip storing values that match a
 * condition (e.g., don't store `false` booleans or empty arrays). This reduces Firestore document
 * size and read costs. The value is still returned correctly on read via `defaultReadValue`.
 *
 * ## Available Field Types
 *
 * - **Primitives**: `firestoreString`, `firestoreNumber`, `firestoreBoolean`, `firestoreEnum`
 * - **Dates**: `firestoreDate` (ISO8601), `firestoreDateNumber` (unix seconds)
 * - **Arrays**: `firestoreArray`, `firestoreUniqueArray`, `firestoreEnumArray`, `firestoreEncodedArray`
 * - **Maps**: `firestoreMap`, `firestoreEncodedObjectMap`, `firestoreObjectMap`, `firestoreArrayMap`
 * - **Objects**: `firestoreSubObject`, `firestoreObjectArray`
 * - **Unmodelled json**: `optionalFirestorePassthroughJsonField` (native map, queryable),
 *   `optionalFirestoreJsonStringField` (serialized string, holds json a map cannot)
 * - **Specialized**: `firestoreUID`, `firestoreLatLngString`, `firestoreWebsiteLink`,
 *   `firestoreDateCellRange`, `firestoreBitwiseSet`, `firestoreUnitedStatesAddress`
 */
import { UNKNOWN_WEBSITE_LINK_TYPE, type WebsiteLink, type GrantedRole, type WebsiteFileLink, type EncodedWebsiteFileLink, encodeWebsiteFileLinkToWebsiteLinkEncodedData, decodeWebsiteLinkEncodedDataToWebsiteFileLink } from '@dereekb/model';
import { type FirestoreModelKey } from '../collection/collection';
import { type DateCellRange, type DateCellSchedule, formatToISO8601DateString, toISODateString, toJsDate, isSameDate } from '@dereekb/date';
import {
  type ModelFieldMapFunctionsConfig,
  type GetterOrValue,
  type Maybe,
  type ModelFieldMapConvertFunction,
  passThrough,
  type PrimativeKey,
  type ReadKeyFunction,
  type ModelFieldMapFunctionsWithDefaultsConfig,
  filterMaybeArrayValues,
  type MaybeSo,
  type FilterUniqueStringsTransformConfig,
  filterUniqueTransform,
  type MapFunction,
  type FilterKeyValueTuplesInput,
  KeyValueTypleValueFilter,
  filterFromPOJOFunction,
  copyObject,
  type CopyObjectFunction,
  copyValueDeepFunction,
  type CopyValueDeepConfig,
  objectHasNoKeys,
  mapObjectMapFunction,
  filterEmptyArrayValues,
  type ModelKey,
  unique,
  filterUniqueFunction,
  type Getter,
  type ToModelMapFunctionsInput,
  toModelMapFunctions,
  type ModelMapFunctionsRef,
  build,
  type TransformStringFunctionConfig,
  transformStringFunction,
  latLngStringFunction,
  type LatLngPrecision,
  type LatLngString,
  asObjectCopyFactory,
  modelFieldMapFunctions,
  type TimezoneString,
  assignValuesToPOJOFunction,
  transformNumberFunction,
  type TransformNumberFunctionConfig,
  type PrimativeKeyStringDencoderFunction,
  type PrimativeKeyDencoderFunction,
  mapObjectMap,
  type UnitedStatesAddress,
  type ZoomLevel,
  DEFAULT_LAT_LNG_STRING_VALUE,
  type FilterUniqueFunction,
  type BitwiseEncodedSet,
  bitwiseSetDencoder,
  type BitwiseObjectDencoder,
  type SortCompareFunctionRef,
  sortValuesFunctionOrMapIdentityWithSortRef,
  sortAscendingIndexNumberRefFunction,
  transformStringFunctionConfig,
  type TransformNumberFunctionConfigInput,
  type TransformStringFunctionConfigInput,
  type DecisionFunction,
  isMapIdentityFunction,
  chainMapSameFunctions,
  type MapSameFunction,
  type ISO8601DateString,
  isDate,
  isEqualToValueDecisionFunction,
  filterNullAndUndefinedValues,
  type ModelMapToFunction,
  MAP_IDENTITY,
  type FilterFunction,
  unixDateTimeSecondsNumberFromDate,
  dateFromDateOrTimeSecondsNumber,
  UTC_TIMEZONE_STRING
} from '@dereekb/util';
import { type FirestoreModelData, FIRESTORE_EMPTY_VALUE } from './snapshot.type';
import { type FirebaseAuthUserId } from '../../auth/auth';

/**
 * Base configuration for Firestore field mapping.
 *
 * @template V - Value type for the field in the model
 * @template D - Data type for the field in Firestore (defaults to unknown)
 */
export interface BaseFirestoreFieldConfig<V, D = unknown> {
  /**
   * Function to convert from Firestore data (D) to model value (V)
   */
  readonly fromData: ModelFieldMapConvertFunction<D, V>;
  /**
   * Function to convert from model value (V) to Firestore data (D)
   */
  readonly toData: ModelFieldMapConvertFunction<V, D>;
  /**
   * Optional default value to use before saving if the value is null/undefined
   */
  readonly defaultBeforeSave?: GetterOrValue<Maybe<D>>;
}

/**
 * Default value for firestoreField().
 */
export interface FirestoreFieldDefault<V> {
  /**
   * Default value to retrieve when a null/undefined value is encountered.
   *
   * Input objects that are passed without a Getter are transformed into an ObjectCopyFactory, so copies are already returned.
   */
  default: GetterOrValue<V>;
}

/**
 * Default Data value for firestoreField().
 */
export interface FirestoreFieldDefaultData<D = unknown> {
  /**
   * Default value to apply when a null/undefined value is encountered.
   *
   * Input objects that are passed without a Getter are transformed into an ObjectCopyFactory, so copies are already returned.
   */
  defaultData: GetterOrValue<D>;
}

/**
 * Configuration for Firestore field with a default value for the model.
 *
 * @template V - Value type for the field in the model
 * @template D - Data type for the field in Firestore (defaults to unknown)
 */
export interface FirestoreFieldConfigWithDefault<V, D = unknown> extends BaseFirestoreFieldConfig<V, D>, FirestoreFieldDefault<V> {}

/**
 * Configuration for Firestore field with a default value for the Firestore data.
 *
 * @template V - Value type for the field in the model
 * @template D - Data type for the field in Firestore (defaults to unknown)
 */
export interface FirestoreFieldConfigWithDefaultData<V, D = unknown> extends BaseFirestoreFieldConfig<V, D>, FirestoreFieldDefaultData<D> {}

/**
 * Configuration for Firestore field that can have either a default value for the model
 * or a default value for the Firestore data.
 *
 * @template V - Value type for the field in the model
 * @template D - Data type for the field in Firestore (defaults to unknown)
 */
export type FirestoreFieldConfig<V, D = unknown> = FirestoreFieldConfigWithDefault<V, D> | FirestoreFieldConfigWithDefaultData<V, D>;

/**
 * The standard field mapping config type used by all Firestore field converters.
 *
 * The read side accepts `Maybe<D>` (nullable) because Firestore documents are schemaless — any field
 * can be missing or null. This design ensures the system gracefully handles incomplete documents.
 *
 * @template V - Value type in the application model
 * @template D - Data type in Firestore
 */
export type FirestoreModelFieldMapFunctionsConfig<V, D> = ModelFieldMapFunctionsWithDefaultsConfig<V, Maybe<D>>;

/**
 * Creates a Firestore field mapping configuration.
 *
 * This is the low-level building block that all other field converters (e.g., {@link firestoreString},
 * {@link firestoreDate}) delegate to. It generates `from`/`to` mapping functions that handle defaults
 * and conversions in both directions.
 *
 * Use the higher-level field converters for common types; use this directly only when you need a
 * custom conversion not covered by the built-in converters.
 *
 * @param config - Configuration for the Firestore field.
 * @returns A configured mapping between model and Firestore data.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory primitive
 * @dbxModelSnapshotFieldTags base, custom, transform, default, factory
 * @dbxModelSnapshotFieldRelated optional-firestore-field
 * @template V - Value type for the field in the model
 * @template D - Data type for the field in Firestore (defaults to unknown)
 *
 * @example
 * ```ts
 * // Custom field that stores a Set<string> as a comma-separated string
 * const tagsField = firestoreField<Set<string>, string>({
 *   default: () => new Set(),
 *   fromData: (csv) => new Set(csv.split(',')),
 *   toData: (set) => [...set].join(',')
 * });
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreField<V, D = unknown>(config: FirestoreFieldConfig<V, D>): FirestoreModelFieldMapFunctionsConfig<V, D> {
  return {
    from:
      (config as FirestoreFieldConfigWithDefault<V, D>).default == null
        ? {
            defaultInput: asObjectCopyFactory((config as FirestoreFieldConfigWithDefaultData<V, D>).defaultData),
            convert: config.fromData
          }
        : {
            default: asObjectCopyFactory((config as FirestoreFieldConfigWithDefault<V, D>).default),
            convert: config.fromData
          },
    to: {
      default: (config.defaultBeforeSave ?? FIRESTORE_EMPTY_VALUE) as GetterOrValue<D>, // always store the default empty value as the default
      convert: config.toData
    }
  } as FirestoreModelFieldMapFunctionsConfig<V, D>;
}

/**
 * A pre-built passthrough field mapping that stores and reads values unchanged.
 *
 * Defaults to `null` when the field is missing. Used internally by {@link firestorePassThroughField}
 * and as a fallback for {@link optionalFirestoreField} when no config is provided.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory primitive
 * @dbxModelSnapshotFieldTags passthrough, identity, raw, untransformed, builtin
 * @example
 * ```ts
 * fields: {
 *   raw: FIRESTORE_PASSTHROUGH_FIELD
 * }
 * ```
 */
export const FIRESTORE_PASSTHROUGH_FIELD = firestoreField<unknown, unknown>({
  default: null,
  fromData: passThrough,
  toData: passThrough
});

/**
 * Creates a pass-through field mapping configuration that doesn't transform the data.
 *
 * This is useful when the model field and Firestore field are the same type and
 * no transformation is needed in either direction.
 *
 * @returns A field mapping configuration that passes values through unchanged.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory primitive
 * @dbxModelSnapshotFieldTags passthrough, identity, raw, untransformed, factory
 * @template T - Type for both the model field and Firestore field
 *
 * @example
 * ```ts
 * fields: {
 *   payload: firestorePassThroughField<MyType>()
 * }
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestorePassThroughField<T>(): ModelFieldMapFunctionsConfig<T, T> {
  return FIRESTORE_PASSTHROUGH_FIELD as ModelFieldMapFunctionsConfig<T, T>;
}

/**
 * Configuration for optional Firestore fields with conditional storage.
 *
 * Enables storage optimization by skipping fields that match a "don't store" condition.
 * This reduces Firestore document size and cost. The field is still read correctly because
 * `defaultReadValue` provides the expected value when the field is absent from the document.
 *
 * The optimization flow:
 * 1. On write: if the value matches `dontStoreValueIf` (pre-transform) or `dontStoreIf` (post-transform), store `null` instead
 * 2. On read: if the stored value is `null`/`undefined`, return `defaultReadValue` (if configured) before transforming
 *
 * @template V - Value type for the field in the model
 * @template D - Data type for the field in Firestore
 */
export interface OptionalFirestoreFieldConfig<V, D> {
  /**
   * Removes the value from the object if the decision returns true.
   *
   * This check occurs **before** the value is transformed to Firestore data format.
   * Can be a specific value (compared with `===`) or a decision function.
   */
  readonly dontStoreValueIf?: V | DecisionFunction<V> | undefined;
  /**
   * Removes the value from the object if the decision returns true.
   *
   * This check occurs **after** the value is transformed to Firestore data format.
   * Can be a specific value (compared with `===`) or a decision function.
   */
  readonly dontStoreIf?: D | DecisionFunction<D> | undefined;
  /**
   * Default data value to return when the field is missing from the Firestore document.
   *
   * Pairs with `dontStoreIf`/`dontStoreValueIf` to enable storage optimization: don't store the value,
   * but return this default on read so the application sees the expected value.
   *
   * If using a getter, the getter is invoked each time to ensure fresh copies.
   */
  readonly defaultReadValue?: GetterOrValue<D> | undefined;
}

/**
 * Configuration for optional Firestore fields with the same type for model and Firestore.
 *
 * @template T - Type for both the model field and Firestore field
 */
export interface OptionalOneTypeFirestoreFieldConfig<T> extends OptionalFirestoreFieldConfig<T, T> {
  /**
   * Defaults the dontStoreIfValue value to this value.
   *
   * This is ignored if defaultReadValue is not set or if dontStoreIf is provided.
   */
  readonly dontStoreDefaultReadValue?: boolean | undefined;
}

/**
 * Configuration for optional Firestore fields with different types and transformations.
 *
 * @template V - Value type for the field in the model
 * @template D - Data type for the field in Firestore
 */
export interface OptionalFirestoreFieldConfigWithTwoTypeTransform<V, D> extends OptionalFirestoreFieldConfig<V, D> {
  /**
   * (Optional) Function to transform the data after it is read from Firestore.
   *
   * Only transforms non-null/undefined values from the database.
   *
   * Overrides transformData.
   */
  readonly transformFromData?: MapFunction<D, V> | undefined;
  /**
   * (Optional) Transform function that is only used before the data is stored to Firestore.
   *
   * Is allowed to return null to clear the stored value.
   *
   * Overrides transformData.
   */
  readonly transformToData?: MapFunction<V, Maybe<D>> | undefined;
}

/**
 * Configuration for optional Firestore fields with single type and transformation function.
 *
 * @template T - Type for both the model field and Firestore field
 */
export interface OptionalFirestoreFieldConfigWithOneTypeTransform<T> extends OptionalFirestoreFieldConfigWithTwoTypeTransform<T, T>, OptionalOneTypeFirestoreFieldConfig<T> {
  /**
   * (Optional) Function to transform the data before it is stored and after it is read.
   *
   * This is used as the default for transformToData, and transformToData.
   */
  readonly transformData?: MapFunction<T, T> | undefined;
}

/**
 * Creates a field mapping configuration for optional Firestore fields.
 *
 * Optional fields store `null` in Firestore when absent and return `null`/`undefined` to the application.
 * Supports conditional storage via `dontStoreIf`/`dontStoreValueIf` to reduce document size.
 *
 * When no config is provided, returns a passthrough field that stores/reads values unchanged.
 *
 * @template V - Value type for the field in the model
 * @template D - Data type for the field in Firestore
 * @param config - Configuration for the optional Firestore field
 * @returns A field mapping configuration for optional values
 *
 * @example
 * ```ts
 * // Optional boolean that isn't stored when false (saves document space)
 * const isAdminField = optionalFirestoreField<boolean>({
 *   dontStoreIf: false,
 *   defaultReadValue: false
 * });
 *
 * // Optional date with transformation
 * const deletedAtField = optionalFirestoreField<Date, string>({
 *   transformFromData: toJsDate,
 *   transformToData: toISODateString
 * });
 * ```
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory primitive
 * @dbxModelSnapshotFieldOptional true
 * @dbxModelSnapshotFieldTags base, optional, dontstore, transform, factory
 * @dbxModelSnapshotFieldRelated firestore-field
 * @__NO_SIDE_EFFECTS__
 */
export function optionalFirestoreField<V, D>(config?: OptionalFirestoreFieldConfigWithTwoTypeTransform<V, D>): FirestoreModelFieldMapFunctionsConfig<Maybe<V>, Maybe<D>>;
/**
 * Creates a field mapping configuration for optional Firestore fields with same type.
 *
 * Handles transformation and conditional storage of values of the same type.
 *
 * @template T - Type for both the model field and Firestore field
 * @param config - Configuration for the optional Firestore field
 * @returns A field mapping configuration for optional values
 */
export function optionalFirestoreField<T>(config?: OptionalFirestoreFieldConfigWithOneTypeTransform<T>): FirestoreModelFieldMapFunctionsConfig<Maybe<T>, Maybe<T>>;
// @__NO_SIDE_EFFECTS__
export function optionalFirestoreField<V, D = V>(config?: unknown): FirestoreModelFieldMapFunctionsConfig<Maybe<V>, Maybe<D>> {
  // NOTE: Typings for this function internally is weird due to the support for both the one and two type transforms.
  let result: FirestoreModelFieldMapFunctionsConfig<Maybe<V>, Maybe<D>> = FIRESTORE_PASSTHROUGH_FIELD as FirestoreModelFieldMapFunctionsConfig<Maybe<V>, Maybe<D>>;

  if (config) {
    const inputConfig = config as OptionalFirestoreFieldConfigWithOneTypeTransform<V>;
    const { dontStoreDefaultReadValue, dontStoreValueIf: inputDontStoreValueIf, transformData: inputTransformData } = inputConfig; // might be defined.
    const { defaultReadValue: inputDefaultReadValue, dontStoreIf: inputDontStoreIf, transformFromData, transformToData } = config as OptionalFirestoreFieldConfigWithTwoTypeTransform<V, D>;

    const transformData = inputTransformData ?? passThrough;
    const transformFrom = (transformFromData ?? transformData) as MapFunction<D, V>;
    const baseTransformTo = (transformToData ?? transformData) as MapFunction<V, Maybe<D>>;

    const dontStoreValueIf = inputDontStoreValueIf == null ? null : (isEqualToValueDecisionFunction(inputDontStoreValueIf) as Maybe<DecisionFunction<V>>);
    const transformTo =
      dontStoreValueIf == null
        ? baseTransformTo
        : (value: V) => {
            const dontStoreCheck = dontStoreValueIf(value);
            return dontStoreCheck ? null : baseTransformTo(value);
          };

    let loadDefaultReadValueFn: Maybe<Getter<D>>; // set if a default read value is provided

    // setup fromData
    let fromData: MapFunction<Maybe<D>, Maybe<V>>;

    if (inputDefaultReadValue != null) {
      if (typeof inputDefaultReadValue === 'function') {
        loadDefaultReadValueFn = inputDefaultReadValue as Getter<D>;
      } else {
        loadDefaultReadValueFn = () => inputDefaultReadValue;
      }

      fromData = (x) => transformFrom(x ?? (loadDefaultReadValueFn as Getter<D>)());
    } else if (transformFrom === passThrough) {
      fromData = passThrough as MapFunction<Maybe<D>, Maybe<V>>;
    } else {
      fromData = ((x) => (x == null ? x : transformFrom(x))) as MapFunction<Maybe<D>, Maybe<V>>;
    }

    // setup toData
    let dontStoreIf: Maybe<DecisionFunction<D>>;

    if (inputDontStoreIf != null) {
      dontStoreIf = isEqualToValueDecisionFunction(inputDontStoreIf as D | DecisionFunction<D>);
    } else if (dontStoreDefaultReadValue && loadDefaultReadValueFn != null) {
      // only applicable to one-type transforms.
      dontStoreIf = (x) => x === loadDefaultReadValueFn();
    }

    let toData: MapFunction<Maybe<V>, Maybe<D>>;

    if (dontStoreIf == null) {
      toData = ((x: Maybe<V>) => (x == null ? x : (transformTo(x) ?? null))) as MapFunction<Maybe<V>, Maybe<D>>;
    } else {
      const dontStoreValue = dontStoreIf;

      toData = (x: Maybe<V>) => {
        let result: Maybe<D> = x as Maybe<D>;

        if (x != null) {
          const transformedValue = transformTo(x);
          result = transformedValue != null && !dontStoreValue(transformedValue) ? transformedValue : null;
        }

        return result;
      };
    }

    result = firestoreField<Maybe<V>, Maybe<D>>({
      default: null,
      fromData,
      toData
    });
  }

  return result;
}

/**
 * Configuration for {@link optionalFirestorePassthroughJsonField}.
 *
 * Extends {@link CopyValueDeepConfig}, which is what configures the filtering applied on the way in: by
 * default `filter` strips `undefined` values at every depth. `arrayValues`, `filterEmptyValues`, and
 * `transform` are passed through to the copy as-is.
 *
 * @template T - Type for both the model field and Firestore field
 */
export interface OptionalFirestorePassthroughJsonFieldConfig<T extends object> extends CopyValueDeepConfig, Pick<OptionalFirestoreFieldConfig<T, T>, 'defaultReadValue'> {
  /**
   * Whether to store `null` instead of an object that has no keys left after filtering. Defaults to `false`.
   */
  readonly dontStoreIfEmpty?: boolean;
}

/**
 * Creates a field mapping configuration for an optional object field that is stored as-is, aside from
 * the values the filter strips out on the way in.
 *
 * This is the field for json a converter should not model: a third-party api response, a request config
 * whose parameters the vendor extends without warning, an sdk-shaped payload. A strict converter would
 * silently drop whatever it does not name; this one keeps everything.
 *
 * The one thing it does not keep is a value Firestore rejects. Firestore refuses an explicit `undefined`
 * outright — one absent optional field anywhere in the payload fails the whole write — and such a value
 * is exactly what assembling json from `Maybe` inputs produces (a usage object built from whichever
 * token counts a response happened to report, a config a caller spread a `Maybe` into). Solved per-writer
 * it has to be remembered at every call site; solved here it cannot be forgotten.
 *
 * The filtering is RECURSIVE, since json of this kind is nested and its interior is just as capable of
 * carrying an `undefined` as its top level. Non-plain values are retained by reference, so a `Date` (or
 * a `Timestamp`, or a `DocumentReference`) survives the copy intact.
 *
 * Filtering happens on WRITE only. Reads are the plain passthrough — no copy, no traversal — since data
 * that came out of Firestore cannot contain the values being filtered in the first place.
 *
 * A top-level `null` still clears the field: {@link optionalFirestoreField} short-circuits `x == null`
 * ahead of the transform, so `update({ myField: null })` is untouched by this.
 *
 * @param config - Filtering and storage configuration. Defaults to stripping `undefined` values at every depth.
 * @returns A field mapping configuration for optional passthrough json values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory object
 * @dbxModelSnapshotFieldOptional true
 * @dbxModelSnapshotFieldTags json, passthrough, object, raw, optional, undefined, filter, recursive, factory
 * @dbxModelSnapshotFieldRelated optional-firestore-field, firestore-pass-through-field, firestore-sub-object
 * @template T - Type for both the model field and Firestore field
 *
 * @example
 * ```ts
 * fields: {
 *   // { model: 'm', temperature: undefined, provider: { only: ['openai'], sort: undefined } }
 *   // stores as { model: 'm', provider: { only: ['openai'] } }
 *   config: optionalFirestorePassthroughJsonField<MyVendorConfig>(),
 *   // store null rather than an empty object when nothing survives the filtering
 *   usage: optionalFirestorePassthroughJsonField<MyVendorUsage>({ filterEmptyValues: true, dontStoreIfEmpty: true })
 * }
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function optionalFirestorePassthroughJsonField<T extends object>(config?: OptionalFirestorePassthroughJsonFieldConfig<T>): FirestoreModelFieldMapFunctionsConfig<Maybe<T>, Maybe<T>> {
  const { dontStoreIfEmpty, defaultReadValue } = config ?? {};

  return optionalFirestoreField<T>({
    defaultReadValue,
    dontStoreIf: dontStoreIfEmpty ? (x: T) => objectHasNoKeys(x) : undefined,
    // transformToData rather than transformData: the latter is applied in both directions and would copy
    // the field on every READ too.
    transformToData: copyValueDeepFunction(config)
  });
}

/**
 * Configuration for {@link optionalFirestoreJsonStringField}.
 *
 * Extends {@link CopyValueDeepConfig} for parity with {@link optionalFirestorePassthroughJsonField}, so a
 * field can move between the two without its write-side filtering changing meaning.
 *
 * `defaultReadValue` is deliberately absent: the base field applies it in DATA space, which here is the
 * serialized string rather than the object, and a default expressed as raw json is a worse thing to
 * write than the `?? {}` at the read site it would replace. That leaves nothing for a type parameter to
 * describe, so — unlike its passthrough sibling — this config is not generic.
 */
export interface OptionalFirestoreJsonStringFieldConfig extends CopyValueDeepConfig {
  /**
   * Whether to store `null` instead of a value that has no keys left after filtering. Defaults to `false`.
   */
  readonly dontStoreIfEmpty?: boolean;
}

/**
 * Creates a field mapping configuration for an optional object field that is stored as a JSON STRING.
 *
 * The counterpart to {@link optionalFirestorePassthroughJsonField}, and the one to reach for when the
 * json is arbitrary rather than merely unmodelled: a json schema, a tool definition, whatever an llm
 * returned. The passthrough field stores a native Firestore map, and a map cannot represent every legal
 * json value — Firestore forbids an array directly inside an array, which an array-valued `enum`,
 * `const`, `default`, or `examples` produces immediately. That write does not degrade, it FAILS, and it
 * fails from inside whatever was doing the writing with an opaque "invalid nested entity" error.
 *
 * Serializing sidesteps the entire Firestore type system: the stored value is one string, so anything
 * `JSON.stringify` accepts round-trips exactly, including the shapes a map rejects. The cost is that the
 * field is no longer queryable and no longer readable in the Firestore console — pick this one when the
 * json is never a query target, and the passthrough field when it is.
 *
 * Two behaviours worth knowing:
 *
 * - A value only `JSON.stringify` knows how to narrow is narrowed. A `Date` becomes an ISO string and
 *   stays a string on read, where the passthrough field would have kept it a `Timestamp`. Anything
 *   carrying non-json values wants the passthrough field, not this one.
 * - Reads tolerate a legacy native map, so a field migrated from
 *   {@link optionalFirestorePassthroughJsonField} keeps reading documents written before the switch. New
 *   writes are always strings, so a document converts itself the next time it is written.
 *
 * @param config - Filtering and storage configuration. Defaults to stripping `undefined` values at every depth.
 * @returns A field mapping configuration for optional json values stored as a string.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory object
 * @dbxModelSnapshotFieldOptional true
 * @dbxModelSnapshotFieldTags json, string, serialized, stringify, object, raw, optional, arbitrary, schema, factory
 * @dbxModelSnapshotFieldRelated optional-firestore-passthrough-json-field, optional-firestore-field, firestore-sub-object
 * @template T - Type of the model field. Stored as a json string.
 *
 * @example
 * ```ts
 * fields: {
 *   // { model: 'm', text: { format: { schema: { enum: [['a']] } } } }
 *   // stores as the string '{"model":"m","text":{"format":{"schema":{"enum":[["a"]]}}}}'
 *   config: optionalFirestoreJsonStringField<MyVendorConfig>(),
 *   // store null rather than the string '{}' when nothing survives the filtering
 *   usage: optionalFirestoreJsonStringField<MyVendorUsage>({ filterEmptyValues: true, dontStoreIfEmpty: true })
 * }
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function optionalFirestoreJsonStringField<T extends object>(config?: OptionalFirestoreJsonStringFieldConfig): FirestoreModelFieldMapFunctionsConfig<Maybe<T>, Maybe<string>> {
  const { dontStoreIfEmpty } = config ?? {};
  const copyValue = copyValueDeepFunction(config);

  /**
   * Malformed json reads as absent rather than throwing: only this field writes the value, so a string
   * that will not parse means the document was written by something else, and taking the whole document
   * down is a worse answer than reporting the one field missing.
   *
   * @param input - The stored value: a json string, or a legacy native map.
   * @returns The parsed value, or null when the string does not parse.
   */
  function fromStoredValue(input: string): Maybe<T> {
    let result: Maybe<T>;

    if (typeof input === 'string') {
      try {
        result = JSON.parse(input) as T;
      } catch {
        result = null;
      }
    } else {
      // COMPAT: written before this field replaced optionalFirestorePassthroughJsonField, so the stored
      // value is still the native map that field wrote.
      result = input as T;
    }

    return result;
  }

  function toStoredValue(input: T): Maybe<string> {
    const copied = copyValue(input);
    return dontStoreIfEmpty && objectHasNoKeys(copied) ? null : JSON.stringify(copied);
  }

  return optionalFirestoreField<T, string>({
    // cast: the base types a read transform as total, but an unparseable value has no T to return.
    transformFromData: fromStoredValue as MapFunction<string, T>,
    transformToData: toStoredValue
  });
}

/**
 * Configuration for a Firestore field with default model value but without conversion functions.
 *
 * @template V - Value type for the field in the model
 * @template D - Data type for the field in Firestore (defaults to unknown)
 */
export type MapConfiguredFirestoreFieldConfigWithDefault<V, D = unknown> = Omit<FirestoreFieldConfigWithDefault<V, D>, 'fromData' | 'toData'>;

/**
 * Configuration for a Firestore field with default data value but without conversion functions.
 *
 * @template V - Value type for the field in the model
 * @template D - Data type for the field in Firestore (defaults to unknown)
 */
export type MapConfiguredFirestoreFieldConfigWithDefaultData<V, D = unknown> = Omit<FirestoreFieldConfigWithDefaultData<V, D>, 'fromData' | 'toData'>;

/**
 * Configuration for a Firestore field with default values but without conversion functions.
 *
 * @template V - Value type for the field in the model
 * @template D - Data type for the field in Firestore (defaults to unknown)
 */
export type MapConfiguredFirestoreFieldConfig<V, D = unknown> = MapConfiguredFirestoreFieldConfigWithDefault<V, D> | MapConfiguredFirestoreFieldConfigWithDefaultData<V, D>;

/**
 * Configuration for a Firestore field with optional default model value but without conversion functions.
 *
 * @template V - Value type for the field in the model
 * @template D - Data type for the field in Firestore (defaults to unknown)
 */
export type DefaultMapConfiguredFirestoreFieldConfig<V, D = unknown> = Omit<FirestoreFieldConfigWithDefault<V, D>, 'fromData' | 'toData' | 'default'> & Partial<Pick<FirestoreFieldConfigWithDefault<V, D>, 'default'>>;

/**
 * Configuration for an optional Firestore field without conversion functions or defaults.
 *
 * @template V - Value type for the field in the model
 * @template D - Data type for the field in Firestore (defaults to unknown)
 */
export type OptionalMapConfiguredFirestoreFieldConfig<V, D = unknown> = Omit<BaseFirestoreFieldConfig<V, D>, 'fromData' | 'toData' | 'defaultBeforeSave'>;

/**
 * Configuration for a Firestore string field with optional transformation.
 *
 * @template S - String type for the field (defaults to string)
 */
export interface FirestoreStringConfig<S extends string = string> extends DefaultMapConfiguredFirestoreFieldConfig<S, S> {
  /**
   * Optional transformation to apply to the string value
   */
  readonly transform?: TransformStringFunctionConfigInput<S>;
}

/**
 * Default value for required Firestore string fields when the field is missing from the document.
 */
export const DEFAULT_FIRESTORE_STRING_FIELD_VALUE = '';

/**
 * Creates a field mapping configuration for Firestore string fields.
 *
 * Defaults to empty string `''` when the field is missing. Supports optional string
 * transformation (e.g., lowercase, trim) applied on both read and write.
 *
 * @param config - Configuration for the string field.
 * @returns A field mapping configuration for string values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory primitive
 * @dbxModelSnapshotFieldTags string, text, transform, lowercase, factory
 * @dbxModelSnapshotFieldRelated optional-firestore-string
 * @template S - String type for the field (defaults to string)
 *
 * @example
 * ```ts
 * // Simple string field with default
 * const nameField = firestoreString({ default: 'unnamed' });
 *
 * // String field with lowercase transformation
 * const emailField = firestoreString({ transform: 'lowercase' });
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreString<S extends string = string>(config?: FirestoreStringConfig<S>) {
  const transform: Maybe<TransformStringFunctionConfig<S>> = transformStringFunctionConfig(config?.transform);
  const transformData = transform ? (transformStringFunction(transform) as MapFunction<S, S>) : passThrough;

  return firestoreField<S, S>({
    default: DEFAULT_FIRESTORE_STRING_FIELD_VALUE as S,
    ...config,
    fromData: transformData,
    toData: transformData
  });
}

/**
 * Configuration for an optional Firestore string field with transformation.
 *
 * @template S - String type for the field (defaults to string)
 */
export type OptionalFirestoreString<S extends string = string> = OptionalOneTypeFirestoreFieldConfig<S> & Pick<FirestoreStringConfig<S>, 'transform'>;

/**
 * Creates a field mapping configuration for optional Firestore string fields.
 *
 * @param config - Configuration for the optional string field.
 * @returns A field mapping configuration for optional string values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory primitive
 * @dbxModelSnapshotFieldOptional true
 * @dbxModelSnapshotFieldTags string, text, optional, transform, factory
 * @dbxModelSnapshotFieldRelated firestore-string
 * @template S - String type for the field (defaults to string)
 *
 * @example
 * ```ts
 * fields: {
 *   nickname: optionalFirestoreString()
 * }
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function optionalFirestoreString<S extends string = string>(config?: OptionalFirestoreString<S>) {
  const transform: Maybe<TransformStringFunctionConfig<S>> = transformStringFunctionConfig(config?.transform);
  const transformData = transform ? (transformStringFunction(transform) as MapFunction<S, S>) : passThrough;

  return optionalFirestoreField<S>({
    ...config,
    transformData
  });
}

/**
 * Configuration for a Firestore enum field.
 *
 * @template S - Enum type (string or number)
 */
export type FirestoreEnumConfig<S extends string | number> = MapConfiguredFirestoreFieldConfigWithDefault<S, S>;

/**
 * Creates a field mapping configuration for Firestore enum fields.
 *
 * @param config - Configuration for the enum field.
 * @returns A field mapping configuration for enum values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory primitive
 * @dbxModelSnapshotFieldTags enum, string, number, factory
 * @dbxModelSnapshotFieldRelated optional-firestore-enum
 * @template S - Enum type (string or number)
 *
 * @example
 * ```ts
 * fields: {
 *   status: firestoreEnum<UserStatus>({ default: UserStatus.Pending })
 * }
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreEnum<S extends string | number>(config: FirestoreEnumConfig<S>): FirestoreModelFieldMapFunctionsConfig<S, S> {
  return firestoreField<S, S>({
    ...config,
    fromData: passThrough,
    toData: passThrough
  });
}

/**
 * Configuration for an optional Firestore enum field.
 *
 * @template S - Enum type (string or number)
 */
export type OptionalFirestoreEnumConfig<S extends string | number> = OptionalOneTypeFirestoreFieldConfig<S>;

/**
 * Creates a field mapping configuration for optional Firestore enum fields.
 *
 * @param config - Configuration for the optional enum field.
 * @returns A field mapping configuration for optional enum values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory primitive
 * @dbxModelSnapshotFieldOptional true
 * @dbxModelSnapshotFieldTags enum, optional, string, number, factory
 * @dbxModelSnapshotFieldRelated firestore-enum
 * @template S - Enum type (string or number)
 *
 * @__NO_SIDE_EFFECTS__
 */
export function optionalFirestoreEnum<S extends string | number>(config?: OptionalFirestoreEnumConfig<S>) {
  return optionalFirestoreField<S>(config);
}

/**
 * Creates a field mapping configuration for Firestore UID fields.
 *
 * @returns A field mapping configuration for Firebase Auth user IDs.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory model-key
 * @dbxModelSnapshotFieldTags uid, user, owner, account, auth, string, factory
 * @dbxModelSnapshotFieldRelated optional-firestore-uid
 *
 * @example
 * ```ts
 * fields: {
 *   uid: firestoreUID()
 * }
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreUID() {
  return firestoreString<FirebaseAuthUserId>({
    default: ''
  });
}

/**
 * Creates a field mapping configuration for optional Firestore UID fields.
 *
 * @returns A field mapping configuration for optional Firebase Auth user IDs.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory model-key
 * @dbxModelSnapshotFieldOptional true
 * @dbxModelSnapshotFieldTags uid, user, owner, account, auth, optional, string, factory
 * @dbxModelSnapshotFieldRelated firestore-uid
 *
 * @__NO_SIDE_EFFECTS__
 */
export function optionalFirestoreUID() {
  return optionalFirestoreString();
}

/**
 * Pre-built field mapping for Firestore model key strings. Defaults to empty string.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory model-key
 * @dbxModelSnapshotFieldTags model, key, string, reference, ref, pointer, builtin
 * @example
 * ```ts
 * fields: {
 *   m: firestoreModelKeyString
 * }
 * ```
 */
export const firestoreModelKeyString = firestoreString();

/**
 * Pre-built field mapping for Firestore model ID strings. Defaults to empty string.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory model-key
 * @dbxModelSnapshotFieldTags model, id, string, reference, pointer, builtin
 * @example
 * ```ts
 * fields: {
 *   id: firestoreModelIdString
 * }
 * ```
 */
export const firestoreModelIdString = firestoreString();

/**
 * Configuration for a Firestore date field.
 *
 * @template Date - JavaScript Date object type
 * @template string - ISO8601 date string format in Firestore
 */
export type FirestoreDateFieldConfig = DefaultMapConfiguredFirestoreFieldConfig<Date, string> & {
  /**
   * Whether to save the default date as the current timestamp
   */
  readonly saveDefaultAsNow?: boolean;
};

/**
 * Creates a field mapping configuration for Firestore date fields.
 *
 * Handles conversion between JavaScript Date objects and ISO8601 strings stored in Firestore.
 * Defaults to `new Date()` when the field is missing. Use `saveDefaultAsNow` to automatically
 * store the current timestamp when a new document is created.
 *
 * @param config - Configuration for the date field.
 * @returns A field mapping configuration for Date values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory date
 * @dbxModelSnapshotFieldTags date, time, iso, timestamp, factory
 * @dbxModelSnapshotFieldRelated optional-firestore-date, firestore-date-number
 *
 * @example
 * ```ts
 * // Date field that auto-saves current time on creation
 * const createdAtField = firestoreDate({ saveDefaultAsNow: true });
 *
 * // Date field with a fixed default
 * const startDateField = firestoreDate({ default: new Date('2020-01-01') });
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreDate(config: FirestoreDateFieldConfig = {}) {
  return firestoreField<Date, ISO8601DateString>({
    default: config.default ?? (() => new Date()),
    defaultBeforeSave: config.defaultBeforeSave ?? (config.saveDefaultAsNow ? formatToISO8601DateString : null),
    fromData: toJsDate,
    toData: toISODateString
  });
}

/**
 * Configuration for an optional Firestore date field.
 *
 * @template Date - JavaScript Date object type
 * @template ISO8601DateString - ISO8601 date string format in Firestore
 */
export type OptionalFirestoreDateFieldConfig = OptionalFirestoreFieldConfig<Date, ISO8601DateString>;

/**
 * Creates a field mapping configuration for optional Firestore date fields.
 *
 * Handles conversion between JavaScript Date objects and ISO8601 strings stored in Firestore.
 *
 * @param config - Configuration for the optional date field.
 * @returns A field mapping configuration for optional Date values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory date
 * @dbxModelSnapshotFieldOptional true
 * @dbxModelSnapshotFieldTags date, time, iso, optional, factory
 * @dbxModelSnapshotFieldRelated firestore-date
 *
 * @example
 * ```ts
 * fields: {
 *   deletedAt: optionalFirestoreDate()
 * }
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function optionalFirestoreDate(config?: OptionalFirestoreDateFieldConfig) {
  const inputDontStoreValueIf = config?.dontStoreValueIf;
  let dontStoreValueIf = inputDontStoreValueIf;

  if (dontStoreValueIf != null && isDate(dontStoreValueIf)) {
    const comparisonDate = dontStoreValueIf;
    dontStoreValueIf = (x) => isSameDate(x, comparisonDate);
  }

  return optionalFirestoreField<Date, ISO8601DateString>({
    ...config,
    dontStoreValueIf,
    transformFromData: toJsDate,
    transformToData: toISODateString
  });
}

/**
 * Configuration for a Firestore date field that is stored as a number.
 */
export type FirestoreDateNumberFieldConfig = DefaultMapConfiguredFirestoreFieldConfig<Date, number> & {
  /**
   * Whether to save the default date as the current timestamp
   */
  readonly saveDefaultAsNow?: boolean;
  /**
   * Converts a Date object to a number.
   */
  readonly fromDate: (input: Date) => number;
  /**
   * Converts a number to a Date object.
   */
  readonly toDate: (input: number) => Date;
};

/**
 * Creates a field mapping configuration for Firestore date fields stored as numbers.
 *
 * Handles conversion between JavaScript Date objects and numeric representations
 * using the provided `fromDate`/`toDate` conversion functions.
 *
 * @param config - Configuration including custom Date-to-number conversion functions.
 * @returns A field mapping configuration for Date values stored as numbers.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory date
 * @dbxModelSnapshotFieldTags date, number, timestamp, factory
 * @dbxModelSnapshotFieldRelated optional-firestore-date-number, firestore-unix-date-time-seconds-number
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreDateNumber(config: FirestoreDateNumberFieldConfig) {
  const { fromDate, toDate } = config;
  return firestoreField<Date, number>({
    default: config.default ?? (() => new Date()),
    defaultBeforeSave: config.defaultBeforeSave ?? (config.saveDefaultAsNow ? fromDate(new Date()) : null),
    fromData: toDate,
    toData: fromDate
  });
}

/**
 * Configuration for an optional Firestore date field.
 *
 * @template Date - JavaScript Date object type
 * @template ISO8601DateString - ISO8601 date string format in Firestore
 */
export type OptionalFirestoreDateNumberFieldConfig = OptionalFirestoreFieldConfig<Date, number> & Pick<FirestoreDateNumberFieldConfig, 'fromDate' | 'toDate'>;

/**
 * Creates a field mapping configuration for optional Firestore date field that is stored as a number.
 *
 * @param config - Configuration for the optional date field.
 * @returns A field mapping configuration for optional Date values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory date
 * @dbxModelSnapshotFieldOptional true
 * @dbxModelSnapshotFieldTags date, number, timestamp, optional, factory
 * @dbxModelSnapshotFieldRelated firestore-date-number
 *
 * @__NO_SIDE_EFFECTS__
 */
export function optionalFirestoreDateNumber(config: OptionalFirestoreDateNumberFieldConfig) {
  const { fromDate, toDate, dontStoreValueIf: inputDontStoreValueIf } = config;

  let dontStoreValueIf = inputDontStoreValueIf;

  if (dontStoreValueIf != null && isDate(dontStoreValueIf)) {
    const comparisonDate = dontStoreValueIf;
    dontStoreValueIf = (x) => isSameDate(x, comparisonDate);
  }

  return optionalFirestoreField<Date, number>({
    ...config,
    dontStoreValueIf,
    transformFromData: toDate,
    transformToData: fromDate
  });
}

export type FirestoreUnixDateTimeSecondsNumberFieldConfig = Omit<FirestoreDateNumberFieldConfig, 'fromDate' | 'toDate'>;

/**
 * Creates a field mapping configuration for Firestore Date fields that are stored as a UnixDateTimeSecondsNumber.
 *
 * @param config - Configuration for the date field.
 * @returns A field mapping configuration for Date values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory date
 * @dbxModelSnapshotFieldTags date, time, unix, seconds, number, timestamp, factory
 * @dbxModelSnapshotFieldRelated optional-firestore-unix-date-time-seconds-number, firestore-date-number
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreUnixDateTimeSecondsNumber(config: FirestoreUnixDateTimeSecondsNumberFieldConfig) {
  return firestoreDateNumber({
    ...config,
    fromDate: unixDateTimeSecondsNumberFromDate,
    toDate: dateFromDateOrTimeSecondsNumber
  });
}

export type OptionalFirestoreUnixDateTimeSecondsNumberFieldConfig = Omit<OptionalFirestoreDateNumberFieldConfig, 'fromDate' | 'toDate'>;

/**
 * Creates a field mapping configuration for optional Firestore Date fields that are stored as a UnixDateTimeSecondsNumber.
 *
 * @param config - Configuration for the optional date field.
 * @returns A field mapping configuration for optional Date values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory date
 * @dbxModelSnapshotFieldOptional true
 * @dbxModelSnapshotFieldTags date, time, unix, seconds, number, timestamp, optional, factory
 * @dbxModelSnapshotFieldRelated firestore-unix-date-time-seconds-number, optional-firestore-date-number
 *
 * @__NO_SIDE_EFFECTS__
 */
export function optionalFirestoreUnixDateTimeSecondsNumber(config?: OptionalFirestoreUnixDateTimeSecondsNumberFieldConfig) {
  return optionalFirestoreDateNumber({
    ...config,
    fromDate: unixDateTimeSecondsNumberFromDate,
    toDate: dateFromDateOrTimeSecondsNumber
  });
}

/**
 * Configuration for a Firestore boolean field.
 */
export type FirestoreBooleanFieldConfig = MapConfiguredFirestoreFieldConfigWithDefault<boolean, boolean>;

/**
 * Creates a field mapping configuration for Firestore boolean fields.
 *
 * @param config - Configuration for the boolean field.
 * @returns A field mapping configuration for boolean values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory primitive
 * @dbxModelSnapshotFieldTags boolean, flag, factory
 * @dbxModelSnapshotFieldRelated optional-firestore-boolean
 *
 * @example
 * ```ts
 * fields: {
 *   active: firestoreBoolean({ default: true })
 * }
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreBoolean(config: FirestoreBooleanFieldConfig) {
  return firestoreField<boolean, boolean>({
    default: config.default,
    fromData: passThrough,
    toData: passThrough
  });
}

/**
 * Configuration for an optional Firestore boolean field.
 */
export type OptionalFirestoreBooleanFieldConfig = OptionalOneTypeFirestoreFieldConfig<boolean>;

/**
 * Creates a field mapping configuration for optional Firestore boolean fields.
 *
 * @param config - Configuration for the optional boolean field.
 * @returns A field mapping configuration for optional boolean values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory primitive
 * @dbxModelSnapshotFieldOptional true
 * @dbxModelSnapshotFieldTags boolean, flag, optional, dontstore, factory
 * @dbxModelSnapshotFieldRelated firestore-boolean
 *
 * @example
 * ```ts
 * fields: {
 *   ns: optionalFirestoreBoolean()
 * }
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function optionalFirestoreBoolean(config?: OptionalFirestoreBooleanFieldConfig) {
  return optionalFirestoreField(config);
}

/**
 * Configuration for a Firestore number field with optional transformation.
 *
 * @template N - Number type for the field (defaults to number)
 */
export interface FirestoreNumberConfig<N extends number = number> extends MapConfiguredFirestoreFieldConfigWithDefault<N, N> {
  /**
   * Whether to save the default value if no value is provided
   */
  readonly saveDefault?: Maybe<boolean>;
  /**
   * Optional transformation to apply to the number value
   */
  readonly transform?: TransformNumberFunctionConfigInput<N>;
}

/**
 * Creates a field mapping configuration for Firestore number fields.
 *
 * @param config - Configuration for the number field.
 * @returns A field mapping configuration for number values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory primitive
 * @dbxModelSnapshotFieldTags number, integer, transform, factory
 * @dbxModelSnapshotFieldRelated optional-firestore-number
 * @template N - Number type for the field (defaults to number)
 *
 * @example
 * ```ts
 * fields: {
 *   count: firestoreNumber({ default: 0 })
 * }
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreNumber<N extends number = number>(config: FirestoreNumberConfig<N>) {
  const transform: Maybe<TransformNumberFunctionConfig<N>> = config?.transform ? (typeof config.transform === 'function' ? { transform: config?.transform } : config?.transform) : undefined;
  const transformData = transform ? (transformNumberFunction<N>(transform) as MapFunction<N, N>) : passThrough;

  return firestoreField<N, N>({
    ...config,
    defaultBeforeSave: (config.defaultBeforeSave ?? config.saveDefault) ? config.default : undefined,
    fromData: transformData,
    toData: transformData
  });
}

/**
 * Configuration for an optional Firestore number field with transformation.
 *
 * @template N - Number type for the field (defaults to number)
 */
export type OptionalFirestoreNumberFieldConfig<N extends number = number> = OptionalOneTypeFirestoreFieldConfig<N> & Pick<FirestoreNumberConfig<N>, 'transform'>;

/**
 * Creates a field mapping configuration for optional Firestore number fields.
 *
 * @param config - Configuration for the optional number field.
 * @returns A field mapping configuration for optional number values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory primitive
 * @dbxModelSnapshotFieldOptional true
 * @dbxModelSnapshotFieldTags number, integer, optional, transform, factory
 * @dbxModelSnapshotFieldRelated firestore-number
 * @template N - Number type for the field (defaults to number)
 *
 * @__NO_SIDE_EFFECTS__
 */
export function optionalFirestoreNumber<N extends number = number>(config?: OptionalFirestoreNumberFieldConfig<N>) {
  const transform: Maybe<TransformNumberFunctionConfig<N>> = config?.transform ? (typeof config.transform === 'function' ? { transform: config?.transform } : config?.transform) : undefined;
  const transformData = transform ? (transformNumberFunction<N>(transform) as MapFunction<N, N>) : passThrough;

  return optionalFirestoreField<N>({
    ...config,
    transformData
  });
}

/**
 * Configuration for a Firestore array field with optional sorting.
 *
 * @template T - Type of elements in the array
 */
export type FirestoreArrayFieldConfig<T> = DefaultMapConfiguredFirestoreFieldConfig<T[], T[]> & Partial<SortCompareFunctionRef<T>> & Partial<FirestoreFieldDefault<T[]>>;

/**
 * Creates a field mapping configuration for Firestore array fields.
 *
 * Defaults to an empty array when the field is missing. Supports optional sorting
 * via `sortWith` which is applied on both read and write.
 *
 * @param config - Configuration for the array field.
 * @returns A field mapping configuration for array values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory array
 * @dbxModelSnapshotFieldTags array, list, sort, factory
 * @dbxModelSnapshotFieldRelated optional-firestore-array, firestore-unique-array
 * @template T - Type of elements in the array
 *
 * @example
 * ```ts
 * // Array of strings sorted alphabetically
 * const tagsField = firestoreArray<string>({
 *   sortWith: (a, b) => a.localeCompare(b)
 * });
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreArray<T>(config: FirestoreArrayFieldConfig<T>) {
  const sortFn = sortValuesFunctionOrMapIdentityWithSortRef(config);
  return firestoreField<T[], T[]>({
    default: config.default ?? (() => []),
    defaultBeforeSave: config.defaultBeforeSave,
    fromData: (x: T[]) => sortFn(x, false),
    toData: (x: T[]) => sortFn(x, true)
  });
}

/**
 * Configuration for an optional Firestore array field with filtering and sorting options.
 *
 * @template T - Type of elements in the array
 */
export type OptionalFirestoreArrayFieldConfig<T> = Omit<OptionalFirestoreFieldConfigWithOneTypeTransform<T[]>, 'dontStoreIf' | 'dontStoreIfValue' | 'transformFromData' | 'transformToData'> &
  Pick<FirestoreArrayFieldConfig<T>, 'sortWith'> & {
    /**
     * Filters the function uniquely. If true uses the unique function.
     */
    readonly filterUnique?: T extends PrimativeKey ? FilterUniqueFunction<T, T> | true : never;
    /**
     * Removes the value from the object if the decision returns true.
     */
    readonly dontStoreIf?: DecisionFunction<T[]>;
    /**
     * The array is not stored if it is empty.
     *
     * Defaults to false.
     */
    readonly dontStoreIfEmpty?: boolean;
  };

/**
 * Creates a field mapping configuration for optional Firestore array fields.
 *
 * Supports unique filtering and conditional storage based on array content.
 *
 * @param config - Configuration for the optional array field.
 * @returns A field mapping configuration for optional array values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory array
 * @dbxModelSnapshotFieldOptional true
 * @dbxModelSnapshotFieldTags array, list, optional, unique, dontstore, factory
 * @dbxModelSnapshotFieldRelated firestore-array
 * @template T - Type of elements in the array
 *
 * @example
 * ```ts
 * fields: {
 *   tags: optionalFirestoreArray<string>({ filterUnique: true, dontStoreIfEmpty: true })
 * }
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function optionalFirestoreArray<T>(config?: OptionalFirestoreArrayFieldConfig<T>) {
  const sortFn = sortValuesFunctionOrMapIdentityWithSortRef(config);

  const inputDontStoreIf = config?.dontStoreIf;
  const shouldNotStoreIfEmpty = config?.dontStoreIfEmpty ?? false;

  let dontStoreIf: Maybe<DecisionFunction<T[]>>;

  if (inputDontStoreIf == null) {
    dontStoreIf = shouldNotStoreIfEmpty
      ? (x: T[]) => {
          return x.length === 0;
        }
      : undefined;
  } else {
    dontStoreIf = shouldNotStoreIfEmpty ? (x: T[]) => x.length === 0 || inputDontStoreIf(x) : inputDontStoreIf;
  }

  const inputFilterUnique = config?.filterUnique === true ? (unique as FilterUniqueFunction<T, any>) : (config?.filterUnique as FilterUniqueFunction<T, any>);
  const filterUniqueValuesFn: Maybe<MapSameFunction<T[]>> =
    inputFilterUnique == null
      ? undefined
      : (x) => {
          return inputFilterUnique(x);
        };

  const inputTransformData = config?.transformData;
  const sortArrayFn = isMapIdentityFunction(sortFn) ? undefined : (x: T[]) => sortFn(x, true);
  const transformData = chainMapSameFunctions([filterUniqueValuesFn, inputTransformData, sortArrayFn]);

  return optionalFirestoreField<T[]>({
    ...config,
    dontStoreIf,
    transformData
  });
}

/**
 * Configuration for a Firestore array field with unique filtering.
 *
 * @template T - Type of elements in the array
 * @template K - Key type for filtering uniqueness (defaults to T if it's a primative key)
 */
export type FirestoreUniqueArrayFieldConfig<T, K extends PrimativeKey = T extends PrimativeKey ? T : PrimativeKey> = FirestoreArrayFieldConfig<T> &
  Partial<SortCompareFunctionRef<T>> & {
    /**
     * Function to filter array elements for uniqueness
     */
    readonly filterUnique: FilterUniqueFunction<T, K> | true;
  };

/**
 * Creates a field mapping configuration for Firestore array fields with unique filtering.
 *
 * @param config - Configuration for the unique array field.
 * @returns A field mapping configuration for unique array values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory array
 * @dbxModelSnapshotFieldTags array, list, unique, dedupe, factory
 * @dbxModelSnapshotFieldRelated firestore-unique-keyed-array, firestore-unique-string-array, firestore-unique-number-array, firestore-array
 * @template T - Type of elements in the array
 * @template K - Key type for filtering uniqueness
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreUniqueArray<T, K extends PrimativeKey = T extends PrimativeKey ? T : PrimativeKey>(config: FirestoreUniqueArrayFieldConfig<T, K>) {
  const { filterUnique: inputFilterUnique } = config;
  const filterUnique = inputFilterUnique === true ? (unique as FilterUniqueFunction<T, any>) : inputFilterUnique;
  const sortFn = sortValuesFunctionOrMapIdentityWithSortRef(config);

  return firestoreField<T[], T[]>({
    default: config.default ?? (() => []),
    defaultBeforeSave: config.defaultBeforeSave,
    fromData: (x: T[]) => sortFn(filterUnique(x), false),
    toData: (x: T[]) => sortFn(filterUnique(x), true)
  });
}

/**
 * Configuration for a Firestore array field with unique filtering based on a key function.
 *
 * @template T - Type of elements in the array
 * @template K - Type of the key used for uniqueness (defaults to PrimativeKey)
 */
export type FirestoreUniqueKeyedArrayFieldConfig<T, K extends PrimativeKey = PrimativeKey> = FirestoreArrayFieldConfig<T> & {
  /**
   * Function to extract the key from an array element for uniqueness checking
   */
  readonly readKey: ReadKeyFunction<T, K>;
};

/**
 * Creates a field mapping configuration for Firestore array fields with unique filtering based on a key function.
 *
 * @param config - Configuration for the keyed unique array field.
 * @returns A field mapping configuration for keyed unique array values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory array
 * @dbxModelSnapshotFieldTags array, list, unique, dedupe, key, factory
 * @dbxModelSnapshotFieldRelated firestore-unique-array
 * @template T - Type of elements in the array
 * @template K - Type of the key used for uniqueness
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreUniqueKeyedArray<T, K extends PrimativeKey = PrimativeKey>(config: FirestoreUniqueKeyedArrayFieldConfig<T, K>) {
  return firestoreUniqueArray({
    ...config,
    filterUnique: filterUniqueFunction<T, K>(config.readKey)
  });
}

/**
 * Configuration for a Firestore array field of enum values.
 *
 * @template S - Enum type (string or number)
 */
export type FirestoreEnumArrayFieldConfig<S extends string | number> = Omit<FirestoreUniqueArrayFieldConfig<S>, 'filterUnique'>;

/**
 * Creates a field mapping configuration for Firestore array fields of unique enum values.
 *
 * @param config - Configuration for the enum array field.
 * @returns A field mapping configuration for enum array values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory array
 * @dbxModelSnapshotFieldTags array, enum, unique, flags, tags, factory
 * @template S - Enum type (string or number)
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreEnumArray<S extends string | number>(config: FirestoreEnumArrayFieldConfig<S> = {}) {
  return firestoreUniqueArray<S, S>({
    ...config,
    filterUnique: unique
  });
}

/**
 * Configuration for a Firestore array field of unique string values.
 *
 * @template S - String type (defaults to string)
 */
export type FirestoreUniqueStringArrayFieldConfig<S extends string = string> = Omit<FirestoreUniqueArrayFieldConfig<S>, 'filterUnique'> & FilterUniqueStringsTransformConfig;

/**
 * Creates a field mapping configuration for Firestore array fields of unique string values.
 *
 * @param config - Configuration for the unique string array field.
 * @returns A field mapping configuration for unique string array values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory array
 * @dbxModelSnapshotFieldTags array, list, unique, dedupe, string, text, factory
 * @dbxModelSnapshotFieldRelated firestore-unique-array, firestore-unique-number-array, firestore-enum-array
 * @template S - String type (defaults to string)
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreUniqueStringArray<S extends string = string>(config?: FirestoreUniqueStringArrayFieldConfig<S>) {
  const filterUnique = (config == null ? unique : filterUniqueTransform(config)) as FilterUniqueFunction<S>;
  return firestoreUniqueArray<S, S>({
    ...config,
    filterUnique: filterUnique
  });
}

/**
 * Pre-built field mapping for arrays of unique Firestore model key strings.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory model-key
 * @dbxModelSnapshotFieldTags model, key, array, unique, reference, ref, pointer, builtin
 * @example
 * ```ts
 * fields: {
 *   b: firestoreModelKeyArrayField
 * }
 * ```
 */
export const firestoreModelKeyArrayField = firestoreUniqueStringArray<FirestoreModelKey>({});

/**
 * Pre-built field mapping for arrays of unique Firestore model ID strings.
 * Alias for {@link firestoreModelKeyArrayField}.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory model-key
 * @dbxModelSnapshotFieldTags model, id, array, unique, reference, pointer, builtin
 */
export const firestoreModelIdArrayField = firestoreModelKeyArrayField;

/**
 * Configuration for a Firestore array field of unique number values.
 *
 * @template S - Number type (defaults to number)
 */
export type FirestoreUniqueNumberArrayFieldConfig<S extends number = number> = Omit<FirestoreUniqueArrayFieldConfig<S>, 'filterUnique'>;

/**
 * Creates a field mapping configuration for Firestore array fields of unique number values.
 *
 * @param config - Configuration for the unique number array field.
 * @returns A field mapping configuration for unique number array values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory array
 * @dbxModelSnapshotFieldTags array, list, unique, dedupe, number, factory
 * @dbxModelSnapshotFieldRelated firestore-unique-array, firestore-unique-string-array
 * @template S - Number type (defaults to number)
 *
 * @__NO_SIDE_EFFECTS__
 */
// eslint-disable-next-line sonarjs/no-identical-functions -- exposes a distinct typed alias for number arrays
export function firestoreUniqueNumberArray<S extends number = number>(config?: FirestoreUniqueNumberArrayFieldConfig<S>) {
  return firestoreUniqueArray<S, S>({
    ...config,
    filterUnique: unique
  });
}

/**
 * Configuration for a Firestore array field with custom encoding/decoding of values.
 *
 * @template T - Type of elements in the model array
 * @template E - Type of encoded elements in Firestore (string or number)
 */
export type FirestoreEncodedArrayFieldConfig<T, E extends string | number> = DefaultMapConfiguredFirestoreFieldConfig<T[], E[]> &
  Partial<SortCompareFunctionRef<T>> & {
    /**
     * Conversion functions for encoding/decoding array elements
     */
    readonly convert: {
      /**
       * Function to convert from Firestore data to model value
       */
      fromData: MapFunction<E, T>;
      /**
       * Function to convert from model value to Firestore data
       */
      toData: MapFunction<T, E>;
    };
  };

/**
 * Creates a field mapping configuration for Firestore array fields with custom encoding.
 *
 * Encodes model values to string or number representations for storage, and decodes them on read.
 * Useful when the model type is richer than what should be stored directly in Firestore.
 *
 * @param config - Configuration for the encoded array field.
 * @returns A field mapping configuration for encoded array values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory array
 * @dbxModelSnapshotFieldTags array, list, encoded, encode, decode, compact, transform, factory
 * @dbxModelSnapshotFieldRelated firestore-dencoder-array, firestore-object-array, firestore-encoded-object-map
 * @template T - Type of elements in the model array
 * @template E - Type of encoded elements in Firestore (string or number)
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreEncodedArray<T, E extends string | number>(config: FirestoreEncodedArrayFieldConfig<T, E>) {
  const { fromData, toData } = config.convert;
  const sortFn = sortValuesFunctionOrMapIdentityWithSortRef(config);

  return firestoreField<T[], E[]>({
    default: config.default ?? (() => []),
    defaultBeforeSave: config.defaultBeforeSave,
    fromData: (input: E[]) => sortFn((input as MaybeSo<E>[]).map(fromData), false),
    toData: (input: T[]) => filterMaybeArrayValues((sortFn(input, true) as MaybeSo<T>[]).map(toData))
  });
}

/**
 * Configuration for a Firestore array field with primative key encoding/decoding.
 *
 * @template D - Type of decoded elements in the model array
 * @template E - Type of encoded elements in Firestore
 */
export type FirestoreDencoderArrayFieldConfig<D extends PrimativeKey, E extends PrimativeKey> = DefaultMapConfiguredFirestoreFieldConfig<D[], E[]> & {
  /**
   * Function that handles both encoding and decoding of array elements
   */
  readonly dencoder: PrimativeKeyDencoderFunction<D, E>;
};

/**
 * Creates a field mapping configuration for Firestore array fields using a dencoder (encode/decode) function.
 *
 * The dencoder is a single function that handles both encoding (model → Firestore) and decoding
 * (Firestore → model) directions, leveraging {@link PrimativeKeyDencoderFunction}.
 *
 * @param config - Configuration for the decoder array field.
 * @returns A field mapping configuration for encoded primative key array values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory array
 * @dbxModelSnapshotFieldTags array, list, encoded, encode, decode, dencoder, compact, factory
 * @dbxModelSnapshotFieldRelated firestore-encoded-array, firestore-dencoder-string-array, firestore-dencoder-map
 * @template D - Type of decoded elements in the model array
 * @template E - Type of encoded elements in Firestore
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreDencoderArray<D extends PrimativeKey, E extends PrimativeKey>(config: FirestoreDencoderArrayFieldConfig<D, E>) {
  const { dencoder } = config;
  return firestoreField<D[], E[]>({
    default: config.default ?? (() => []),
    defaultBeforeSave: config.defaultBeforeSave,
    fromData: dencoder,
    toData: dencoder
  });
}

/**
 * Configuration for a Firestore array field that encodes primative keys to a string representation.
 *
 * @template D - Type of decoded elements in the model array
 * @template E - Type of encoded elements (intermediate representation)
 * @template S - String type for storage in Firestore
 */
export type FirestoreDencoderStringArrayFieldConfig<D extends PrimativeKey, E extends PrimativeKey, S extends string = string> = DefaultMapConfiguredFirestoreFieldConfig<D[], S> & {
  /**
   * Function that handles both encoding and decoding of array elements to/from string
   */
  readonly dencoder: PrimativeKeyStringDencoderFunction<D, E, S>;
};

/**
 * Creates a field mapping configuration for Firestore array fields that encode primative keys to a string representation.
 *
 * An array that is stored as an encoded string using a PrimativeKeyDencoderString configuration.
 *
 * @param config - Configuration for the string decoder array field.
 * @returns A field mapping configuration for string-encoded primative key array values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory array
 * @dbxModelSnapshotFieldTags array, list, encoded, encode, decode, dencoder, string, compact, factory
 * @dbxModelSnapshotFieldRelated firestore-dencoder-array, firestore-encoded-array
 * @template D - Type of decoded elements in the model array
 * @template E - Type of encoded elements (intermediate representation)
 * @template S - String type for storage in Firestore
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreDencoderStringArray<D extends PrimativeKey, E extends PrimativeKey, S extends string = string>(config: FirestoreDencoderStringArrayFieldConfig<D, E, S>) {
  const { dencoder } = config;
  return firestoreField<D[], S>({
    default: config.default ?? (() => []),
    defaultBeforeSave: config.defaultBeforeSave,
    fromData: dencoder as (input: S) => D[],
    toData: dencoder
  });
}

/**
 * A Firestore map type. Firestore/JSON maps only support string keys.
 *
 * @template T - Value type in the map
 * @template K - Key type (must extend string)
 */
export type FirestoreMapFieldType<T, K extends string = string> = Record<K, T>;

/**
 * Configuration for a {@link firestoreMap} field.
 */
export type FirestoreMapFieldConfig<T, K extends string = string> = DefaultMapConfiguredFirestoreFieldConfig<FirestoreMapFieldType<T, K>, FirestoreMapFieldType<T, K>> &
  Partial<FirestoreFieldDefault<FirestoreMapFieldType<T, K>>> & {
    /**
     * Optional filter to apply when saving to data.
     *
     * By default will filter all null/undefined values from maps.
     */
    readonly mapFilter?: FilterKeyValueTuplesInput<FirestoreMapFieldType<K>>;
    /**
     * Optional map function to apply to each input value before saving.
     */
    readonly mapFieldValues?: MapFunction<Maybe<T>, Maybe<T>>;
  };

/**
 * Creates a field mapping configuration for Firestore map-type (key-value object) fields.
 *
 * By default, removes all null/undefined keys from the object before saving to Firestore.
 * Defaults to an empty object `{}` when the field is missing.
 *
 * @param config - Configuration for the map field.
 * @returns A field mapping configuration for map values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory map
 * @dbxModelSnapshotFieldTags map, record, dictionary, dict, factory
 * @template T - Value type in the map
 * @template K - Key type (must be string, as Firestore maps only have string keys)
 *
 * @example
 * ```ts
 * // Map of user preferences
 * const prefsField = firestoreMap<string>({
 *   mapFilter: KeyValueTypleValueFilter.EMPTY
 * });
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreMap<T, K extends string = string>(config: FirestoreMapFieldConfig<T, K> = {}) {
  const { mapFilter: filter = KeyValueTypleValueFilter.NULL, mapFieldValues } = config;
  const filterFinalMapValuesFn = filterFromPOJOFunction<FirestoreMapFieldType<T, K>>({
    copy: false, // no copy needed since we copy on the prior step.
    filter
  });
  const makeCopy = (mapFieldValues ? mapObjectMapFunction(mapFieldValues) : copyObject) as CopyObjectFunction<FirestoreMapFieldType<T, K>>;

  return firestoreField<FirestoreMapFieldType<T, K>, FirestoreMapFieldType<T, K>>({
    default: config.default ?? ((() => ({})) as Getter<FirestoreMapFieldType<T, K>>),
    fromData: passThrough,
    toData: (model) => {
      const copy = makeCopy(model);
      return filterFinalMapValuesFn(copy);
    }
  });
}

/**
 * FirestoreField configuration for a map of granted roles, keyed by model keys.
 *
 * Filters out models with no/null roles by default.
 *
 * @returns A field mapping configuration for a map of granted roles keyed by FirestoreModelKey.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory map
 * @dbxModelSnapshotFieldTags map, roles, granted, permissions, model, key, factory
 * @dbxModelSnapshotFieldRelated firestore-model-id-granted-role-map, firestore-model-key-granted-role-array-map, firestore-model-key-encoded-granted-role-map
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreModelKeyGrantedRoleMap<R extends GrantedRole>() {
  return firestoreMap<R, FirestoreModelKey>({
    mapFilter: KeyValueTypleValueFilter.EMPTY
  });
}

/**
 * FirestoreField configuration for a map of granted roles, keyed by model ids.
 *
 * Filters out models with no/null roles by default.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory map
 * @dbxModelSnapshotFieldTags map, roles, granted, permissions, model, id, factory
 * @dbxModelSnapshotFieldRelated firestore-model-key-granted-role-map, firestore-model-id-granted-role-array-map
 */
export const firestoreModelIdGrantedRoleMap: () => FirestoreModelFieldMapFunctionsConfig<FirestoreMapFieldType<ModelKey, string>, FirestoreMapFieldType<ModelKey, string>> = firestoreModelKeyGrantedRoleMap;

/**
 * A Firestore map type where values are encoded from type `T` to type `E` for storage.
 */
export type FirestoreEncodedObjectMapFieldValueType<T, S extends string = string> = Record<S, T>;
export type FirestoreEncodedObjectMapFieldConfig<T, E, S extends string = string> = DefaultMapConfiguredFirestoreFieldConfig<FirestoreEncodedObjectMapFieldValueType<T, S>, FirestoreMapFieldType<E, S>> &
  Partial<FirestoreFieldDefault<FirestoreEncodedObjectMapFieldValueType<T, S>>> & {
    /**
     * Optional filter to apply when saving to data.
     *
     * By default will filter all null/undefined values from maps.
     */
    readonly mapFilter?: FilterKeyValueTuplesInput<FirestoreMapFieldType<E>>;
    /**
     * Encoder to map a value to the encoded/stored value.
     */
    readonly encoder: MapFunction<T, E>;
    /**
     * Encoder to map an encoded/stored value to a value.
     */
    readonly decoder: MapFunction<E, T>;
  };

/**
 * Creates a field mapping configuration for Firestore map fields with encoded values.
 *
 * Each value in the map is encoded/decoded using the provided `encoder`/`decoder` functions.
 * By default, removes all empty/null keys from the map before saving.
 *
 * @param config - Configuration including encoder/decoder functions.
 * @returns A field mapping configuration for encoded map values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory map
 * @dbxModelSnapshotFieldTags map, record, dictionary, encoded, encode, decode, compact, factory
 * @dbxModelSnapshotFieldRelated firestore-dencoder-map, firestore-object-map, firestore-encoded-array
 * @template T - Decoded value type in the model
 * @template E - Encoded value type in Firestore
 * @template S - Key type (string, defaults to string)
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreEncodedObjectMap<T, E, S extends string = string>(config: FirestoreEncodedObjectMapFieldConfig<T, E, S>) {
  const { mapFilter: filter = KeyValueTypleValueFilter.EMPTY, encoder, decoder } = config;
  const filterFinalMapValuesFn = filterFromPOJOFunction<FirestoreMapFieldType<E, S>>({
    copy: false, // skip copying. Handled before input
    filter
  });

  return firestoreField<FirestoreEncodedObjectMapFieldValueType<T, S>, FirestoreMapFieldType<E, S>>({
    default: config.default ?? ((() => ({})) as Getter<FirestoreEncodedObjectMapFieldValueType<T, S>>),
    fromData: (input: FirestoreMapFieldType<E, S>) => {
      const copy = copyObject(input);
      return mapObjectMap<FirestoreMapFieldType<E, S>, E, T>(copy, decoder);
    },
    toData: (input: FirestoreEncodedObjectMapFieldValueType<T, S>) => {
      const encodedMap: FirestoreMapFieldType<E, S> = mapObjectMap<FirestoreMapFieldType<T, S>, T, E>(input, encoder);
      return filterFinalMapValuesFn(encodedMap);
    }
  });
}

export type FirestoreDencoderMapFieldValueType<D extends PrimativeKey, S extends string = string> = FirestoreEncodedObjectMapFieldValueType<D[], S>;
export type FirestoreDencoderMapFieldConfig<D extends PrimativeKey, E extends PrimativeKey, S extends string = string> = Omit<FirestoreEncodedObjectMapFieldConfig<D[], E, S>, 'encoder' | 'decoder'> & {
  /**
   * Dencoder to use for the input values.
   */
  readonly dencoder: PrimativeKeyStringDencoderFunction<D, E>;
};

/**
 * Creates a field mapping configuration for Firestore map fields using a dencoder function.
 *
 * Similar to {@link firestoreEncodedObjectMap} but uses a single dencoder function for both
 * encoding and decoding directions. By default, removes all empty/null keys from the map before saving.
 *
 * @param config - Configuration including the dencoder function.
 * @returns A field mapping configuration for dencoder-mapped values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory map
 * @dbxModelSnapshotFieldTags map, record, dictionary, encoded, encode, decode, dencoder, compact, factory
 * @dbxModelSnapshotFieldRelated firestore-encoded-object-map, firestore-dencoder-array
 * @template D - Decoded primative key type
 * @template E - Encoded primative key type
 * @template S - Key type for the map (string, defaults to string)
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreDencoderMap<D extends PrimativeKey, E extends PrimativeKey, S extends string = string>(config: FirestoreDencoderMapFieldConfig<D, E, S>) {
  const { dencoder } = config;
  return firestoreEncodedObjectMap<D[], E, S>({
    ...config,
    encoder: dencoder as unknown as MapFunction<D[], E>,
    decoder: dencoder as unknown as MapFunction<E, D[]>
  });
}

/**
 * FirestoreField configuration for a map of encoded granted roles, keyed by model keys.
 *
 * Filters out models with empty/no roles by default.
 *
 * @param dencoder - The dencoder function used to encode and decode the role values.
 * @returns A field mapping configuration for an encoded granted role map keyed by FirestoreModelKey.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory map
 * @dbxModelSnapshotFieldTags map, roles, granted, permissions, encoded, dencoder, model, key, factory
 * @dbxModelSnapshotFieldRelated firestore-model-key-granted-role-map, firestore-dencoder-map
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreModelKeyEncodedGrantedRoleMap<D extends GrantedRole, E extends string>(dencoder: PrimativeKeyStringDencoderFunction<D, E>) {
  return firestoreDencoderMap<D, E, FirestoreModelKey>({
    dencoder
  });
}

/**
 * A Firestore map where each value is an array of `T`.
 */
export type FirestoreArrayMapFieldType<T, K extends string = string> = FirestoreMapFieldType<T[], K>;
export type FirestoreArrayMapFieldConfig<T, K extends string = string> = FirestoreMapFieldConfig<T[], K>;

/**
 * Creates a field mapping configuration for Firestore map fields where each value is an array.
 *
 * Defaults to filtering empty arrays and null/undefined elements from each array before saving.
 *
 * @param config - Configuration for the array map field.
 * @returns A field mapping configuration for map values with array entries.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory map
 * @dbxModelSnapshotFieldTags map, array, lookup, multi-value, factory
 * @template T - Element type in the array values
 * @template K - Key type for the map (string)
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreArrayMap<T, K extends string = string>(config: FirestoreArrayMapFieldConfig<T, K> = {}) {
  return firestoreMap({
    mapFilter: KeyValueTypleValueFilter.EMPTY, // default to empty instead of null
    mapFieldValues: filterMaybeArrayValues, // filters all null/undefined values from arrays by default.
    ...config
  });
}

/**
 * FirestoreField configuration for a map of granted roles, keyed by models keys.
 *
 * Filters empty roles/arrays by default.
 *
 * @returns A field mapping configuration for a map of granted role arrays keyed by FirestoreModelKey.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory map
 * @dbxModelSnapshotFieldTags map, array, roles, granted, permissions, model, key, factory
 * @dbxModelSnapshotFieldRelated firestore-model-id-granted-role-array-map, firestore-model-key-granted-role-map, firestore-array-map
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreModelKeyGrantedRoleArrayMap<R extends GrantedRole>() {
  return firestoreArrayMap<R, FirestoreModelKey>({
    mapFieldValues: filterEmptyArrayValues
  });
}

/**
 * FirestoreField configuration for a map of granted roles, keyed by models ids.
 *
 * Filters empty roles/arrays by default.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory map
 * @dbxModelSnapshotFieldTags map, array, roles, granted, permissions, model, id, factory
 * @dbxModelSnapshotFieldRelated firestore-model-key-granted-role-array-map, firestore-model-id-granted-role-map
 */
export const firestoreModelIdGrantedRoleArrayMap: () => FirestoreModelFieldMapFunctionsConfig<FirestoreMapFieldType<ModelKey[], string>, FirestoreMapFieldType<ModelKey[], string>> = firestoreModelKeyGrantedRoleArrayMap;

/**
 * firestoreObjectArray configuration
 */
export type FirestoreObjectArrayFieldConfig<T extends object, O extends object = FirestoreModelData<T>> = DefaultMapConfiguredFirestoreFieldConfig<T[], O[]> &
  (FirestoreObjectArrayFieldConfigObjectFieldInput<T, O> | FirestoreObjectArrayFieldConfigFirestoreFieldInput<T, O>) &
  Partial<SortCompareFunctionRef<T>> & {
    /**
     * Filters the objects array uniquely.
     */
    readonly filterUnique?: FilterUniqueFunction<T, any>;
    /**
     * Arbitrary filter to apply to the array. Is run after the filterUnique function is run.
     */
    readonly filter?: FilterFunction<T>;
  };

export type FirestoreObjectArrayFieldConfigObjectFieldInput<T extends object, O extends object = FirestoreModelData<T>> = {
  /**
   * The field to use for conversion.
   */
  readonly objectField: ToModelMapFunctionsInput<T, O>;
};

export type FirestoreObjectArrayFieldConfigFirestoreFieldInput<T extends object, O extends object = FirestoreModelData<T>> = {
  /**
   * FirestoreModelFieldMapFunctionsConfig to use for conversion.
   */
  readonly firestoreField: FirestoreModelFieldMapFunctionsConfig<T, O>;
};

/**
 * Converts a {@link FirestoreModelFieldMapFunctionsConfig} into a {@link ModelMapFunctionsRef}.
 *
 * Used internally by {@link firestoreObjectArray} to adapt field configs into the map functions
 * format needed for array element conversion.
 *
 * @param config - The FirestoreModelFieldMapFunctionsConfig to convert.
 * @returns A ModelMapFunctionsRef wrapping the derived map functions.
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreFieldConfigToModelMapFunctionsRef<T extends object, O extends object = FirestoreModelData<T>>(config: FirestoreModelFieldMapFunctionsConfig<T, O>): ModelMapFunctionsRef<T, O> {
  const mapFunctions = modelFieldMapFunctions(config);
  return {
    mapFunctions
  } as ModelMapFunctionsRef<T, O>;
}

/**
 * Creates a field mapping configuration for Firestore arrays of complex objects.
 *
 * Each element in the array is converted using its own set of field converters (via `objectField`
 * or `firestoreField`), enabling type-safe conversion of embedded document arrays.
 * Supports optional unique filtering and sorting.
 *
 * On write, null/undefined values are filtered from each object to match Firestore semantics.
 *
 * @param config - Configuration including element conversions and optional filtering/sorting.
 * @returns A field mapping configuration for object array values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory object
 * @dbxModelSnapshotFieldTags array, object, embedded, nested, structured, factory
 * @dbxModelSnapshotFieldRelated firestore-sub-object
 * @template T - The element model type
 * @template O - The element Firestore data type (defaults to FirestoreModelData<T>)
 *
 * @example
 * ```ts
 * // Array of embedded item objects
 * const itemsField = firestoreObjectArray<NotificationItem>({
 *   objectField: notificationItemFields,
 *   sortWith: sortAscendingIndexNumberRefFunction()
 * });
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreObjectArray<T extends object, O extends object = FirestoreModelData<T>>(config: FirestoreObjectArrayFieldConfig<T, O>) {
  const { filterUnique: inputFilterUnique, filter: filterFn } = config;

  const objectField = (config as FirestoreObjectArrayFieldConfigObjectFieldInput<T, O>).objectField ?? firestoreFieldConfigToModelMapFunctionsRef((config as FirestoreObjectArrayFieldConfigFirestoreFieldInput<T, O>).firestoreField);
  const sortFn = sortValuesFunctionOrMapIdentityWithSortRef(config);

  const { from, to: baseTo } = toModelMapFunctions<T, O>(objectField);

  let performFiltering: (x: T[]) => T[];

  if (inputFilterUnique ?? filterFn) {
    const filterUnique = inputFilterUnique ?? MAP_IDENTITY;

    performFiltering = (x: T[]) => {
      let result = filterUnique(x);

      if (filterFn) {
        result = result.filter((v, i) => filterFn(v, i));
      }

      return result;
    };
  } else {
    performFiltering = MAP_IDENTITY;
  }

  const to: ModelMapToFunction<T, O> = (x) => {
    // remove null/undefined values from each field when converting to in order to mirror firestore usage (undefined is treated like null)
    const base = baseTo(x);
    return filterNullAndUndefinedValues(base);
  };

  return firestoreField<T[], O[]>({
    default: config.default ?? (() => []),
    defaultBeforeSave: config.defaultBeforeSave,
    fromData: (input: O[]) => sortFn(performFiltering(input.map((x) => from(x))), false), // map then filter then sort
    toData: (input: T[]) => filterMaybeArrayValues(sortFn(performFiltering(input), true)).map((x) => to(x)) // filter then sort then map
  });
}

/**
 * firestoreSubObjectField configuration
 */
export type FirestoreSubObjectFieldConfig<T extends object, O extends object = FirestoreModelData<T>> = DefaultMapConfiguredFirestoreFieldConfig<T, O> & {
  /**
   * Whether or not to save the default object. Is ignored if defaultBeforeSave is set.
   *
   * Is false by default.
   */
  readonly saveDefaultObject?: boolean;
  /**
   * The fields to use for conversion.
   */
  readonly objectField: ToModelMapFunctionsInput<T, O>;
};

export type FirestoreSubObjectFieldMapFunctionsConfig<T extends object, O extends object = FirestoreModelData<T>> = FirestoreModelFieldMapFunctionsConfig<T, O> & ModelMapFunctionsRef<T, O>;

/**
 * Creates a field mapping configuration for nested Firestore object fields.
 *
 * Maps a nested object using its own set of field converters, enabling recursive type-safe
 * conversion of embedded documents. The `objectField` defines the conversion rules for
 * the nested object's fields using the same converter patterns.
 *
 * @param config - Configuration including nested field conversions.
 * @returns A field mapping configuration with both field config and map functions.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory object
 * @dbxModelSnapshotFieldTags object, nested, embedded, structured, factory
 * @dbxModelSnapshotFieldRelated firestore-object-array
 * @template T - The nested model type
 * @template O - The nested Firestore data type (defaults to FirestoreModelData<T>)
 *
 * @example
 * ```ts
 * // Nested address object with its own converters
 * const addressField = firestoreSubObject<Address>({
 *   objectField: {
 *     fields: {
 *       street: firestoreString(),
 *       city: firestoreString(),
 *       zip: firestoreString()
 *     }
 *   }
 * });
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreSubObject<T extends object, O extends object = FirestoreModelData<T>>(config: FirestoreSubObjectFieldConfig<T, O>): FirestoreSubObjectFieldMapFunctionsConfig<T, O> {
  const mapFunctions = toModelMapFunctions<T, O>(config.objectField);
  const { from: fromData, to: toData } = mapFunctions;

  const defaultWithFields: Getter<T> = () => fromData({} as O);
  const defaultBeforeSave = config.defaultBeforeSave ?? (config.saveDefaultObject ? () => toData({} as T) : null);

  return build<FirestoreSubObjectFieldMapFunctionsConfig<T, O>>({
    base: firestoreField<T, O>({
      default: config.default ?? defaultWithFields,
      defaultBeforeSave,
      fromData,
      toData
    }),
    build: (x) => {
      x.mapFunctions = mapFunctions;
    }
  });
}

/**
 * A Firestore map type where each value is an object that is converted using its own set of field converters.
 */
export type FirestoreObjectMapFieldValueType<T extends object, S extends string = string> = Record<S, T>;

/**
 * firestoreObjectMap configuration
 */
export type FirestoreObjectMapFieldConfig<T extends object, O extends object = FirestoreModelData<T>, S extends string = string> = DefaultMapConfiguredFirestoreFieldConfig<FirestoreObjectMapFieldValueType<T, S>, FirestoreMapFieldType<O, S>> &
  (FirestoreObjectArrayFieldConfigObjectFieldInput<T, O> | FirestoreObjectArrayFieldConfigFirestoreFieldInput<T, O>) & {
    /**
     * Optional filter to apply when saving to data.
     *
     * By default filters all empty values from the map. Objects with no keys are considered empty.
     */
    readonly mapFilter?: FilterKeyValueTuplesInput<FirestoreMapFieldType<O, S>>;
  };

/**
 * Creates a field mapping configuration for a Firestore map whose values are complex objects.
 *
 * This is the map-keyed counterpart to {@link firestoreObjectArray}: each value in the map is
 * converted using its own set of field converters (via `objectField` or `firestoreField`), so
 * nested `Date`/enum/array fields round-trip properly.
 *
 * On write, null/undefined values are filtered from each object to match Firestore semantics, and
 * empty values (including objects with no keys) are removed from the map entirely.
 *
 * NOTE: this exists instead of passing a sub-object's `mapFunctions.to`/`.from` directly to
 * {@link firestoreEncodedObjectMap}. That encoder is invoked as `mapFn(value, key)` by
 * `mapObjectMap()`, while a `ModelMapFunctions`' second parameter is the accumulator *target* — so
 * the map key string would be used as the write target and the conversion would throw at runtime.
 * The arity is wrapped here, once, rather than at each call site.
 *
 * @param config - Configuration including the per-value conversions and optional map filtering.
 * @returns A field mapping configuration for object map values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory map
 * @dbxModelSnapshotFieldTags map, record, dictionary, object, nested, embedded, structured, factory
 * @dbxModelSnapshotFieldRelated firestore-sub-object, firestore-object-array
 * @template T - The value model type
 * @template O - The value Firestore data type (defaults to FirestoreModelData<T>)
 * @template S - Key type (string, defaults to string)
 *
 * @example
 * ```ts
 * // Map of provider id -> connection entry
 * const entriesField = firestoreObjectMap<UserExternalConnectionEntry, FirestoreModelData<UserExternalConnectionEntry>, UserExternalConnectionProviderType>({
 *   objectField: { fields: userExternalConnectionEntryFields }
 * });
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreObjectMap<T extends object, O extends object = FirestoreModelData<T>, S extends string = string>(config: FirestoreObjectMapFieldConfig<T, O, S>) {
  const { mapFilter = KeyValueTypleValueFilter.EMPTY_STRICT } = config;
  const objectField = (config as FirestoreObjectArrayFieldConfigObjectFieldInput<T, O>).objectField ?? firestoreFieldConfigToModelMapFunctionsRef((config as FirestoreObjectArrayFieldConfigFirestoreFieldInput<T, O>).firestoreField);
  const { from, to } = toModelMapFunctions<T, O>(objectField);

  // wrap to arity-1 map functions. See the note above.
  const decoder: MapFunction<O, T> = (x) => from(x);
  const encoder: MapFunction<T, O> = (x) => filterNullAndUndefinedValues(to(x));

  return firestoreEncodedObjectMap<T, O, S>({
    default: config.default ?? ((() => ({})) as Getter<FirestoreObjectMapFieldValueType<T, S>>),
    defaultBeforeSave: config.defaultBeforeSave,
    mapFilter,
    encoder,
    decoder
  });
}

export interface FirestoreLatLngStringConfig extends DefaultMapConfiguredFirestoreFieldConfig<LatLngString, LatLngString> {
  readonly precision?: LatLngPrecision;
}

/**
 * Creates a field mapping configuration for Firestore latitude/longitude string fields.
 *
 * Stores lat/lng as a single string rather than a lat/lng object or value pair. This is preferred
 * because Firestore cannot efficiently sort/search lat and lng together, making indexing on separate
 * fields useless. As a single string field, it integrates with the {@link LatLngStringRef} interface
 * and can be mapped using `latLngDataPointFunction()`.
 *
 * Applies validation and optional precision rounding on both read and write.
 *
 * @param config - Optional precision and default value configuration.
 * @returns A field mapping configuration for LatLngString values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory geo
 * @dbxModelSnapshotFieldTags geo, latlng, location, coordinates, coords, geolocation, factory
 *
 * @example
 * ```ts
 * fields: {
 *   loc: firestoreLatLngString()
 * }
 * ```
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreLatLngString(config?: FirestoreLatLngStringConfig) {
  const { default: defaultValue, defaultBeforeSave, precision } = config ?? {};
  const transform = latLngStringFunction({ precision, wrap: false, validate: true });

  return firestoreString<LatLngString>({
    default: defaultValue || DEFAULT_LAT_LNG_STRING_VALUE,
    defaultBeforeSave,
    transform
  });
}

export type FirestoreTimezoneStringConfig = DefaultMapConfiguredFirestoreFieldConfig<TimezoneString, TimezoneString>;

/**
 * Default value of a {@link firestoreTimezoneString} field that carries no explicit default.
 */
export const DEFAULT_FIRESTORE_TIMEZONE_STRING_VALUE: TimezoneString = UTC_TIMEZONE_STRING;

/**
 * Default configuration for a TimezoneString.
 *
 * The value defaults to UTC.
 *
 * @param config - Optional configuration for the timezone string field, including default value and pre-save default.
 * @returns A configured Firestore field that stores a TimezoneString value.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory date
 * @dbxModelSnapshotFieldTags timezone, tz, time, date, string, utc, factory
 * @dbxModelSnapshotFieldRelated firestore-date, firestore-date-cell-range
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreTimezoneString(config?: FirestoreTimezoneStringConfig) {
  const { default: defaultValue, defaultBeforeSave } = config ?? {};

  return firestoreString<TimezoneString>({
    default: defaultValue || DEFAULT_FIRESTORE_TIMEZONE_STRING_VALUE,
    defaultBeforeSave
  });
}

// MARK: WebsiteLink
export const DEFAULT_WEBSITE_LINK: WebsiteLink = {
  t: UNKNOWN_WEBSITE_LINK_TYPE,
  d: ''
};

export const assignWebsiteLinkFunction = assignValuesToPOJOFunction<WebsiteLink>({ keysFilter: ['t', 'd'], valueFilter: KeyValueTypleValueFilter.EMPTY });
export const firestoreWebsiteLinkAssignFn: MapFunction<WebsiteLink, WebsiteLink> = (input) => {
  return assignWebsiteLinkFunction(DEFAULT_WEBSITE_LINK, input);
};

/**
 * Creates a field mapping configuration for Firestore website link fields.
 *
 * @returns A field mapping configuration for website link values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory object
 * @dbxModelSnapshotFieldTags website, link, url, object, factory
 * @dbxModelSnapshotFieldRelated firestore-website-link-array, firestore-website-file-link
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreWebsiteLink() {
  return firestoreField<WebsiteLink, WebsiteLink>({
    default: () => DEFAULT_WEBSITE_LINK,
    fromData: firestoreWebsiteLinkAssignFn,
    toData: firestoreWebsiteLinkAssignFn
  });
}

// MARK: WebsiteLink Array
/**
 * Creates a field mapping configuration for Firestore arrays of WebsiteLink values.
 *
 * @returns A field mapping configuration for WebsiteLink array values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory array
 * @dbxModelSnapshotFieldTags website, link, url, array, object, factory
 * @dbxModelSnapshotFieldRelated firestore-website-link, firestore-object-array
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreWebsiteLinkArray() {
  return firestoreObjectArray({
    firestoreField: firestoreWebsiteLink()
  });
}

// MARK: WebsiteFileLink
export const DEFAULT_FIRESTORE_WEBSITE_FILE_LINK_VALUE: WebsiteFileLink = {
  data: ''
};

export const assignWebsiteFileLinkFunction = assignValuesToPOJOFunction<WebsiteFileLink>({ keysFilter: ['type', 'name', 'mime'], valueFilter: KeyValueTypleValueFilter.EMPTY });
export const firestoreWebsiteFileLinkAssignFn: MapFunction<WebsiteFileLink, WebsiteFileLink> = (input) => {
  return assignWebsiteFileLinkFunction(DEFAULT_FIRESTORE_WEBSITE_FILE_LINK_VALUE, input);
};

/**
 * Creates a field mapping configuration for Firestore website file link fields.
 *
 * @returns A field mapping configuration for website file link values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory object
 * @dbxModelSnapshotFieldTags website, file, link, url, object, factory
 * @dbxModelSnapshotFieldRelated firestore-website-file-link-object-array, firestore-website-file-link-encoded-array, firestore-website-link
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreWebsiteFileLink() {
  return firestoreField<WebsiteFileLink, WebsiteFileLink>({
    default: () => DEFAULT_FIRESTORE_WEBSITE_FILE_LINK_VALUE,
    fromData: firestoreWebsiteFileLinkAssignFn,
    toData: firestoreWebsiteFileLinkAssignFn
  });
}

// MARK: WebsiteFileLink Array
/**
 * Stores the array of WebsiteFileLink values as an array of objects.
 *
 * @returns A field mapping configuration for WebsiteFileLink array values stored as objects.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory array
 * @dbxModelSnapshotFieldTags website, file, link, url, array, object, factory
 * @dbxModelSnapshotFieldRelated firestore-website-file-link, firestore-website-file-link-encoded-array
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreWebsiteFileLinkObjectArray() {
  return firestoreObjectArray({
    firestoreField: firestoreWebsiteFileLink()
  });
}

/**
 * Stores the array of WebsiteFileLink values as an array of EncodedWebsiteFileLink values.
 *
 * @returns A field mapping configuration for WebsiteFileLink array values stored in encoded form.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory array
 * @dbxModelSnapshotFieldTags website, file, link, url, array, encoded, compact, factory
 * @dbxModelSnapshotFieldRelated firestore-website-file-link, firestore-website-file-link-object-array, firestore-encoded-array
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreWebsiteFileLinkEncodedArray() {
  return firestoreEncodedArray<WebsiteFileLink, EncodedWebsiteFileLink>({
    convert: {
      fromData: decodeWebsiteLinkEncodedDataToWebsiteFileLink,
      toData: encodeWebsiteFileLinkToWebsiteLinkEncodedData
    }
  });
}

// MARK: DateCellRange
export const DEFAULT_DATE_CELL_RANGE_VALUE: DateCellRange = {
  i: 0
};

export const assignDateCellRangeFunction = assignValuesToPOJOFunction<DateCellRange>({ keysFilter: ['i', 'to'], valueFilter: KeyValueTypleValueFilter.NULL });
export const firestoreDateCellRangeAssignFn: MapFunction<DateCellRange, DateCellRange> = (input) => {
  const block = assignDateCellRangeFunction(DEFAULT_DATE_CELL_RANGE_VALUE, input);

  block.to ??= block.i;

  return block;
};

/**
 * Creates a field mapping configuration for Firestore date cell range fields.
 *
 * @returns A field mapping configuration for date cell range values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory date
 * @dbxModelSnapshotFieldTags date, cell, range, calendar, object, factory
 * @dbxModelSnapshotFieldRelated firestore-date-cell-range-array, firestore-date-cell-schedule
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreDateCellRange() {
  return firestoreField<DateCellRange, DateCellRange>({
    default: DEFAULT_DATE_CELL_RANGE_VALUE,
    fromData: firestoreDateCellRangeAssignFn,
    toData: firestoreDateCellRangeAssignFn
  });
}

// MARK: DateCellRange Array
/**
 * Creates a field mapping configuration for Firestore arrays of DateCellRange values.
 *
 * @param sort - Whether to sort the array by index number; defaults to true.
 * @returns A field mapping configuration for DateCellRange array values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory date
 * @dbxModelSnapshotFieldTags date, cell, range, calendar, array, sort, factory
 * @dbxModelSnapshotFieldRelated firestore-date-cell-range, firestore-date-cell-schedule
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreDateCellRangeArray(sort: boolean = true) {
  return firestoreObjectArray({
    ...(sort ? { sortWith: sortAscendingIndexNumberRefFunction() } : {}),
    firestoreField: firestoreDateCellRange()
  });
}

// MARK: Date Cell Schedule
export const DEFAULT_FIRESTORE_DATE_CELL_SCHEDULE_VALUE: DateCellSchedule = {
  w: '0'
};

export const assignDateCellScheduleFunction = assignValuesToPOJOFunction<DateCellSchedule>({ keysFilter: ['w', 'd', 'ex'], valueFilter: KeyValueTypleValueFilter.NULL });
export const firestoreDateCellScheduleAssignFn: MapFunction<DateCellSchedule, DateCellSchedule> = (input) => {
  return assignDateCellScheduleFunction(DEFAULT_FIRESTORE_DATE_CELL_SCHEDULE_VALUE, input);
};

/**
 * Creates a field mapping configuration for Firestore date cell schedule fields.
 *
 * @returns A field mapping configuration for date cell schedule values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory date
 * @dbxModelSnapshotFieldTags date, cell, schedule, week, calendar, recurring, object, factory
 * @dbxModelSnapshotFieldRelated firestore-date-cell-range, firestore-date-cell-range-array
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreDateCellSchedule() {
  return firestoreField<DateCellSchedule, DateCellSchedule>({
    default: DEFAULT_FIRESTORE_DATE_CELL_SCHEDULE_VALUE,
    fromData: firestoreDateCellScheduleAssignFn,
    toData: firestoreDateCellScheduleAssignFn
  });
}

// MARK: Address
export const DEFAULT_FIRESTORE_UNITED_STATES_ADDRESS_VALUE: UnitedStatesAddress = {
  line1: '',
  city: '',
  state: '',
  zip: ''
};

/**
 * Function to assign values to a UnitedStatesAddress object while filtering specific keys and empty values.
 */
export const assignUnitedStatesAddressFunction = assignValuesToPOJOFunction<UnitedStatesAddress>({ keysFilter: ['line1', 'line2', 'city', 'state', 'zip'], valueFilter: KeyValueTypleValueFilter.EMPTY });

/**
 * Function to assign values from an input UnitedStatesAddress to a default UnitedStatesAddress.
 *
 * @param input - The source UnitedStatesAddress to copy values from.
 * @returns A new UnitedStatesAddress with values assigned from the input.
 */
export const firestoreUnitedStatesAddressAssignFn: MapFunction<UnitedStatesAddress, UnitedStatesAddress> = (input) => assignUnitedStatesAddressFunction(DEFAULT_FIRESTORE_UNITED_STATES_ADDRESS_VALUE, input);

/**
 * Creates a field mapping configuration for Firestore United States address fields.
 *
 * @returns A field mapping configuration for United States address values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory object
 * @dbxModelSnapshotFieldTags address, united-states, street, city, zip, object, factory
 * @dbxModelSnapshotFieldRelated optional-firestore-united-states-address, firestore-lat-lng-string
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreUnitedStatesAddress() {
  return firestoreField<UnitedStatesAddress, UnitedStatesAddress>({
    default: DEFAULT_FIRESTORE_UNITED_STATES_ADDRESS_VALUE,
    fromData: firestoreUnitedStatesAddressAssignFn,
    toData: firestoreUnitedStatesAddressAssignFn
  });
}

/**
 * Creates a field mapping configuration for optional Firestore United States address fields.
 *
 * @returns A field mapping configuration for optional United States address values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory object
 * @dbxModelSnapshotFieldOptional true
 * @dbxModelSnapshotFieldTags address, united-states, street, city, zip, optional, object, factory
 * @dbxModelSnapshotFieldRelated firestore-united-states-address
 *
 * @__NO_SIDE_EFFECTS__
 */
export function optionalFirestoreUnitedStatesAddress() {
  const mapFn = (x: Maybe<UnitedStatesAddress>) => (x == null ? x : firestoreUnitedStatesAddressAssignFn(x));

  return firestoreField<Maybe<UnitedStatesAddress>, Maybe<UnitedStatesAddress>>({
    default: DEFAULT_FIRESTORE_UNITED_STATES_ADDRESS_VALUE,
    fromData: mapFn,
    toData: mapFn
  });
}

// MARK: Zoom
export const MIN_FIRESTORE_MAP_ZOOM_LEVEL_VALUE: ZoomLevel = 0;
export const MAX_FIRESTORE_MAP_ZOOM_LEVEL_VALUE: ZoomLevel = 22;

/**
 * Field mapping configuration for Firestore map zoom level fields.
 *
 * Convenience function for firestoreNumber() for storing an integer ZoomLevel value.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory geo
 * @dbxModelSnapshotFieldTags geo, zoom, map, location, number, builtin
 * @dbxModelSnapshotFieldRelated firestore-lat-lng-string, firestore-number
 */
export const firestoreMapZoomLevel = firestoreNumber<ZoomLevel>({ default: 5, transform: { precision: 1, bounds: { min: MIN_FIRESTORE_MAP_ZOOM_LEVEL_VALUE, max: MAX_FIRESTORE_MAP_ZOOM_LEVEL_VALUE } } });

// MARK: Bitwise
/**
 * Configuration for a Firestore field that stores a set of numbers as a bitwise-encoded value.
 *
 * @template D - Type of number elements in the set (defaults to number)
 */
export interface FirestoreBitwiseSetConfig<D extends number = number> extends DefaultMapConfiguredFirestoreFieldConfig<Set<D>, BitwiseEncodedSet> {
  /**
   * Maximum index value to support in the bitwise encoding
   */
  readonly maxIndex?: number;
}

/**
 * Creates a field mapping configuration for Firestore fields that store sets of numbers as bitwise-encoded values.
 *
 * @param config - Configuration for the bitwise set field.
 * @returns A field mapping configuration for bitwise-encoded set values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory primitive
 * @dbxModelSnapshotFieldTags bitwise, set, flags, bitmask, encoded, compact, number, factory
 * @dbxModelSnapshotFieldRelated firestore-bitwise-set-map, firestore-enum-array
 * @template D - Type of number elements in the set (defaults to number)
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreBitwiseSet<D extends number = number>(config: FirestoreBitwiseSetConfig<D>) {
  const dencoder = bitwiseSetDencoder<D>(config.maxIndex);
  return firestoreField<Set<D>, BitwiseEncodedSet>({
    default: () => new Set<D>(),
    ...config,
    fromData: dencoder,
    toData: dencoder
  });
}

/**
 * Configuration for a Firestore field that maps objects with bitwise-encoded set values.
 *
 * @template D - Type of number elements in the sets (defaults to number)
 * @template K - Type of keys in the object (string)
 */
export interface FirestoreBitwiseSetMapConfig<D extends number = number, K extends string = string> extends Omit<FirestoreEncodedObjectMapFieldConfig<Set<D>, BitwiseEncodedSet, K>, 'encoder' | 'decoder'> {
  /**
   * Maximum index value to support in the bitwise encoding
   */
  readonly maxIndex?: number;
}

/**
 * Creates a field mapping configuration for Firestore fields that map objects with bitwise-encoded set values.
 *
 * @param config - Configuration for the bitwise set map field.
 * @returns A field mapping configuration for object maps with bitwise-encoded set values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory map
 * @dbxModelSnapshotFieldTags bitwise, set, map, flags, bitmask, encoded, compact, factory
 * @dbxModelSnapshotFieldRelated firestore-bitwise-set, firestore-bitwise-object-map
 * @template D - Type of number elements in the sets (defaults to number)
 * @template K - Type of keys in the object (string)
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreBitwiseSetMap<D extends number = number, K extends string = string>(config: FirestoreBitwiseSetMapConfig<D, K>) {
  const dencoder = bitwiseSetDencoder<D>(config.maxIndex);
  return firestoreEncodedObjectMap<Set<D>, BitwiseEncodedSet, K>({
    mapFilter: KeyValueTypleValueFilter.FALSY, // ignore empty/zero values
    ...config,
    encoder: dencoder,
    decoder: dencoder
  });
}

/**
 * Configuration for a Firestore field that maps objects with bitwise-encoded object values.
 *
 * @template T - Type of object values in the map
 * @template K - Type of keys in the object (string)
 */
export interface FirestoreBitwiseObjectMapConfig<T extends object, K extends string = string> extends Omit<FirestoreEncodedObjectMapFieldConfig<T, BitwiseEncodedSet, K>, 'encoder' | 'decoder'> {
  /**
   * Function that handles both encoding and decoding of object values to/from bitwise values
   */
  readonly dencoder: BitwiseObjectDencoder<T>;
}

/**
 * Creates a field mapping configuration for Firestore fields that map objects with bitwise-encoded object values.
 *
 * @param config - Configuration for the bitwise object map field.
 * @returns A field mapping configuration for object maps with bitwise-encoded object values.
 *
 * @dbxModelSnapshotField
 * @dbxModelSnapshotFieldCategory map
 * @dbxModelSnapshotFieldTags bitwise, object, map, flags, bitmask, encoded, compact, factory
 * @dbxModelSnapshotFieldRelated firestore-bitwise-set-map, firestore-bitwise-set
 * @template T - Type of object values in the map
 * @template K - Type of keys in the object (string)
 *
 * @__NO_SIDE_EFFECTS__
 */
export function firestoreBitwiseObjectMap<T extends object, K extends string = string>(config: FirestoreBitwiseObjectMapConfig<T, K>) {
  const { dencoder } = config;
  return firestoreEncodedObjectMap<T, BitwiseEncodedSet, K>({
    mapFilter: KeyValueTypleValueFilter.FALSY, // ignore empty/zero values
    ...config,
    encoder: dencoder,
    decoder: dencoder
  });
}
