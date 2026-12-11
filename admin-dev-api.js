// Dev-only API for the admin editor (`npm run serve`).
// Lets /admin read and write files in this folder, so you can write
// posts locally without logging in to GitHub. Never part of the built site.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = process.cwd();
const ALLOWED = [/^blog\/[a-z0-9][a-z0-9-]*\.md$/i, /^_data\/(home|themes)\.json$/, /^assets\/uploads\/[\w./-]+\.(jpe?g|png|gif|webp)$/i];
const sha = (buf) => crypto.createHash("sha1").update(buf).digest("hex");

function resolve(rel) {
	if (!rel || rel.includes("..") || !ALLOWED.some((re) => re.test(rel))) {
		throw Object.assign(new Error(`Not allowed: ${rel}`), { status: 403 });
	}
	return path.join(ROOT, rel);
}

async function readBody(req) {
	const chunks = [];
	for await (const c of req) chunks.push(c);
	return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

function send(res, status, data) {
	res.writeHead(status, { "content-type": "application/json" });
	res.end(JSON.stringify(data));
}

export async function adminDevApi(req, res, next) {
	const url = new URL(req.url, "http://localhost");
	// Serve the admin page ourselves so the dev server's live-reload script isn't
	// injected: saving a post rebuilds the site, which would otherwise reload the editor.
	if (url.pathname === "/admin/" || url.pathname === "/admin/index.html") {
		res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
		return res.end(await fs.readFile(path.join(ROOT, "admin-src/index.html")));
	}
	if (!url.pathname.startsWith("/admin/api/")) return next();
	try {
		const route = url.pathname.slice("/admin/api/".length);
		if (route === "posts" && req.method === "GET") {
			const names = (await fs.readdir(path.join(ROOT, "blog"))).filter((n) => n.endsWith(".md"));
			const posts = await Promise.all(names.map(async (n) => {
				const buf = await fs.readFile(path.join(ROOT, "blog", n));
				return { path: `blog/${n}`, sha: sha(buf), content: buf.toString("utf8") };
			}));
			return send(res, 200, posts);
		}
		if (route.startsWith("file")) {
			if (req.method === "GET") {
				const rel = url.searchParams.get("path");
				const buf = await fs.readFile(resolve(rel));
				return send(res, 200, { path: rel, sha: sha(buf), content: buf.toString("utf8") });
			}
			const body = await readBody(req);
			const file = resolve(body.path);
			const existing = await fs.readFile(file).catch(() => null);
			if (existing && body.sha && sha(existing) !== body.sha) {
				return send(res, 409, { message: "This file changed since you opened it." });
			}
			if (req.method === "PUT") {
				const buf = body.base64 != null ? Buffer.from(body.base64, "base64") : Buffer.from(body.content, "utf8");
				await fs.mkdir(path.dirname(file), { recursive: true });
				await fs.writeFile(file, buf);
				return send(res, 200, { path: body.path, sha: sha(buf) });
			}
			if (req.method === "DELETE") {
				await fs.unlink(file);
				return send(res, 200, { path: body.path });
			}
		}
		send(res, 404, { message: "Unknown admin API route" });
	} catch (err) {
		send(res, err.status || (err.code === "ENOENT" ? 404 : 500), { message: err.message });
	}
}
