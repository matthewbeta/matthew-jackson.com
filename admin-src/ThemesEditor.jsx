import { useState } from "preact/hooks";
import { Icon, FONT_STACKS } from "./util.jsx";
import { ThemeFields, DEFAULT_COLOURS } from "./Settings.jsx";

// Theme presets live in _data/themes.json. A post picks one with `theme: <key>`.
// Keys never change once saved (renaming only changes the display name), so posts
// keep their theme. Deleting a theme a post still uses sends that post back to the
// site's default colours.

// The site swaps the two colours in dark mode, so show both.
function ThemePreview({ theme }) {
	const t = { ...DEFAULT_COLOURS, ...theme };
	const font = FONT_STACKS[t.headingFont] || FONT_STACKS.sans;
	const pane = (mode, bg, fg) => (
		<div class="theme-preview-pane" style={{ background: bg, color: fg }}>
			<span class="theme-preview-mode" style={{ color: t.mid }}>{mode}</span>
			<strong style={{ fontFamily: font }}>{theme.name || "Untitled"}</strong>
			<span style={{ color: t.mid }}>18 Feb 2021</span>
			<p>The quick brown fox jumps over the lazy dog.</p>
		</div>
	);
	return (
		<div class={`theme-preview${t.fixed ? " is-fixed" : ""}`}>
			<div class="theme-preview-rainbow" />
			{t.fixed ? pane("Light and dark mode", t.light, t.dark) : (
				<>
					{pane("Light mode", t.light, t.dark)}
					{pane("Dark mode", t.dark, t.light)}
				</>
			)}
		</div>
	);
}

export function ThemesEditor({ themes, posts, saveThemes, toast }) {
	// [key, theme] pairs; new themes get a key when saved.
	const [list, setList] = useState(() => Object.entries(themes || {}));
	const [dirty, setDirty] = useState(false);
	const [saving, setSaving] = useState(false);

	if (!themes) return <div class="center-msg"><p class="muted">Loading…</p></div>;

	const usage = (key) => (posts || []).filter((p) => key && p.theme === key);
	const update = (i, patch) => {
		setList((l) => l.map((entry, j) => (j === i ? [entry[0], { ...entry[1], ...patch }] : entry)));
		setDirty(true);
	};
	const add = () => {
		setList((l) => [...l, [null, { name: "", ...DEFAULT_COLOURS, headingFont: "sans" }]]);
		setDirty(true);
		requestAnimationFrame(() => document.querySelector(".theme-card:last-of-type input")?.focus());
	};
	const remove = (i) => {
		const [key, theme] = list[i];
		const used = usage(key);
		if (used.length && !confirm(`${used.length === 1 ? "1 post uses" : `${used.length} posts use`} “${theme.name}”. ` +
			"Delete it anyway? Those posts will go back to the site’s default colours.")) return;
		setList(list.filter((_, j) => j !== i));
		setDirty(true);
	};

	const save = async () => {
		if (list.some(([, t]) => !t.name?.trim())) { toast("Every theme needs a name."); return; }
		const next = {};
		for (const [key, t] of list) {
			let k = key;
			if (!k) {
				const base = slugKey(t.name);
				k = base;
				for (let n = 2; next[k] || themes[k]; n++) k = `${base}-${n}`;
			}
			next[k] = { ...t, name: t.name.trim() };
		}
		const added = list.filter(([k]) => !k).map(([, t]) => t.name.trim());
		const removed = Object.keys(themes).filter((k) => !(k in next)).map((k) => themes[k].name);
		const message = [added.length && `Add ${added.join(", ")}`, removed.length && `delete ${removed.join(", ")}`]
			.filter(Boolean).join(", ") || "Update";
		setSaving(true);
		try {
			await saveThemes(next, `Themes: ${message.charAt(0).toUpperCase()}${message.slice(1)}`);
			setList(Object.entries(next));
			setDirty(false);
			toast("Themes saved. The site updates in about a minute.");
		} catch (err) {
			toast(`Couldn’t save: ${err.message}`);
		} finally { setSaving(false); }
	};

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
			<main class="list-main">
				<div class="list-head">
					<h1>Themes</h1>
					<p class="muted">Colour sets any post can pick in its settings. Each one has a light and a dark colour, and they swap places when a reader’s device is in dark mode.</p>
				</div>
				<div class="theme-list">
					{list.map(([key, theme], i) => {
						const used = usage(key).length;
						const isDefault = key === "default";
						return (
							<section class="theme-card" key={key || `new-${i}`}>
								<ThemePreview theme={theme} />
								{isDefault ? (
									<p class="muted small">The site’s own colours, set in <code>assets/style.css</code>. Posts without a theme use these.</p>
								) : (
									<>
										<div class="field">
											<label class="label" for={`theme-name-${i}`}>Name</label>
											<input id={`theme-name-${i}`} value={theme.name} placeholder="e.g. Sunset"
												onInput={(e) => update(i, { name: e.currentTarget.value })} />
										</div>
										<ThemeFields theme={theme} onChange={(patch) => update(i, patch)} />
										<div class="theme-card-foot">
											<span class="muted small">
												{!key ? "New, not saved yet" : used ? `Used by ${used} post${used === 1 ? "" : "s"}` : "Not used by any posts"}
											</span>
											<button type="button" class="btn btn-quiet btn-small btn-danger-text" onClick={() => remove(i)}>Delete</button>
										</div>
									</>
								)}
							</section>
						);
					})}
					<button type="button" class="theme-add" onClick={add}><Icon name="plus" /><span>New theme</span></button>
				</div>
			</main>
		</div>
	);
}

export const slugKey = (name) =>
	name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "theme";

// One theme per line, matching how the file is written by hand.
export function formatThemes(themes) {
	const lines = Object.entries(themes).map(([key, t]) => {
		const fields = Object.entries(t).filter(([, v]) => v !== undefined && v !== null && v !== "")
			.map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`);
		return `  ${JSON.stringify(key)}: { ${fields.join(", ")} }`;
	});
	return `{\n${lines.join(",\n")}\n}\n`;
}
