import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { Scalar } from "yaml";
import { parsePost, serializePost, setField, newPostDoc } from "./frontmatter.js";
import { BodyEditor, autoGrow } from "./BodyEditor.jsx";
import { Settings } from "./Settings.jsx";
import { Icon, slugify, today, themeVars, resolveTheme, needsMarkdownMode, readableDate } from "./util.jsx";

const AUTOSAVE = (key) => `admin:autosave:${key}`;
const wide = () => window.matchMedia("(min-width: 800px)").matches;

function blankPost() {
	return { title: "", slug: "", originalSlug: "", slugTouched: false, snippet: "", tags: [], theme: null,
		date: today(), link: "", css: "", draft: true };
}

function fieldsFrom(data, slug) {
	return {
		title: data.title || "", slug, originalSlug: slug, slugTouched: true,
		snippet: data.snippet || "", tags: (data.tags || []).filter((t) => t !== "blog").map(String),
		theme: data.theme || null, date: data.date ? String(data.date).slice(0, 10) : today(),
		link: data.link || "", css: data.css || "", draft: !!data.draft,
	};
}

// Shrink big photos (phone cameras) before they're committed.
async function prepareImage(file) {
	const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
	const raw = new Uint8Array(await file.arrayBuffer());
	if (file.type === "image/gif" || (file.size < 600_000 && /^(jpe?g|png|webp)$/.test(ext))) return { bytes: raw, ext: ext === "jpeg" ? "jpg" : ext };
	try {
		const bmp = await createImageBitmap(file);
		const scale = Math.min(1, 2000 / bmp.width);
		const canvas = document.createElement("canvas");
		canvas.width = Math.round(bmp.width * scale);
		canvas.height = Math.round(bmp.height * scale);
		canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height);
		const blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.85));
		return { bytes: new Uint8Array(await blob.arrayBuffer()), ext: "jpg" };
	} catch {
		return { bytes: raw, ext };
	}
}

