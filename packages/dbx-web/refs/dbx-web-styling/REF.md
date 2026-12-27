---
name: dbx-web-styling
description: "How to style an app with what `@dereekb/dbx-web` already has instead of new SCSS: which building blocks, utility classes and design tokens to look up first, the right swap for a hardcoded padding, radius, color or shadow, how to keep a custom class as an override hook, and how to check the result with `dbx_ui_smell_check`. For any app or library that uses `@dereekb/dbx-web`."
search: [scss, css, utility class, design token, padding, margin, border radius, smell check]
---

# Style with dbx-web instead of custom SCSS

`@dereekb/dbx-web` has layout components, utility classes and CSS variables for almost every common styling case.
Look there before you write a rule. The `dbx_*` tools below come from the `@dereekb/dbx-components-mcp` server. From
a shell, use `npx dbx-components-mcp css token "muted text"`, `css class dbx-flex-bar` or `ui smell-check <files>`.

**Custom class names stay.** A class such as `.my-feature-card` on an element is a hook that others style. This guide
is about the duplicated rules behind such a class, not about its name.

To add a new `--dbx-*` token to dbx-web or dbx-form, see the `component-token` ref.

## Look up before you write a rule

In this order:

1. **A building block.** `dbx_ui_lookup topic="content-box"`, or `dbx_ui_search` with a few words. Common ones are
   `content-box`, `content-pit`, `content-container`, `section` and `flex-group`.
2. **A utility class.** `dbx_css_class_lookup` by `intent`, by `declarations` you were about to write, or by `name`.
   - Spacing: `.dbx-p0` to `.dbx-p5`, and `.dbx-m*`, `.dbx-mb*`, `.dbx-pt*` and so on with the same steps.
   - Layout: `.dbx-flex-bar`, `.dbx-flex-column`, `.dbx-flex-center`, `.dbx-flex-fill`, and `.dbx-flex-group` with
     `.dbx-flex-1` to `.dbx-flex-6` for its columns.
   - Shape: `.dbx-corners`, or a fixed level such as `.dbx-corners-small`.
3. **A token.** `dbx_css_token_lookup` by `intent`, or by `value` when you replace a literal. Add `role` to a `value`:
   12px is both a padding step and a corner radius.

An entry with `scope: component-class` (e.g. `.dbx-icon-tile`) is not a utility. Use the component it names. The entry
is there to show the CSS variables you can set on it.

## Which lookup to use

| You have or want | Call |
|---|---|
| Padding inside a card or section | `dbx_css_token_lookup intent="card padding"` |
| `padding: 12px` | `dbx_css_token_lookup value="12px" role="spacing"` |
| `border-radius: 8px` | `dbx_css_token_lookup value="8px" role="radius"` |
| `rgba(0,0,0,.6)` for hint text | `dbx_css_token_lookup value="rgba(0,0,0,0.6)"` |
| `background: #fff` | `dbx_css_token_lookup value="#fff" role="surface"` |
| A card surface | `dbx_ui_lookup topic="content-box"` |
| A tinted, recessed block | `dbx_ui_lookup topic="content-pit"` |
| A section with a header | `dbx_ui_lookup topic="section"` |
| A horizontal action bar | `dbx_css_class_lookup name="dbx-flex-bar"` |
| A class for rules you were about to write | `dbx_css_class_lookup declarations="display: flex; flex-direction: column"` |
| The variables of `<dbx-icon-tile>` | `dbx_css_class_lookup name="dbx-icon-tile"` |
| Every token of one kind | `dbx_css_token_lookup role="spacing"` |

## Swaps for common hardcoded values

| Hardcoded | Use |
|---|---|
| `padding: 12px` | `var(--dbx-padding-3)` or the class `.dbx-p3` |
| `padding: 24px` around a page | `var(--dbx-padding-5)` or `.dbx-p5` |
| `margin-bottom: 12px` | `.dbx-mb3` |
| `border-radius: 8px` | `var(--mat-sys-corner-small)` |
| `border-radius: 12px` | `var(--mat-sys-corner-medium)` |
| `border-radius: 16px` | `var(--mat-sys-corner-large)` |
| `color: rgba(0,0,0,.6)` for hint text | `var(--mat-sys-on-surface-variant)` |
| `background: #fff` | `var(--mat-sys-surface)` |
| `background: #f5f5f5` for a tinted block | `<dbx-content-pit>` |
| `box-shadow` on a card | `<dbx-content-box>`, which is raised by its color, or `var(--mat-sys-level1)` |
| A brand color as hex | `var(--dbx-primary-color)` |
| `display: flex; flex-direction: column` | `.dbx-flex-column` |

The spacing scale is 0, 2px, 6px, 12px, 18px and 24px for steps 0 to 5, unless the app sets its own. There is no step
for 16px: `--dbx-padding-4` is 18px, so that swap changes the layout. Choose step 3 or 4 on purpose.

## Utility class or token in the rule

Both keep the custom class on the element.

**A utility class on the element**, when the rule only sets one or two such values. Delete the rule:

```html
<div class="my-feature-card dbx-p3">…</div>
```

The spacing classes use `!important`, so a rule on `.my-feature-card` can no longer change that padding. If others
must be able to override it, use a token instead.

**A token in the rule**, when the rule also has styling of its own:

```scss
.my-feature-card {
  padding: var(--dbx-padding-3);
  border-radius: var(--mat-sys-corner-medium);
  color: var(--mat-sys-on-surface);
}
```

## Check the result with the smell check

Run `dbx_ui_smell_check` after each change to a template or a stylesheet, with `paths` for files or folders, or with
`html` and `scss` for text that is not on disk yet. It finds hardcoded values, hand-made cards, pits and headers, and
raw Material buttons, and names the fix. The goal is no findings. `dbx_explain_rule code="hardcoded-radius"` says when
a finding does not apply.

## Ignore a finding

Only for a value that has to be exact, such as an override for a third-party widget. Put the directive on the line
above the declaration, with nothing after the id. A reason on the same line turns the directive off, so write the
reason in its own comment:

```scss
.vendor-widget {
  // The widget only lines up with exactly 4px.
  // dbx-smell-ignore: hardcoded-radius
  border-radius: 4px;
}
```

More than one or two of these in a file mean that a component or a token is missing.

## When no lookup has an answer

Read the SCSS of the installed package in `node_modules/@dereekb/dbx-web/lib/`:

- `style/_variables.scss`: the global tokens, with what each is for.
- `layout/style/_style.scss`: the spacing and display classes.
- `layout/content/_content.scss` and `layout/flex/_flex.scss`: content boxes, pits and flex layouts.

Only then write a rule of your own, and run the smell check on it.
