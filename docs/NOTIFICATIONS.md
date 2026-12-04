# Setting up notifications when the app is closed

Reminders while Planner is open need no setup. For reminders when it's closed (including a locked
iPhone), the server sends Web Push notifications. That takes four one-time steps.

How it works: each device that turns on **Also remind me when Planner is closed** saves a push
subscription in `push_subscriptions`. Every minute, pg_cron calls the `notify` Edge Function. It
reads each user's tasks, blocks, focus hours and timer, works out what's due using the same code as
the app (`src/lib/reminders.ts`, copied to `supabase/functions/_shared/`), and sends it. Each
reminder goes out once (`notify_sent`).

Run the commands from the repository folder on your laptop. `<project-ref>` is the part before
`.supabase.co` in your Supabase URL.

## 1. Make the keys

```bash
npx web-push generate-vapid-keys
```

It prints a public key and a private key. Make up a long random string for the cron secret too:

```bash
openssl rand -hex 32
```

Keep the private key and the cron secret out of the repository.

## 2. Deploy the function

```bash
npx supabase login
```

```bash
npx supabase link --project-ref <project-ref>
```

```bash
npx supabase secrets set VAPID_PUBLIC_KEY=<public key> VAPID_PRIVATE_KEY=<private key> VAPID_SUBJECT=https://<your app address> CRON_SECRET=<cron secret>
```

```bash
npx supabase functions deploy notify --no-verify-jwt
```

`--no-verify-jwt` is needed because pg_cron calls it without a user's sign-in; the function checks
the `x-cron-secret` header instead.

## 3. Schedule it

In the Supabase dashboard:

1. **Database → Extensions:** enable **pg_cron** and **pg_net**.
2. **SQL editor:** save the two values the schedule reads, then run the migration:

```sql
select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/notify', 'notify_url');
select vault.create_secret('<cron secret>', 'notify_secret');
```

Then paste and run `supabase/migrations/0004_push.sql`.

## 4. Give the app the public key

In Cloudflare: **Workers & Pages → planner → Settings → Build → Build variables and secrets**, add
`VITE_VAPID_PUBLIC_KEY` = the public key (not secret; it's public by design), then redeploy (push a
commit, or **Deployments → Retry**).

## Check it

On each device: **Settings → Notifications → Turn on notifications**, then **Also remind me when
Planner is closed**. Set the pomodoro work time to 1 minute, start it, and close the app: a
notification should arrive a minute later. On iPhone, do this in the Home Screen app.

If nothing arrives: **Edge Functions → notify → Logs** shows each run (`{"users":1,"sent":0}`), and
`select * from cron.job_run_details order by start_time desc limit 5;` shows whether the schedule
ran. A 403 in the logs means the cron secret in Vault and the function's `CRON_SECRET` differ.

To turn it off for everyone: `select cron.unschedule('planner-notify');`
