const app = document.getElementById("app");
const API = "https://api.github.com";

/* ---------- topic folders (max 10) ---------- */
// First match wins, so more specific topics come first.
const TOPICS = [
  ["Dynamic Programming", ["Dynamic Programming", "Memoization"]],
  ["Backtracking", ["Backtracking"]],
  ["Binary Search", ["Binary Search"]],
  ["Two Pointers & Sliding Window", ["Two Pointers", "Sliding Window"]],
  ["Linked List", ["Linked List", "Doubly-Linked List"]],
  ["Trees", ["Tree", "Binary Tree", "Binary Search Tree", "Trie", "Segment Tree", "Binary Indexed Tree"]],
  ["Graphs", ["Graph", "Depth-First Search", "Breadth-First Search", "Union Find", "Topological Sort", "Shortest Path"]],
  ["Stack & Queue", ["Stack", "Monotonic Stack", "Queue", "Monotonic Queue", "Heap (Priority Queue)"]],
  ["Greedy & Sorting", ["Greedy", "Sorting", "Divide and Conquer", "Merge Sort", "Quickselect"]],
];
const FALLBACK = "Arrays & Strings";

function pickFolder(tags) {
  const set = new Set(tags);
  for (const [folder, names] of TOPICS) if (names.some((n) => set.has(n))) return folder;
  return FALLBACK;
}

/* ---------- runs inside the LeetCode page ---------- */
async function pageExtract() {
  const m = location.pathname.match(/\/problems\/([^/]+)/);
  if (!m) return { error: "Open a LeetCode problem page first." };
  const slug = m[1];

  const gql = await fetch("/graphql", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      query: "query q($s:String!){question(titleSlug:$s){questionFrontendId title difficulty topicTags{name}}}",
      variables: { s: slug },
    }),
  }).then((r) => r.json()).catch(() => null);
  const q = gql && gql.data && gql.data.question;
  if (!q) return { error: "Couldn't read problem details. Refresh the page and try again." };

  let code = null, lang = null;
  try {
    const mo = window.monaco && window.monaco.editor;
    if (mo) {
      const ed = mo.getEditors && mo.getEditors()[0];
      const model = (ed && ed.getModel()) || mo.getModels()[0];
      if (model) { code = model.getValue(); lang = model.getLanguageId(); }
    }
  } catch (e) {}
  if (!code || !code.trim()) return { error: "Couldn't read the code editor. Wait for it to load and retry." };

  return { id: q.questionFrontendId, title: q.title, difficulty: q.difficulty,
           tags: q.topicTags.map((t) => t.name), code, lang };
}

const EXT = { python: "py", python3: "py", java: "java", cpp: "cpp", c: "c", csharp: "cs",
  javascript: "js", typescript: "ts", go: "go", rust: "rs", kotlin: "kt", swift: "swift",
  ruby: "rb", php: "php", scala: "scala", dart: "dart", mysql: "sql", sql: "sql", pgsql: "sql",
  shell: "sh", elixir: "ex", erlang: "erl", racket: "rkt" };

async function getProblem() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url || !/^https:\/\/leetcode\.com\/problems\//.test(tab.url))
    return { error: "Open a LeetCode problem page first." };
  try {
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, world: "MAIN", func: pageExtract });
    const p = res.result;
    if (p.error) return p;
    const safe = p.title.replace(/[\\/:*?"<>|]/g, "").replace(/\s+/g, " ").trim();
    p.folder = pickFolder(p.tags);
    p.ext = EXT[p.lang] || p.lang || "txt";
    p.path = `${p.folder}/LC-${p.id} ${safe}.${p.ext}`;
    return p;
  } catch (e) {
    return { error: "Couldn't read this page. Refresh it and try again." };
  }
}

/* ---------- GitHub helpers ---------- */
const gh = (token, path, opts = {}) =>
  fetch(API + path, { ...opts, headers: { Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json", ...(opts.headers || {}) } });

const toB64 = (s) => { let b = ""; new TextEncoder().encode(s).forEach((x) => (b += String.fromCharCode(x))); return btoa(b); };
const fromB64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, "")), (c) => c.charCodeAt(0)));
const encPath = (p) => p.split("/").map(encodeURIComponent).join("/");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

async function saveToGitHub({ token, repo }, p) {
  const content = p.code.replace(/\r\n/g, "\n").replace(/\n*$/, "\n");
  const url = `/repos/${repo.full_name}/contents/${encPath(p.path)}`;
  const existing = await gh(token, `${url}?ref=${encodeURIComponent(repo.branch)}`);
  let sha, exists = false;
  if (existing.ok) {
    const j = await existing.json();
    sha = j.sha; exists = true;
    if (fromB64(j.content) === content) return { unchanged: true };
  } else if (existing.status === 401) throw new Error("AUTH");
  else if (existing.status !== 404) throw new Error("Couldn't check the repo (" + existing.status + ").");

  const res = await gh(token, url, {
    method: "PUT",
    body: JSON.stringify({
      message: `${exists ? "Update" : "Add"} LC-${p.id} ${p.title}`,
      content: toB64(content), branch: repo.branch, ...(sha ? { sha } : {}),
    }),
  });
  if (res.status === 401) throw new Error("AUTH");
  if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.message || "GitHub rejected the commit."); }
  const j = await res.json();
  return { exists, link: j.content.html_url };
}

