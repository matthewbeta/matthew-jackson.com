import { render } from "preact";
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { getBackend, login, logout, isLocal } from "./backend.js";
import { summarise } from "./util.jsx";
import { PostsList } from "./PostsList.jsx";
import { PostEditor } from "./PostEditor.jsx";
import { HomeEditor } from "./HomeEditor.jsx";
import { ThemesEditor, formatThemes, slugKey } from "./ThemesEditor.jsx";

function useHash() {
	const [hash, setHash] = useState(location.hash || "#/");
	useEffect(() => {
		const on = () => setHash(location.hash || "#/");
		window.addEventListener("hashchange", on);
		return () => window.removeEventListener("hashchange", on);
	}, []);
	return hash;
}

const GITHUB_MARK = "M12 .3a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2.2c-3.3.7-4-1.4-4-1.4-.6-1.4-1.4-1.8-1.4-1.8-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 0-.8.4-1.3.7-1.6-2.7-.3-5.5-1.3-5.5-6 0-1.2.5-2.3 1.3-3.1-.2-.4-.6-1.6 0-3.2 0 0 1-.3 3.4 1.2a11.5 11.5 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.6 1.6.2 2.8.1 3.2.8.8 1.3 1.9 1.3 3.2 0 4.6-2.8 5.6-5.5 5.9.5.4.9 1.1.9 2.2v3.3c0 .3.1.7.8.6A12 12 0 0 0 12 .3";

// `onDismiss` is set when the login expired mid-session and this covers the editor.
function Login({ onLogin, onDismiss }) {
	const [error, setError] = useState(null);
	const [busy, setBusy] = useState(false);
	const go = async () => {
		setBusy(true); setError(null);
		try {
			const b = await login();
			await b.checkAccess();
			onLogin(b);
		} catch (err) {
			logout();
			setError(err.message);
		} finally { setBusy(false); }
	};
	return (
		<div class="login">
			<div class="login-frame">
				<header class="login-head">
					<a href="/">Matthew Jackson</a>
					<span>/</span>
					<span>Admin</span>
				</header>
				<main class="login-main">
					<div class="login-copy">
						{onDismiss ? (
							<>
								<h1>Log in<br />again.</h1>
								<p class="login-lede">Your GitHub login has expired. Log in to carry on where you left off.</p>
							</>
						) : (
							<>
								<h1>Write<br />something.</h1>
								<p class="login-lede">Posts, themes and the home page for matthew&#8209;jackson.com.</p>
							</>
						)}
						<button type="button" class="login-button" disabled={busy} onClick={go}>
							<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d={GITHUB_MARK} /></svg>
							<span>{busy ? "Waiting for GitHub…" : "Log in with GitHub"}</span>
						</button>
						{error ? <p class="login-error" role="alert">{error}</p> : (
							<p class="login-note">Needs push access to the site’s GitHub repo.</p>
						)}
					</div>
				</main>
				<footer class="login-foot">
					{onDismiss
						? <button type="button" class="linklike" onClick={onDismiss}>Not now</button>
						: <a href="/">← Back to the site</a>}
				</footer>
			</div>
		</div>
	);
}

