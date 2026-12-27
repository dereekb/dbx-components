/**
 * SCSS extractor for the `scan-css-utilities` pipeline.
 *
 * Scans a `.scss` source string for utility-class rules
 * annotated with `/// @dbx-utility …`. Returns one
 * {@link ExtractedCssUtilityEntry} per annotated selector plus
 * {@link ExtractWarning}s for malformed annotation blocks.
 *
 * Supported annotation tags (each on its own `///` line, immediately
 * preceding the selector):
 *
 * - `@dbx-utility <slug>` — required curation gate; defaults the slug to
 *   `<host-class minus leading dot>` when the value is omitted.
 * - `@intent <plain-english>` — short description used by intent search.
 * - `@role <role>` — one of `layout`, `flex`, `text`, `spacing`, `state`,
 *   `interaction`, `color`, `text-color`, `surface`, `size`, `radius`,
 *   `misc`. Drives role filters and structural-property weighting in the
 *   equivalency engine.
 * - `@see-also <slug>[, <slug>, …]` — comma-separated related slugs.
 * - `@anti-use <plain-english>` — when NOT to use this utility.
 * - `@since <version>` — version tag.
 * - `@parent <slug>` — group this utility as a child of another utility.
 *   Children (entries with a `parent` field) are filtered out of bulk
 *   browse / search / intent results in the runtime registry by default;
 *   callers can opt in with `parent="<slug>"` (scope to that parent's
 *   children) or `includeChildren=true`. Use this for helper classes that
 *   compose around a parent class (e.g. `dbx-list-two-line-item-icon`
 *   carries `@parent dbx-list-two-line-item`). The leading dot on a parent
 *   value is stripped, so `@parent .dbx-foo` and `@parent dbx-foo` are
 *   equivalent. Parent slugs are NOT validated against the registry at
 *   extract time — cross-source references and forward references both
 *   work.
 * - `@component <ClassName>` — names the Angular component class that
 *   owns this rule (e.g. `@component DbxIconTileComponent`). Surfaces in
 *   the lookup output so consumers know which component to use instead
 *   of applying the class by hand.
 * - `@scope <utility|component-class>` — defaults to `utility` when
 *   omitted. Set to `component-class` when the rule ships as part of a
 *   component template and should not be applied to arbitrary elements.
 *   The lookup tool renders a "use the component, not the class" hint in
 *   that case while still surfacing tokens.
 *
 * `@dbx-utility` and `@see-also` may use the interpolations of the selector
 * (`@dbx-utility pt#{$i}` above `.dbx-pt#{$i}`). See "Compiled rules" below.
 *
 * Two arrays are derived automatically from the rule's body during
 * extraction (no annotation needed):
 *
 * - `tokensRead` — every CSS custom property referenced via `var(--name,
 *   …)` inside any declaration value (including nested `var()` calls in
 *   fallbacks). Sorted, deduped.
 * - `tokensSet` — every CSS custom property declared by the rule (a
 *   declaration whose property starts with `--`). Sorted, deduped.
 *
 * Curation gate: only selectors whose preceding comment block contains
 * `/// @dbx-utility` make it into the output.
 *
 * Selector shapes accepted:
 *
 * - **Flat single-class** (`.dbx-foo`) — the canonical case. Slug defaults
 *   to `dbx-foo`; `selectorContext` is omitted.
 * - **Comma-list** (`.text-center, .dbx-text-center`) — picks the
 *   `.dbx-*` variant as canonical; the chosen class is the host. Parts
 *   that have none of these shapes are skipped.
 * - **Compound descendant chain** (`.dbx-list-no-item-padding .dbx-list >
 *   .dbx-list-content …`) — the FIRST flat class in the chain becomes the
 *   host (canonical) selector; the full original text is preserved on the
 *   entry as `selectorContext` so consumers see the usage context. The
 *   first segment must be a flat single class (no compound `.foo.bar`,
 *   pseudo-classes, or attribute selectors as the host); everything after
 *   the first whitespace combinator can be arbitrary CSS. This lets a
 *   curator annotate a rule like `.dbx-list-no-item-padding .dbx-list …
 *   { padding: 0 }` directly without rewriting it as nested SCSS.
 *
 * - **Class on an element** (`mat-card.dbx-color:where(…)`) — only when no
 *   part of the list starts with a class. The class is the host, and the
 *   full selector is the `selectorContext`.
 *
 * A rule nested inside another rule is cataloged when it has its own
 * `/// @dbx-utility` block, like any other rule. Nested rules without one
 * are not; their declarations are not those of the outer entry either.
 *
 * Compiled rules: a source line can hide what it emits. `.dbx-pt#{$i}` in an
 * `@each` is six classes, and `padding: $x` names no value. A caller that can
 * compile the SCSS passes the result as `compiledRules`. Declarations, the
 * selector context and the class names of interpolated selectors then come
 * from the compiled CSS, with one entry per class. Without it, declarations
 * are the SCSS text and an interpolated selector is an
 * `unresolved-selector` warning.
 *
 * Implementation: a lightweight line-based scanner. Brace-counting (with the
 * braces of `#{…}` masked) is enough to find rules at any depth. No PostCSS
 * or Sass dependency.
 */