/* ---------- views ---------- */
async function render() {
  const s = await chrome.storage.local.get(["token", "user", "repo", "pending", "authError"]);
  if (/PASTE_YOUR/.test(GH_CLIENT_ID)) return viewNoClientId();
  if (!s.token) return s.pending ? viewCode(s.pending) : viewConnect(s.authError);
  if (!s.repo) return viewRepos(s);
  return viewMain(s);
}

function viewNoClientId() {
  app.innerHTML = `<h1>One-time setup needed</h1>
    <p>Add your GitHub OAuth App Client ID to <b>config.js</b>, then reload the extension.</p>`;
}

function viewConnect(err) {
  app.innerHTML = `<h1>Connect GitHub</h1>
    <p>Authorize once and pick the repo that will hold your solutions.</p>
    <button class="primary" id="go">Connect GitHub</button>
    <div class="status err">${err ? esc(err) : ""}</div>`;
  document.getElementById("go").onclick = async (e) => {
    e.target.disabled = true;
    const r = await chrome.runtime.sendMessage({ type: "startAuth" });
    if (!r.ok) return viewConnect(r.error);
    try { await navigator.clipboard.writeText(r.user_code); } catch (_) {}
    chrome.tabs.create({ url: r.verification_uri });
  };
}

function viewCode(p) {
  chrome.runtime.sendMessage({ type: "resumeAuth" });
  app.innerHTML = `<h1>Enter this code on GitHub</h1>
    <div class="code">${esc(p.user_code)}</div>
    <p>A GitHub tab is open at <b>github.com/login/device</b>. Paste the code and click Authorize. This window updates by itself.</p>
    <button class="link" id="open">Reopen GitHub page</button>`;
  document.getElementById("open").onclick = () => chrome.tabs.create({ url: p.verification_uri });
}

async function viewRepos(s) {
  app.innerHTML = `<h1>Choose your repo</h1>
    <input type="text" id="q" placeholder="Search your repos" autofocus>
    <div class="list" id="list"><p style="padding:10px">Loading…</p></div>
    <div class="status err" id="st"></div>`;
  let repos = [];
  for (let page = 1; page <= 3; page++) {
    const r = await gh(s.token, `/user/repos?per_page=100&sort=pushed&page=${page}`);
    if (r.status === 401) { await signOut(); return; }
    if (!r.ok) break;
    const batch = await r.json();
    repos = repos.concat(batch.filter((x) => x.permissions && x.permissions.push));
    if (batch.length < 100) break;
  }
  const list = document.getElementById("list");
  const draw = (f = "") => {
    const items = repos.filter((r) => r.full_name.toLowerCase().includes(f.toLowerCase()));
    list.innerHTML = items.length ? items.map((r, i) => `<button data-n="${esc(r.full_name)}">${esc(r.full_name)}</button>`).join("")
      : `<p style="padding:10px">No repos found.</p>`;
    list.querySelectorAll("button").forEach((b) => (b.onclick = async () => {
      const r = repos.find((x) => x.full_name === b.dataset.n);
      await chrome.storage.local.set({ repo: { full_name: r.full_name, branch: r.default_branch } });
    }));
  };
  draw();
  document.getElementById("q").oninput = (e) => draw(e.target.value);
}

async function signOut() {
  await chrome.storage.local.remove(["token", "user", "repo", "pending"]);
}

async function viewMain(s) {
  app.innerHTML = `
    <div class="top"><span class="repo" title="${esc(s.repo.full_name)}">${esc(s.repo.full_name)}</span>
      <span><button class="link" id="chg">Change repo</button></span></div>
    <div class="card" id="card"><span class="meta">Reading problem…</span></div>
    <button class="primary" id="save" disabled>Save &amp; Commit</button>
    <div class="status" id="st"></div>`;
  document.getElementById("chg").onclick = () => chrome.storage.local.remove("repo");

  const card = document.getElementById("card"), btn = document.getElementById("save"), st = document.getElementById("st");
  const p = await getProblem();
  if (p.error) { card.innerHTML = `<span class="meta">${esc(p.error)}</span>`; return; }
  card.innerHTML = `<div class="title">${esc(p.id)}. ${esc(p.title)}</div>
    <div class="meta"><span class="${esc(p.difficulty.toLowerCase())}">${esc(p.difficulty)}</span> · ${esc(p.lang)}</div>
    <div class="path">${esc(p.path)}</div>`;
  btn.disabled = false;

  btn.onclick = async () => {
    btn.disabled = true; st.className = "status"; st.textContent = "Committing…";
    try {
      const r = await saveToGitHub(s, p);
      st.className = "status ok";
      st.innerHTML = r.unchanged ? "Already up to date." :
        `${r.exists ? "Updated" : "Saved"}. <a href="${esc(r.link)}" target="_blank">View on GitHub</a>`;
    } catch (e) {
      if (e.message === "AUTH") { await signOut(); return; }
      st.className = "status err"; st.textContent = e.message;
    }
    btn.disabled = false;
  };
}

chrome.storage.onChanged.addListener(render);
render();
