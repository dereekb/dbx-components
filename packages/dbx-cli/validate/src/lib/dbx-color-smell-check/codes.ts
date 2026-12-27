/**
 * Rule ids emitted by `dbx_color_smell_check`.
 *
 * Each member is the source of truth for its rule documentation. `extract-rule-catalog` walks the
 * JSDoc summary + `@dbxRule*` tags off each member and emits the runtime catalog.
 */
export enum ColorSmellCode {
  /**
   * The same inline `DbxColorConfig` in more than one place.
   *
   * Two or more object literals in TypeScript or in template bindings (`[dbxColor]`, `[dbxTextColor]`, `[color]`)
   * describe the same color. A change of that color then has to find every copy.
   *
   * @dbxRuleSeverity warning
   * @dbxRuleApplies Groups of at least `minDuplicates` literals (2 by default) with the same `color`, `contrast`, `tone` and `tonal`. In the default `normalized` mode, `#FFF` and `#ffffff` are the same color, and a missing `tone` or `tonal` counts as its default.
   * @dbxRuleNotApplies Literals that set `template`, literals with a computed value, and colors that are equal by chance and should change separately.
   * @dbxRuleFix Register the color once as a template in `provideDbxStyleService({ dbxColorServiceConfig: { templates: [{ key: '…', config: { … } }] } })`, and use `{ template: '…' }` in each place. When the report names a template that exists already, use that one.
   * @dbxRuleSeeAlso tool:dbx_color_template_list_app
   */
  DUPLICATE_INLINE_COLOR_CONFIG = 'duplicate-inline-color-config'
}
