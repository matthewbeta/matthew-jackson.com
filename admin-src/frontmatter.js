import { parseDocument, isScalar } from "yaml";

// Split "---\nfront matter\n---\nbody" into a YAML document and the body.
export function parsePost(source) {
	const text = source.replace(/\r\n/g, "\n");
	const match = text.match(/^---\n([\s\S]*?)\n?---\n?([\s\S]*)$/);
	const doc = parseDocument(match ? match[1] : "");
	const body = match ? match[2].replace(/^\n+/, "") : text;
	return { doc, data: doc.toJS() || {}, body };
}

// Update a field, keeping the existing node (and its quoting style) where possible.
export function setField(doc, key, value) {
	const empty =
		value === undefined || value === null || value === "" || value === false ||
		(Array.isArray(value) && value.length === 0);
	if (empty) {
		doc.delete(key);
		return;
	}
	const node = doc.get(key, true);
	if (isScalar(node) && (typeof value === "string" || typeof value === "number" || value === true)) {
		node.value = value;
		return;
	}
	doc.set(key, doc.createNode(value, { flow: Array.isArray(value) }));
}

export function serializePost(doc, body) {
	const fm = doc.contents ? doc.toString({ lineWidth: 0 }).trimEnd() : "";
	return `---\n${fm}\n---\n\n${body.trim()}\n`;
}

export function newPostDoc() {
	return parseDocument("");
}
