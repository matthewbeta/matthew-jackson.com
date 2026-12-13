import { render } from "preact";
import { createPortal } from "preact/compat";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import { Placeholder } from "@tiptap/extensions";
import { BubbleMenu } from "@tiptap/extension-bubble-menu";
import { Markdown } from "@tiptap/markdown";
import { Icon } from "./util.jsx";

// Extensions that decide what the editor can hold (and so what survives a save).
export function baseExtensions() {
	return [
		StarterKit.configure({
			heading: { levels: [2, 3, 4] },
			underline: false,
			link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
		}),
		Image,
		Placeholder.configure({ placeholder: "Tell your story…" }),
		Markdown,
	];
}

// Dev only: run Markdown through the editor and back, to check nothing is lost.
if (process.env.NODE_ENV !== "production") {
	window.__roundtrip = (md) => {
		const ed = new Editor({ extensions: baseExtensions(), content: md, contentType: "markdown" });
		const out = ed.getMarkdown();
		ed.destroy();
		return out;
	};
}

// Room to keep around the cursor when scrolling to it. The bottom grows with the
// keyboard, because the post carries on behind it and Safari's floating bars.
const cursorRoom = { top: 16, right: 0, bottom: 16, left: 0 };

const isTouch = () => window.matchMedia("(max-width: 799px), (pointer: coarse)").matches;

// Formatting buttons, shared by the desktop bubble and the phone toolbar.
function FormatButtons({ editor, onPickImage, compact }) {
	const [linkMode, setLinkMode] = useState(false);
	const [url, setUrl] = useState("");
	const inputRef = useRef();
	useEffect(() => { if (linkMode) inputRef.current?.focus(); }, [linkMode]);

	if (editor.isActive("image")) {
		const alt = editor.getAttributes("image").alt || "";
		return (
			<div class="fmt-row">
				<label class="fmt-field">
					<span>Alt text</span>
					<input value={alt} placeholder="Describe the image"
						onInput={(e) => editor.chain().updateAttributes("image", { alt: e.currentTarget.value }).run()} />
				</label>
			</div>
		);
	}

	if (linkMode) {
		const apply = (e) => {
			e.preventDefault();
			const href = url.trim();
			const chain = editor.chain().focus().extendMarkRange("link");
			(href ? chain.setLink({ href }) : chain.unsetLink()).run();
			setLinkMode(false);
		};
		return (
			<form class="fmt-row" onSubmit={apply}>
				<label class="fmt-field">
					<span class="vh">Link address</span>
					<input ref={inputRef} type="url" inputMode="url" placeholder="Paste a link" value={url}
						onInput={(e) => setUrl(e.currentTarget.value)}
						onKeyDown={(e) => e.key === "Escape" && setLinkMode(false)} />
				</label>
				<button type="submit" class="fmt-btn fmt-text">Done</button>
			</form>
		);
	}

	const btn = (label, active, run, content) => (
		<button type="button" class={`fmt-btn${active ? " is-active" : ""}`} aria-label={label} aria-pressed={active}
			onMouseDown={(e) => e.preventDefault()} onClick={run}>{content}</button>
	);
	const c = () => editor.chain().focus();
	return (
		<div class="fmt-row">
			{btn("Heading", editor.isActive("heading"), () => c().toggleHeading({ level: 2 }).run(), <b class="fmt-h">H</b>)}
			{btn("Bold", editor.isActive("bold"), () => c().toggleBold().run(), <b>B</b>)}
			{btn("Italic", editor.isActive("italic"), () => c().toggleItalic().run(), <i class="fmt-i">i</i>)}
			{btn("Link", editor.isActive("link"), () => {
				if (editor.isActive("link")) return c().extendMarkRange("link").unsetLink().run();
				setUrl(""); setLinkMode(true);
			}, <Icon name="link" />)}
			{compact ? null : <span class="fmt-sep" />}
			{btn("Quote", editor.isActive("blockquote"), () => c().toggleBlockquote().run(), <Icon name="quote" />)}
			{compact
				? btn("List", editor.isActive("bulletList"), () => c().toggleBulletList().run(), <Icon name="list" />)
				: btn("Inline code", editor.isActive("code"), () => c().toggleCode().run(), <Icon name="code" />)}
			{compact ? btn("Add photo", false, onPickImage, <Icon name="image" />) : null}
		</div>
	);
}

