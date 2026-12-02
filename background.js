importScripts("config.js");

let polling = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const JSON_HEADERS = { Accept: "application/json", "Content-Type": "application/json" };

async function startAuth() {
  const res = await fetch("https://github.com/login/device/code", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ client_id: GH_CLIENT_ID, scope: "repo" }),
  });
  const d = await res.json();
  if (d.error) throw new Error(d.error_description || d.error);
  await chrome.storage.local.set({
    pending: {
      user_code: d.user_code,
      device_code: d.device_code,
      verification_uri: d.verification_uri,
      interval: d.interval || 5,
      expires_at: Date.now() + d.expires_in * 1000,
    },
    authError: null,
  });
  poll();
  return { user_code: d.user_code, verification_uri: d.verification_uri };
}

async function poll() {
  if (polling) return;
  polling = true;
  try {
    while (true) {
      const { pending } = await chrome.storage.local.get("pending");
      if (!pending) break;
      if (Date.now() > pending.expires_at) {
        await chrome.storage.local.set({ pending: null, authError: "Code expired. Try again." });
        break;
      }
      await sleep(pending.interval * 1000);
      const res = await fetch("https://github.com/login/oauth/access_token", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({
          client_id: GH_CLIENT_ID,
          device_code: pending.device_code,
          grant_type: "urn:ietf:params:oauth:grant-type:device_code",
        }),
      });
      const d = await res.json();
      if (d.access_token) {
        const u = await fetch("https://api.github.com/user", {
          headers: { Authorization: `Bearer ${d.access_token}`, Accept: "application/vnd.github+json" },
        }).then((r) => r.json());
        await chrome.storage.local.set({ token: d.access_token, user: u.login, pending: null, authError: null });
        break;
      }
      if (d.error === "authorization_pending") continue;
      if (d.error === "slow_down") {
        pending.interval += 5;
        await chrome.storage.local.set({ pending });
        continue;
      }
      await chrome.storage.local.set({
        pending: null,
        authError: d.error === "access_denied" ? "Authorization was denied." : d.error_description || "Authorization failed.",
      });
      break;
    }
  } finally {
    polling = false;
  }
}

chrome.runtime.onMessage.addListener((msg, _s, send) => {
  if (msg.type === "startAuth") {
    startAuth().then((r) => send({ ok: true, ...r })).catch((e) => send({ ok: false, error: e.message }));
    return true;
  }
  if (msg.type === "resumeAuth") {
    poll();
    send({ ok: true });
  }
});

// Resume polling if the service worker was restarted mid-authorization.
poll();
