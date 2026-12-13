// Where posts are loaded from and saved to.
// - On localhost (`npm run serve`): your local files, through a dev-only API.
// - On the live site: the GitHub repo, using a token from "Log in with GitHub".

export const REPO = { owner: "matthewbeta", name: "matthew-jackson.com", branch: "main" };
const NETLIFY_SITE = "matthew-jackson.com";
const TOKEN_KEY = "admin:github-token";

export const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);

const utf8ToBase64 = (str) => bytesToBase64(new TextEncoder().encode(str));
const base64ToUtf8 = (b64) =>
	new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, "")), (c) => c.charCodeAt(0)));
function bytesToBase64(bytes) {
	let bin = "";
	for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(bin);
}

class LocalBackend {
	label = "local files";
	async api(method, path, body) {
		const res = await fetch(`/admin/api/${path}`, {
			method,
			headers: body ? { "content-type": "application/json" } : {},
			body: body ? JSON.stringify(body) : undefined,
		});
		if (!res.ok) throw new Error((await res.text()) || res.statusText);
		return res.json();
	}
	listPosts() { return this.api("GET", "posts"); }
	readFile(path) { return this.api("GET", `file?path=${encodeURIComponent(path)}`); }
	writeFile(path, content, sha) { return this.api("PUT", "file", { path, content, sha }); }
	writeBinary(path, bytes) { return this.api("PUT", "file", { path, base64: bytesToBase64(bytes) }); }
	deleteFile(path, sha) { return this.api("DELETE", "file", { path, sha }); }
}

class GitHubBackend {
	label = "GitHub";
	onExpired = null; // called when GitHub rejects the token
	constructor(token) { this.token = token; }
	async request(method, url, body) {
		const res = await fetch(`https://api.github.com${url}`, {
			method,
			headers: {
				authorization: `Bearer ${this.token}`,
				accept: "application/vnd.github+json",
				...(body ? { "content-type": "application/json" } : {}),
			},
			body: body ? JSON.stringify(body) : undefined,
		});
		if (res.status === 401) {
			// Only forget this token: a late reply mustn't wipe a newer login.
			if (localStorage.getItem(TOKEN_KEY) === this.token) logout();
			this.onExpired?.();
			throw new Error("Your GitHub login has expired. Log in again.");
		}
		if (!res.ok) {
			const err = await res.json().catch(() => ({}));
			throw new Error(err.message || res.statusText);
		}
		return res.status === 204 ? null : res.json();
	}
	async checkAccess() {
		const repo = await this.request("GET", `/repos/${REPO.owner}/${REPO.name}`);
		if (!repo.permissions?.push) throw new Error("This GitHub account can't write to the blog's repository.");
	}
	async listPosts() {
		// One GraphQL request returns every post's text.
		const query = `query($owner:String!,$name:String!,$expr:String!){repository(owner:$owner,name:$name){object(expression:$expr){... on Tree{entries{name path oid object{... on Blob{text}}}}}}}`;
		const out = await this.request("POST", "/graphql", {
			query,
			variables: { owner: REPO.owner, name: REPO.name, expr: `${REPO.branch}:blog` },
		});
		if (out.errors) throw new Error(out.errors[0].message);
		return out.data.repository.object.entries
			.filter((e) => e.name.endsWith(".md"))
			.map((e) => ({ path: e.path, sha: e.oid, content: e.object.text }));
	}
	async readFile(path) {
		const f = await this.request("GET", `/repos/${REPO.owner}/${REPO.name}/contents/${encodeURI(path)}?ref=${REPO.branch}`);
		return { path, sha: f.sha, content: base64ToUtf8(f.content) };
	}
	async put(path, base64, sha, message) {
		const out = await this.request("PUT", `/repos/${REPO.owner}/${REPO.name}/contents/${encodeURI(path)}`, {
			message, content: base64, branch: REPO.branch, ...(sha ? { sha } : {}),
		});
		return { path, sha: out.content.sha };
	}
	writeFile(path, content, sha, message) { return this.put(path, utf8ToBase64(content), sha, message); }
	writeBinary(path, bytes, message) { return this.put(path, bytesToBase64(bytes), null, message); }
	deleteFile(path, sha, message) {
		return this.request("DELETE", `/repos/${REPO.owner}/${REPO.name}/contents/${encodeURI(path)}`, {
			message, sha, branch: REPO.branch,
		});
	}
}

export function getBackend() {
	if (isLocal) return new LocalBackend();
	const token = localStorage.getItem(TOKEN_KEY);
	return token ? new GitHubBackend(token) : null;
}

export function logout() { localStorage.removeItem(TOKEN_KEY); }

// GitHub login through Netlify's OAuth provider (the same flow Decap CMS uses).
// On phones the "popup" is a new tab, so closing it is what brings you back here.
export function login() {
	return new Promise((resolve, reject) => {
		// "_blank", not a fixed name: a tab left over from an earlier login would
		// have that name, and logging in from it would replace the admin itself.
		const popup = window.open(
			`https://api.netlify.com/auth?provider=github&site_id=${NETLIFY_SITE}&scope=public_repo`,
			"_blank",
			"width=960,height=640",
		);
		if (!popup) return reject(new Error("The login window was blocked. Allow pop-ups for this site and try again."));
		let closedChecks = 0;
		const finish = () => {
			window.removeEventListener("message", onMessage);
			clearInterval(timer);
			popup.close();
		};
		const onMessage = (e) => {
			if (e.origin !== "https://api.netlify.com" || e.source !== popup) return;
			if (e.data === "authorizing:github") {
				popup.postMessage(e.data, e.origin);
				return;
			}
			const m = typeof e.data === "string" && e.data.match(/^authorization:github:(success|error):(.*)$/s);
			if (!m) return;
			finish();
			let payload = {};
			try { payload = JSON.parse(m[2]); } catch { /* reported below as a failed login */ }
			if (m[1] === "success" && payload.token) {
				localStorage.setItem(TOKEN_KEY, payload.token);
				resolve(new GitHubBackend(payload.token));
			} else {
				reject(new Error(payload.message || "GitHub login failed."));
			}
		};
		// Closed by hand before finishing: free the button. The second check gives
		// a message that's already on its way time to arrive.
		const timer = setInterval(() => {
			if (!popup.closed || ++closedChecks < 2) return;
			finish();
			reject(new Error("The login window was closed before it finished. Try again."));
		}, 700);
		window.addEventListener("message", onMessage);
	});
}
