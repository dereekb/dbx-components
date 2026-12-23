# Getting Started Checklist
This is a checklist of tasks that you will need to complete in order to get started with your project. It involves setting up each of the external systems that this project depends on.

Those systems are:

- GitHub
- CircleCI
- Firebase
- Mailgun

# Env Values
`.env` lists only the keys this project's modules read. You do not need a real value for each one before you start:

- **Dev and test values** go in `.env.local`, which is gitignored. A `placeholder` is fine until you use the feature that needs the key.
- **Deploy values** go in your CI environment when you first deploy. `make-env.js` names every key that still needs one.
- **New services** bring their own keys: `dbx-components-cli setup addon` and the scripts in `scripts/` add theirs to `.env`. If you wire a service by hand, add its keys to `.env` yourself.

One key needs a real value before the API starts: the `oidc` add-on's `OIDC_JWKS_ENCRYPTION_SECRET`. Create one for local dev with:

```
echo "OIDC_JWKS_ENCRYPTION_SECRET=$(openssl rand -hex 32)" >> .env.local
```

That value is for this machine only. Staging and prod each need their own: create one with `openssl rand -hex 32` and set it in your CI environment as `OIDC_JWKS_ENCRYPTION_SECRET_STAGING` or `OIDC_JWKS_ENCRYPTION_SECRET_PROD`. For random secrets like this one, `make-env.js` ignores the plain key and stops the build when the suffixed one is missing. Keep the value once the app is deployed: a new one cannot read the signing keys stored with the old one.

If you use dbx-claude, run `dbx-components-cli setup addon dbx-claude`. It writes `.dbx-claude/services.json`, the list of services each app uses. `dbx-claude services status` then says which missing values stop the app, and `dbx-claude services status --environment prod` lists what a deploy needs. The `project-env-setup` ref explains the rest: `dbx-claude ref project-env-setup`.

# External System Setup
## GitHub
You will need to create a github repo for your project. The instructions below assume github.

### Creating an SSH Key
NOTE: Circleci seems to handle this step now, so you can skip this step if you are using CircleCI.

Use ssh-keygen to generate a new SSH key for your project. Generate one that does not have a a pass-phrase, as CircleCI cannot decrypt it otherwise. You should name your key after the name of your project and with `ci` as a prefix (dbxcomponentsci) to differentiate it.

Instructions for generating an SSH key can be found here: https://www.atlassian.com/git/tutorials/git-ssh

Example usage: `ssh-keygen -t rsa -b 4096 -C "ci@dereekb.com"`

Tip: You can use `cat` to print your keys to your terminal (`cat dbxcomponentsci`, `cat dbxcomponentsci.pub`). The .pub is your public key which goes to github. The private key is uploaded to CircleCI.

Don't forget to add the "add_ssh_keys" section to the step they will be used in.

```
  - add_ssh_keys:
      fingerprints:
        - 'SET_THIS_VALUE_TO_BE_VALID'
```

### Add to Github
Add your public key to your Github project in the Deploy Keys settings page. 

Example URL: https://github.com/dereekb/dbx-components/settings/keys

Do not forget to also enable write access by checking the box before adding your key.

## CircleCI
Log into CircleCI and 

https://circleci.com/docs/2.0/add-ssh-key/#adding-ssh-keys-to-a-job

The first step is to create an SSH key for CircleCI to use to write back to your project. If you don't plan on letting CircleCI write to your project (using gitflow-like release to main), then you can skip this step.

### Add To CircleCI
Go to your project settings on CircleCI and to the SSH keys tab. Go to the Additional SSH Keys tab and add the private key. Make sure the hostname is set to github.com.

### Updating .circleci/config.yml 
#### SSH Key Fingerprints
Replace the SSH fingerprints with the fingerprints that now show up for your uploaded key on CircleCI. Replace the `SET_THIS_VALUE_TO_BE_VALID` value. You should also update the user.email and user.name values on line 80 to match your desired values.

If CircleCI set this key up for you, copy the fingerprint key. It starts with `SHA256:`. Example: `SHA256:AAAA...`

#### Update Release Git User Details
Update the `GIT_USER_NAME` and `GIT_USER_EMAIL` values in the `.circleci/config.yml` file to match the desired values.

### CircleCI Environment Variables
#### NX_CLOUD_AUTH_TOKEN
Add this to CircleCI to specify a specific auth token. You should generate a new token after claiming your workspace on https://nx.app. If your project already has a dev token attached this may not be necessary, as the read/write token within the repo will get used if available.

Add it to CircleCI as `NX_CLOUD_AUTH_TOKEN`

### GOOGLE_SERVICE_ACCOUNT_JSON
This is needed for deploying to firebase, and authenticating with the CLI. You'll need a service accounts JSON file for your project.

https://console.firebase.google.com/project/_/settings/serviceaccounts/adminsdk

Once downloaded, rename it to `firebase-adminsdk.json`. You will need to encode it:

In terminal use: `cat firebase-adminsdk.json | base64`

Add this string to CircleCI as `FIREBASE_SECRETS_BASE64`.

In your CI, add a step that decodes your firebase secret:

```
- run:
    name: decode firebase secrets
    command: echo ${{ FIREBASE_SECRETS_BASE64 }} | base64 -d > ~/code/firebase-secrets.json 
```

Then set the `GOOGLE_APPLICATION_CREDENTIALS` environment variable for any steps that require this to the decoded path:

```
environment:
  GOOGLE_APPLICATION_CREDENTIALS: firebase-secrets.json
```

This is preferred to FIREBASE_TOKEN, since FIREBASE_TOKEN is always available, while you can more easily control when to decode and use your GOOGLE_SERVICE_ACCOUNT_JSON.

