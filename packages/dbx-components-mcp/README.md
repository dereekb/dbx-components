# @dereekb/dbx-components-mcp

MCP server for dbx-components — structured tool access to form fields, Firebase models, server actions, UI components, routes, filters, pipes, and code-scaffolding helpers.

## Tools

Tools are clustered by domain. Each cluster exposes lookup, search, examples, and/or scaffold operations.

Clusters with the `_m` suffix are **model extensions** — tools that walk a downstream app's source tree to verify end-to-end wiring of a specific dbx-components model type.

| Cluster        | Tools                                                                                                                                  |
|----------------|----------------------------------------------------------------------------------------------------------------------------------------|
| **Start here** | `dbx_search` (every catalog at once), `dbx_get` (one entry by its id, e.g. `form/text`). Both also serve the guides the installed `@dereekb/*` packages ship (`guide/<name>`) |
| form           | `dbx_form_lookup`, `dbx_form_search`, `dbx_form_examples`, `dbx_form_scaffold`                                                         |
| ui             | `dbx_ui_lookup`, `dbx_ui_search`, `dbx_ui_examples`                                                                                    |
| model          | `dbx_model_lookup`, `dbx_model_search`, `dbx_model_hierarchy`, `dbx_model_decode`, `dbx_model_validate`, `dbx_model_validate_api`, `dbx_model_validate_folder`, `dbx_model_store_scaffold` |
| model_test     | `dbx_model_test_list_app`, `dbx_model_test_tree`, `dbx_model_test_search`                                                              |
| storagefile_m  | `dbx_storagefile_m_validate_app`, `dbx_storagefile_m_list_app`, `dbx_storagefile_m_validate_folder`                                    |
| notification_m | `dbx_notification_m_validate_app`, `dbx_notification_m_list_app`, `dbx_notification_m_validate_folder`                                 |
| system_m       | `dbx_system_m_validate_folder`                                                                                                         |
| action         | `dbx_action_lookup`, `dbx_action_examples`, `dbx_action_scaffold`                                                                      |
| route          | `dbx_route_tree`, `dbx_route_lookup`, `dbx_route_search`                                                                               |
| filter         | `dbx_filter_lookup`, `dbx_filter_scaffold`                                                                                             |
| pipe           | `dbx_pipe_lookup`                                                                                                                      |
| css            | `dbx_css_token_lookup`, `dbx_css_class_lookup`, `dbx_ui_smell_check`                                                                   |
| color          | `dbx_color_template_list_app`, `dbx_color_smell_check`                                                                                 |
| artifact       | `dbx_artifact_scaffold`, `dbx_artifact_file_convention`                                                                                |
| rule           | `dbx_explain_rule`                                                                                                                     |
| log            | `dbx_log_search`                                                                                                                       |

## Resources

URIs are namespaced by domain (`dbx://<domain>/...`). Validators, scaffolders, and route trees don't expose resources because their output depends on caller input rather than a fixed catalog.

