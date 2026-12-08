import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { createClient } from "@supabase/supabase-js";
import "../../supabase-config.js";

const config = window.NEOM_SUPABASE_CONFIG;
const supabase = config?.url && config?.publishableKey
  ? createClient(config.url, config.publishableKey)
  : null;

const tabs = [
  ["overview", "Overview"],
  ["music", "Music review"],
  ["contributors", "Contributors"],
  ["settings", "Site settings"]
];

function App() {
  const [session, setSession] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [accessChecked, setAccessChecked] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const [view, setView] = useState("overview");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [tracks, setTracks] = useState([]);
  const [contributors, setContributors] = useState([]);
  const [settings, setSettings] = useState({ uploads_enabled: true, announcement: "" });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  useEffect(() => {
    if (!supabase) {
      setAuthChecked(true);
      setError("Supabase is not configured for this site.");
      return undefined;
    }

    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
      if (event === "SIGNED_OUT") {
        setIsAdmin(false);
        setAuthChecked(true);
      }
    });

    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      if (sessionError) setError(sessionError.message);
      setSession(data.session);
      setAuthChecked(true);
    }).catch(reason => {
      if (active) {
        setError(reason.message || "Could not read the sign-in session.");
        setAuthChecked(true);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    let active = true;
    async function verifyOwner() {
      if (!supabase || !session) {
        setIsAdmin(false);
        setAccessChecked(true);
        return;
      }
      setAccessChecked(false);
      setBusy(true);
      setError("");
      const { data, error: accessError } = await supabase.rpc("is_neom_music_admin");
      if (!active) return;
      if (accessError) {
        setError(`Could not verify owner access: ${accessError.message}. Check that the Supabase setup SQL has been run.`);
        setIsAdmin(false);
      } else {
        setIsAdmin(data === true);
        if (data !== true) setError("This account is signed in but is not the designated site owner.");
      }
      setBusy(false);
      setAccessChecked(true);
    }
    verifyOwner().catch(reason => {
      if (active) {
        setError(reason.message || "Could not verify owner access.");
        setIsAdmin(false);
        setBusy(false);
        setAccessChecked(true);
      }
    });
    return () => { active = false; };
  }, [session]);

  async function loadDashboard() {
    if (!supabase || !session || !isAdmin) return;
    setBusy(true);
    setError("");
    try {
      const [tracksResult, contributorsResult, settingsResult] = await Promise.all([
        supabase.from("neom_music_tracks").select("*").order("created_at", { ascending: false }).limit(200),
        supabase.rpc("neom_music_admin_contributors"),
        supabase.from("neom_site_settings").select("id,uploads_enabled,announcement").eq("id", 1).single()
      ]);
      const failed = [tracksResult, contributorsResult, settingsResult].find(result => result.error);
      if (failed) {
        setError(`Could not load admin data: ${failed.error.message}`);
        return;
      }

      const withPreview = await Promise.all(tracksResult.data.map(async track => {
        const { data, error: previewError } = await supabase.storage
          .from("neom-music").createSignedUrl(track.storage_path, 3600);
        return { ...track, previewUrl: previewError ? "" : data.signedUrl };
      }));
      setTracks(withPreview);
      setContributors(contributorsResult.data || []);
      setSettings(settingsResult.data);
    } catch (reason) {
      setError(reason.message || "Could not load admin data.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (isAdmin) loadDashboard().catch(reason => {
      setError(reason.message || "Could not load admin data.");
      setBusy(false);
    });
  }, [isAdmin]);

  async function signIn(event) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError("");
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (signInError) setError(signInError.message);
    } catch (reason) {
      setError(reason.message || "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  async function sendPasswordReset() {
    if (!supabase || !email.trim()) {
      setError("Enter your account email first.");
      return;
    }
    setBusy(true);
    setError("");
    const redirectTo = `${window.location.origin}${window.location.pathname}`;
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });
      setNotice(resetError ? "" : "Password reset email sent. Follow its link to set a new password.");
      if (resetError) setError(resetError.message);
    } catch (reason) {
      setError(reason.message || "Could not send the password reset email.");
    } finally {
      setBusy(false);
    }
  }

  async function updatePassword(event) {
    event.preventDefault();
    if (newPassword.length < 8) {
      setError("Use a password with at least 8 characters.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) setError(updateError.message);
      else {
        setRecovery(false);
        setNewPassword("");
        setNotice("Password updated.");
      }
    } catch (reason) {
      setError(reason.message || "Could not update the password.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    try {
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) setError(signOutError.message);
    } catch (reason) {
      setError(reason.message || "Could not sign out.");
    }
  }

  async function reviewTrack(track, action) {
    if (action === "remove" && !window.confirm(`Permanently remove “${track.title}” and its uploaded audio?`)) return;
    setBusy(true);
    setError("");
    if (action === "approve") {
      const { error: updateError } = await supabase.from("neom_music_tracks").update({
        status: "approved",
        reviewed_at: new Date().toISOString(),
        reviewed_by: session.user.id
      }).eq("id", track.id);
      if (updateError) {
        setError(updateError.message);
        setBusy(false);
        return;
      }
    } else {
      const { error: storageError } = await supabase.storage.from("neom-music").remove([track.storage_path]);
      if (storageError) {
        setError(storageError.message);
        setBusy(false);
        return;
      }
      const { error: deleteError } = await supabase.from("neom_music_tracks").delete().eq("id", track.id);
      if (deleteError) {
        setError(`Audio was removed, but the track row could not be deleted: ${deleteError.message}`);
        setBusy(false);
        return;
      }
    }
    await loadDashboard();
  }

  async function toggleContributor(contributor) {
    setBusy(true);
    setError("");
    const result = contributor.restricted
      ? await supabase.from("neom_music_contributor_restrictions").delete().eq("user_id", contributor.user_id)
      : await supabase.from("neom_music_contributor_restrictions").insert({
        user_id: contributor.user_id,
        reason: "Restricted by the site owner",
        created_by: session.user.id
      });
    if (result.error) {
      setError(result.error.message);
      setBusy(false);
      return;
    }
    await loadDashboard();
  }

  async function saveSettings(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { error: saveError } = await supabase.from("neom_site_settings").update({
        uploads_enabled: settings.uploads_enabled,
        announcement: settings.announcement.trim(),
        updated_at: new Date().toISOString(),
        updated_by: session.user.id
      }).eq("id", 1);
      if (saveError) setError(saveError.message);
      else setNotice("Site settings saved.");
    } catch (reason) {
      setError(reason.message || "Could not save site settings.");
    } finally {
      setBusy(false);
    }
  }

  if (!authChecked) return <LoadingScreen label="Checking your secure session…" />;
  if (recovery) return (
    <AuthScreen
      email={email}
      setEmail={setEmail}
      password={password}
      setPassword={setPassword}
      newPassword={newPassword}
      setNewPassword={setNewPassword}
      recovery={recovery}
      busy={busy}
      error={error}
      notice={notice}
      onSignIn={signIn}
      onReset={sendPasswordReset}
      onUpdatePassword={updatePassword}
    />
  );
  if (!session) return (
    <AuthScreen
      email={email}
      setEmail={setEmail}
      password={password}
      setPassword={setPassword}
      newPassword={newPassword}
      setNewPassword={setNewPassword}
      recovery={recovery}
      busy={busy}
      error={error}
      notice={notice}
      onSignIn={signIn}
      onReset={sendPasswordReset}
      onUpdatePassword={updatePassword}
    />
  );
  if (!accessChecked) return <LoadingScreen label="Verifying owner access…" />;
  if (!isAdmin) return (
    <AccessDenied
      email={session.user.email}
      busy={busy}
      error={error}
      onSignOut={signOut}
      onRetry={() => {
        setBusy(true);
        setAccessChecked(false);
        supabase.rpc("is_neom_music_admin").then(({ data, error: accessError }) => {
          setIsAdmin(data === true);
          setError(accessError?.message || (data ? "" : "This account is not designated as the site owner."));
        }).catch(reason => setError(reason.message || "Could not verify owner access."))
          .finally(() => { setBusy(false); setAccessChecked(true); });
      }}
    />
  );

  const pendingTracks = tracks.filter(track => track.status === "pending");
  const approvedTracks = tracks.filter(track => track.status === "approved");

  return (
    <div className="min-h-screen bg-neom-bg text-slate-100">
      <header className="sticky top-0 z-10 border-b border-white/10 bg-neom-bg/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-8">
          <a className="flex items-center gap-3" href="../" aria-label="Return to Neom Chess">
            <span className="grid size-10 place-items-center rounded-xl border border-emerald-200/30 text-lg font-bold text-neom-accent">N</span>
            <span><strong className="block tracking-[.2em]">NEOM</strong><small className="text-xs text-slate-400">OWNER CONSOLE</small></span>
          </a>
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-slate-400 sm:inline">{session.user.email}</span>
            <button onClick={signOut} className="rounded-lg border border-white/10 px-3 py-2 text-sm text-slate-300 transition hover:border-neom-accent/50 hover:text-white">Sign out</button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-8">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div><p className="mb-2 text-xs font-semibold tracking-[.25em] text-neom-accent">SINGLE-OWNER ADMIN</p><h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Site control</h1><p className="mt-2 text-sm text-slate-400">Moderate shared music, contributors, and public site settings.</p></div>
          <button onClick={loadDashboard} disabled={busy} className="rounded-lg border border-white/10 px-4 py-2 text-sm text-slate-300 transition hover:border-neom-accent/50 disabled:opacity-50">{busy ? "Working…" : "Refresh data"}</button>
        </div>

        {error && <Notice tone="error">{error}</Notice>}
        {notice && <Notice tone="success">{notice}</Notice>}

        <nav className="mb-6 flex gap-2 overflow-x-auto border-b border-white/10" aria-label="Admin sections">
          {tabs.map(([id, label]) => <button key={id} onClick={() => setView(id)} className={`shrink-0 border-b-2 px-4 py-3 text-sm transition ${view === id ? "border-neom-accent text-neom-accent" : "border-transparent text-slate-400 hover:text-white"}`}>{label}</button>)}
        </nav>

        {view === "overview" && <Overview pending={pendingTracks.length} approved={approvedTracks.length} contributors={contributors.length} uploadsEnabled={settings.uploads_enabled} />}
        {view === "music" && <MusicReview tracks={tracks} onReview={reviewTrack} busy={busy} />}
        {view === "contributors" && <ContributorList contributors={contributors} onToggle={toggleContributor} busy={busy} />}
        {view === "settings" && <SettingsForm settings={settings} setSettings={setSettings} onSave={saveSettings} busy={busy} />}
        <p className="mt-10 border-t border-white/10 pt-5 text-xs leading-relaxed text-slate-500">Chess matches are played locally and are not uploaded to Neom. This console only manages data the site stores in Supabase. Never share your password or add a service-role key to the website.</p>
      </main>
    </div>
  );
}

