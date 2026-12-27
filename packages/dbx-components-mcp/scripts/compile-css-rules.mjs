/**
 * Compiles the core styles of a package and says, for every SCSS file, which CSS rules each of its lines emits.
 *
 * `generate-manifests.mjs` gives the result to the css-utilities scan. The scan reads the annotations from the SCSS source, and takes class names and
 * declarations from here, because a source line such as `.dbx-pt#{$i} { padding-top: $padding !important; }` names neither.
 */

import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as postcss from 'postcss';
import * as sass from 'sass';

/**
 * Compiles the `core()` mixin of one SCSS file to CSS.
 *
 * @param {{ readonly coreFile: string; readonly nodeModules: string }} input - The SCSS file that has the `core()` mixin, and where packages are.
 * @returns {{ readonly css: string; readonly sourceMap: object }} The CSS, and the map back to the SCSS.
 */
export function compileCoreCss(input) {
  const { coreFile, nodeModules } = input;
  const coreDir = dirname(coreFile);
  const coreUrl = pathToFileURL(coreFile).href;

  const { css, sourceMap } = sass.compileString(`@use '${coreUrl}' as c;\n@include c.core();\n`, {
    sourceMap: true,
    url: pathToFileURL(resolve(coreDir, '__compile-css-rules.scss')),
    loadPaths: [nodeModules],
    // deprecation notices from Angular Material are not about these files
    logger: sass.Logger.silent
  });

  return { css, sourceMap };
}

/**
 * Compiles the `core()` mixin of one SCSS file and groups the emitted rules by the file and line of their selector.
 *
 * @param {{ readonly coreFile: string; readonly nodeModules: string; readonly projectRoot: string }} input - What to compile, and the folder file names are relative to.
 * @returns {Map<string, { line: number; selector: string; declarations: { property: string; value: string }[] }[]>} The rules of each file, in the order they are emitted.
 */
export function compileCssRules(input) {
  const { projectRoot } = input;
  const { css, sourceMap } = compileCoreCss(input);
  const root = postcss.parse(css, { from: 'core.css', map: { prev: JSON.stringify(sourceMap), inline: false } });

  // A rule with an `@media` block inside it is emitted once more in that block, from the same line. Its declarations apply only there, so they count
  // only when the line emits nothing else.
  const groups = new Map();
  root.walkRules((rule) => {
    const origin = findRuleOrigin(rule, projectRoot);
    if (origin !== undefined) {
      const selector = rule.selector.replaceAll(/\s+/g, ' ').trim();
      const key = `${origin.file}\n${origin.line}\n${selector}`;
      const group = groups.get(key) ?? { ...origin, selector, plain: [], conditional: [] };
      groups.set(key, group);
      (rule.parent.type === 'root' ? group.plain : group.conditional).push(rule);
    }
  });

  const rulesByFile = new Map();
  for (const { file, line, selector, plain, conditional } of groups.values()) {
    const rules = rulesByFile.get(file) ?? [];
    rulesByFile.set(file, rules);
    rules.push({ line, selector, declarations: readDeclarations(plain.length > 0 ? plain : conditional) });
  }
  return rulesByFile;
}

/**
 * Finds the SCSS file and line a compiled rule comes from.
 *
 * @param {postcss.Rule} rule - The compiled rule.
 * @param {string} projectRoot - The folder the file name is relative to.
 * @returns {{ file: string; line: number } | undefined} The place of the selector, or nothing for a rule from outside the project.
 */
function findRuleOrigin(rule, projectRoot) {
  const { line, column } = rule.source.start;
  const origin = rule.source.input.origin(line, column);
  let result;
  if (origin !== false && origin.url?.startsWith('file:')) {
    const file = relative(projectRoot, fileURLToPath(origin.url)).replaceAll('\\', '/');
    if (!file.startsWith('../')) {
      result = { file, line: origin.line };
    }
  }
  return result;
}

/**
 * Joins the declarations of rules that have the same selector and the same source line.
 *
 * @param {readonly postcss.Rule[]} rules - The rules to join.
 * @returns {{ property: string; value: string }[]} The declarations in order, each once.
 */
function readDeclarations(rules) {
  const declarations = new Map();
  for (const rule of rules) {
    rule.each((node) => {
      if (node.type === 'decl') {
        const value = `${node.value.replaceAll(/\s+/g, ' ').trim()}${node.important ? ' !important' : ''}`;
        declarations.set(`${node.prop}:${value}`, { property: node.prop, value });
      }
    });
  }
  return [...declarations.values()];
}
