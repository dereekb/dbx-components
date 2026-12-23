---
name: npm-publish
description: "How to publish a workspace's packages to npm from CircleCI with `dbx-cli-publish-npm` and npm trusted publishing (OIDC, no stored token). Covers what the command checks before it publishes, its options (`--packages-dir`, `--dist-dir`, `--version-file`), the `ci-publish-npmjs` target each package needs, the publish job and its `NPM_ID_TOKEN`, the restricted `npm-publish` CircleCI context, `npm trust circleci` and its 48 hour limit, adding a package, rerunning a failed publish, and moving off `NPM_TOKEN`."
---

# Publishing to npm from CircleCI

`dbx-cli-publish-npm` publishes a release: every package whose `project.json` has a `ci-publish-npmjs` target.

- npm trusts the CircleCI job itself ([trusted publishing](https://docs.npmjs.com/trusted-publishers)), so there is no token to
  store or renew. npm keeps that trust per package.
- It asks npm about every package before it publishes the first one. If npm would refuse one, it publishes nothing and prints the
  commands that fix it.
- Packages go out dependencies first, and a version that is already on npm is skipped, so a failed job can run again.

Only run it in CI. On a machine that is logged in to npm it publishes for real.

## Options

| Flag | Default | |
|---|---|---|
| `--packages-dir=<path>` | `packages` | the folder that holds the package folders |
| `--dist-dir=<path>` | `dist/<packages-dir>` | the folder that holds the built packages, under the same folder names |
| `--version-file=<path>` | `package.json` | the JSON file whose `version` is the release version |

Every built package must be at the release version, or nothing is published.

## Setting it up

1. Install the package: `npm install --save-dev @dereekb/dbx-cli`, at the version of your other `@dereekb/*` packages.
2. Give each package to publish a `name` and this target in its `project.json`:

   ```json
   "ci-publish-npmjs": {
     "executor": "nx:run-commands",
     "options": {
       "command": "cd ./dist/packages/<folder> && npm publish --access public --tag latest"
     }
   }
   ```

3. In CircleCI, under Organization Settings > Contexts, create a context named `npm-publish`. Give it no variables, only this
   expression restriction:

   ```
   pipeline.git.branch == "main" and not job.ssh.enabled
   ```

   npm can check the project but not the branch, so this context is what keeps other branches from publishing.
4. Attach the context to the publish job in the workflow, and run the command in the job. The job needs the built `dist` folder:

   ```yaml
   # in the job
   - run:
       name: publish all packages to npm
       command: |
         # CircleCI does not mask this token, so never print it
         export NPM_ID_TOKEN=$(circleci run oidc get --claims '{"aud": "npm:registry.npmjs.org"}')
         npx --no -- dbx-cli-publish-npm

   # in the workflow
   - publish-to-npm:
       context: npm-publish
   ```

   Keep `--no --`: without `--no`, `npx` downloads whatever has that name when the package is not installed, and without `--` npm
   takes the options for itself.
5. Run the publish job once. npm does not trust it yet, so it publishes nothing and prints the `npm trust circleci` commands with
   your ids filled in. (If the job has a working `NPM_TOKEN`, it publishes with that and still prints them.)
6. Run those commands on your machine. They need npm 11.15 or later, `npm login`, and two-factor authentication on your npm
   account. For the first package npm opens a two-factor prompt: choose to skip it for the next 5 minutes, and the rest go through.
7. In CircleCI, choose **Rerun workflow from failed**. Not **Rerun job with SSH**: the context refuses those.

npm drops a trust setup that has not published within 48 hours, so do steps 6 and 7 together.

## Adding a package

npm only trusts a job for a package that exists. The first release with a new package stops before it publishes anything, and
prints one command that creates the name with an empty `0.0.0` and one that trusts the job for it. While `NPM_TOKEN` still works,
the job creates the name with that instead.

## Moving off `NPM_TOKEN`

A package npm does not trust the job for yet goes out with `NPM_TOKEN`, if the job has one that works and its `~/.npmrc` uses it.
When the log says every package is trusted, delete the token from CircleCI and from npmjs.com. npm plans to turn off tokens that
publish directly on 2027-02-28.

## When it fails

- **A publish failed part way**: choose **Rerun workflow from failed**. It skips what is already on npm.
- **`CircleCI gave this job no OIDC token`**: the `circleci run oidc get` line failed. Its error is at the start of the step.
- **To redo the trust of one package**: `npm trust list <name>`, then `npm trust revoke <name> --id <id>`, then trust it again.
