import { useMemo, useRef, useState } from "preact/hooks";
import { Icon, FONT_STACKS, resolveTheme } from "./util.jsx";

export const DEFAULT_COLOURS = { light: "#f9f8f7", dark: "#201C24", mid: "#80797b" };

// <input type="color"> only takes #rrggbb, so normalise any CSS colour.
export function toHex(value) {
	const ctx = toHex.ctx || (toHex.ctx = document.createElement("canvas").getContext("2d"));
	ctx.fillStyle = "#000000";
	ctx.fillStyle = value || "#000000";
	const out = ctx.fillStyle;
	if (out.startsWith("#")) return out;
	const m = out.match(/\d+/g);
	return m ? `#${m.slice(0, 3).map((n) => (+n).toString(16).padStart(2, "0")).join("")}` : "#000000";
}

function TagInput({ tags, allTags, onChange }) {
	const [text, setText] = useState("");
	const [focus, setFocus] = useState(false);
	const inputRef = useRef();
	const q = text.trim().toLowerCase();
	const suggestions = useMemo(() => {
		const pool = allTags.filter((t) => !tags.includes(t.name));
		return (q ? pool.filter((t) => t.name.includes(q)) : pool).slice(0, q ? 6 : 5);
	}, [q, tags, allTags]);
	const add = (name) => {
		const tag = name.trim().toLowerCase().replace(/,/g, "");
		if (tag && !tags.includes(tag)) onChange([...tags, tag]);
		setText("");
		inputRef.current?.focus();
	};
	const exact = allTags.some((t) => t.name === q) || tags.includes(q);
	return (
		<div class="field">
			<label class="label" for="tags-input">Tags</label>
			<div class={`chips-box${focus ? " is-focused" : ""}`} onClick={() => inputRef.current?.focus()}>
				{tags.map((t) => (
					<span class="chip" key={t}>
						{t}
						<button type="button" aria-label={`Remove ${t}`} onClick={() => onChange(tags.filter((x) => x !== t))}>
							<Icon name="close" size={12} />
						</button>
					</span>
				))}
				<input id="tags-input" ref={inputRef} value={text} placeholder={tags.length ? "" : "Add a tag"}
					autocomplete="off" autocapitalize="none"
					onFocus={() => setFocus(true)} onBlur={() => setTimeout(() => setFocus(false), 150)}
					onInput={(e) => setText(e.currentTarget.value)}
					onKeyDown={(e) => {
						if ((e.key === "Enter" || e.key === ",") && q) { e.preventDefault(); add(q); }
						if (e.key === "Backspace" && !text && tags.length) onChange(tags.slice(0, -1));
					}} />
			</div>
			{q && focus ? (
				<div class="suggest" role="listbox">
					{suggestions.map((t) => (
						<button type="button" role="option" key={t.name} onMouseDown={(e) => e.preventDefault()} onClick={() => add(t.name)}>
							<span>{t.name}</span><span class="muted small">{t.count} {t.count === 1 ? "post" : "posts"}</span>
						</button>
					))}
					{!exact ? (
						<button type="button" role="option" onMouseDown={(e) => e.preventDefault()} onClick={() => add(q)}>
							<span>Add “{q}”</span><span class="muted small">new tag</span>
						</button>
					) : null}
				</div>
			) : suggestions.length ? (
				<div class="quick-tags">
					<span class="muted small">Popular:</span>
					{suggestions.map((t) => (
						<button type="button" class="chip chip-add" key={t.name} onClick={() => add(t.name)}>+ {t.name}</button>
					))}
				</div>
			) : null}
		</div>
	);
}