function App() {
	const hash = useHash();
	// Dev only: /admin/?login shows the login screen even when editing local files.
	const forceLogin = process.env.NODE_ENV !== "production" && new URLSearchParams(location.search).has("login");
	const [backend, setBackend] = useState(() => (forceLogin ? null : getBackend()));
	const [expired, setExpired] = useState(false);
	const [posts, setPosts] = useState(null);
	const [siteData, setSiteData] = useState({ tags: [], themes: {} });
	const [loadError, setLoadError] = useState(null);
	const [toastMsg, setToastMsg] = useState(null);

	const toast = useCallback((msg) => {
		setToastMsg(msg);
		clearTimeout(toast.t);
		toast.t = setTimeout(() => setToastMsg(null), 4500);
	}, []);

	useEffect(() => { if (backend) backend.onExpired = () => setExpired(true); }, [backend]);

	const refresh = useCallback(async () => {
		if (!backend) return;
		try {
			const files = await backend.listPosts();
			setPosts(files.map(summarise));
			setLoadError(null);
		} catch (err) { setLoadError(err.message); }
	}, [backend]);

	useEffect(() => { refresh(); }, [refresh]);

	// Themes come straight from _data/themes.json, so edits show up without a site rebuild.
	const [themes, setThemes] = useState(null);
	const themesSha = useRef(null);
	useEffect(() => {
		if (!backend) return;
		backend.readFile("_data/themes.json")
			.then((f) => { themesSha.current = f.sha; setThemes(JSON.parse(f.content)); })
			.catch(() => {});
	}, [backend]);
	const saveThemes = useCallback(async (next, message) => {
		const res = await backend.writeFile("_data/themes.json", formatThemes(next), themesSha.current, message);
		themesSha.current = res.sha;
		setThemes(next);
	}, [backend]);
	const saveTheme = useCallback(async (name, theme) => {
		const base = slugKey(name);
		let key = base;
		for (let n = 2; themes?.[key]; n++) key = `${base}-${n}`;
		const { name: _ignored, ...colours } = theme;
		try {
			await saveThemes({ ...themes, [key]: { name, ...colours } }, `Themes: Add ${name}`);
			toast(`Saved “${name}” as a theme.`);
			return key;
		} catch (err) {
			toast(`Couldn’t save the theme: ${err.message}`);
			throw err;
		}
	}, [themes, saveThemes]);
	useEffect(() => {
		fetch("/admin/site-data.json").then((r) => r.json()).then(setSiteData).catch(() => {});
	}, []);

	if (!backend) return <Login onLogin={setBackend} />;

	// Tags from the site plus any used in posts (drafts included).
	const tagCounts = new Map(siteData.tags.map((t) => [t.name, t.count]));
	for (const p of posts || []) for (const t of p.tags) if (!tagCounts.has(t)) tagCounts.set(t, 1);
	const data = { ...siteData, themes: themes || siteData.themes, saveTheme,
		tags: [...tagCounts].map(([name, count]) => ({ name, count })) };

	let screen;
	const m = hash.match(/^#\/post\/([\w-]+)/);
	if (m) screen = <PostEditor key={m[1]} backend={backend} slug={m[1]} siteData={data} onSaved={refresh} toast={toast} />;
	else if (hash.startsWith("#/new")) screen = <PostEditor key="new" backend={backend} siteData={data} onSaved={refresh} toast={toast} />;
	else if (hash.startsWith("#/themes")) screen = <ThemesEditor key={themes ? "ready" : "loading"} themes={themes} posts={posts} saveThemes={saveThemes} toast={toast} />;
	else if (hash.startsWith("#/home")) screen = <HomeEditor backend={backend} toast={toast} />;
	else if (loadError) screen = <div class="center-msg"><p>Couldn’t load posts: {loadError}</p><button class="btn" onClick={refresh}>Try again</button></div>;
	else if (!posts) screen = <div class="center-msg"><p class="muted">Loading posts…</p></div>;
	else screen = <PostsList posts={posts} backendLabel={backend.label}
		onLogout={isLocal ? null : () => { logout(); setBackend(null); }} />;

	return (
		<>
			{/* The screen stays mounted under an expired login, so unsaved edits survive */}
			<div class="screen" inert={expired}>{screen}</div>
			{expired ? (
				<div class="login-overlay" role="dialog" aria-modal="true" aria-label="Log in again">
					<Login onLogin={(b) => { setBackend(b); setExpired(false); }} onDismiss={() => setExpired(false)} />
				</div>
			) : null}
			<div class="toast" role="status" aria-live="polite">{toastMsg ? <span>{toastMsg}</span> : null}</div>
		</>
	);
}

render(<App />, document.getElementById("app"));