function LoadingScreen({ label }) {
  return <div className="grid min-h-screen place-items-center bg-neom-bg text-sm text-slate-300"><p className="animate-pulse">{label}</p></div>;
}

function AuthScreen(props) {
  return (
    <main className="grid min-h-screen bg-neom-bg lg:grid-cols-[1fr_480px]">
      <section className="hidden flex-col justify-between border-r border-white/10 p-12 lg:flex">
        <a href="../" className="flex items-center gap-3 text-neom-accent"><span className="grid size-10 place-items-center rounded-xl border border-neom-accent/30 font-bold">N</span><strong className="tracking-[.2em] text-white">NEOM</strong></a>
        <div className="max-w-xl"><p className="mb-4 text-xs tracking-[.3em] text-neom-accent">PRIVATE OWNER ACCESS</p><h1 className="text-5xl font-semibold leading-tight tracking-tight">A quieter way to keep the site in order.</h1><p className="mt-5 max-w-md leading-7 text-slate-400">Review music submissions, manage contributor access, and update public site notices.</p></div>
        <p className="text-xs text-slate-500">NEOM CHESS · SECURE ADMIN</p>
      </section>
      <section className="flex items-center justify-center px-5 py-12">
        <form onSubmit={props.recovery ? props.onUpdatePassword : props.onSignIn} className="w-full max-w-sm rounded-2xl border border-white/10 bg-white/[.035] p-7 shadow-2xl shadow-black/30 sm:p-9">
          <p className="text-xs font-semibold tracking-[.24em] text-neom-accent">{props.recovery ? "PASSWORD RECOVERY" : "OWNER SIGN-IN"}</p>
          <h2 className="mt-3 text-2xl font-semibold">{props.recovery ? "Set a new password" : "Welcome back"}</h2>
          <p className="mt-2 text-sm leading-6 text-slate-400">{props.recovery ? "Choose a new password for your own Supabase account." : "Use the email and password for the single account designated as site owner."}</p>
          {props.recovery ? (
            <label className="mt-7 block text-sm text-slate-300">New password<input required minLength={8} type="password" autoComplete="new-password" value={props.newPassword} onChange={event => props.setNewPassword(event.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-3 text-white outline-none focus:border-neom-accent/60" /></label>
          ) : <>
            <label className="mt-7 block text-sm text-slate-300">Email<input required type="email" autoComplete="username" value={props.email} onChange={event => props.setEmail(event.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-3 text-white outline-none focus:border-neom-accent/60" /></label>
            <label className="mt-4 block text-sm text-slate-300">Password<input required type="password" autoComplete="current-password" value={props.password} onChange={event => props.setPassword(event.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-3 text-white outline-none focus:border-neom-accent/60" /></label>
          </>}
          {props.error && <Notice tone="error">{props.error}</Notice>}
          {props.notice && <Notice tone="success">{props.notice}</Notice>}
          <button disabled={props.busy} className="mt-6 w-full rounded-lg bg-neom-accent px-4 py-3 font-semibold text-slate-950 transition hover:brightness-110 disabled:opacity-50">{props.busy ? "Please wait…" : props.recovery ? "Save new password" : "Sign in securely"}</button>
          {!props.recovery && <button type="button" onClick={props.onReset} disabled={props.busy} className="mt-4 w-full text-sm text-slate-400 hover:text-neom-accent">Forgot password? Email me a reset link</button>}
          <a href="../" className="mt-6 block text-center text-xs text-slate-500 hover:text-white">Back to the chess game</a>
        </form>
      </section>
    </main>
  );
}

function AccessDenied({ email, error, busy, onSignOut, onRetry }) {
  return (
    <main className="grid min-h-screen place-items-center bg-neom-bg px-4">
      <section className="w-full max-w-lg rounded-2xl border border-white/10 bg-white/[.035] p-8">
        <p className="text-xs tracking-[.25em] text-rose-300">OWNER ACCESS REQUIRED</p>
        <h1 className="mt-3 text-2xl font-semibold">This account is not the site owner.</h1>
        <p className="mt-3 text-sm text-slate-400">Signed in as {email}. The admin role must be granted in your Supabase project; no shared or default admin password exists.</p>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="mt-6 flex flex-wrap gap-3">
          <button onClick={onRetry} disabled={busy} className="rounded-lg bg-neom-accent px-4 py-2 font-semibold text-slate-950">{busy ? "Checking…" : "Check access again"}</button>
          <button onClick={onSignOut} className="rounded-lg border border-white/10 px-4 py-2 text-slate-300">Sign out</button>
          <a href="../SUPABASE_SETUP.md" className="rounded-lg border border-white/10 px-4 py-2 text-slate-300">Setup instructions</a>
        </div>
      </section>
    </main>
  );
}

function Notice({ tone, children }) {
  return <p role={tone === "error" ? "alert" : "status"} className={`mt-4 rounded-lg border px-3 py-2 text-sm ${tone === "error" ? "border-rose-400/30 bg-rose-400/10 text-rose-200" : "border-neom-accent/30 bg-neom-accent/10 text-neom-accent"}`}>{children}</p>;
}

function Overview({ pending, approved, contributors, uploadsEnabled }) {
  const stats = [
    ["Pending review", pending, "text-amber-200"],
    ["Approved tracks", approved, "text-neom-accent"],
    ["Contributors", contributors, "text-sky-200"],
    ["Public uploads", uploadsEnabled ? "Open" : "Paused", uploadsEnabled ? "text-neom-accent" : "text-rose-200"]
  ];
  return (
    <section>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(([label, value, color]) => <article key={label} className="rounded-xl border border-white/10 bg-white/[.035] p-5"><p className="text-sm text-slate-400">{label}</p><p className={`mt-3 text-3xl font-semibold ${color}`}>{value}</p></article>)}
      </div>
      <div className="mt-5 rounded-xl border border-white/10 bg-white/[.035] p-5 text-sm leading-6 text-slate-400"><strong className="text-white">Review responsibly.</strong> Only approve tracks whose uploader has rights to distribute the exact recording and composition for public web streaming. A source-video link alone is not permission.</div>
    </section>
  );
}

function MusicReview({ tracks, onReview, busy }) {
  if (!tracks.length) return <EmptyState title="No music submissions yet" text="New submissions will appear here for private review." />;
  return (
    <section className="space-y-3">
      {tracks.map(track => <article key={track.id} className="grid gap-4 rounded-xl border border-white/10 bg-white/[.035] p-4 lg:grid-cols-[1fr_auto] lg:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">{track.title}</h2><span className={`rounded-full px-2 py-1 text-[10px] uppercase tracking-wider ${track.status === "approved" ? "bg-neom-accent/10 text-neom-accent" : "bg-amber-200/10 text-amber-200"}`}>{track.status}</span></div>
          <p className="mt-1 text-sm text-slate-400">{track.artist || "Independent creator"} · Contributor {track.contributor_initial} · {track.license_name}</p>
          <p className="mt-2 break-all text-xs text-slate-500">{track.license_reference}</p>
          {track.previewUrl ? <audio className="mt-3 h-9 w-full max-w-md" controls preload="none" src={track.previewUrl} aria-label={`Preview ${track.title}`} /> : <p className="mt-3 text-xs text-rose-200">Could not prepare an audio preview; check the storage policy.</p>}
        </div>
        <div className="flex flex-wrap gap-2 lg:justify-end">
          {track.status === "pending" && <button onClick={() => onReview(track, "approve")} disabled={busy} className="rounded-lg bg-neom-accent px-3 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50">Approve</button>}
          <button onClick={() => onReview(track, "remove")} disabled={busy} className="rounded-lg border border-rose-300/20 px-3 py-2 text-sm text-rose-200 hover:bg-rose-400/10 disabled:opacity-50">Remove</button>
        </div>
      </article>)}
    </section>
  );
}

function ContributorList({ contributors, onToggle, busy }) {
  if (!contributors.length) return <EmptyState title="No contributors yet" text="Accounts appear after they submit a track." />;
  return (
    <div className="overflow-hidden rounded-xl border border-white/10">
      <div className="hidden grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(100px,.6fr))_auto] gap-4 bg-white/[.04] px-4 py-3 text-xs uppercase tracking-wider text-slate-400 md:grid"><span>Account</span><span>Total</span><span>Pending</span><span>Approved</span><span>Access</span></div>
      {contributors.map(user => <article key={user.user_id} className="grid gap-3 border-t border-white/10 p-4 md:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(100px,.6fr))_auto] md:items-center">
        <div className="min-w-0"><p className="truncate text-sm text-white">{user.email || "Email unavailable"}</p><p className="mt-1 truncate font-mono text-[10px] text-slate-500">{user.user_id}</p></div>
        <p className="text-sm text-slate-300 md:hidden">Submissions: {user.total_submissions} total · {user.pending_submissions} pending · {user.approved_submissions} approved</p>
        <span className="hidden text-sm text-slate-300 md:block">{user.total_submissions}</span><span className="hidden text-sm text-slate-300 md:block">{user.pending_submissions}</span><span className="hidden text-sm text-slate-300 md:block">{user.approved_submissions}</span>
        <button onClick={() => onToggle(user)} disabled={busy} className={`rounded-lg px-3 py-2 text-sm disabled:opacity-50 ${user.restricted ? "border border-neom-accent/30 text-neom-accent" : "border border-rose-300/20 text-rose-200"}`}>{user.restricted ? "Restore access" : "Restrict uploads"}</button>
      </article>)}
      <p className="border-t border-white/10 bg-white/[.02] px-4 py-3 text-xs text-slate-500">Restricting a contributor blocks future uploads and hides their approved music; it does not delete their Supabase account.</p>
    </div>
  );
}

function SettingsForm({ settings, setSettings, onSave, busy }) {
  return (
    <form onSubmit={onSave} className="max-w-3xl rounded-xl border border-white/10 bg-white/[.035] p-5 sm:p-7">
      <h2 className="text-xl font-semibold">Public site settings</h2>
      <p className="mt-2 text-sm leading-6 text-slate-400">These settings affect the shared music library. Local chess play remains available.</p>
      <label className="mt-6 flex items-start justify-between gap-5 rounded-lg border border-white/10 p-4">
        <span><strong className="block text-sm">Allow new music submissions</strong><small className="mt-1 block text-xs text-slate-400">Turning this off blocks new uploads at the database policy as well as the interface.</small></span>
        <input type="checkbox" checked={settings.uploads_enabled} onChange={event => setSettings(current => ({ ...current, uploads_enabled: event.target.checked }))} className="mt-1 size-5 accent-emerald-300" />
      </label>
      <label className="mt-5 block text-sm text-slate-300">Public announcement<textarea maxLength={500} value={settings.announcement} onChange={event => setSettings(current => ({ ...current, announcement: event.target.value }))} placeholder="Optional notice shown in the community music panel" className="mt-2 min-h-32 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-3 text-white outline-none focus:border-neom-accent/60" /></label>
      <button disabled={busy} className="mt-5 rounded-lg bg-neom-accent px-4 py-3 font-semibold text-slate-950 disabled:opacity-50">{busy ? "Saving…" : "Save site settings"}</button>
    </form>
  );
}

function EmptyState({ title, text }) {
  return <section className="rounded-xl border border-dashed border-white/15 bg-white/[.025] px-6 py-12 text-center"><h2 className="font-semibold">{title}</h2><p className="mt-2 text-sm text-slate-400">{text}</p></section>;
}

createRoot(document.getElementById("admin-root")).render(<App />);
