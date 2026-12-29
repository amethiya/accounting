# Releasing Vitta to the server

Every merge into `develop` releases the app: `.github/workflows/deploy.yml` builds five Docker images, stores them in your AWS account, then runs `deploy/deploy.sh` on the EC2 server. How the containers fit together is in `docs/docker.md`.

No tests run on the way, so run them on your computer before you merge. The `CI` workflow still exists but starts only by hand.

Changes to documents, browser tests and the phone app alone do not start a release. Nothing is released until the `AWS_REGION` variable exists in GitHub.

## Set it up once

### 1. Make everything in AWS

1. Sign in to AWS. The region at the top right should be the one your account was given, for example **Asia Pacific (Mumbai)**. An account from the new sign-up cannot use another.
2. Open **CloudFormation > Create stack > With new resources**, choose **Upload a template file** and upload `deploy/aws.yml`.
3. Stack name: `vitta`. Fill in your email and leave the rest.
4. On the last page tick **I acknowledge that AWS CloudFormation might create IAM resources with custom names**, then **Submit**.
5. Wait for `CREATE_COMPLETE`, then open the **Outputs** tab.

This makes the server with a fixed address, its firewall, storage for the images, and a user, `vitta-github`, that may only deploy.

### 2. Make the key GitHub signs in with

Open **IAM > Users > vitta-github > Security credentials > Create access key**. Choose **Application running outside AWS**, then create it. AWS shows the secret once, so keep the page open until both parts are in GitHub.

### 3. Copy the values into GitHub

In the repository: **Settings > Secrets and variables > Actions**. Each line in the stack's Outputs says which name it belongs to.

| Tab | Names |
|---|---|
| Secrets | `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `EC2_INSTANCE_ID` |
| Variables | `VITE_SITE_URL`, `VITE_WEB_APP_URL`, `VITE_ADMIN_URL`, and last `AWS_REGION`, which switches releases on |

The key can store images and run commands on this one server, nothing else in AWS. That still means full control of the server, so keep it only in GitHub's secrets. If it leaks, or once in a while, make a second key on the same page, change both secrets, then delete the old one.

GitHub could sign in without a stored key, but AWS accounts from the new sign-up (`settings.aws.com`) [block that](https://docs.aws.amazon.com/accounts/latest/reference/scps-and-rcps-for-projects.html) on the free and the paid plan.

### 4. Release and sign in

Merge a pull request into `develop` and watch **Actions > Deploy**. The three addresses are the same ones you copied from Outputs.

For the first admin password: **EC2 > Instances > vitta > Connect > Session Manager > Connect**, then

```bash
sudo grep -E 'FIRST_ADMIN|BACKUP_KEY' /opt/accounting/.env
```

Keep `BACKUP_KEY` somewhere safe outside AWS: without it no backup can be opened.

## On a free AWS account

- AWS's free plan refuses most server sizes. Keep the default, `m7i-flex.large` (8 GB of memory). `c7i-flex.large` is a little cheaper but has 4 GB.
- Left on all the time, everything costs about $82 a month in Mumbai (prices of December 2026), so a $100 credit lasts about five weeks.
- To make it last, stop the server when nobody is testing: **EC2 > Instances > vitta > Instance state > Stop**. The address, the data and the settings stay, and the app comes back by itself after **Start**. Stopped, it costs about $8 a month. A release fails while the server is stopped.
- To do that by the clock, upload `deploy/hours.yml` in CloudFormation as a second stack named `vitta-hours`, and choose the server, the hours (India time) and the days. It never touches the first stack. To change the hours, update `vitta-hours`; to end the timer, delete it. A server started by hand is still switched off at the stop hour.
- On 4 hours a day, $100 lasts nearly 6 months from Monday to Friday, or nearly 5 months with weekends. AWS adds $20 for each task done from **Explore AWS** on its home page, such as setting up a cost budget.
- After a merge while the server is off, the release fails at `deploy`. Once the server is on, open the newest run and choose **Re-run jobs > Re-run failed jobs**. Do not merge in the last 15 minutes before the stop hour.
- When the credit or the six months run out, AWS closes the account, and deletes everything 90 days later unless you upgrade. Do not keep real books there on the free plan.
- If the stack fails, open its **Events** tab and read the first red line. Delete the failed stack before trying again.

## Sample companies and test sign-ins

To let someone try the app, add three made-up companies (electricals, food, furniture) with about nine months of purchases, sales, stock, payments and expenses, and one test sign-in for each portal. Every feature gets some data too: the screens of each company, the accountant's own screens and the admin portal. The server must be on. Open **EC2 > Instances > vitta > Connect > Session Manager > Connect** and run, with your own email address:

```bash
sudo sh /opt/accounting/deploy/sample-data.sh name@example.com
```

Type a password when it asks. After about two to four minutes it lists the three sign-ins:

| Portal | Email |
|---|---|
| Admin | `name@example.com` |
| Accountant | `name.accountant@example.com` |
| Customer | `name.customer@example.com` |

They are separate because signing in on a second computer or browser ends the first sign-in of the same email. The first admin from the setup keeps working.

Run the same command again to set another password, or if it was cut off: it adds only what is missing. An email that is already used in the app for something else is refused. A company that was cut off halfway leaves the accountant's list and is started over. If the sample companies are already there, it only fills the features that are still empty. A line that starts with "Left out" names a feature it could not fill; the rest is still added.

These stay empty: AI usage (needs an AI key), backups (the daily backup fills the list), refer and earn (switched off), and the platform's own client fees. Mandi trade is filled for the food company only. Bills and plans in the admin portal belong to five other small made-up companies, because a plan would limit the three sample ones.

The admin sign-in can see and change everything on the server. Use a strong password, and never write one in this repository, which is public. Before real customers use the app, deactivate the three test people: the admin in the admin portal, the other two in the accountant portal.

## Before real customers use it

Without a domain name the app runs on plain HTTP, so passwords travel unprotected. Point three names at the server's address, set them in `/opt/accounting/.env` as shown in `docs/docker.md`, change the three `VITE_` variables in GitHub to match, and release again.

Backups sit on the same disk as the data. Copy them somewhere else.

## Do not update or delete the stack

The database lives on the server's disk. The template refuses to delete the server, but an update can start a second, empty one. To change the server's size, stop it in EC2, use **Actions > Instance settings > Change instance type**, and start it again.

## Go back to an older release

In **Actions > Deploy > Run workflow**, choose the `develop` branch and enter the full commit id of one of the last 10 releases. This brings back the code, not the database. Leave the box empty to build and release the latest code.

GitHub shows the **Run workflow** button only after these workflow files have also reached `main`.

Each release first saves the database to `/opt/backups/before-<commit>.dump`; the newest 10 are kept.

## When a release fails

GitHub's logs are public, so they show only the final state. Read the server's output in AWS, under **Systems Manager > Run Command > Command history**. If a brand-new server failed, its own setup log is `/var/log/cloud-init-output.log`.

## If the repository becomes private

The server downloads the code without signing in, so it would need a read-only deploy key first.
