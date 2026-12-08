# Neom Chess: backend and owner-console setup

The public game is at [Neom Chess](https://javaworker888-design.github.io/neom-chess/). The private owner console is at [Owner Console](https://javaworker888-design.github.io/neom-chess/admin/).

## What is and is not set up

The website and Supabase project are reachable. Email sign-up is enabled, and Supabase requires users to confirm their email. The earlier music-library tables and approved-track view exist, but the latest backend objects (`neom_public_site_settings` and `neom_music_admin_contributors`) were missing when last checked. That means the previous migration is installed, not the current one. It explains the upload-policy recursion error and why the new owner console cannot finish loading data yet.

The current SQL migration fixes the recursive quota check, explicitly limits direct table access, creates the single-owner role, and adds contributor controls and public site settings. **Run the complete current migration once before using the owner console.** It is safe to rerun if you previously ran an older version.

## Part 1: Install the backend migration

1. Sign in to the correct Supabase account and open this project's [SQL Editor](https://supabase.com/dashboard/project/qnmvkaxfyoqsdfooqrdu/sql/new).
2. In a separate tab, open [`supabase/music-library.sql`](https://github.com/javaworker888-design/neom-chess/blob/main/supabase/music-library.sql) on GitHub and click **Raw**.
3. Copy the entire SQL file (`Ctrl+A`, then `Ctrl+C`). Return to the SQL Editor, choose **New query**, paste it, and click **Run**.
4. Wait for the query to finish. Confirm there is no red error. A successful script may say **Success. No rows returned**; that is normal for setup SQL.
5. If you see `infinite recursion detected in policy for relation "neom_music_tracks"`, you ran the old script. Open the latest linked file and rerun the entire file, not just one policy section.

The migration keeps audio in a private bucket until a moderator approves its track. It revokes direct anonymous access to the private tables; public access is only through the approved-track and public-settings views. Do not put a database password or Supabase `service_role` key in the website or send either one to anyone.

## Part 2: Configure sign-in redirects

In Supabase, open **Authentication → URL Configuration**:

- Set **Site URL** to `https://javaworker888-design.github.io`.
- Add these exact values under **Redirect URLs**:
  - `https://javaworker888-design.github.io/neom-chess/`
  - `https://javaworker888-design.github.io/neom-chess/admin/`
- Save the changes.

Email confirmation is currently required. A new contributor must click the confirmation email before signing in. Check spam/junk if the message is not visible.

## Part 3: Choose the one owner account

You can use the account you already created through **Community music**. Otherwise, open the game, choose **Community music → Create account**, enter your email and a password of at least eight characters, confirm the email, and sign in.

In **Supabase → SQL Editor → New query**, grant that exact account the single owner role. Replace `owner@example.com` with the email used for the Supabase account:

```sql
insert into public.neom_music_admins (user_id)
select id
from auth.users
where lower(email) = lower('owner@example.com')
on conflict do nothing;
```

The database permits only one owner account. Verify which account owns it by running:

```sql
select users.email
from public.neom_music_admins as admin
join auth.users as users on users.id = admin.user_id;
```

This should return exactly one row containing your email. If it returns no rows, first confirm the account exists under **Authentication → Users** and that the email matches exactly. If it returns a different email, use the transfer query below rather than trying to add a second owner.

To transfer ownership, first confirm the target account exists under **Authentication → Users**, then replace the email below and run this as one query. It raises an error without changing the owner if the email is not found:

```sql
do $$
declare
  target_user_id uuid;
begin
  select id into target_user_id
  from auth.users
  where lower(email) = lower('owner@example.com');

  if target_user_id is null then
    raise exception 'No Supabase user found for the requested owner email';
  end if;

  delete from public.neom_music_admins;
  insert into public.neom_music_admins (user_id) values (target_user_id);
end;
$$;
```

## Part 4: Sign in to the owner console

Open [the owner console](https://javaworker888-design.github.io/neom-chess/admin/). Sign in with the **same email and password** as the owner account above. There is no separate admin username, generated password, or password that the site can show you. If you do not know your password, use **Forgot password?** on that page; Supabase will email a reset link to the account address.

If you are already signed in to the game with a different account, sign out there first. Then sign in to the owner console with the owner account. The console verifies the owner role with Supabase; hiding its page elements is not the security boundary—the database policies enforce access.

## What the owner console can manage

- **Music review:** preview pending submissions, approve tracks for public playback, or remove a track and its stored audio.
- **Contributors:** view accounts that submitted tracks and restrict/restore their ability to contribute. Restricting someone hides their approved tracks and blocks future submissions; it does not delete or disable their Supabase account.
- **Site settings:** pause/resume new submissions and publish a short notice in the community-music panel.

Chess games are local to each visitor and are not uploaded to Supabase, so the console cannot inspect or manage individual matches.

## Test the complete flow

1. Sign in with a contributor account and submit a small track that you have the right to make publicly streamable. The limit is **20 MB** per track. Enter the license/permission details and confirm the rights checkbox.
2. Sign in to the owner console. The track should appear under **Music review** as pending, with a private audio preview.
3. Approve it. Open the game in a signed-out or private browser window; the track should appear in the approved list and play.
4. Try pausing submissions in **Site settings**. The submit button should become unavailable, and the database policy must reject uploads even if someone bypasses the interface.
5. Restore submissions after the check. Remove the test track if you do not intend to publish it.

Only approve a track if the contributor has rights to distribute **both the exact recording and the underlying composition** for public web streaming. A YouTube or streaming-page link is not itself permission to upload or redistribute a song. Visitors may be able to copy or record audio delivered for playback. The three commercial songs previously mentioned are not included in the site.

## Troubleshooting

| Message or symptom | What to check |
|---|---|
| `infinite recursion detected in policy ... neom_music_tracks` | The old quota policy is still installed. Rerun the complete current SQL file. |
| `PGRST205` / “Could not find `neom_public_site_settings`” | The current migration has not finished successfully. Rerun the complete file and check for SQL errors. |
| `PGRST202` / “Could not find `neom_music_admin_contributors`” | Same: run the current migration, then reload the console. |
| Migration fails creating `neom_music_admins_single_owner_idx` | More than one owner row already exists. Verify which account should remain, transfer ownership with the query above, then rerun the full migration. |
| “Signed in but not the designated site owner” | Run the owner verification query above. It must return the account you are signing in with. |
| “Email not confirmed” | Open the Supabase confirmation email first; check spam/junk. |
| Password reset does not return to the console | Confirm the `/neom-chess/admin/` URL is in **Authentication → URL Configuration → Redirect URLs**. |
| Upload rejected | Check that submissions are enabled, the account is not restricted, the file is a supported audio type under 20 MB, and you are under the 10-total/3-pending account limits. |

After running SQL, wait briefly for Supabase's API schema cache to refresh, then reload the game/console. If a SQL query fails, stop and share the exact error text (but never share a password or service-role key).

## Frontend build (for source changes)

The chess game remains vanilla HTML/CSS/JavaScript. The owner console is React. Both use a compiled Tailwind stylesheet; the game's bespoke chessboard visuals and motion remain custom component styles processed with Tailwind. To rebuild after changing frontend source, run `npm ci` and then `npm run build`. Publish the resulting `tailwind.css` and `admin/` output with the site files.