export function BodyEditor({ initial, mode, onChange, onImage, apiRef, themeStyle, toolbarSlot, saveButton }) {
	const wrapRef = useRef();
	const mountRef = useRef();
	const fileRef = useRef();
	const textRef = useRef();
	const [editor, setEditor] = useState(null);
	const [tick, setTick] = useState(0);
	const [inserter, setInserter] = useState(null);
	const [menuOpen, setMenuOpen] = useState(false);
	const [focused, setFocused] = useState(false);

	const pickImage = () => fileRef.current?.click();

	// Create the Tiptap editor (visual mode only).
	useEffect(() => {
		if (mode !== "visual") return;
		// The bubble gets its own layer: Tiptap hides it on blur unless focus moved
		// inside the bubble's parent, so that parent must not be the whole page.
		const layer = document.body.appendChild(document.createElement("div"));
		const bubbleEl = document.createElement("div");
		bubbleEl.className = "bubble";
		const ed = new Editor({
			element: mountRef.current,
			extensions: [
				...baseExtensions(),
				BubbleMenu.configure({
					element: bubbleEl,
					appendTo: () => layer,
					options: { strategy: "fixed", placement: "top", offset: 10, scrollTarget: wrapRef.current.closest(".editor-surface") || window },
					shouldShow: ({ editor: e, state }) => !isTouch() && e.isFocused && !state.selection.empty,
				}),
			],
			content: initial,
			contentType: "markdown",
			editorProps: { attributes: { class: "prose", "aria-label": "Post body" }, scrollMargin: cursorRoom, scrollThreshold: cursorRoom },
			onUpdate: () => onChange(),
			onTransaction: () => setTick((t) => t + 1),
			onFocus: () => setFocused(true),
			// Keep the phone toolbar while its own link or alt text field is in use.
			onBlur: ({ event }) => { if (!event?.relatedTarget?.closest?.(".phone-toolbar")) setFocused(false); },
		});
		apiRef.current = { getMarkdown: () => ed.getMarkdown(), focus: () => ed.commands.focus("end") };
		if (process.env.NODE_ENV !== "production") window.__editor = ed;
		setEditor(ed);
		return () => { render(null, bubbleEl); ed.destroy(); layer.remove(); setEditor(null); };
	}, [mode]);

	// Markdown mode exposes the textarea instead.
	useEffect(() => {
		if (mode !== "markdown") return;
		apiRef.current = { getMarkdown: () => textRef.current.value, focus: () => textRef.current.focus() };
		autoGrow(textRef.current);
	}, [mode]);

	// Re-render the bubble menu contents (it lives outside Preact's tree because Tiptap positions it).
	useEffect(() => {
		if (!editor) return;
		const el = editor.extensionManager.extensions.find((x) => x.name === "bubbleMenu").options.element;
		render(<FormatButtons editor={editor} onPickImage={pickImage} />, el);
	}, [editor, tick]);

	// "+" inserter beside an empty paragraph (desktop).
	useLayoutEffect(() => {
		if (!editor || isTouch()) return setInserter(null);
		const { selection } = editor.state;
		const node = selection.$from.parent;
		const empty = selection.empty && node.type.name === "paragraph" && node.content.size === 0 && selection.$from.depth === 1;
		if (!empty || !editor.isFocused && !menuOpen) { setInserter(null); setMenuOpen(false); return; }
		const coords = editor.view.coordsAtPos(selection.from);
		const box = wrapRef.current.getBoundingClientRect();
		setInserter({ top: coords.top - box.top + (coords.bottom - coords.top) / 2 });
	}, [editor, tick, focused]);

	// When the keyboard opens the editor gets shorter: keep the cursor in view.
	useEffect(() => {
		const vv = window.visualViewport;
		if (!vv || !editor) return;
		const reveal = () => requestAnimationFrame(() => {
			const below = getComputedStyle(document.documentElement).getPropertyValue("--vv-below");
			cursorRoom.bottom = 16 + (parseFloat(below) || 0);
			if (!editor.isDestroyed && editor.isFocused && editor.state.selection.empty) editor.commands.scrollIntoView();
		});
		reveal();
		vv.addEventListener("resize", reveal);
		editor.on("selectionUpdate", reveal);
		return () => {
			vv.removeEventListener("resize", reveal);
			editor.off("selectionUpdate", reveal);
			cursorRoom.bottom = 16;
		};
	}, [editor]);

	const insert = (fn) => { setMenuOpen(false); fn(editor.chain().focus()).run(); };

	const onFile = async (e) => {
		const file = e.currentTarget.files?.[0];
		e.currentTarget.value = "";
		if (!file) return;
		const src = await onImage(file);
		if (mode === "visual") editor.chain().focus().setImage({ src, alt: "" }).run();
		else {
			const t = textRef.current;
			t.setRangeText(`\n![](${src})\n`, t.selectionStart, t.selectionEnd, "end");
			onChange();
		}
	};

	return (
		<div class="body-editor" ref={wrapRef} style={themeStyle}>
			<input ref={fileRef} type="file" accept="image/*" class="vh" tabIndex={-1} onChange={onFile} />
			{mode === "visual" ? (
				<>
					<div ref={mountRef} />
					{inserter ? (
						<div class="inserter" style={{ top: `${inserter.top}px` }}>
							<button type="button" class={`insert-btn${menuOpen ? " is-open" : ""}`} aria-label="Insert block"
								aria-expanded={menuOpen} onMouseDown={(e) => e.preventDefault()} onClick={() => setMenuOpen(!menuOpen)}>
								<Icon name="plus" />
							</button>
							{menuOpen ? (
								<div class="insert-menu" onMouseDown={(e) => e.preventDefault()}>
									<button type="button" onClick={() => { setMenuOpen(false); pickImage(); }}>Image</button>
									<button type="button" onClick={() => insert((c) => c.toggleHeading({ level: 2 }))}>Heading</button>
									<button type="button" onClick={() => insert((c) => c.toggleBlockquote())}>Quote</button>
									<button type="button" onClick={() => insert((c) => c.toggleCodeBlock())}>Code block</button>
									<button type="button" onClick={() => insert((c) => c.setHorizontalRule())}>Divider</button>
								</div>
							) : null}
						</div>
					) : null}
					{editor && focused && toolbarSlot ? createPortal(
						<div class="phone-toolbar" onFocusOut={(e) => {
							const to = e.relatedTarget;
							if (!e.currentTarget.contains(to) && !editor.view.dom.contains(to)) setFocused(false);
						}}>
							<FormatButtons editor={editor} onPickImage={pickImage} compact />
							<button type="button" class="fmt-btn" aria-label="Hide keyboard"
								onMouseDown={(e) => e.preventDefault()} onClick={() => document.activeElement?.blur()}>
								<Icon name="down" />
							</button>
							<button type="button" class="btn btn-small toolbar-save" disabled={saveButton.disabled}
								onMouseDown={(e) => e.preventDefault()} onClick={saveButton.onClick}>{saveButton.label}</button>
						</div>,
						toolbarSlot,
					) : null}
				</>
			) : (
				<textarea ref={textRef} class="markdown-area" aria-label="Post body (Markdown)" defaultValue={initial}
					onInput={(e) => { autoGrow(e.currentTarget); onChange(); }} />
			)}
		</div>
	);
}

export function autoGrow(el) {
	if (!el) return;
	el.style.height = "auto";
	el.style.height = `${el.scrollHeight}px`;
}