// Colour and heading-font controls for one theme, shared by post settings and the Themes screen.
export function ThemeFields({ theme, onChange }) {
	const font = theme.headingFont || "sans";
	const fixed = !!theme.fixed;
	const fields = fixed
		? [["light", "Background"], ["dark", "Text"], ["mid", "Muted"]]
		: [["light", "Light"], ["dark", "Dark"], ["mid", "Muted"]];
	return (
		<div class="custom-theme">
			<label class="check-row">
				<input type="checkbox" checked={fixed} onChange={(e) => onChange({ fixed: e.currentTarget.checked || undefined })} />
				<span>Same in light and dark mode</span>
			</label>
			<div class="colour-grid">
				{fields.map(([k, l]) => (
					<label class="colour" key={k}>
						<span class="muted small">{l}</span>
						<span class="colour-input">
							<input type="color" value={toHex(theme[k])} aria-label={`${l} colour`}
								onInput={(e) => onChange({ [k]: e.currentTarget.value })} />
							<input type="text" value={theme[k] || ""} spellcheck={false} aria-label={`${l} colour value`}
								onChange={(e) => onChange({ [k]: e.currentTarget.value })} />
						</span>
					</label>
				))}
			</div>
			<div class="segmented" role="radiogroup" aria-label="Heading font">
				{["sans", "serif", "mono"].map((f) => (
					<button type="button" key={f} role="radio" aria-checked={font === f}
						class={font === f ? "is-selected" : ""}
						style={{ fontFamily: FONT_STACKS[f] }} onClick={() => onChange({ headingFont: f })}>
						{f === "sans" ? "Sans" : f === "serif" ? "Serif" : "Mono"}
					</button>
				))}
			</div>
			<div class="theme-hint">
				<p class="muted small">{fixed
					? "Readers see these colours whether their device is in light or dark mode."
					: "In light mode, Light is the background and Dark is the text. Dark mode swaps them."}</p>
				<button type="button" class="btn btn-quiet btn-small" onClick={() => onChange({ light: theme.dark, dark: theme.light })}>
					⇄ Swap {fixed ? "background and text" : "light and dark"}
				</button>
			</div>
		</div>
	);
}

// Turns a post's custom colours into a named theme other posts can pick.
function SaveAsTheme({ theme, onSave, onSaved }) {
	const [name, setName] = useState(null);
	const [busy, setBusy] = useState(false);
	if (name === null) {
		return <button type="button" class="btn btn-quiet btn-small" onClick={() => setName("")}>Save as a theme…</button>;
	}
	const save = async (e) => {
		e.preventDefault();
		if (!name.trim()) return;
		setBusy(true);
		try { onSaved(await onSave(name.trim(), theme)); setName(null); }
		finally { setBusy(false); }
	};
	return (
		<form class="save-theme" onSubmit={save}>
			<input placeholder="Theme name" value={name} autoFocus aria-label="Theme name"
				onInput={(e) => setName(e.currentTarget.value)} />
			<button type="submit" class="btn btn-primary btn-small" disabled={busy || !name.trim()}>{busy ? "Saving…" : "Save"}</button>
			<button type="button" class="btn btn-quiet btn-small" onClick={() => setName(null)}>Cancel</button>
		</form>
	);
}

function ThemePicker({ theme, presets, onChange, onSaveTheme }) {
	const isCustom = theme && typeof theme === "object";
	const current = resolveTheme(theme, presets);
	const presetList = Object.entries(presets || {});
	const choose = (key) => onChange(key === "default" ? null : key);
	const custom = isCustom ? theme : null;
	const startCustom = () => {
		if (isCustom) return;
		onChange({ ...DEFAULT_COLOURS, ...current, name: undefined, headingFont: current.headingFont || "sans" });
	};
	const setCustom = (patch) => onChange({ ...custom, ...patch });
	const selectedKey = isCustom ? "custom" : theme || "default";
	const label = isCustom ? "Custom colours" : presets?.[selectedKey]?.name || "Site default";

	return (
		<div class="field">
			<span class="label" id="theme-label">Theme</span>
			<div class="swatches" role="radiogroup" aria-labelledby="theme-label">
				{presetList.map(([key, t]) => (
					<button type="button" key={key} role="radio" aria-checked={selectedKey === key} aria-label={t.name}
						class={`swatch${t.fixed ? " swatch-fixed" : ""}${selectedKey === key ? " is-selected" : ""}`}
						style={{ "--sw-light": t.light || DEFAULT_COLOURS.light, "--sw-dark": t.dark || DEFAULT_COLOURS.dark,
							fontFamily: FONT_STACKS[t.headingFont] || FONT_STACKS.sans }}
						onClick={() => choose(key)}>Aa</button>
				))}
				<button type="button" role="radio" aria-checked={isCustom} aria-label="Custom colours"
					class={`swatch swatch-custom${isCustom && custom.fixed ? " swatch-fixed" : ""}${isCustom ? " is-selected" : ""}`}
					style={isCustom ? { "--sw-light": custom.light, "--sw-dark": custom.dark, fontFamily: FONT_STACKS[custom.headingFont] } : null}
					onClick={startCustom}>{isCustom ? "Aa" : <Icon name="plus" />}</button>
			</div>
			<span class="small">{label}</span>
			{isCustom ? (
				<>
					<ThemeFields theme={custom} onChange={setCustom} />
					{onSaveTheme ? <SaveAsTheme theme={custom} onSave={onSaveTheme} onSaved={(key) => onChange(key)} /> : null}
				</>
			) : null}
		</div>
	);
}

