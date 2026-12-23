import type { Maybe } from '@dereekb/util';
import { type AstNode, callExpressionCalleeName, objectExpressionHasSpread, objectExpressionProperty, propertyKeyName, referencedTypeName, typeReferenceTypeArguments } from './util';

/**
 * Name of the type that marks an object literal as an upload initializer.
 */
const INITIALIZER_TYPE_NAME: string = 'StorageFileInitializeFromUploadServiceInitializer';

/**
 * Name of the upload service config type, whose `initializer` array holds upload initializers.
 */
const SERVICE_CONFIG_TYPE_NAME: string = 'StorageFileInitializeFromUploadServiceConfig';

/**
 * Name of the upload service factory, whose first argument is the upload service config.
 */
const SERVICE_FACTORY_NAME: string = 'storageFileInitializeFromUploadService';

const ARRAY_TYPE_NAMES: ReadonlySet<string> = new Set(['Array', 'ReadonlyArray']);
const FUNCTION_NODE_TYPES: ReadonlySet<string> = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
const TYPE_ASSERTION_NODE_TYPES: ReadonlySet<string> = new Set(['TSAsExpression', 'TSSatisfiesExpression', 'TSTypeAssertion']);

/**
 * Expressions whose value is the literal itself, or an array that holds it.
 */
const PASS_THROUGH_NODE_TYPES: ReadonlySet<string> = new Set(['ArrayExpression', 'ConditionalExpression', 'LogicalExpression', 'TSNonNullExpression']);

/**
 * ESLint rule definition for require-upload-policy-for-storagefile-initializer.
 */
export interface FirebaseRequireUploadPolicyForStorageFileInitializerRuleDefinition {
  readonly meta: {
    readonly type: 'problem';
    readonly fixable: undefined;
    readonly docs: { readonly description: string; readonly recommended: boolean };
    readonly messages: Readonly<Record<string, string>>;
    readonly schema: readonly object[];
  };
  create(context: { report: (descriptor: { node: AstNode; messageId: string; data?: Record<string, string> }) => void }): Record<string, (node: AstNode) => void>;
}

/**
 * Resolves the name of a type, looking through arrays: `T`, `T[]`, `readonly T[]`, `Array<T>` and
 * `ReadonlyArray<T>` all name `T`.
 *
 * @param typeNode - The type node to read.
 * @returns The type's unqualified name, or a nullish value when it is not a named type.
 */
function elementTypeName(typeNode: Maybe<AstNode>): Maybe<string> {
  let current: Maybe<AstNode> = typeNode;
  let name: Maybe<string>;

  while (current) {
    if (current.type === 'TSArrayType') {
      current = current.elementType;
    } else if (current.type === 'TSTypeOperator') {
      current = current.typeAnnotation;
    } else {
      name = referencedTypeName(current);
      current = name != null && ARRAY_TYPE_NAMES.has(name) ? typeReferenceTypeArguments(current)?.[0] : undefined;
    }
  }

  return name;
}

/**
 * Finds the nearest function that contains the node.
 *
 * @param node - The node to start from.
 * @returns The enclosing function node, or a nullish value at module level.
 */
function enclosingFunction(node: AstNode): Maybe<AstNode> {
  let current: Maybe<AstNode> = node.parent;

  while (current && !FUNCTION_NODE_TYPES.has(current.type)) {
    current = current.parent;
  }

  return current;
}

/**
 * Reads the type written on the variable or function that directly receives a value.
 *
 * @param parent - The parent of the value: a declarator, an arrow function, or a return statement.
 * @returns The declared type node, or a nullish value when there is no annotation.
 */
function declaredTypeNode(parent: AstNode): Maybe<AstNode> {
  let annotation: Maybe<AstNode>;

  if (parent.type === 'VariableDeclarator') {
    annotation = parent.id.typeAnnotation;
  } else if (parent.type === 'ArrowFunctionExpression') {
    annotation = parent.returnType;
  } else if (parent.type === 'ReturnStatement') {
    annotation = enclosingFunction(parent)?.returnType;
  }

  return annotation?.typeAnnotation;
}

