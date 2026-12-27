/**
 * Smell ids emitted by `dbx_ui_smell_check`.
 *
 * Each member is the source of truth for its rule documentation. `extract-rule-catalog` walks the
 * JSDoc summary + `@dbxRule*` tags off each member and emits the runtime catalog, so
 * `dbx_explain_rule` can explain a smell by its id.
 *
 * The values are the ids of the detectors in `./smells.ts` (`UI_SMELLS`). A new detector needs a
 * member here. The first line of each JSDoc block is the title. The fixes are written in general
 * terms: a report builds its own fix from the matched value and is more specific.
 */
export enum UiSmellCode {
  /**
   * Hand-rolled card surface.
   *
   * One SCSS rule has a numeric `padding`, a white `background` and a numeric `border-radius`. Together they
   * re-implement `<dbx-content-box>`. The report leaves out the padding, radius, shadow and color smells inside the same
   * rule, because the replacement resolves them too.
   *
   * @dbxRuleSeverity warning
   * @dbxRuleApplies A rule that draws a box around projected content: a card, a panel, a tile.
   * @dbxRuleNotApplies Elements that are not a content surface, such as a white chip or a swatch, and surfaces that must stay white in dark mode (a QR code, a signature field).
   * @dbxRuleFix Replace the wrapper element with `<dbx-content-box>`, which brings the padding, surface color and corner radius. Put the title and subtitle in a `<dbx-section header="…" hint="…">` inside it, then delete the rule.
   * @dbxRuleTemplate ```html
   * <dbx-content-box>
   *   <dbx-section header="…" hint="…">
   *     <!-- projected content -->
   *   </dbx-section>
   * </dbx-content-box>
   * ```
   * @dbxRuleSeeAlso tool:dbx_ui_lookup
   */
  CARD_SURFACE_HANDROLLED = 'card-surface-handrolled',

  /**
   * Hardcoded border-radius.
   *
   * A `border-radius` is a number in `px`, `rem`, `em` or `%` instead of a corner token.
   *
   * @dbxRuleSeverity warning
   * @dbxRuleApplies Every `border-radius` declaration with a literal value, also when no corner token has that exact value.
   * @dbxRuleNotApplies `border-radius: 0`, values inside `var(…)`, and the declaration of a project SCSS variable (`$app-border-radius: 6px`).
   * @dbxRuleFix Use the corner token with the same value: `--mat-sys-corner-extra-small` (4px), `-small` (8px), `-medium` (12px), `-large` (16px), `-extra-large` (28px), or `-full` for a pill or a circle (`999px`, `50%`). When none fits, move to the nearest one, or keep the value in one project SCSS variable.
   * @dbxRuleSeeAlso tool:dbx_css_token_lookup
   */
  HARDCODED_RADIUS = 'hardcoded-radius',

  /**
   * Hardcoded box-shadow.
   *
   * A `box-shadow` is written out as offsets and colors instead of an elevation token.
   *
   * @dbxRuleSeverity warning
   * @dbxRuleApplies Every `box-shadow` declaration that is not `none` and does not start with `var(`.
   * @dbxRuleNotApplies Shadows that show no elevation, such as a focus ring or an inset divider line.
   * @dbxRuleFix Use one of the elevation tokens, `box-shadow: var(--mat-sys-level1)` with `level0` to `level5`, or delete the shadow and put the content in `<dbx-content-box>`, which looks raised by its surface color.
   * @dbxRuleSeeAlso tool:dbx_css_token_lookup
   */
  HARDCODED_SHADOW = 'hardcoded-shadow',

  /**
   * Hardcoded hint text color.
   *
   * A color is black or white at 50 to 89 percent opacity, for example `rgba(0, 0, 0, 0.6)`. This is how low-emphasis
   * text was written before the theme had a token for it. It does not change in dark mode.
   *
   * @dbxRuleSeverity warning
   * @dbxRuleApplies The `color` of hints, captions, subtitles and other supporting text.
   * @dbxRuleNotApplies A `background-color` or `border-color` with such a value. The pattern matches those too, but the text token is wrong for them.
   * @dbxRuleFix Write `color: var(--mat-sys-on-surface-variant)`, or put the `.dbx-hint` class on the element. For the text under a title, use the `hint` input of `<dbx-section>`, which has the right color already.
   * @dbxRuleSeeAlso tool:dbx_css_token_lookup
   */
  HARDCODED_HINT_COLOR = 'hardcoded-hint-color',

