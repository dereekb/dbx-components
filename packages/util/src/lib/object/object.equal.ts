import { type FieldOfType } from '../key';
import { type EqualityComparatorFunction } from '../value/comparator';
import { type Building } from '../value/build';
import { isDate, isEqualDate } from '../date';
import { isIterable } from '../iterable';
import { setsAreEquivalent } from '../set/set';
import { type FilterFromPOJOFunction } from './object.filter.pojo';
import { MAP_IDENTITY } from '../value/map';

/**
 * Performs a deep equality comparison between two values.
 *
 * Recursively compares arrays, objects, Maps, Sets, primitives, and Dates.
 *
 * @param a - First value to compare.
 * @param b - Second value to compare.
 * @returns `true` if the values are deeply equal.
 *
 * @dbxUtil
 * @dbxUtilCategory object
 * @dbxUtilTags object, equal, equality, deep, compare, recursive, pojo
 * @dbxUtilRelated are-equal-pojo-values-using-pojo-filter, all-objects-are-equal
 */
export function areEqualPOJOValues<F>(a: F, b: F): boolean {
  return areEqualPOJOValuesUsingPojoFilter(a, b, MAP_IDENTITY);
}

/**
 * Performs a deep equality comparison with a POJO filter applied to each value before comparison.
 *
 * Recursively compares arrays, objects, Maps, Sets, primitives, and Dates.
 *
 * @param a - First value to compare.
 * @param b - Second value to compare.
 * @param pojoFilter - Filter function applied to each value before comparison.
 * @returns `true` if the filtered values are deeply equal.
 */
export function areEqualPOJOValuesUsingPojoFilter<F>(a: F, b: F, pojoFilter: FilterFromPOJOFunction<F>): boolean {
  let result: boolean;

  // check self
  if (a === b) {
    result = true;
  } else if (isDate(a) || isDate(b)) {
    // Check Date before applying the pojoFilter — the spread copy in
    // filterFromPOJOFunction destroys Date instances (producing {}).
    result = isDate(a) && isDate(b) && isEqualDate(a, b);
  } else {
    // run pojo filter before comparison. Primitives are passed through unfiltered: a copying filter spreads its input,
    // which would turn every boolean and number into {} and make true equal false.
    a = _applyPojoFilterToObject(a, pojoFilter);
    b = _applyPojoFilterToObject(b, pojoFilter);

    // check one value is nullish and other is not
    if ((a == null || b == null) && (a || b)) {
      result = false;
    } else if (typeof a !== 'object') {
      result = false;
    } else if (isIterable(a, false)) {
      // check if they are iterables (arrays, Sets, Maps)
      result = _compareIterables(a, b, pojoFilter);
    } else if (typeof b === 'object') {
      // check plain object comparison
      result = _compareObjects(a, b, pojoFilter);
    } else {
      result = false;
    }
  }

  return result;
}

function _applyPojoFilterToObject<F>(value: F, pojoFilter: FilterFromPOJOFunction<F>): F {
  return value != null && typeof value === 'object' ? pojoFilter(value, true) : value;
}

function _compareIterables<F>(a: F, b: F, pojoFilter: FilterFromPOJOFunction<F>): boolean {
  let result: boolean;

  if (Array.isArray(a)) {
    result = _compareArrays(a, b as unknown[], pojoFilter);
  } else if (a instanceof Set) {
    result = setsAreEquivalent(a, b as Set<unknown>);
  } else if (a instanceof Map) {
    result = _compareMaps(a, b as Map<unknown, unknown>, pojoFilter);
  } else {
    result = false;
  }

  return result;
}

function _compareArrays<F>(a: unknown[], b: unknown[], pojoFilter: FilterFromPOJOFunction<F>): boolean {
  let result: boolean;

  if (a.length === b.length) {
    result = a.every((aValue, i) => {
      const bValue = b[i];
      return areEqualPOJOValuesUsingPojoFilter(aValue as F, bValue as F, pojoFilter);
    });
  } else {
    result = false;
  }

  return result;
}

function _compareMaps<F>(a: Map<unknown, unknown>, b: Map<unknown, unknown>, pojoFilter: FilterFromPOJOFunction<F>): boolean {
  let result: boolean;

  if (a.size === b.size) {
    result = Array.from(a.entries()).every(([key, aValue]) => {
      const bValue = b.get(key);
      return areEqualPOJOValuesUsingPojoFilter(aValue as F, bValue as F, pojoFilter);
    });
  } else {
    result = false;
  }

  return result;
}