/**
 * Returns true for the `initializer: [...]` property of the upload service config, whether the
 * config is inline in the factory call or a typed object of its own.
 *
 * @param node - The node to check.
 * @returns True when the property's value holds upload initializers.
 */
function isServiceInitializerProperty(node: AstNode): boolean {
  let result = false;

  if (node.type === 'Property' && propertyKeyName(node.key) === 'initializer') {
    const config = node.parent;
    const call = config.parent;
    result = declaredTypeName(config) === SERVICE_CONFIG_TYPE_NAME || (call.type === 'CallExpression' && call.arguments[0] === config && callExpressionCalleeName(call.callee) === SERVICE_FACTORY_NAME);
  }

  return result;
}

/**
 * Follows an object literal outward to the type it is written against.
 *
 * @param literal - The `ObjectExpression` node.
 * @returns The unqualified name of that type, or a nullish value when none is written.
 */
function declaredTypeName(literal: AstNode): Maybe<string> {
  let node: Maybe<AstNode> = literal.parent;
  let name: Maybe<string>;

  while (node && name == null) {
    if (TYPE_ASSERTION_NODE_TYPES.has(node.type)) {
      const asserted = elementTypeName(node.typeAnnotation);
      name = asserted === 'const' ? undefined : asserted; // `as const` names no type
      node = node.parent;
    } else if (PASS_THROUGH_NODE_TYPES.has(node.type)) {
      node = node.parent;
    } else {
      name = isServiceInitializerProperty(node) ? INITIALIZER_TYPE_NAME : elementTypeName(declaredTypeNode(node));
      node = undefined;
    }
  }

  return name;
}

/**
 * ESLint rule that reports a StorageFile upload initializer with no `uploadPolicy`. Without one the
 * upload service does no size check, so an oversized file in the uploads folder is handed to
 * `initialize()`.
 *
 * `uploadPolicy: null` opts out: it states that no limit is wanted, or that `initialize()` checks
 * the size itself. `uploadPolicy: undefined` is the same as leaving the property out, so it is
 * reported.
 *
 * The rule reads syntax only and needs no type information. It checks object literals written against
 * `StorageFileInitializeFromUploadServiceInitializer` (annotation, return type, `satisfies`, `as`, or
 * an array of any of these) and those listed in the upload service config's `initializer` array. A
 * literal with a spread is skipped, since the spread may set the policy.
 *
 * Not auto-fixable: the rule cannot know which policy belongs to the purpose.
 */
export const FIREBASE_REQUIRE_UPLOAD_POLICY_FOR_STORAGEFILE_INITIALIZER_RULE: FirebaseRequireUploadPolicyForStorageFileInitializerRuleDefinition = {
  meta: {
    type: 'problem',
    fixable: undefined,
    docs: {
      description: 'Require `uploadPolicy` on StorageFile upload initializers so the upload service checks the size of a file before `initialize()` receives it. Pass `uploadPolicy: null` to opt out.',
      recommended: true
    },
    messages: {
      missingUploadPolicy: "This upload initializer has no `uploadPolicy`, so `initialize()` is given a file of any size. Set it to the purpose's `<NAME>_UPLOAD_POLICY`, or to `null` when no limit is wanted or `initialize()` checks the size itself."
    },
    schema: []
  },
  create(context) {
    return {
      ObjectExpression: (node: AstNode) => {
        if (declaredTypeName(node) === INITIALIZER_TYPE_NAME && !objectExpressionHasSpread(node)) {
          const policy = objectExpressionProperty(node, 'uploadPolicy')?.value;

          if (policy == null || (policy.type === 'Identifier' && policy.name === 'undefined')) {
            // on `type`: one line instead of the whole literal, and where the new line goes
            context.report({ node: objectExpressionProperty(node, 'type') ?? node, messageId: 'missingUploadPolicy' });
          }
        }
      }
    };
  }
};
