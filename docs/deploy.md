# Releasing Vitta to the server

Merging `develop` into `main` releases the app: `.github/workflows/deploy.yml` runs the checks, builds five Docker images, waits for an approval, then runs `deploy/deploy.sh` on the EC2 server. How the containers fit together is in `docs/docker.md`.

Nothing is released until the `AWS_REGION` variable exists, so merging to `main` is safe before the setup is done.

## No AWS key is stored

GitHub signs in to AWS with OpenID Connect and gets a pass that expires within the hour. The AWS role trusts only this repository's `production` environment, through this exact `sub` value:

```
repo:amethiya@42060830/accounting@1504026439:environment:production
```

The role needs `ssm:SendCommand` on the document `AWS-RunShellScript` and on the one server, and `ssm:GetCommandInvocation`.

## Settings in GitHub

Create an environment named `production` with a required reviewer, and allow only `main` to deploy to it.

| Name | Kind | Where |
|---|---|---|
| `AWS_ROLE_ARN` | secret | `production` environment |
| `EC2_INSTANCE_ID` | secret | `production` environment |
| `VITE_WEB_APP_URL`, `VITE_ADMIN_URL`, `VITE_SITE_URL` | variable | repository |
| `AWS_REGION` | variable | repository; add it last, because it switches releases on |

The three addresses must match `WEB_APP_URL`, `ADMIN_URL` and `SITE_URL` in the server's `.env`.

## On the server

The server needs Docker, the Systems Manager agent, an instance role with `AmazonSSMManagedInstanceCore`, a clone of this repository in `/opt/accounting`, and a `.env` made by `deploy/make-env.sh`.

Each release first saves the database to `/opt/backups/before-<commit>.dump`. Delete old ones before the disk fills.

## Go back to an older release

In **Actions > Deploy > Run workflow**, enter the full commit id of a release that was built before. This brings back the code, not the database.

## When a release fails

GitHub's logs are public, so they show only the final state. Read the server's output in AWS, under **Systems Manager > Run Command > Command history**.
