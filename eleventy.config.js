import syntaxHighlight from "@11ty/eleventy-plugin-syntaxhighlight";
import pluginRss from "@11ty/eleventy-plugin-rss";
import markdownIt from "markdown-it";
import * as esbuild from "esbuild";
import { adminDevApi } from "./admin-dev-api.js";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const md = markdownIt({ html: true });

const HEADING_FONTS = {
	sans: "var(--font-sans)",
	serif: "var(--font-serif)",
	mono: "var(--font-mono)",
};

// Turn a post's `theme` front matter into CSS.
// `theme` is either a preset name from _data/themes.json ("pink")
// or an object: { light, dark, mid, headingFont }.
export function themeCss(theme, presets = {}) {
	const t = typeof theme === "string" ? presets[theme] : theme;
	if (!t) return "";
	const vars = [
		t.light && `--color-light: ${t.light};`,
		t.dark && `--color-dark: ${t.dark};`,
		t.mid && `--color-mid: ${t.mid};`,
		// `fixed: true` keeps the light-mode look in dark mode too (no swap).
		// This <style> comes after style.css, so it overrides its dark-mode swap.
		t.fixed && "--color-bg: var(--color-light); --color-fg: var(--color-dark);",
	].filter(Boolean);
	let out = vars.length ? `:root { ${vars.join(" ")} }\n` : "";
	if (HEADING_FONTS[t.headingFont]) {
		out += `h1, h2, h3, h4, h5, h6 { font-family: ${HEADING_FONTS[t.headingFont]}; }\n`;
	}
	return out;
}

// The frame colour (the text colour) in light and dark mode, for the
// theme-color meta tags that tint the browser bar to match the frame.
export function frameColours(theme, presets = {}) {
	const t = (typeof theme === "string" ? presets[theme] : theme) || {};
	const light = t.light || "#f9f8f7";
	const dark = t.dark || "#201C24";
	return { light: dark, dark: t.fixed ? dark : light };
}

export default function (eleventyConfig) {
	eleventyConfig.addPlugin(syntaxHighlight);
	eleventyConfig.addPlugin(pluginRss);

	// 11ty 3 disables indented code blocks by default; older posts rely on them
	eleventyConfig.amendLibrary("md", (mdLib) => mdLib.enable("code"));

	// 2024-10-01T06:36:51.000Z
	eleventyConfig.addFilter("dateIso", (date) => new Date(date).toISOString());

	// Tuesday, 1 Oct 2024
	eleventyConfig.addFilter("dateReadable", (date) => {
		const d = new Date(date);
		return `${DAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
	});

	// Render a markdown string, e.g. copy from _data/home.json
	eleventyConfig.addFilter("markdown", (str = "") => md.render(str));

	eleventyConfig.addFilter("limit", (arr, limit) => arr.slice(0, limit));

	eleventyConfig.addFilter("themeCss", themeCss);
	eleventyConfig.addFilter("frameColours", frameColours);

	// Every tag used on a blog post (except "blog" itself), for /blog/tags/<tag>/ pages
	eleventyConfig.addCollection("blogTags", (api) => {
		const tags = new Set();
		for (const post of api.getFilteredByTag("blog")) {
			for (const tag of post.data.tags || []) if (tag !== "blog") tags.add(tag);
		}
		return [...tags].sort();
	});

	// Drafts (`draft: true`) show up while running `npm run serve`, but are left
	// out of production builds, feeds and listings.
	eleventyConfig.addPreprocessor("drafts", "md", (data) => {
		if (data.draft && process.env.ELEVENTY_RUN_MODE !== "serve") return false;
	});

	eleventyConfig.addPassthroughCopy("assets");
	eleventyConfig.addPassthroughCopy("manifest.json");
	eleventyConfig.addPassthroughCopy({ _favicons: "/" });
	eleventyConfig.addPassthroughCopy({ _netlify: "/" });

	// Admin editor: a small app bundled with esbuild into /admin
	// admin-src/index.html is copied as-is, not rendered as a page
	eleventyConfig.ignores.add("admin-src/index.html");
	eleventyConfig.addPassthroughCopy({ "admin-src/index.html": "admin/index.html" });
	eleventyConfig.addWatchTarget("admin-src/");
	eleventyConfig.setServerOptions({ middleware: [adminDevApi] });
	eleventyConfig.on("eleventy.before", async ({ directories, runMode }) => {
		await esbuild.build({
			entryPoints: ["admin-src/main.jsx", "admin-src/admin.css"],
			outdir: `${directories.output}admin`,
			bundle: true,
			format: "esm",
			minify: runMode === "build",
			sourcemap: runMode !== "build",
			jsx: "automatic",
			jsxImportSource: "preact",
			define: { "process.env.NODE_ENV": runMode === "build" ? '"production"' : '"development"' },
			logLevel: "warning",
		});
	});
}
