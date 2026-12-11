// /admin/site-data.json: tags and theme presets for the admin editor.
export default class {
	data() {
		return { permalink: "/admin/site-data.json", eleventyExcludeFromCollections: true };
	}
	render({ collections, themes }) {
		const counts = {};
		for (const post of collections.blog || []) {
			for (const tag of post.data.tags || []) {
				if (tag !== "blog") counts[tag] = (counts[tag] || 0) + 1;
			}
		}
		const tags = Object.entries(counts)
			.map(([name, count]) => ({ name, count }))
			.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
		return JSON.stringify({ tags, themes }, null, 2);
	}
}