function timeAgo(ts, now) {
	const s = Math.max(0, Math.round((now - ts) / 1000));
	if (s < 10) return "just now";
	if (s < 60) return `${s}s ago`;
	if (s < 3600) return `${Math.round(s / 60)} min ago`;
	return new Date(ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

// iOS lays the page out as if the keyboard weren't there, then slides it around.
// While the keyboard is open, pin the editor to the part of the screen that's left
// (see .keyboard-open in admin.css).
function useKeyboardFit() {
	useEffect(() => {
		const vv = window.visualViewport;
		if (!vv) return;
		const root = document.documentElement;
		const clear = () => {
			root.classList.remove("keyboard-open");
			root.style.removeProperty("--vv-top");
			root.style.removeProperty("--vv-height");
			root.style.removeProperty("--vv-below");
		};
		const update = () => {
			const open = Math.abs(vv.scale - 1) < 0.01 && root.clientHeight - vv.height > 120;
			if (!open) return clear();
			root.style.setProperty("--vv-top", `${vv.offsetTop}px`);
			root.style.setProperty("--vv-height", `${vv.height}px`);
			// Covered by the keyboard and Safari's floating bars
			root.style.setProperty("--vv-below", `${root.clientHeight - vv.height}px`);
			root.classList.add("keyboard-open");
		};
		update();
		vv.addEventListener("resize", update);
		vv.addEventListener("scroll", update);
		return () => { vv.removeEventListener("resize", update); vv.removeEventListener("scroll", update); clear(); };
	}, []);
}

export function PostEditor({ backend, slug, siteData, onSaved, toast }) {
	const isNewRoute = !slug;
	const [post, setPost] = useState(null);
	const [body, setBody] = useState("");
	const [mode, setMode] = useState("visual");
	const [editorKey, setEditorKey] = useState(0);
	const [dirty, setDirty] = useState(false);
	const [saving, setSaving] = useState(false);
	const [savedAt, setSavedAt] = useState(null);
	const [error, setError] = useState(null);
	const [restore, setRestore] = useState(null);
	const [settingsOpen, setSettingsOpen] = useState(() => wide() && localStorage.getItem("admin:settings") !== "closed");
	const [now, setNow] = useState(Date.now());
	const [toolbarSlot, setToolbarSlot] = useState(null);
	useKeyboardFit();
	const docRef = useRef(null);
	const shaRef = useRef(null);
	const apiRef = useRef(null);
	const pending = useRef(new Map());
	const titleRef = useRef();
	const isNew = !shaRef.current;
	const wasPublished = !isNew && post && !post.wasDraft;

	// Load the post (or start a new one).
	useEffect(() => {
		if (post) return; // logged in again: keep what's being edited
		setError(null);
		let cancelled = false;
		(async () => {
			try {
				let fields, text, mdMode;
				if (isNewRoute) {
					docRef.current = newPostDoc();
					shaRef.current = null;
					fields = blankPost();
					text = "";
				} else {
					const file = await backend.readFile(`blog/${slug}.md`);
					const parsed = parsePost(file.content);
					docRef.current = parsed.doc;
					shaRef.current = file.sha;
					fields = fieldsFrom(parsed.data, slug);
					text = parsed.body;
				}
				mdMode = needsMarkdownMode(text) ? "markdown" : "visual";
				if (cancelled) return;
				setPost({ ...fields, wasDraft: fields.draft });
				setBody(text);
				setMode(mdMode);
				setEditorKey((k) => k + 1);
				const saved = JSON.parse(localStorage.getItem(AUTOSAVE(isNewRoute ? "new" : slug)) || "null");
				if (saved && (saved.body !== text || JSON.stringify(saved.fields) !== JSON.stringify(fields))) setRestore(saved);
			} catch (err) {
				if (!cancelled) setError(err.message);
			}
		})();
		return () => { cancelled = true; };
	}, [slug, backend]);

	useEffect(() => { const t = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(t); }, []);
	useEffect(() => { autoGrow(titleRef.current); }, [post?.title, editorKey]);

	// Keep a copy of unsaved work in this browser.
	const keepCopy = () => {
		const { wasDraft, ...fields } = post;
		localStorage.setItem(AUTOSAVE(isNew ? "new" : post.originalSlug),
			JSON.stringify({ fields, body: apiRef.current?.getMarkdown() ?? body, at: Date.now() }));
	};
	useEffect(() => {
		if (!dirty || !post) return;
		const t = setTimeout(keepCopy, 800);
		return () => clearTimeout(t);
	}, [dirty, post, now]);

	useEffect(() => {
		const warn = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } };
		window.addEventListener("beforeunload", warn);
		return () => window.removeEventListener("beforeunload", warn);
	}, [dirty]);

	useEffect(() => {
		const onKey = (e) => {
			if ((e.metaKey || e.ctrlKey) && e.key === "s") { e.preventDefault(); save({}); }
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	});

	const set = (patch) => {
		setPost((p) => {
			const next = { ...p, ...patch };
			if ("title" in patch && isNew && !p.slugTouched) next.slug = slugify(patch.title);
			if ("slug" in patch) next.slug = slugify(patch.slug) || patch.slug.toLowerCase();
			return next;
		});
		setDirty(true);
	};

	const toggleSettings = () => {
		const open = !settingsOpen;
		setSettingsOpen(open);
		if (wide()) localStorage.setItem("admin:settings", open ? "open" : "closed");
	};

	const switchMode = () => {
		const md = apiRef.current.getMarkdown();
		if (mode === "markdown" && needsMarkdownMode(md) &&
			!confirm("This post has template tags or HTML that the visual editor may not keep. Switch anyway?")) return;
		setBody(md);
		setMode(mode === "visual" ? "markdown" : "visual");
		setEditorKey((k) => k + 1);
	};

	const onImage = async (file) => {
		const { bytes, ext } = await prepareImage(file);
		const url = URL.createObjectURL(new Blob([bytes]));
		const base = slugify(file.name.replace(/\.[^.]+$/, "")) || "image";
		const prefix = post.slug || "post";
		const path = `assets/uploads/${new Date().getFullYear()}/${prefix}-${base}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
		pending.current.set(url, { bytes, path });
		setDirty(true);
		return url;
	};

	const doRestore = () => {
		setPost((p) => ({ ...p, ...restore.fields }));
		setBody(restore.body);
		setMode(needsMarkdownMode(restore.body) ? "markdown" : "visual");
		setEditorKey((k) => k + 1);
		setRestore(null);
		setDirty(true);
	};
	const discardRestore = () => {
		localStorage.removeItem(AUTOSAVE(isNew ? "new" : post.originalSlug));
		setRestore(null);
	};

	async function save({ publish = false } = {}) {
		if (saving || !post) return;
		if (!post.title.trim()) { toast("Give the post a title first."); titleRef.current?.focus(); return; }
		if (!post.slug) { toast("The post needs a URL."); return; }
		setSaving(true);
		try {
			let md = apiRef.current.getMarkdown();
			for (const [url, img] of pending.current) {
				if (!md.includes(url)) continue;
				await backend.writeBinary(img.path, img.bytes, `Add image ${img.path.split("/").pop()} [skip netlify]`);
				md = md.split(url).join(`/${img.path}`);
				pending.current.delete(url);
			}
			const draft = publish ? false : post.draft;
			const doc = docRef.current;
			setField(doc, "title", post.title.trim());
			setField(doc, "snippet", post.snippet.trim());
			setField(doc, "date", post.date);
			setField(doc, "link", post.link.trim());
			setField(doc, "tags", post.tags);
			setField(doc, "theme", post.theme);
			if (post.css.trim()) {
				const css = new Scalar(post.css.trim() + "\n");
				css.type = Scalar.BLOCK_LITERAL;
				doc.set("css", css);
			} else setField(doc, "css", null);
			setField(doc, "draft", draft);
			const content = serializePost(doc, md);
			const path = `blog/${post.slug}.md`;
			const verb = publish ? "Publish" : draft ? "Save draft" : "Update";
			const message = `${verb}: ${post.title.trim()}${draft ? " [skip netlify]" : ""}`;
			const renamed = !isNew && post.slug !== post.originalSlug;
			const res = await backend.writeFile(path, content, renamed ? null : shaRef.current, message);
			if (renamed) await backend.deleteFile(`blog/${post.originalSlug}.md`, shaRef.current, `Rename ${post.originalSlug} to ${post.slug}${draft ? " [skip netlify]" : ""}`);
			localStorage.removeItem(AUTOSAVE(isNew ? "new" : post.originalSlug));
			shaRef.current = res.sha;
			setPost((p) => ({ ...p, draft, wasDraft: draft, originalSlug: p.slug }));
			if (apiRef.current.getMarkdown() !== md && mode === "visual") { setBody(md); setEditorKey((k) => k + 1); }
			setDirty(false);
			setSavedAt(Date.now());
			toast(publish ? "Published. The site updates in about a minute." : draft ? "Draft saved." : "Saved. The site updates in about a minute.");
			onSaved();
			if (isNewRoute || renamed) history.replaceState(null, "", `#/post/${post.slug}`);
		} catch (err) {
			keepCopy();
			toast(/changed|sha|409|does not match/i.test(err.message)
				? "This post was changed somewhere else. Copy your text, then reload to get the latest version."
				: `Couldn’t save: ${err.message}`);
		} finally {
			setSaving(false);
		}
	}

	const onDelete = async () => {
		if (!confirm(`Delete “${post.title}”? This removes it from the site.`)) return;
		try {
			await backend.deleteFile(`blog/${post.originalSlug}.md`, shaRef.current, `Delete post: ${post.title}`);
			localStorage.removeItem(AUTOSAVE(post.originalSlug));
			setDirty(false);
			toast("Post deleted.");
			onSaved();
			location.hash = "#/";
		} catch (err) { toast(`Couldn’t delete: ${err.message}`); }
	};

	const style = useMemo(() => post ? themeVars(post.theme, siteData.themes) : {}, [post?.theme, siteData.themes]);

	if (error) return <div class="center-msg"><p>Couldn’t open this post: {error}</p><a class="btn" href="#/">Back to posts</a></div>;
	if (!post) return <div class="center-msg"><p class="muted">Loading…</p></div>;

	const status = saving ? "Saving…" : dirty ? "Unsaved changes" : savedAt ? `Saved ${timeAgo(savedAt, now)}` : isNew ? "New post" : "";
	const state = post.draft ? "Draft" : "Published";

	return (
		<div class={`editor-screen${settingsOpen ? " settings-open" : ""}`}>
			<header class="topbar">
				<div class="topbar-left">
					<a class="back" href="#/"><Icon name="back" /><span>Posts</span></a>
					<span class="status"><span class="status-state">{state}</span>{status ? ` · ${status}` : ""}</span>
				</div>
				<div class="topbar-actions">
					<button type="button" class="btn btn-quiet hide-narrow" onClick={switchMode}>
						{mode === "visual" ? "Markdown" : "Visual"}
					</button>
					{!post.draft && !isNew ? (
						<a class="btn btn-quiet hide-narrow" href={`/blog/${post.originalSlug}/`} target="_blank" rel="noopener">
							View <Icon name="external" size={14} />
						</a>
					) : null}
					{post.draft ? (
						<button type="button" class="btn" disabled={saving} onClick={() => save({})}>Save draft</button>
					) : null}
					<button type="button" class="btn btn-primary" disabled={saving || (!post.draft && !dirty)}
						onClick={() => save({ publish: post.draft })}>
						{post.draft ? "Publish" : "Update"}
					</button>
					<button type="button" class={`btn btn-icon${settingsOpen ? " is-active" : ""}`}
						aria-label={settingsOpen ? "Hide post settings" : "Show post settings"} aria-expanded={settingsOpen}
						onClick={toggleSettings}>
						<Icon name={wide() ? "panel" : "sliders"} />
					</button>
				</div>
			</header>
			<div ref={setToolbarSlot} />

			<div class="editor-layout">
				<main class={`editor-surface${resolveTheme(post.theme, siteData.themes).fixed ? " is-fixed" : ""}`} style={style}>
					<div class="rainbow" />
					<div class="editor-column">
						{restore ? (
							<div class="banner" role="status">
								<span>You have unsaved changes from {timeAgo(restore.at, now)}.</span>
								<span class="banner-actions">
									<button type="button" class="btn btn-small" onClick={doRestore}>Restore</button>
									<button type="button" class="btn btn-small btn-quiet" onClick={discardRestore}>Discard</button>
								</span>
							</div>
						) : null}
						{mode === "markdown" ? (
							<div class="banner banner-quiet" role="note">
								<span>Editing Markdown.{needsMarkdownMode(body) ? " This post uses template tags or HTML, so it opens here to keep them safe." : ""}</span>
								<button type="button" class="btn btn-small btn-quiet show-narrow" onClick={switchMode}>Visual</button>
							</div>
						) : null}
						<p class="post-date">{readableDate(post.date)}</p>
						<textarea ref={titleRef} class="title-input" rows={1} placeholder="Title" aria-label="Title"
							value={post.title}
							onInput={(e) => { set({ title: e.currentTarget.value.replace(/\n/g, " ") }); autoGrow(e.currentTarget); }}
							onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); apiRef.current?.focus(); } }} />
						<BodyEditor key={editorKey} initial={body} mode={mode} apiRef={apiRef} onImage={onImage} toolbarSlot={toolbarSlot}
							saveButton={{ label: post.draft ? "Save" : "Update", disabled: saving || !dirty, onClick: () => save({}) }}
							onChange={() => setDirty(true)} />
					</div>
				</main>
				{settingsOpen ? (
					<>
						<div class="sheet-backdrop" onClick={toggleSettings} />
						<Settings post={post} set={set} allTags={siteData.tags} presets={siteData.themes} onSaveTheme={siteData.saveTheme} isNew={isNew}
							wasPublished={wasPublished} onClose={toggleSettings} onDelete={onDelete}
							mode={mode} onSwitchMode={() => { switchMode(); toggleSettings(); }}
							viewUrl={!post.draft && !isNew ? `/blog/${post.originalSlug}/` : null} />
					</>
				) : null}
			</div>
		</div>
	);
}