  /**
   * Hardcoded padding/margin.
   *
   * A `padding` or `margin` is a pixel value that a step of the spacing scale already has.
   *
   * @dbxRuleSeverity warning
   * @dbxRuleApplies Declarations whose first value is exactly the default of one of `--dbx-padding-0` to `--dbx-padding-5`.
   * @dbxRuleNotApplies Pixel values that are not on the scale. Those are never reported.
   * @dbxRuleFix Replace the value with `var(--dbx-padding-N)` for the step with that value, or drop the declaration and put the utility class on the element: `.dbx-pN` for padding, `.dbx-mN` for margin, `.dbx-ptN` or `.dbx-mbN` for one side.
   * @dbxRuleSeeAlso tool:dbx_css_token_lookup
   * @dbxRuleSeeAlso tool:dbx_css_class_lookup
   */
  HARDCODED_PADDING = 'hardcoded-padding',

  /**
   * Hardcoded large font-size.
   *
   * A `font-size` is over `1rem`, or `18px` and larger. Text of that size is almost always a heading.
   *
   * @dbxRuleSeverity info
   * @dbxRuleApplies Headings of a page, a section or a card.
   * @dbxRuleNotApplies Text that is large but is no heading: a big number in a statistic, an icon font, a logo.
   * @dbxRuleFix Use `<dbx-section header="…">`, or `<dbx-section-page>` for the header of a page. Both have Material headline typography. If the rule must stay, use `font: var(--mat-sys-headline-medium)` (also `-small` and `-large`) or `var(--mat-sys-title-large)`.
   * @dbxRuleSeeAlso tool:dbx_ui_lookup
   */
  HARDCODED_TYPOGRAPHY = 'hardcoded-typography',

  /**
   * Hand-rolled tinted "pit" background.
   *
   * A `background` is black at 2 to 8 percent opacity, which makes an area look sunken. It does not change in dark mode.
   *
   * @dbxRuleSeverity warning
   * @dbxRuleApplies The background of an area that holds content, such as a code block, a summary or a nested list.
   * @dbxRuleNotApplies The tint of a hover, focus or pressed state.
   * @dbxRuleFix Put `dbxContentPit` on the element and delete the rule. A pit has rounded corners. Add `[square]="true"` for square ones.
   * @dbxRuleSeeAlso tool:dbx_ui_lookup
   */
  PIT_INSTEAD_OF_TINTED_BG = 'pit-instead-of-tinted-bg',

  /**
   * Flex column + gap on a card stack.
   *
   * A rule stacks its children with `display: flex; flex-direction: column; gap: <N>px`, and its body also has a
   * selector for a card (`mat-card`, `dbx-content-box`, a class with `card` in its name).
   *
   * @dbxRuleSeverity info
   * @dbxRuleApplies Containers whose children are cards or content boxes.
   * @dbxRuleNotApplies A column that lays out a page or a form. It is reported only when the rule also has a card selector.
   * @dbxRuleFix Delete the rule. `<dbx-content-box>` siblings have a margin between them already. For columns that must wrap on a narrow screen, use `dbxFlexGroup` with `[breakToColumn]="true"`.
   * @dbxRuleSeeAlso tool:dbx_ui_lookup
   */
  FLEX_COLUMN_WITH_GAP_AS_CARD_STACK = 'flex-column-with-gap-as-card-stack',

  /**
   * Direct MDC token override.
   *
   * The SCSS sets a `--mdc-*` variable. These belong to Angular Material. A direct override breaks dark mode and
   * theme switching, and the names change between Material versions.
   *
   * @dbxRuleSeverity warning
   * @dbxRuleApplies Every `--mdc-*` variable that is set in component or app styles. Each name is reported once.
   * @dbxRuleNotApplies Reading a `--mdc-*` variable with `var(…)`, and the theme file of a library that wraps the Material component.
   * @dbxRuleFix Set `color="primary"`, `"accent"` or `"warn"` on the Material component, or use the dbx-web component that wraps it, so that the value comes from the theme.
   * @dbxRuleSeeAlso tool:dbx_css_token_lookup
   */
  MDC_TOKEN_OVERRIDE_INSTEAD_OF_WRAPPER = 'mdc-token-override-instead-of-wrapper',

