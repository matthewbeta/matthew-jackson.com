import syntaxHighlight from "@11ty/eleventy-plugin-syntaxhighlight";
import pluginRss from "@11ty/eleventy-plugin-rss";
import markdownIt from "markdown-it";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const md = markdownIt({ html: true });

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

	eleventyConfig.addPassthroughCopy("assets");
	eleventyConfig.addPassthroughCopy("manifest.json");
	eleventyConfig.addPassthroughCopy({ _favicons: "/" });
	eleventyConfig.addPassthroughCopy({ _netlify: "/" });
}