import type { Maybe } from '@dereekb/util';
import { type CssUtilityRoleValue, type CssUtilityScopeValue, CSS_UTILITY_ROLES, CSS_UTILITY_SCOPES } from '../manifest/css-utilities-schema.js';

// MARK: Public types
/**
 * One declaration captured from the annotated rule.
 */
export interface ExtractedCssDeclaration {
  readonly property: string;
  readonly value: string;
}

/**
 * One rule of the compiled CSS, traced back to the SCSS line it comes from.
 */
export interface CompiledCssRule {
  /**
   * 1-based line of the selector in the SCSS source.
   */
  readonly line: number;
  /**
   * The full compiled selector, a comma list included.
   */
  readonly selector: string;
  readonly declarations: readonly ExtractedCssDeclaration[];
}

/**
 * One annotated-utility entry produced by {@link extractCssUtilityEntries}.
 * `file` is the relative file path supplied by the caller; `line` is the
 * 1-based line number where the selector begins.
 */
export interface ExtractedCssUtilityEntry {
  readonly slug: string;
  readonly selector: string;
  readonly file: string;
  readonly line: number;
  readonly declarations: readonly ExtractedCssDeclaration[];
  readonly role?: CssUtilityRoleValue | undefined;
  readonly intent?: string | undefined;
  readonly seeAlso?: readonly string[] | undefined;
  readonly antiUse?: string | undefined;
  readonly since?: string | undefined;
  readonly parent?: string | undefined;
  readonly selectorContext?: string | undefined;
  readonly component?: string | undefined;
  readonly scope?: CssUtilityScopeValue | undefined;
  readonly tokensRead?: readonly string[] | undefined;
  readonly tokensSet?: readonly string[] | undefined;
}

/**
 * Discriminated union of warning kinds produced by the extractor. Strict
 * curation errors (like a `/// @dbx-utility` block followed by a non-class
 * selector) are surfaced as warnings rather than thrown so a single bad
 * annotation does not break the whole scan.
 */
export type ExtractWarning =
  | { readonly kind: 'unsupported-selector'; readonly file: string; readonly line: number; readonly selector: string }
  | { readonly kind: 'unresolved-selector'; readonly file: string; readonly line: number; readonly selector: string }
  | { readonly kind: 'unknown-role'; readonly file: string; readonly line: number; readonly slug: string; readonly role: string }
  | { readonly kind: 'unknown-scope'; readonly file: string; readonly line: number; readonly slug: string; readonly scope: string }
  | { readonly kind: 'orphan-annotation'; readonly file: string; readonly line: number };

/**
 * Input to {@link extractCssUtilityEntries}.
 */
export interface ExtractCssUtilityEntriesInput {
  readonly file: string;
  readonly source: string;
  /**
   * What the file compiles to. Optional: without it, declarations are the SCSS text and a selector with `#{…}` cannot be cataloged.
   */
  readonly compiledRules?: Maybe<readonly CompiledCssRule[]>;
}

/**
 * Result of one extraction run.
 */
export interface ExtractCssUtilityEntriesResult {
  readonly entries: readonly ExtractedCssUtilityEntry[];
  readonly warnings: readonly ExtractWarning[];
}

// MARK: Annotation parsing
interface ParsedAnnotation {
  readonly utilitySlug: Maybe<string>;
  readonly intent?: string | undefined;
  readonly role?: string | undefined;
  readonly seeAlso?: readonly string[] | undefined;
  readonly antiUse?: string | undefined;
  readonly since?: string | undefined;
  readonly parent?: string | undefined;
  readonly component?: string | undefined;
  readonly scope?: string | undefined;
}

interface MutableAnnotationState {
  utilitySlug: Maybe<string>;
  intent: string | undefined;
  role: string | undefined;
  seeAlsoCollected: string[];
  antiUse: string | undefined;
  since: string | undefined;
  parent: string | undefined;
  component: string | undefined;
  scope: string | undefined;
}