  /**
   * Hardcoded hex with no matching token.
   *
   * A declaration has a hex color, and no design token has a value close to it.
   *
   * @dbxRuleSeverity info
   * @dbxRuleApplies Brand colors that are written straight into a component rule. Each color is reported once.
   * @dbxRuleNotApplies The declaration of a project SCSS variable (`$app-onboarding-bg: #26353f`), which is where such a color belongs.
   * @dbxRuleFix Keep the color in one place. Define a project SCSS variable for it in the `styles.scss` of the app and use that here. If the color stands for a role such as primary or warn, use the theme token instead.
   * @dbxRuleSeeAlso tool:dbx_css_token_lookup
   */
  HARDCODED_HEX_BRAND_COLOR = 'hardcoded-hex-brand-color',

  /**
   * Empty rule block.
   *
   * An SCSS rule has no declarations and no nested rules. It is usually left over from scaffolding.
   *
   * @dbxRuleSeverity info
   * @dbxRuleApplies Any selector with nothing between its braces.
   * @dbxRuleNotApplies Blocks that hold a comment. They are not reported.
   * @dbxRuleFix Delete the block or add the styles it was made for. To mark a place for later, leave a `// TODO:` comment.
   */
  EMPTY_RULESET = 'empty-ruleset',

  /**
   * Unused `@use` namespace.
   *
   * The SCSS file imports a module under a namespace (`as <name>`) and never refers to `<name>.` after that.
   *
   * @dbxRuleSeverity info
   * @dbxRuleApplies Imports with an explicit `as <name>`.
   * @dbxRuleNotApplies Imports with `as *` or without `as`, which are not reported, and a module that is imported only because it emits CSS.
   * @dbxRuleFix Delete the import, or use the namespace.
   */
  UNUSED_SCSS_USE = 'unused-scss-use',

  /**
   * Raw Material button.
   *
   * A template has a `<button>` with `mat-button`, `mat-flat-button`, `mat-raised-button` or `mat-stroked-button`.
   *
   * @dbxRuleSeverity warning
   * @dbxRuleApplies Buttons with a text or an icon, above all those that run an action.
   * @dbxRuleNotApplies Buttons whose element another directive needs, such as a trigger that must be the native `<button>`.
   * @dbxRuleFix Use `<dbx-button>` with `[flat]`, `[raised]` or `[stroked]` for the variant, and `text` and `icon` for the content. It works with the `dbxAction` stack and has the dbx-web theme.
   * @dbxRuleSeeAlso tool:dbx_ui_lookup
   */
  RAW_MAT_BUTTON = 'raw-mat-button',

  /**
   * Custom header + sibling hint text.
   *
   * A template has an `<h1>`, `<h2>` or `<h3>` with a short `<p>` or `<span>` right after it. `<dbx-section>` has both as
   * inputs.
   *
   * @dbxRuleSeverity info
   * @dbxRuleApplies A title with a subtitle or an explanation under it.
   * @dbxRuleNotApplies Running text, where the paragraph after the heading is the content itself.
   * @dbxRuleFix Replace both elements with `<dbx-section header="…" hint="…">` and put the content inside. For an `<h1>`, use `<dbx-section-page>`.
   * @dbxRuleSeeAlso tool:dbx_ui_lookup
   */
  CUSTOM_SECTION_HEADER = 'custom-section-header',

  /**
   * Custom two-column grid.
   *
   * A `grid-template-columns` starts with `1fr 1fr` or is `repeat(2, …)`.
   *
   * @dbxRuleSeverity info
   * @dbxRuleApplies Two columns that should become one on a narrow screen.
   * @dbxRuleNotApplies Grids of three or more equal columns, which the pattern `1fr 1fr` matches too, and grids that need rows to line up across the columns.
   * @dbxRuleFix Put `dbxFlexGroup` with `[breakToColumn]="true"` on the parent and `[dbxFlexSize]` on each child, and delete the rule.
   * @dbxRuleSeeAlso tool:dbx_ui_lookup
   */
  CUSTOM_GRID_LAYOUT = 'custom-grid-layout',

  /**
   * Eyebrow text (uppercase span above a heading).
   *
   * A template has a `<span>` whose class or style makes it uppercase. This is usually a small label above a heading.
   * dbx-web has no component for it.
   *
   * @dbxRuleSeverity info
   * @dbxRuleApplies A small uppercase label above a heading.
   * @dbxRuleNotApplies Other uppercase text, such as a status or an abbreviation.
   * @dbxRuleFix Nothing has to change. `<dbx-label-block>` is the nearest component. If the app repeats the pattern, propose a component for it in dbx-web.
   * @dbxRuleSeeAlso tool:dbx_ui_lookup
   */
  EYEBROW_TEXT = 'eyebrow-text'
}
