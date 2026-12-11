import { useMemo, useState } from "preact/hooks";
import { Icon, readableDate } from "./util.jsx";

export function PostsList({ posts, backendLabel, onLogout }) {
	const [query, setQuery] = useState("");
	const shown = useMemo(() => {
		const q = query.trim().toLowerCase();
		return posts
			.filter((p) => !q || p.title.toLowerCase().includes(q) || p.tags.some((t) => t.includes(q)))
			.sort((a, b) => (b.draft - a.draft) || b.date.localeCompare(a.date));
	}, [posts, query]);

	return (
		<div class="list-screen">
			<header class="topbar">
				<a class="brand" href="/">Matthew Jackson</a>
				<div class="topbar-actions">
					<a class="btn btn-quiet" href="#/themes">Themes</a>
					<a class="btn btn-quiet" href="#/home">Home page</a>
					<a class="btn btn-primary" href="#/new">New post</a>
				</div>
			</header>
			<div class="rainbow" />
			<main class="list-main">
				<div class="list-head">
					<h1>Posts</h1>
					<label class="search">
						<Icon name="search" size={16} />
						<span class="vh">Search posts</span>
						<input type="search" placeholder="Search titles and tags" value={query}
							onInput={(e) => setQuery(e.currentTarget.value)} />
					</label>
				</div>
				<ul class="post-list">
					{shown.map((p) => (
						<li key={p.path}>
							<a href={`#/post/${p.slug}`}>
								<span class="post-title">{p.title}</span>
								<span class="post-meta">
									{p.draft ? <span class="badge">Draft</span> : null}
									<span>{readableDate(p.date)}</span>
									{p.tags.length ? <span>{p.tags.join(", ")}</span> : null}
								</span>
							</a>
						</li>
					))}
				</ul>
				{shown.length === 0 ? <p class="muted">No posts match “{query}”.</p> : null}
				<p class="muted small list-foot">
					Saving to {backendLabel}.
					{onLogout ? <> <button class="linklike" onClick={onLogout}>Log out</button></> : null}
				</p>
			</main>
		</div>
	);
}