function createEmptyAnnotationState(): MutableAnnotationState {
  return {
    utilitySlug: null,
    intent: undefined,
    role: undefined,
    seeAlsoCollected: [],
    antiUse: undefined,
    since: undefined,
    parent: undefined,
    component: undefined,
    scope: undefined
  };
}

interface ConsumeValueTagInput {
  readonly state: MutableAnnotationState;
  readonly line: string;
  readonly tag: string;
  readonly apply: (state: MutableAnnotationState, value: string) => void;
}

function tryConsumeValueTag(input: ConsumeValueTagInput): boolean {
  const { state, line, tag, apply } = input;
  const prefix = `${tag} `;
  let consumed = false;
  if (line.startsWith(prefix)) {
    apply(state, line.slice(prefix.length).trim());
    consumed = true;
  }
  return consumed;
}

function applyAnnotationLine(state: MutableAnnotationState, line: string): void {
  if (line.startsWith('@dbx-utility')) {
    const value = line.slice('@dbx-utility'.length).trim();
    state.utilitySlug = value.length > 0 ? value : '';
    return;
  }
  if (tryConsumeValueTag({ state, line, tag: '@intent', apply: (s, v) => (s.intent = v) })) return;
  if (tryConsumeValueTag({ state, line, tag: '@role', apply: (s, v) => (s.role = v) })) return;
  if (
    tryConsumeValueTag({
      state,
      line,
      tag: '@see-also',
      apply: (s, v) => {
        for (const item of v.split(',')) {
          const trimmed = item.trim();
          if (trimmed.length > 0) s.seeAlsoCollected.push(trimmed);
        }
      }
    })
  )
    return;
  if (tryConsumeValueTag({ state, line, tag: '@anti-use', apply: (s, v) => (s.antiUse = v) })) return;
  if (tryConsumeValueTag({ state, line, tag: '@since', apply: (s, v) => (s.since = v) })) return;
  // Normalise an accidental leading `.` on @parent so `@parent dbx-foo`
  // and `@parent .dbx-foo` produce the same slug.
  if (tryConsumeValueTag({ state, line, tag: '@parent', apply: (s, v) => (s.parent = v.length > 0 ? v.replace(/^\./, '') : undefined) })) return;
  if (tryConsumeValueTag({ state, line, tag: '@component', apply: (s, v) => (s.component = v.length > 0 ? v : undefined) })) return;
  tryConsumeValueTag({ state, line, tag: '@scope', apply: (s, v) => (s.scope = v.length > 0 ? v : undefined) });
}

/**
 * Parses a buffer of `///` annotation lines (each already stripped of the
 * leading `/// `) into a structured shape. Lines without a recognised tag
 * are ignored — the curation marker itself is the only required line.
 *
 * @param lines - The annotation lines belonging to one block.
 * @returns The parsed annotation; `utilitySlug` is `null` when no
 *          `@dbx-utility` line appears.
 */
export function parseAnnotation(lines: readonly string[]): ParsedAnnotation {
  const state = createEmptyAnnotationState();
  for (const line of lines) {
    applyAnnotationLine(state, line);
  }
  const result: ParsedAnnotation = {
    utilitySlug: state.utilitySlug,
    intent: state.intent,
    role: state.role,
    seeAlso: state.seeAlsoCollected.length > 0 ? state.seeAlsoCollected : undefined,
    antiUse: state.antiUse,
    since: state.since,
    parent: state.parent,
    component: state.component,
    scope: state.scope
  };
  return result;
}

// MARK: Extraction
interface ExtractScanState {
  annotationBuffer: string[];
  annotationStartLine: number;
  index: number;
}

/**
 * The source, line by line. `structure` is the same text with the braces of every `#{…}` masked, so a brace in it always opens or closes a block and
 * an index in one is the same index in the other.
 */
interface ScssLines {
  readonly text: readonly string[];
  readonly structure: readonly string[];
}

function readSelectorList(lines: ScssLines, ruleStart: RuleStart): string {
  const openIndex = lines.structure[ruleStart.openLine].indexOf('{');
  const header = [...lines.text.slice(ruleStart.line, ruleStart.openLine), lines.text[ruleStart.openLine].slice(0, openIndex)];
  return header.join('\n').trim();
}

interface BuildEntriesInput {
  readonly file: string;
  readonly lines: ScssLines;
  readonly annotation: ParsedAnnotation;
  readonly ruleStart: RuleStart;
  readonly compiledRules: readonly CompiledCssRule[];
}

interface BuildEntriesResult {
  readonly entries: readonly ExtractedCssUtilityEntry[];
  readonly warnings: readonly ExtractWarning[];
}