| URI                                                  | Description                                            |
|------------------------------------------------------|--------------------------------------------------------|
| `dbx://form/fields`                                  | Form field catalog                                     |
| `dbx://form/fields/{slug}`                           | Single form field entry                                |
| `dbx://form/fields/produces/{produces}`              | Form fields by output primitive                        |
| `dbx://form/fields/tier/{tier}`                      | Form fields by tier                                    |
| `dbx://form/fields/array-output/{arrayOutput}`       | Form fields by array-output flag                       |
| `dbx://model/firebase`                               | Firebase model catalog                                 |
| `dbx://model/firebase/{name}`                        | Single Firebase model                                  |
| `dbx://model/firebase/prefix/{prefix}`               | Firebase model by collection prefix                    |
| `dbx://model/firebase/subcollections/{parent}`       | Subcollection models nested under a parent identity    |
| `dbx://model/firebase/hierarchy`                     | Full upstream model forest (tree + flat)               |
| `dbx://model/firebase/hierarchy/{root}`              | Subtree rooted at the supplied model                   |
| `dbx://model/firebase/user-keyed-by-id`              | Models whose doc id IS the Firebase Auth uid (`UserRelatedById`) |
| `dbx://model/firebase/user-related`                  | Models with an explicit `uid` field (`UserRelated`)    |
| `dbx://action/entries`                               | Action entries catalog (directives, store, states)     |
| `dbx://action/entries/{slug}`                        | Single action entry                                    |
| `dbx://action/entries/role/{role}`                   | Action entries by role                                 |
| `dbx://ui/components`                                | UI component catalog                                   |
| `dbx://ui/components/{slug}`                         | Single UI entry                                        |
| `dbx://ui/components/category/{category}`            | UI entries by category                                 |
| `dbx://ui/components/kind/{kind}`                    | UI entries by Angular kind                             |
| `dbx://pipe/entries`                                 | Angular pipe catalog                                   |
| `dbx://pipe/entries/{slug}`                          | Single pipe entry                                      |
| `dbx://pipe/entries/category/{category}`             | Pipes by category                                      |
| `dbx://filter/entries`                               | Filter directive / preset catalog                      |
| `dbx://filter/entries/{slug}`                        | Single filter entry                                    |
| `dbx://filter/entries/kind/{kind}`                   | Filter entries by kind (directive, pattern)            |

## Guides

`dbx_search` and `dbx_get` also serve the docs that packages ship in their `refs/` folder, as the `guide` catalog. The server reads them from `node_modules/@dereekb`, so they fit the installed version. A guide is `guide/<name>`, `guide/<name>/<sub-doc>`, or one of these with `#<section>`.

A workspace that has such packages as source names their folders in `dbx-mcp.config.json`:

```json
{
  "version": 1,
  "guides": { "workspace": ["packages/*"] }
}
```

## Usage

```json
{
  "mcpServers": {
    "dbx-components": {
      "command": "npx",
      "args": ["-y", "@dereekb/dbx-components-mcp"]
    }
  }
}
```

## From a shell

Every tool also runs as a command, for scripts and for agents that do not have the MCP server:

```sh
npx dbx-components-mcp search encoded array field
npx dbx-components-mcp search flex row --areas css,ui
npx dbx-components-mcp get model-snapshot-field/firestore-encoded-array

npx dbx-components-mcp css token "muted text"
npx dbx-components-mcp css token --value "0 1px 2px rgba(0,0,0,.06)"
npx dbx-components-mcp css class dbx-flex-bar
npx dbx-components-mcp ui smell-check job.component.scss job.component.html
npx dbx-components-mcp color smell-check job.component.ts

npx dbx-components-mcp tools list model
npx dbx-components-mcp tools call pipe-lookup cutText
npx dbx-components-mcp tools call explain-rule --format json | jq .
npx dbx-components-mcp tools call model-decode --help
```

Run them in a project that has the package installed. Anywhere else, use the full name: `npx @dereekb/dbx-components-mcp`.

- **Inputs.** The flags are the inputs of the tool: `--scss-path` or `--scssPath`. Repeat a flag for a list, and give objects as JSON. `--input '<json>'` takes all inputs at once, and `--input -` reads them from stdin.
- **Words without a flag** fill the main input of the tool. For the smell checks they are file paths. `--help` after a tool names the input.
- **Output.** The answer goes to stdout and problems go to stderr.
- **Exit code.** `0` when the tool answered, also when a catalog lookup found nothing. `1` when it reports an error or violations. `2` when the command is wrong.

## Generated registry data

The Firebase model registry (`src/registry/firebase-models.generated.ts`) is produced by `scripts/extract-firebase-models.mjs`, which scans `packages/firebase/src/lib/model/**` for `firestoreModelIdentity(...)` calls, converters, interfaces, and enums. Run it via:

```sh
npx nx run dbx-components-mcp:generate-firebase-models
```

The script formats output through oxfmt so regenerating produces a byte-equal file when source models haven't changed.