export function Settings({ post, set, allTags, presets, onSaveTheme, isNew, wasPublished, onClose, onDelete, mode, onSwitchMode, viewUrl }) {
	return (
		<aside class="settings" aria-label="Post settings">
			<div class="sheet-handle" aria-hidden="true" />
			<div class="settings-head">
				<h2>Post settings</h2>
				<button type="button" class="btn btn-quiet settings-done" onClick={onClose}>Done</button>
			</div>
			<div class="settings-body">
				{/* Phones only: these sit in the top bar on wider screens */}
				<div class="settings-actions show-narrow">
					<button type="button" class="btn" onClick={onSwitchMode}>
						{mode === "visual" ? "Edit as Markdown" : "Visual editor"}
					</button>
					{viewUrl ? (
						<a class="btn" href={viewUrl} target="_blank" rel="noopener">View post <Icon name="external" size={14} /></a>
					) : null}
				</div>

				<div class="field">
					<label class="label" for="slug">URL</label>
					<div class="input-affix">
						<span>/blog/</span>
						<input id="slug" value={post.slug} autocapitalize="none" spellcheck={false}
							onInput={(e) => set({ slug: e.currentTarget.value, slugTouched: true })} />
					</div>
					{wasPublished && post.slug !== post.originalSlug ? (
						<span class="small warn">Changing the URL breaks existing links to this post.</span>
					) : null}
				</div>

				<div class="field">
					<div class="label-row">
						<label class="label" for="snippet">Snippet</label>
						<span class={`small ${post.snippet.length > 160 ? "warn" : "muted"}`}>{post.snippet.length} / 160</span>
					</div>
					<textarea id="snippet" rows={2} value={post.snippet} onInput={(e) => set({ snippet: e.currentTarget.value })} />
					<span class="muted small">Shown on the home page and used as the meta description.</span>
				</div>

				<TagInput tags={post.tags} allTags={allTags} onChange={(tags) => set({ tags })} />

				<ThemePicker theme={post.theme} presets={presets} onSaveTheme={onSaveTheme} onChange={(theme) => set({ theme })} />

				<div class="rows">
					<details>
						<summary><span>Date and direct link</span><span class="muted">{post.date} ›</span></summary>
						<div class="details-body">
							<label class="field">
								<span class="label">Date</span>
								<input type="date" value={post.date} onInput={(e) => set({ date: e.currentTarget.value })} />
							</label>
							<label class="field">
								<span class="label">Direct link</span>
								<input type="url" inputMode="url" placeholder="https://… (for link posts)" value={post.link}
									onInput={(e) => set({ link: e.currentTarget.value })} />
							</label>
						</div>
					</details>
					<details>
						<summary><span>Advanced CSS</span><span class="muted">{post.css.trim() ? "Custom ›" : "None ›"}</span></summary>
						<div class="details-body">
							<textarea class="code" rows={6} spellcheck={false} value={post.css}
								placeholder={"h2 {\n  font-family: var(--font-mono);\n}"}
								onInput={(e) => set({ css: e.currentTarget.value })} />
							<span class="muted small">Added to this post’s page only. It shows on the live post, not in this editor.</span>
						</div>
					</details>
					{!isNew ? (
						<details>
							<summary><span>Delete post</span><span class="muted">›</span></summary>
							<div class="details-body">
								<p class="small">This removes the post’s file from the site. You can get it back from the repo’s history.</p>
								<button type="button" class="btn btn-danger" onClick={onDelete}>Delete this post</button>
							</div>
						</details>
					) : null}
				</div>
			</div>
		</aside>
	);
}