/**
 * One class an annotated rule emits. A rule with an interpolated selector emits several.
 */
interface EmittedClass {
  readonly selector: string;
  readonly fullChain: string;
  readonly declarations: readonly ExtractedCssDeclaration[];
  /**
   * What each `#{…}` of the source selector became, by its source text.
   */
  readonly interpolations: ReadonlyMap<string, string>;
}

function buildEntriesFromAnnotatedRule(input: BuildEntriesInput): BuildEntriesResult {
  const { file, lines, annotation, ruleStart, compiledRules } = input;
  const line = ruleStart.line + 1;
  const selectorList = readSelectorList(lines, ruleStart);
  const picked = pickCanonicalSelector(selectorList);
  let result: BuildEntriesResult;

  if (picked == null) {
    result = { entries: [], warnings: [{ kind: 'unsupported-selector', file, line, selector: selectorList }] };
  } else {
    const ruleBody = readRuleBody(lines, ruleStart);
    let emitted = findEmittedClasses({ picked, line, compiledRules });
    if (emitted.length === 0 && !picked.host.includes('#{')) {
      emitted = [{ selector: picked.host, fullChain: picked.fullChain, declarations: parseDeclarations(ruleBody), interpolations: new Map() }];
    }

    if (emitted.length === 0) {
      result = { entries: [], warnings: [{ kind: 'unresolved-selector', file, line, selector: selectorList }] };
    } else {
      const rulesInside = compiledRules.filter((rule) => rule.line >= line && rule.line <= ruleStart.endLine + 1);
      result = buildEntriesFromEmittedClasses({ file, line, annotation, emitted, ruleBody, rulesInside });
    }
  }
  return result;
}

interface BuildEntriesFromEmittedClassesInput {
  readonly file: string;
  readonly line: number;
  readonly annotation: ParsedAnnotation;
  readonly emitted: readonly EmittedClass[];
  readonly ruleBody: string;
  readonly rulesInside: readonly CompiledCssRule[];
}

function buildEntriesFromEmittedClasses(input: BuildEntriesFromEmittedClassesInput): BuildEntriesResult {
  const { file, line, annotation, emitted, ruleBody, rulesInside } = input;
  const role = resolveRole(annotation.role);
  const scope = resolveScope(annotation.scope);

  const entries = emitted.map(({ selector, fullChain, declarations, interpolations }): ExtractedCssUtilityEntry => {
    const fillInterpolations = (text: string) => text.replaceAll(INTERPOLATION_RE, (expression) => interpolations.get(expression) ?? expression);

    // `annotation.utilitySlug` is non-null per the caller's guard, but may be
    // empty when the curator wrote `/// @dbx-utility` without a slug — in that
    // case default the slug to the host class minus the leading dot.
    const annotationSlug = fillInterpolations(annotation.utilitySlug ?? '');
    const slug = annotationSlug.length > 0 ? annotationSlug : selector.replace(/^\./, '');

    // Token reads scan the full rule body — including nested rules — so
    // that `var()` references inside descendants (e.g. the inner
    // `.mat-icon` block of `.dbx-icon-tile`) still surface as tokens
    // consumers can override on the outer entry. The compiled rules add the
    // ones behind SCSS variables. Token writes only count direct outer-rule
    // declarations.
    const compiledValues = rulesInside.filter((rule) => findClassInSelector({ selectorList: rule.selector, host: selector, atEnd: false }) != null).flatMap((rule) => rule.declarations.map((declaration) => declaration.value));
    const tokensRead = collectTokensRead([ruleBody, ...compiledValues]);
    const tokensSet = collectTokensSet(declarations);

    return {
      slug,
      selector,
      file,
      line,
      declarations,
      role,
      intent: annotation.intent,
      seeAlso: annotation.seeAlso?.map(fillInterpolations),
      antiUse: annotation.antiUse,
      since: annotation.since,
      parent: annotation.parent,
      selectorContext: fullChain === selector ? undefined : fullChain,
      component: annotation.component,
      scope,
      tokensRead: tokensRead.length > 0 ? tokensRead : undefined,
      tokensSet: tokensSet.length > 0 ? tokensSet : undefined
    };
  });

  const warnings: ExtractWarning[] = [];
  const { slug } = entries[0];
  if (annotation.role !== undefined && role === undefined) {
    warnings.push({ kind: 'unknown-role', file, line, slug, role: annotation.role });
  }
  if (annotation.scope !== undefined && scope === undefined) {
    warnings.push({ kind: 'unknown-scope', file, line, slug, scope: annotation.scope });
  }
  return { entries, warnings };
}

