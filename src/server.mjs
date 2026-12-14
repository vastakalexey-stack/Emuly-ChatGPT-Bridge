import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const env = await loadEnv();
const PORT = Number(env.PORT || 8787);
const HOST = env.HOST || "127.0.0.1";
const EMULY = (env.EMULY_BASE_URL || "https://emuly.xyz").replace(/\/$/, "");
const API_KEY = env.EMULY_API_KEY;
const ACCESS = env.BRIDGE_ACCESS_TOKEN;

if (!API_KEY) throw new Error("Missing EMULY_API_KEY. Run npm run auth.");
if (!ACCESS || ACCESS.length < 24) throw new Error("Set BRIDGE_ACCESS_TOKEN to a random secret of at least 24 characters.");

const json = (res, status, value) => {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(value));
};
const readJson = async req => {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 32_000) throw Object.assign(new Error("Request body too large"), { status: 413 });
  }
  return body ? JSON.parse(body) : {};
};
const safeId = id => /^[a-zA-Z0-9_-]{1,100}$/.test(id);
const callEmuly = async (path, init = {}) => {
  const response = await fetch(EMULY + path, {
    ...init,
    headers: {
      authorization: "Bearer " + API_KEY,
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...init.headers
    },
    signal: AbortSignal.timeout(35_000)
  });
  const type = response.headers.get("content-type") || "";
  if (!response.ok) {
    const message = type.includes("json") ? await response.json().catch(() => ({})) : await response.text();
    throw Object.assign(new Error(message.message || message.error || `Emuly HTTP ${response.status}`), { status: response.status, details: message });
  }
  return response;
};
const phonePath = id => {
  if (!safeId(id)) throw Object.assign(new Error("Invalid phone id"), { status: 400 });
  return "/v1/phones/" + encodeURIComponent(id);
};

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://" + (req.headers.host || "localhost"));
    if (req.method === "GET" && url.pathname === "/health") return json(res, 200, { ok: true, service: "emuly-chatgpt-bridge" });

    if (req.headers.authorization !== "Bearer " + ACCESS) return json(res, 401, { error: "unauthorized" });

    if (req.method === "GET" && url.pathname === "/phones") {
      const r = await callEmuly("/v1/phones");
      return json(res, 200, await r.json());
    }

    const match = /^\/phones\/([^/]+)(?:\/(status|start|stop|screenshot|ui|tap|type))?$/.exec(url.pathname);
    if (!match) return json(res, 404, { error: "not_found" });
    const id = decodeURIComponent(match[1]);
    const action = match[2] || "status";
    const path = phonePath(id);

    if (req.method === "GET" && action === "status") {
      const r = await callEmuly(path);
      return json(res, 200, await r.json());
    }
    if (req.method === "POST" && action === "start") {
      const r = await callEmuly(path + "/start", { method: "POST" });
      return json(res, r.status, await r.json().catch(() => ({ ok: true })));
    }
    if (req.method === "POST" && action === "stop") {
      const r = await callEmuly(path + "/stop", { method: "POST" });
      return json(res, r.status, await r.json().catch(() => ({ ok: true })));
    }
    if (req.method === "GET" && action === "screenshot") {
      const scale = Number(url.searchParams.get("scale") || "0.5");
      if (!Number.isFinite(scale) || scale < 0.1 || scale > 1) return json(res, 400, { error: "scale_must_be_0.1_to_1" });
      const r = await callEmuly(path + "/screenshot?scale=" + scale);
      res.writeHead(200, { "content-type": "image/png", "cache-control": "no-store" });
      return res.end(Buffer.from(await r.arrayBuffer()));
    }
    if (req.method === "GET" && action === "ui") {
      const r = await callEmuly(path + "/ui");
      return json(res, 200, await r.json());
    }
    if (req.method === "POST" && action === "tap") {
      const body = await readJson(req);
      const x = Number(body.x), y = Number(body.y);
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x > 10000 || y > 10000) return json(res, 400, { error: "x_and_y_must_be_nonnegative_screen_pixels" });
      const r = await callEmuly(path + "/adb", { method: "POST", body: JSON.stringify({ args: ["shell", "input", "tap", String(x), String(y)], timeout_s: 15 }) });
      return json(res, 200, await r.json());
    }
    if (req.method === "POST" && action === "type") {
      const body = await readJson(req);
      if (typeof body.text !== "string" || body.text.length < 1 || body.text.length > 500 || /[\r\n\u0000-\u001f]/.test(body.text)) return json(res, 400, { error: "text_must_be_1_to_500_printable_characters" });
      // Android input text uses %s for spaces. Limit the alphabet to avoid shell metacharacters.
      if (!/^[\p{L}\p{N} .,!?@#%_:+-]+$/u.test(body.text)) return json(res, 400, { error: "text_contains_unsupported_characters" });
      const encoded = body.text.replace(/ /g, "%s");
      const r = await callEmuly(path + "/adb", { method: "POST", body: JSON.stringify({ args: ["shell", "input", "text", encoded], timeout_s: 15 }) });
      return json(res, 200, await r.json());
    }
    return json(res, 405, { error: "method_not_allowed" });
  } catch (error) {
    json(res, error.status || 502, { error: error.message || "bridge_error", details: error.details });
  }
});

server.listen(PORT, HOST, () => console.log(`Emuly bridge listening at http://${HOST}:${PORT}`));

async function loadEnv() {
  const out = { ...process.env };
  try {
    for (const line of (await readFile(".env", "utf8")).split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (m && out[m[1]] === undefined) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
    }
  } catch {}
  return out;
}
