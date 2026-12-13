import { useEffect, useState } from "preact/hooks";
import { Icon } from "./util.jsx";
import { autoGrow } from "./BodyEditor.jsx";

const FIELDS = [
	["heading", "Page heading", "input"],
	["intro", "Intro", "textarea", "Markdown works here: **bold**, _italic_ and [links](https://…)."],
	["latestPostsHeading", "Latest posts heading", "input"],
	["allPostsLinkText", "“All posts” link text", "input"],
];

export function HomeEditor({ backend, toast }) {
	const [data, setData] = useState(null);
	const [sha, setSha] = useState(null);
	const [dirty, setDirty] = useState(false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState(null);

	useEffect(() => {
		if (data) return; // logged in again: keep what's being edited
		setError(null);
		backend.readFile("_data/home.json")
			.then((f) => { setData(JSON.parse(f.content)); setSha(f.sha); })
			.catch((err) => setError(err.message));
	}, [backend]);

	const save = async () => {
		setSaving(true);
		try {
			const res = await backend.writeFile("_data/home.json", JSON.stringify(data, null, 2) + "\n", sha, "Update home page copy");
			setSha(res.sha);
			setDirty(false);
			toast("Saved. The site updates in about a minute.");
		} catch (err) {
			toast(`Couldn’t save: ${err.message}`);
		} finally { setSaving(false); }
	};

	if (error) return <div class="center-msg"><p>Couldn’t load the home page copy: {error}</p><a class="btn" href="#/">Back</a></div>;
	if (!data) return <div class="center-msg"><p class="muted">Loading…</p></div>;

	return (
		<div class="list-screen">
			<header class="topbar">
				<div class="topbar-left">
					<a class="back" href="#/"><Icon name="back" /><span>Posts</span></a>
					<span class="status">{dirty ? "Unsaved changes" : ""}</span>
				</div>
				<div class="topbar-actions">
					<button type="button" class="btn btn-primary" disabled={!dirty || saving} onClick={save}>
						{saving ? "Saving…" : "Save"}
					</button>
				</div>
			</header>
			<div class="rainbow" />
			<main class="list-main home-form">
				<h1>Home page</h1>
				{FIELDS.map(([key, label, kind, hint]) => (
					<div class="field" key={key}>
						<label class="label" for={`home-${key}`}>{label}</label>
						{kind === "textarea" ? (
							<textarea id={`home-${key}`} rows={3} value={data[key] || ""} ref={autoGrow}
								onInput={(e) => { autoGrow(e.currentTarget); setData({ ...data, [key]: e.currentTarget.value }); setDirty(true); }} />
						) : (
							<input id={`home-${key}`} value={data[key] || ""}
								onInput={(e) => { setData({ ...data, [key]: e.currentTarget.value }); setDirty(true); }} />
						)}
						{hint ? <span class="muted small">{hint}</span> : null}
					</div>
				))}
			</main>
		</div>
	);
}