interface StepInput {
  readonly file: string;
  readonly lines: ScssLines;
  readonly state: ExtractScanState;
  readonly compiledRules: readonly CompiledCssRule[];
}

interface StepResult {
  readonly entries: readonly ExtractedCssUtilityEntry[];
  readonly warnings: readonly ExtractWarning[];
  readonly nextIndex: number;
  readonly clearBuffer: boolean;
}

function appendAnnotationLine(state: ExtractScanState, trimmed: string): void {
  if (state.annotationBuffer.length === 0) {
    state.annotationStartLine = state.index + 1;
  }
  state.annotationBuffer.push(trimmed.replace(/^\/{3}\s?/, ''));
}

function processAnnotatedSelector(input: StepInput): StepResult {
  const { file, lines, state, compiledRules } = input;
  const annotation = parseAnnotation(state.annotationBuffer);
  if (annotation.utilitySlug === null) {
    return { entries: [], warnings: [], nextIndex: state.index + 1, clearBuffer: true };
  }
  const ruleStart = findNextRuleStart(lines.structure, state.index);
  if (ruleStart == null) {
    return {
      entries: [],
      warnings: [{ kind: 'orphan-annotation', file, line: state.annotationStartLine }],
      nextIndex: state.index + 1,
      clearBuffer: true
    };
  }
  const built = buildEntriesFromAnnotatedRule({ file, lines, annotation, ruleStart, compiledRules });
  return {
    entries: built.entries,
    warnings: built.warnings,
    // go on inside the rule: a nested rule can have an annotation of its own
    nextIndex: ruleStart.openLine + 1,
    clearBuffer: true
  };
}

/**
 * Walks the supplied SCSS source and extracts every `/// @dbx-utility`
 * annotated rule. A selector without a clear host class is reported via the
 * `unsupported-selector` warning, and one with `#{…}` that no compiled rule
 * explains via `unresolved-selector`.
 *
 * @param input - The file label (relative path), the SCSS source string and, when the caller has them, the compiled rules of the file.
 * @returns The extracted entries plus deterministic warnings.
 */
export function extractCssUtilityEntries(input: ExtractCssUtilityEntriesInput): ExtractCssUtilityEntriesResult {
  const { file, source } = input;
  const compiledRules = input.compiledRules ?? [];
  const lines: ScssLines = { text: source.split(/\r?\n/), structure: maskInterpolationBraces(source).split(/\r?\n/) };
  const entries: ExtractedCssUtilityEntry[] = [];
  const warnings: ExtractWarning[] = [];
  const state: ExtractScanState = { annotationBuffer: [], annotationStartLine: 0, index: 0 };

  while (state.index < lines.text.length) {
    const trimmed = lines.text[state.index].trim();
    if (trimmed.startsWith('///')) {
      appendAnnotationLine(state, trimmed);
      state.index += 1;
      continue;
    }
    if (state.annotationBuffer.length > 0) {
      const step = processAnnotatedSelector({ file, lines, state, compiledRules });
      for (const entry of step.entries) entries.push(entry);
      for (const warning of step.warnings) warnings.push(warning);
      if (step.clearBuffer) state.annotationBuffer = [];
      state.index = step.nextIndex;
      continue;
    }
    state.index += 1;
  }

  return { entries, warnings };
}

// MARK: Internals
/**
 * One `#{…}` in a selector or an annotation.
 */
const INTERPOLATION_RE = /#\{[^{}]*\}/g;

const CLASS_PATTERN = String.raw`\.(?:[A-Za-z_]|#\{[^{}]*\})(?:[\w-]|#\{[^{}]*\})*`;
const CLASS_HOST_RE = new RegExp(String.raw`^(${CLASS_PATTERN})(?:\s.*)?$`);
const ELEMENT_CLASS_HOST_RE = new RegExp(String.raw`^[a-z][\w-]*(${CLASS_PATTERN})(?::where\(.*\))?(?:\s.*)?$`);

/**
 * Replaces the braces of every `#{…}` with `_`, so the braces that are left open and close blocks. The length and the line breaks stay the same.
 *
 * @param source - SCSS text.
 * @returns The masked text.
 */
function maskInterpolationBraces(source: string): string {
  let masked = '';
  let depth = 0;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    const opens = char === '{' && (depth > 0 || source[index - 1] === '#');
    const closes = char === '}' && depth > 0;
    if (opens) depth += 1;
    else if (closes) depth -= 1;
    masked += opens || closes ? '_' : char;
  }
  return masked;
}

