
## Setting up Deploys on CircleCI
https://circleci.com/docs/2.0/add-ssh-key/

## Publishing to npm

`publish-to-npm` runs after you approve `hold-publish-npm`. It publishes every package that has a `ci-publish-npmjs` target, dependencies first.

It runs `dbx-cli-publish-npm` (`packages/dbx-cli/publish-npm`) from the `dist` folder this workspace just built, not the released one. Downstream apps run the released one, and their setup guide is `packages/dbx-cli/refs/npm-publish/REF.md`. The ids below are only for this repo.

npm trusts the job itself ([trusted publishing](https://docs.npmjs.com/trusted-publishers)), so there is no token to store or renew. npm keeps that trust per package.

The job asks npm about every package before it publishes the first one. If npm would refuse one, it publishes nothing and prints the commands that fix it. Run them on your machine, then choose **Rerun workflow from failed**. Do the same when a publish fails part way: a rerun skips what is already on npm. Do not use **Rerun job with SSH**, because npm refuses those.

### Setting it up

1. The CircleCI context `npm-publish` exists, and `publish-to-npm` uses it. It has no variables, only this expression restriction: `pipeline.git.branch == "main" and not job.ssh.enabled`. npm can check the project but not the branch, so this is what keeps other branches from publishing.
2. At most 48 hours before a release is published, tell npm to trust the job. npm drops a setup that has not published by then. It needs npm 11.15 or later (`npm --version`) and two-factor authentication on your npm account.

   ```sh
   npm login
   for file in $(grep -l '"ci-publish-npmjs"' packages/*/project.json); do
     npm trust circleci "$(node -p "require('./${file%project.json}package.json').name")" \
       --org-id 6656afb9-a079-407f-8808-df7152ebd615 --project-id 5df23ed4-02df-4fca-a115-e15a8ad99579 \
       --pipeline-definition-id bbbd51ff-3349-4577-8014-615083d7d3c7 --context-id c8e1b44a-10e9-400f-ae8b-63d9cebb9829 \
       --vcs-origin github.com/dereekb/dbx-components --allow-publish --yes
     sleep 2
   done
   ```

   For the first package npm opens a two-factor prompt. Choose to skip it for the next 5 minutes, and the rest go through.

   The pipeline definition is the GitHub App one, which is what runs releases. The project also has an OAuth one that npm does not need.

3. Approve `hold-publish-npm`. The log starts with how many packages npm trusts the job for.
4. When that is all of them, delete `NPM_TOKEN` from the CircleCI project and from npmjs.com. npm plans to turn off tokens that publish directly on 2027-02-28.

To redo a package, remove its old setup first: `npm trust list <name>`, then `npm trust revoke <name> --id <id>`.

### Adding a package

npm only trusts a job for a package that exists. So the first release with a new package stops before it publishes anything, and prints one command that creates the name with an empty `0.0.0` and one that trusts the job for it. While `NPM_TOKEN` still works, the job creates the name with that instead.