Additionally, you may need to update the account's roles within console.cloud.google.com in order to deploy functions properly. Follow instructions here:

https://cloud.google.com/build/docs/deploying-builds/deploy-firebase

You may also need to deploy from your own device/account first, as the first deployment configures the different services using permissions your service account doesn't have access to. Once you've deployed once no further configuration will be necessary and your service worker account used by your CI can deploy properly.

#### Firestore indexes/rules deploy IAM

If your CI's `ci-deploy-firebase-indexes-*` / `ci-deploy-firebase-rules-*` targets
fail with something like:

```
Error: Request to https://serviceusage.googleapis.com/v1/projects/<project>/services/firestore.googleapis.com
had HTTP Error: 403, Permission denied to get service [firestore.googleapis.com]
```

your deploy service account is missing IAM roles beyond its default set.
Rather than granting extra roles to the default
`firebase-adminsdk-fbsvc@<project>.iam.gserviceaccount.com` account (it backs
the Admin SDK and other runtime code paths, so widening its roles widens what
those paths can do too), create a dedicated service account for CI deploys and
use that for `GOOGLE_SERVICE_ACCOUNT_JSON` / `GOOGLE_APPLICATION_CREDENTIALS`
instead:

```
gcloud iam service-accounts create ci-deploy \
  --display-name="CI Deploy" --project=<project-id>
```

Then grant it the roles below, per project (prod and staging are separate GCP
projects with separate service accounts — create and grant on both):

```
gcloud projects add-iam-policy-binding <project-id> \
  --member="serviceAccount:ci-deploy@<project-id>.iam.gserviceaccount.com" \
  --role="roles/firebase.developAdmin" --condition=None
```

Repeat for `roles/clouddeploymentmanager.serviceAgent`,
`roles/firebasestorage.serviceAgent`, `roles/firebasestorage.viewer`, and
`roles/serviceusage.serviceUsageViewer` (narrowly covers the error above;
`firebase.developAdmin` already implies it, but it's harmless to hold explicitly).
Also confirm the API itself is enabled — a 403 on the enablement check can mask
that it isn't: `gcloud services enable firestore.googleapis.com --project=<project-id>`.

### Publishing to npm
Only if you publish packages to npm. If you do not, remove the `publish-to-npm` job and the `publish` workflow from `.circleci/config.yml`.

npm trusts the CircleCI job itself, so there is no token to store:

1. Run `npm install --save-dev @dereekb/dbx-cli`, at the version of your other `@dereekb/*` packages. The publish job runs its `dbx-cli-publish-npm` command.
2. Add a `ci-publish-npmjs` target to each package in `components/` that you publish.
3. In CircleCI, create a context named `npm-publish` with no variables and this expression restriction: `pipeline.git.branch == "main" and not job.ssh.enabled`. npm cannot check the branch, so this is what keeps other branches from publishing.
4. Run the publish job. It publishes nothing yet, and prints the commands that make npm trust it.
5. Run those commands on your machine, then choose **Rerun workflow from failed** within 48 hours. npm drops a setup that has not published by then.

The full guide, with the target to copy, is `node_modules/@dereekb/dbx-cli/refs/npm-publish/REF.md`.

## Mailgun
If you plan on sending emails, this project is setup to use Mailgun out of the box. You'll need to create a new Mailgun domain and configure that.

Once complete, update the `.env` file with the following:

```
MAILGUN_SENDER_NAME=<sender name when sending emails>
MAILGUN_SENDER_EMAIL=<email address to send from>
```

Also make sure this is there and leave them:

```
MAILGUN_DOMAIN=placeholder
MAILGUN_API_KEY=placeholder
```

Leave these like this. `make-env.js` treats every key in `.env` as a deploy variable: a staging or prod build throws while any key still holds `placeholder` (or an empty value), so set each one in your CI environment before deploying.

`.env.local` already holds both sandbox keys as `placeholder`, which is enough to run the tests. To send real email in dev, put your sandbox values there and turn the sandbox on:

```
MAILGUN_SANDBOX_API_KEY=<api key>
MAILGUN_SANDBOX_DOMAIN=<sandbox domain>
USE_MAILGUN_SANDBOX=true
```

CI has no `.env.local`, so also add `MAILGUN_SANDBOX_API_KEY` and `MAILGUN_SANDBOX_DOMAIN` to your CI environment, or the API tests cannot start. Any value works. For deploys, set the real `MAILGUN_API_KEY` and `MAILGUN_DOMAIN` in your CircleCI project environment variables (or another CI secret store). Use `MAILGUN_API_KEY_PROD` / `MAILGUN_API_KEY_STAGING` for a value that belongs to one environment only. Never put them in `.env.prod`.

`.env.prod` and `.env.staging` **are committed**. Put only public, non-secret per-environment values in them, such as `CLIENT_APP_URL` or `MAILGUN_SENDER_EMAIL`. The deploy copies `.env.<env>` beside the generated `.env`, and the Firebase CLI loads it last, so a key there replaces the CI value in the deployed functions. `make-env.js` refuses to build when a key in `.env.<env>` contradicts a `KEY_PROD` / `KEY_STAGING` value from the environment.

# Firebase
## Firestore
You'll need to create a new Firestore database for your project.

## App Check
You'll want to enable App Check for your app to protect it from unauthorized access.

### Configure Recaptcha
Configure recaptcha for your project(s) at https://www.google.com/recaptcha/admin.

### Enable App Check
Enable App Check for your project(s) at https://console.firebase.google.com/project/<YOUR_PROJECT_NAME>/appcheck/apps