/**
 * Splits a selector list at its top-level commas. The commas in `:where(a, b)` and `#{fn($a, $b)}` belong to their part.
 *
 * @param list - The selector list.
 * @returns The parts, each with collapsed whitespace.
 */
function splitSelectorList(list: string): readonly string[] {
  const parts: string[] = [''];
  let depth = 0;
  for (const char of list) {
    if (char === '(' || char === '{') depth += 1;
    else if (char === ')' || char === '}') depth -= 1;
    if (char === ',' && depth === 0) {
      parts.push('');
    } else {
      parts[parts.length - 1] += char;
    }
  }
  return parts.map((part) => part.replaceAll(/\s+/g, ' ').trim()).filter((part) => part.length > 0);
}

interface PickedSelector {
  readonly host: string;
  readonly fullChain: string;
}

/**
 * Picks the canonical host selector + full chain from a (possibly
 * comma-separated) selector list. A part is usable when it starts with a flat
 * single class; that class becomes the host. The rest of the part (descendant
 * combinator + whatever) is preserved as the `fullChain` so callers can
 * distinguish flat utilities (host equals fullChain) from compound utilities
 * (`fullChain` includes the descendant context).
 *
 * Parts that start with anything else are skipped: compound hosts like
 * `.foo.bar`, pseudo-class hosts like `.foo:hover` and attribute hosts have no
 * clear host. When no part starts with a class, a class on an element
 * (`mat-card.dbx-color`) is accepted.
 *
 * Prefers a `.dbx-*` host when present; falls back to the first usable part
 * otherwise. Returns `null` when no part is usable — those rules surface as
 * `unsupported-selector` warnings upstream so a single malformed annotation
 * can't break a whole scan.
 *
 * @param raw - The trimmed selector text up to the opening `{`
 * @returns The chosen host + fullChain, or `null` when unsupported.
 */
function pickCanonicalSelector(raw: string): Maybe<PickedSelector> {
  const parts = splitSelectorList(raw);
  const pickHosts = (hostRe: RegExp): readonly PickedSelector[] =>
    parts.flatMap((part) => {
      const match = hostRe.exec(part);
      return match == null ? [] : [{ host: match[1], fullChain: part }];
    });

  let usable = pickHosts(CLASS_HOST_RE);
  if (usable.length === 0) {
    usable = pickHosts(ELEMENT_CLASS_HOST_RE);
  }
  return usable.find((candidate) => candidate.host.startsWith('.dbx-')) ?? usable[0] ?? null;
}

interface FindClassInSelectorInput {
  readonly selectorList: string;
  /**
   * The class, with its dot. It may have `#{…}`, which match any part of a class name.
   */
  readonly host: string;
  /**
   * Whether the class must be the end of its part. `.dbx-flex-#{$i}` then finds the last class of `.dbx-flex-group .dbx-flex-1`, not the first.
   */
  readonly atEnd: boolean;
}

/**
 * Finds the part of a compiled selector list that has the class. Prefers the part that is nothing but the class.
 *
 * @param input - The compiled selector list, the class, and where in a part the class may be.
 * @returns The match (group 0 is the class, the others what each `#{…}` became), or `null`.
 */
