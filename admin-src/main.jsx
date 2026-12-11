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

function Login({ onLogin }) {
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
			<div class="rainbow" />
			<div class="login-card">
				<h1>Matthew Jackson</h1>
				<p class="muted">Write and edit posts.</p>
				<button type="button" class="btn btn-primary btn-large" disabled={busy} onClick={go}>
					{busy ? "Waiting for GitHub…" : "Log in with GitHub"}
				</button>
				{error ? <p class="warn small" role="alert">{error}</p> : null}
			</div>
		</div>
	);
}

function App() {
	const hash = useHash();
	const [backend, setBackend] = useState(getBackend);
	const [posts, setPosts] = useState(null);
	const [siteData, setSiteData] = useState({ tags: [], themes: {} });
	const [loadError, setLoadError] = useState(null);
	const [toastMsg, setToastMsg] = useState(null);

	const toast = useCallback((msg) => {
		setToastMsg(msg);
		clearTimeout(toast.t);
		toast.t = setTimeout(() => setToastMsg(null), 4500);
	}, []);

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
			{screen}
			<div class="toast" role="status" aria-live="polite">{toastMsg ? <span>{toastMsg}</span> : null}</div>
		</>
	);
}

render(<App />, document.getElementById("app"));
