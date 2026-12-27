---
name: component-token
description: "The CSS design-token convention for the source of `@dereekb/dbx-web` and `@dereekb/dbx-form`: components use Angular Material system tokens (`--mat-sys-*`) by default, and declare `--dbx-<component>-<property>` custom properties only where apps need an override point. Covers naming, fallback chains, where a token is declared, when to add one at all, and how it gets into the `dbx_css_token_lookup` catalog. Use when writing or reviewing SCSS in those packages, or when choosing between a Material token, a global dbx token and a new component token."
search: [css custom property, override point, fallback, naming, sassdoc]
---

# Component-token convention

Components use Angular Material system tokens (`--mat-sys-*`) by default. A component gets its own
`--dbx-<component>-<property>` tokens only where an app needs an override point. Otherwise the tokens grow without a
plan and become the SCSS debt they were meant to replace.

This is for people who write SCSS in `@dereekb/dbx-web` and `@dereekb/dbx-form`. To style an app with what is already
there, see the `dbx-web-styling` ref. File paths below are in the dbx-components repository.

## The four token layers

| Layer | Shape | Declared in | Example |
|---|---|---|---|
| 1. Material | `--mat-sys-*`, `--mat-<component>-*` | The Angular Material theme | `var(--mat-sys-corner-medium)` |
| 2. Global dbx tokens | `--dbx-<category>-<property>` | `packages/dbx-web/src/lib/style/_variables.scss`, defaults in `_config.scss` and `_root-variables.scss` | `--dbx-padding-2`, `--dbx-primary-color` |
| 3. Component tokens | `--dbx-<component>-<property>[-<variant>]` | The component's own SCSS partial, often nowhere at all (a pure override point) | `--dbx-section-container-shape`, `--dbx-sidenav-width` |
| 4. Tokens set by a directive | `--dbx-<purpose>-current` | A `[style.--…]` host binding | `--dbx-color-current`, set by `[dbxColor]` |

## Use Material tokens directly

Use a `--mat-sys-*` value as it is when no app has to override it. Do not wrap it:

```scss
// Don't: a token that only passes the value on.
--dbx-pdf-banner-background: var(--mat-sys-tertiary-container);
background-color: var(--dbx-pdf-banner-background);

// Do
background-color: var(--mat-sys-tertiary-container);
```

## Name a token

The shape is `--dbx-<component>-<property>[-<variant>]`.

- `<component>` is the component or partial the token belongs to: `section`, `sidenav`, `list-item-card`. A part of it
  may follow, as in `--dbx-step-block-badge-size`.
- `<property>` is what it styles: `width`, `container-shape`, `background`, `icon-size`.
- A global token has a category in place of the component (`--dbx-padding-3`) and belongs in layer 2.
- The suffix `-current` is only for tokens a directive sets.

Some old names differ, such as the indexed `--dbx-curated-color-N`. Leave them, and do not copy the pattern.

## Write the fallback chain

`var(--dbx-x, var(--mat-sys-y, <literal>))`: first the override point, then the Material token that fits, then a
literal as the last resort.

```scss
border-radius: var(--dbx-section-container-shape, var(--mat-sys-corner-medium));
--mat-list-list-item-container-color: var(--dbx-list-item-card-background, var(--mat-sys-surface-container));
```

- **Always include the `--mat-sys-*` level when a system token fits the meaning.** It keeps dark mode and theme changes
  working while the override is unset. A color whose only fallback is a light literal breaks dark mode.
- Use only a literal when no system token fits, as for a width: `var(--dbx-sidenav-width, 240px)`.
- Spacing falls back to the global scale: `var(--dbx-thing-gap, var(--dbx-padding-2))`.

## Declare it in the component's own partial

- A pure override point needs **no declaration**. Reading `var(--dbx-thing-width, <fallback>)` in the partial makes the
  token. An app sets it on `:root` or on a selector around the component.
- Declare the token on the component only when its default is computed or is read in more than one rule:

  ```scss
  --dbx-sidenav-active-accent: color-mix(in srgb, var(--dbx-accent-color) 65%, var(--mat-sys-surface));
  ```

- Set a value that comes from TypeScript with a host binding. Never add a style tag:

  ```ts
  host: {
    '[style.--dbx-border-color]': 'borderColorVarSignal()',
    '[style.--dbx-border-opacity]': 'borderOpacityValueSignal()'
  }
  ```

  Material tokens can be set the same way, e.g. `--mat-expansion-header-expanded-state-height`.

## Decide whether to add a token

Add an override point for a value that **apps plausibly change per app or per section**: a layout width, a card
background, a container shape. Not every literal needs one. Before you add one, prefer in this order:

1. A token that exists: `dbx_css_token_lookup` by `intent`, or by component, e.g.
   `dbx_css_token_lookup component="sidenav"`.
2. The global scales: `--dbx-padding-*` for spacing, `--mat-sys-corner-*` for shape, and the Material typescale for text.
3. A new `--dbx-<component>-<property>`.

## Get the token into the lookup catalog

`dbx_css_token_lookup` reads generated manifests. This step works only in the dbx-components repository. A generator
finds the tokens, declared ones and pure override points, in the SCSS of both packages. Run it after you add, rename or
remove a token, and commit the manifests with the SCSS:

```bash
npx nx run dbx-components-mcp:generate-css-tokens
```

A `///` block above a declaration gives the entry a description, a role and words to find it by:

```scss
/// Gap between cards in a card-styled list.
/// @role spacing
/// @intent list card gap, card list spacing
--dbx-list-card-items-list-gap: 8px;
```

The generator does not see a token that is only read through interpolation (`var(#{$x})`). Declare such a token in
`_variables.scss`.