function _compareObjects<F>(a: F, b: F, pojoFilter: FilterFromPOJOFunction<F>): boolean {
  let result: boolean;

  // check constructors/types
  const firstType = (a as object).constructor.name;
  const secondType = (b as object).constructor.name;

  if (firstType !== secondType) {
    result = false;
  } else if (isDate(a)) {
    // check Date comparison
    result = isEqualDate(a, b as Date);
  } else {
    // check object comparison via keys
    const aObject = a as Record<string, any>;
    const bObject = b as Record<string, any>;

    const aKeys = Object.keys(aObject);
    const bKeys = Object.keys(bObject);

    if (aKeys.length === bKeys.length) {
      result = aKeys.every((key) => {
        const aKeyValue = aObject[key];
        const bKeyValue = bObject[key];
        return areEqualPOJOValuesUsingPojoFilter(aKeyValue, bKeyValue, pojoFilter);
      });
    } else {
      result = false;
    }
  }

  return result;
}

// MARK: ObjectFieldEqualityChecker
/**
 * Configuration for an ObjectFieldEqualityChecker.
 */
export interface ObjectFieldEqualityCheckerConfig<T extends object> {
  /**
   * Fields to capture as part of the compressor.
   */
  readonly fields: (ObjectFieldEqualityCheckerFieldConfig<T, FieldOfType<T>> | FieldOfType<T>)[];
  /**
   * Default equality function to use when a field's equality function is not provided.
   */
  readonly defaultEqualityFunction?: EqualityComparatorFunction<unknown>;
}

/**
 * Field configration for a single field of a ObjectFieldEqualityCheckerConfig.
 */
export interface ObjectFieldEqualityCheckerFieldConfig<T extends object, K extends FieldOfType<T>> {
  /**
   * Field name to compare.
   */
  readonly fieldName: K;
  /**
   * Custom equality comparator for the field.
   */
  readonly isEqual: EqualityComparatorFunction<T[K]>;
}

/**
 * Results of an ObjectFieldEqualityChecker.
 */
export interface ObjectFieldEqualityCheckResults<T extends object> {
  /**
   * First compared object.
   */
  readonly a: T;
  /**
   * Second compared object.
   */
  readonly b: T;
  /**
   * Returns true if the object has no unequal fields.
   */
  readonly isEqual: boolean;
  /**
   * Fields that are considered equal.
   */
  readonly equalFields: FieldOfType<T>[];
  /**
   * Fields that are considered unequal.
   */
  readonly unequalFields: FieldOfType<T>[];
}

/**
 * Function used to check if two objects are considered equal.
 */
export type ObjectFieldEqualityChecker<T extends object> = ((a: Partial<T>, b: Partial<T>) => ObjectFieldEqualityCheckResults<T>) & {
  readonly _fields: Map<keyof T, ObjectFieldEqualityCheckerFieldConfig<T, FieldOfType<T>>>;
};

/**
 * Creates an {@link ObjectFieldEqualityChecker} that compares two objects field-by-field using configured equality functions.
 *
 * Fields can be specified as simple field names (using the default `===` comparator) or as config objects with custom comparators.
 *
 * @param config - Configuration with the fields to compare and an optional default equality function.
 * @returns Compares two objects and reports which fields are equal/unequal.
 *
 * @dbxUtil
 * @dbxUtilCategory object
 * @dbxUtilKind factory
 * @dbxUtilTags object, equality, fields, comparator, factory
 * @dbxUtilRelated object-keys-equality-comparator-function, object-key-equality-comparator-function
 *
 * @__NO_SIDE_EFFECTS__
 */
export function objectFieldEqualityChecker<T extends object>(config: ObjectFieldEqualityCheckerConfig<T>): ObjectFieldEqualityChecker<T> {
  const { fields, defaultEqualityFunction = (a, b) => a === b } = config;
  const _fields = new Map<keyof T, ObjectFieldEqualityCheckerFieldConfig<T, FieldOfType<T>>>();

  fields.forEach((input) => {
    let field: ObjectFieldEqualityCheckerFieldConfig<T, FieldOfType<T>>;

    if (typeof input === 'object') {
      field = input;
    } else {
      field = {
        fieldName: input,
        isEqual: defaultEqualityFunction
      };
    }

    _fields.set(field.fieldName, field);
  });

  const fn = ((a: T, b: T): ObjectFieldEqualityCheckResults<T> => {
    const equalFields: FieldOfType<T>[] = [];
    const unequalFields: FieldOfType<T>[] = [];

    _fields.forEach((fieldConfig, fieldName) => {
      const { isEqual } = fieldConfig;
      if (isEqual(a[fieldName], b[fieldName])) {
        equalFields.push(fieldName);
      } else {
        unequalFields.push(fieldName);
      }
    });

    return {
      a,
      b,
      isEqual: unequalFields.length === 0,
      equalFields,
      unequalFields
    };
  }) as Building<ObjectFieldEqualityChecker<T>>;
  fn._fields = _fields;
  return fn as ObjectFieldEqualityChecker<T>;
}
