# Community music library setup

The site uses a private Supabase Storage bucket. A track is only readable by the public after an administrator approves its metadata. The browser key in `supabase-config.js` is a publishable key; row-level security is what protects private submissions. Never put a database password or `service_role` key in this repository.

## One-time setup

1. Open the project's [SQL Editor](https://supabase.com/dashboard/project/qnmvkaxfyoqsdfooqrdu/sql/new), choose **New query**, paste all of [`supabase/music-library.sql`](https://github.com/javaworker888-design/neom-chess/blob/main/supabase/music-library.sql), and click **Run**. If you already ran an earlier version, run this updated script too; it replaces the policies with the corrected quota check.
2. In **Authentication → URL Configuration**, set the Site URL to `https://javaworker888-design.github.io` and add `https://javaworker888-design.github.io/neom-chess/` to the allowed redirect URLs.
3. Open the public game and create an account from **Community music**. Confirm the email if Supabase requests it.
4. To grant that account moderator access, return to **SQL Editor**, choose **New query**, and run the following after replacing the example email:

   ```sql
   insert into public.neom_music_admins (user_id)
   select id from auth.users where lower(email) = lower('admin@example.com')
   on conflict do nothing;
   ```

5. Sign out and sign back in on the game page. The moderator review controls will appear in **Community music**.

## Track and rights rules

Contributors must be signed in, provide the music's license or permission reference, and affirm that they have the rights to make the exact recording and underlying composition available for public streaming. Uploads are private and pending until approved. Only approved tracks appear to visitors. Moderators can remove a track and its stored audio. The player has no download button, but visitors may still be able to copy or record audio delivered for playback; only approve music with rights suitable for that public access.

Do not approve commercial songs unless the relevant rights holders have granted the required public-web distribution permission. The three songs previously attached to this conversation have not been added.

Uploads are limited to 20 MB per track. Supabase project storage and bandwidth usage may be subject to the account's plan limits.
