import { parsePost } from "./frontmatter.js";

export const slugify = (s) =>
	s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
		.replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);

export const today = () => new Date().toISOString().slice(0, 10);

export const slugFromPath = (p) => p.replace(/^blog\//, "").replace(/\.md$/, "");

export function summarise(file) {
	const { data } = parsePost(file.content);
	const date = data.date ? String(data.date).slice(0, 10) : "";
	return {
		path: file.path,
		slug: slugFromPath(file.path),
		title: data.title || slugFromPath(file.path),
		snippet: data.snippet || "",
		date,
		draft: !!data.draft,
		theme: typeof data.theme === "string" ? data.theme : null,
		tags: (data.tags || []).filter((t) => t !== "blog"),
	};
}

export function readableDate(iso) {
	if (!iso) return "";
	const d = new Date(`${iso}T00:00:00Z`);
	return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

// Theme helpers: `theme` front matter is a preset name or { light, dark, mid, headingFont }.
export const FONT_STACKS = {
	sans: "-apple-system, BlinkMacSystemFont, 'Helvetica Neue', Helvetica, Arial, sans-serif",
	serif: "-apple-system-ui-serif, ui-serif, 'New York', Georgia, serif",
	mono: "ui-monospace, SFMono-Regular, Monaco, monospace",
};
export function resolveTheme(theme, presets) {
	const t = typeof theme === "string" ? presets?.[theme] : theme;
	return t || {};
}
export function themeVars(theme, presets) {
	const t = resolveTheme(theme, presets);
	return {
		...(t.light && { "--color-light": t.light }),
		...(t.dark && { "--color-dark": t.dark }),
		...(t.mid && { "--color-mid": t.mid }),
		"--heading-font": FONT_STACKS[t.headingFont] || FONT_STACKS.sans,
	};
}

// Body content the visual editor can't round-trip safely, so the post opens as Markdown:
// template tags ({% %}, {{ }}), any HTML tag, or old-style indented code blocks.
export function needsMarkdownMode(body) {
	return /\{%|\{\{/.test(body) || /<\/?[a-z][\w-]*(\s[^>]*)?>/i.test(body) || /\n\n( {4}|\t)\S/.test(body);
}

export function Icon({ name, size = 18 }) {
	const paths = {
		back: <path d="M15 18l-6-6 6-6" />,
		panel: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M15 4v16" /></>,
		sliders: <><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></>,
		link: <><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" /></>,
		quote: <path d="M7 7h4v4H7zM7 11c0 3-1 5-3 6M15 7h4v4h-4zM15 11c0 3-1 5-3 6" />,
		code: <path d="M9 8l-4 4 4 4M15 8l4 4-4 4" />,
		list: <><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1" /><circle cx="4.5" cy="12" r="1" /><circle cx="4.5" cy="18" r="1" /></>,
		image: <><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="M21 16l-5-5-8 8" /></>,
		plus: <path d="M12 5v14M5 12h14" />,
		down: <path d="M6 9l6 6 6-6" />,
		search: <><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></>,
		close: <path d="M6 6l12 12M18 6L6 18" />,
		external: <path d="M10 6H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4M14 4h6v6M10 14L20 4" />,
	};
	return (
		<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
			stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{paths[name]}</svg>
	);
}
