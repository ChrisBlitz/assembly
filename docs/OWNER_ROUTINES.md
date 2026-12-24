# Owner routines: reports, backups, error log

Plain steps for the person who runs Assembly. Production project: `alyvuuhcvqyugnphvton`. Always check the project name at the top of the Supabase page before you press Run.

## 1. The admin account (one time)

Reports and the error log can only be read by an "admin". Nobody is an admin until you add a row to the `admins` table. In the Supabase **SQL Editor on Production**, paste and run:

```sql
insert into public.admins (user_id)
select id from public.profiles order by created_at limit 1
on conflict do nothing;
```

This makes the **oldest account** an admin. It should be yours (created first). Check:

```sql
select a.user_id, p.created_at::date as account_created from public.admins a join public.profiles p on p.id = a.user_id;
```

You should see one row, dated the day you made your account. To undo it: `delete from public.admins;`

## 2. Handling reports (do this daily at first)

There is no admin screen yet, and nothing tells you when a report arrives. So look in the SQL Editor:

```sql
select r.id, r.created_at, r.kind, r.reason, r.detail, r.status, r.target_id, r.reporter_id
from public.reports r where r.status = 'open' order by r.created_at;
```

To see who or what a report is about: for `kind = 'user'`, `select id, name, handle from public.profiles where id = '<target_id>';`. For `kind = 'project'`, `select id, name, owner_id from public.projects where id = '<target_id>';`.

When you have dealt with one, record it (choose `reviewed`, `actioned` or `dismissed`):

```sql
update public.reports
set status = 'actioned', reviewed_at = now(), resolution_note = 'What you did, in a sentence.'
where id = '<report id>';
```

Acting on a report (removing a project, banning someone) is a separate step: tell the assistant what you decided and it will prepare the exact SQL for you to approve.

## 3. The error log

The app records crashes people hit (kept 30 days). Look at it weekly:

```sql
select created_at, message, route from public.client_errors order by created_at desc limit 30;
```

## 4. Backups

### Automatic weekly backup (set up on your Mac)

Every **Sunday at 10:00** your Mac takes a backup of Production by itself (`scripts/backup/weekly.sh`, started by `~/Library/LaunchAgents/dev.assemblyapp.backup.plist`). It checks the backup, keeps the newest 8 automatic ones in `backups/` (backups you made by hand are never deleted), and shows a macOS notification **only if something goes wrong**. If your Mac is asleep at 10:00 it runs when it wakes. The log is `~/Library/Logs/assembly-backup.log`.

**One-time step: store the connection string in your Keychain** (Terminal; the prompt hides what you type, and the string is never saved in a file):

```bash
security add-generic-password -a "$USER" -s assembly-production-db -w
```

Paste the **session pooler** string (Supabase: Connect, then Session pooler, with your database password filled in) at the prompt, press Enter, then paste it again to confirm. To test it right away: `bash ~/newApp1/assembly/scripts/backup/weekly.sh`, then read the end of the log. To change the string later: run the same command with `-U` added. To turn the weekly job off: `launchctl bootout gui/$(id -u)/dev.assemblyapp.backup`.

The backups stay on your Mac. Copy the newest one to Google Drive now and then (keep it private, not shared). The rest of this section is the manual way.

### Manual backup

Production is on the Free Supabase plan, which has **no automatic backups**. A backup you take yourself is the only safety net.

**When:** before any SQL change to Production, and once a week. Once real people are using it, every day.

**How (about 5 minutes).** In Terminal:

```bash
cd ~/newApp1/assembly && export PATH="$HOME/.local/node/bin:$PATH"
read -s DATABASE_URL; export DATABASE_URL     # paste the "session pooler" string, press Enter (nothing is shown)
export PG_BIN=<folder that contains pg_dump>   # see below
node scripts/backup/backup.mjs --env production --files
node scripts/backup/verify.mjs backups/<the folder name it prints at the end>
```

- Get the session pooler string in Supabase: **Connect** (top of the project page) → **Session pooler** → copy it, and put your database password in where it says `[YOUR-PASSWORD]`. **Never paste it into a chat or a file.**
- `pg_dump` comes with the PostgreSQL tools. On a Mac: `brew install libpq`, then `export PG_BIN=/opt/homebrew/opt/libpq/bin`.
- `--files` also saves profile pictures and project covers. Without it you only save the database.
- "verify" should end with no `FAIL` lines.

**Keeping it safe:** the backup folder holds your users' emails and password hashes. It stays in `backups/` (never committed). Copy the newest one to an encrypted disk image or an external drive, and delete old ones after a month. Do not email it or put it in cloud folders that are shared.

**Proving it works:** a backup you have never restored is a guess. `docs/RECOVERY.md` explains how to restore into a scratch database. Do that once before the public launch.

**Limits:** a backup cannot hold your dashboard settings, passwords or API keys. Those are listed in `scripts/backup/not-included.txt`; keep your own copy of them in a password manager.