function findClassInSelector(input: FindClassInSelectorInput): Maybe<RegExpExecArray> {
  const { selectorList, host, atEnd } = input;
  const pattern = host
    .split(INTERPOLATION_RE)
    .map((text) => text.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`))
    .join(String.raw`([\w-]+)`);
  const classEnd = atEnd ? '$' : String.raw`(?![\w-])`;
  const classRe = new RegExp(`${pattern}${classEnd}`);
  const matches = splitSelectorList(selectorList)
    .map((part) => classRe.exec(part))
    .filter((match) => match != null);
  return matches.find((match) => match[0] === match.input) ?? matches[0] ?? null;
}

interface FindEmittedClassesInput {
  readonly picked: PickedSelector;
  readonly line: number;
  readonly compiledRules: readonly CompiledCssRule[];
}

/**
 * Finds the classes that the rule on a source line compiles to.
 *
 * @param input - The selector as the source writes it, its line, and the compiled rules of the file.
 * @returns One item per class, in the order of the compiled CSS. Empty when the line emits no rule with declarations of its own.
 */
function findEmittedClasses(input: FindEmittedClassesInput): readonly EmittedClass[] {
  const { picked, line, compiledRules } = input;
  const { host, fullChain } = picked;
  const expressions = host.match(INTERPOLATION_RE) ?? [];
  const emitted = new Map<string, EmittedClass>();
  for (const rule of compiledRules) {
    const match = rule.line === line ? findClassInSelector({ selectorList: rule.selector, host, atEnd: fullChain === host }) : null;
    if (match != null && !emitted.has(match[0])) {
      const interpolations = new Map(expressions.map((expression, index) => [expression, match[index + 1]]));
      emitted.set(match[0], { selector: match[0], fullChain: match.input, declarations: rule.declarations, interpolations });
    }
  }
  return Array.from(emitted.values());
}

interface RuleStart {
  /**
   * Index of the line the selector starts on.
   */
  readonly line: number;
  /**
   * Index of the line with the `{` of the rule.
   */
  readonly openLine: number;
  /**
   * Index of the line with the `}` of the rule.
   */
  readonly endLine: number;
}

function findNextRuleStart(lines: readonly string[], from: number): Maybe<RuleStart> {
  let result: Maybe<RuleStart> = null;
  let cursor = from;
  let bail = false;
  let selectorStart: Maybe<number> = null;
  while (cursor < lines.length && result === null && !bail) {
    const line = lines[cursor];
    const trimmed = line.trim();
    if (selectorStart === null) {
      if (trimmed.length === 0 || trimmed.startsWith('//')) {
        cursor += 1;
        continue;
      }
      if (line.includes('{')) {
        result = { line: cursor, openLine: cursor, endLine: findRuleEnd(lines, cursor) };
      } else if (trimmed.endsWith(',')) {
        // Multi-line selector list — keep walking until we find `{`.
        selectorStart = cursor;
        cursor += 1;
      } else {
        // Non-blank, non-comment, non-selector, non-rule line — annotation is orphan.
        bail = true;
      }
    } else if (line.includes('{')) {
      result = { line: selectorStart, openLine: cursor, endLine: findRuleEnd(lines, cursor) };
    } else if (trimmed.length === 0 || trimmed.startsWith('//') || trimmed.endsWith(',') || /^\.[A-Za-z_]/.test(trimmed)) {
      cursor += 1;
    } else {
      bail = true;
    }
  }
  return result;
}

function findRuleEnd(lines: readonly string[], startLine: number): number {
  let depth = 0;
  let cursor = startLine;
  let endLine = startLine;
  let done = false;
  while (cursor < lines.length && !done) {
    const line = lines[cursor];
    for (const char of line) {
      if (char === '{') depth += 1;
      else if (char === '}') {
        depth -= 1;
        if (depth === 0) {
          endLine = cursor;
          done = true;
          break;
        }
      }
    }
    if (!done) cursor += 1;
  }
  if (!done) endLine = lines.length - 1;
  return endLine;
}

function readRuleBody(lines: ScssLines, ruleStart: RuleStart): string {
  const { openLine, endLine } = ruleStart;
  const openIndex = lines.structure[openLine].indexOf('{');
  const closeIndex = lines.structure[endLine].lastIndexOf('}');
  let parts: readonly string[];
  if (endLine === openLine) {
    parts = [lines.text[openLine].slice(openIndex + 1, closeIndex)];
  } else {
    parts = [lines.text[openLine].slice(openIndex + 1), ...lines.text.slice(openLine + 1, endLine), lines.text[endLine].slice(0, closeIndex)];
  }
  return parts.join('\n');
}

interface DeclScanState {
  parenDepth: number;
  buffer: string;
  inLineComment: boolean;
  inBlockComment: boolean;
  index: number;
}

function advanceInLineComment(state: DeclScanState, char: string): void {
  if (char === '\n') state.inLineComment = false;
  state.index += 1;
}

function advanceInBlockComment(state: DeclScanState, char: string, next: string | undefined): void {
  if (char === '*' && next === '/') {
    state.inBlockComment = false;
    state.index += 2;
    return;
  }
  state.index += 1;
}

function tryEnterComment(state: DeclScanState, char: string, next: string | undefined): boolean {
  let entered = false;
  if (char === '/' && next === '/') {
    state.inLineComment = true;
    state.index += 2;
    entered = true;
  } else if (char === '/' && next === '*') {
    state.inBlockComment = true;
    state.index += 2;
    entered = true;
  }
  return entered;
}

function skipNestedBlock(body: string, fromIndex: number): number {
  let depth = 1;
  let cursor = fromIndex;
  while (cursor < body.length && depth > 0) {
    const inner = body[cursor];
    if (inner === '{') depth += 1;
    else if (inner === '}') depth -= 1;
    cursor += 1;
  }
  return cursor;
}

function parseDeclarations(body: string): readonly ExtractedCssDeclaration[] {
  const declarations: ExtractedCssDeclaration[] = [];
  const structure = maskInterpolationBraces(body);
  const state: DeclScanState = { parenDepth: 0, buffer: '', inLineComment: false, inBlockComment: false, index: 0 };

  while (state.index < body.length) {
    if (advanceCommentState(state, body)) {
      continue;
    }
    if (consumeDeclarationChar(state, structure, declarations)) {
      continue;
    }
    state.buffer += body[state.index];
    state.index += 1;
  }

  const trailing = parseSingleDeclaration(state.buffer);
  if (trailing != null) declarations.push(trailing);

  return declarations;
}

function advanceCommentState(state: DeclScanState, body: string): boolean {
  const char = body[state.index];
  const next = body[state.index + 1];
  if (state.inLineComment) {
    advanceInLineComment(state, char);
    return true;
  }
  if (state.inBlockComment) {
    advanceInBlockComment(state, char, next);
    return true;
  }
  return tryEnterComment(state, char, next);
}

function consumeDeclarationChar(state: DeclScanState, structure: string, declarations: ExtractedCssDeclaration[]): boolean {
  const char = structure[state.index];
  if (char === '(') state.parenDepth += 1;
  else if (char === ')' && state.parenDepth > 0) state.parenDepth -= 1;

  if (state.parenDepth !== 0) {
    return false;
  }
  if (char === '{') {
    state.index = skipNestedBlock(structure, state.index + 1);
    state.buffer = '';
    return true;
  }
  if (char === ';') {
    const decl = parseSingleDeclaration(state.buffer);
    if (decl != null) declarations.push(decl);
    state.buffer = '';
    state.index += 1;
    return true;
  }
  return false;
}

function parseSingleDeclaration(raw: string): Maybe<ExtractedCssDeclaration> {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.startsWith('@')) return null; // @include / @use / etc.
  const colonIndex = trimmed.indexOf(':');
  if (colonIndex <= 0) return null;
  const property = trimmed.slice(0, colonIndex).trim().toLowerCase();
  const value = trimmed.slice(colonIndex + 1).trim();
  if (property.length === 0 || value.length === 0) return null;
  // Skip `&.modifier`-style nested-pattern junk if it sneaks in.
  if (property.includes('&') || property.includes(' ')) return null;
  // A property named by an SCSS expression has no name here.
  if (property.includes('#{')) return null;
  // Skip CSS custom properties (we only catalog "real" declarations); we
  // intentionally still allow them in the parsed output because some utility
  // classes set `--mat-…-…` overrides as part of their effect.
  return { property, value };
}

function resolveRole(raw: string | undefined): CssUtilityRoleValue | undefined {
  if (raw === undefined) return undefined;
  return (CSS_UTILITY_ROLES as readonly string[]).includes(raw) ? (raw as CssUtilityRoleValue) : undefined;
}

function resolveScope(raw: string | undefined): CssUtilityScopeValue | undefined {
  if (raw === undefined) return undefined;
  return (CSS_UTILITY_SCOPES as readonly string[]).includes(raw) ? (raw as CssUtilityScopeValue) : undefined;
}

const CSS_VAR_REFERENCE_RE = /var\(\s*(--[A-Za-z_][\w-]*)(?![\w-]|#\{)/g;

/**
 * Scans the raw rule body (including nested-rule contents) and compiled values
 * for every `var(--name, …)` reference. Walking the raw body — not the parsed
 * flat declarations — means var() references inside nested rules (e.g. the
 * inner `.mat-icon` block of `.dbx-icon-tile`) still surface as tokens
 * consumers can override on the outer entry. Recurses into nested `var()`
 * calls in fallbacks naturally because the regex matches every
 * `var(--name` occurrence regardless of nesting depth. A name that goes on
 * with `#{…}` is not a full name and is left out.
 *
 * @param texts - The raw rule body extracted by `readRuleBody`, plus the values of the compiled declarations.
 * @returns The sorted, deduped list of `--name` strings (leading `--` kept)
 */
function collectTokensRead(texts: readonly string[]): readonly string[] {
  const names = texts.flatMap((text) => Array.from(text.matchAll(CSS_VAR_REFERENCE_RE), (match) => match[1]));
  return Array.from(new Set(names)).sort((a, b) => a.localeCompare(b));
}

/**
 * Pulls the `--name` declarations out of the parsed body. Sorted and
 * deduped so output order is deterministic.
 *
 * @param declarations - The parsed declarations from one rule body.
 * @returns The sorted, deduped list of `--name` strings (leading `--` kept)
 */
function collectTokensSet(declarations: readonly ExtractedCssDeclaration[]): readonly string[] {
  const set = new Set<string>();
  for (const decl of declarations) {
    if (decl.property.startsWith('--')) {
      set.add(decl.property);
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}
