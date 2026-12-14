import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { writeFile, readFile } from "node:fs/promises";

const base = (process.env.EMULY_BASE_URL || "https://emuly.xyz").replace(/\/$/, "");
const rl = createInterface({ input: stdin, output: stdout });

async function post(path, body) {
  const response = await fetch(base + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body ?? {})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || data.error || `Emuly returned HTTP ${response.status}`);
  return data;
}

try {
  const flow = await post("/v1/agent/device");
  console.log("\nApprove this Emuly sign-in in your browser:");
  console.log("URL: " + flow.verification_uri);
  console.log("Code: " + flow.user_code);
  console.log("\nDo not share this code with anyone.");
  await rl.question("After approving the code in Emuly, press Enter here… ");

  let token;
  const interval = Math.max(5, Number(flow.interval) || 5);
  const deadline = Date.now() + Math.max(60, Number(flow.expires_in) || 600) * 1000;
  while (Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, interval * 1000));
    try {
      const result = await post("/v1/agent/device/token", { device_code: flow.device_code });
      if (result.access_token) { token = result.access_token; break; }
    } catch (error) {
      const message = String(error.message);
      if (/authorization_pending|pending/i.test(message)) continue;
      if (/slow_down/i.test(message)) { await new Promise(resolve => setTimeout(resolve, interval * 1000)); continue; }
      throw error;
    }
  }
  if (!token) throw new Error("Sign-in expired. Run npm run auth again.");

  let env = "";
  try { env = await readFile(".env", "utf8"); } catch {}
  const lines = env.split(/\r?\n/).filter(line => !line.startsWith("EMULY_API_KEY="));
  lines.push("EMULY_API_KEY=" + token);
  await writeFile(".env", lines.filter(Boolean).join("\n") + "\n", { mode: 0o600 });
  console.log("\nEmuly key saved to .env (ignored by Git). Never paste it into chat or commit it.");
} catch (error) {
  console.error("\nSign-in failed: " + error.message);
  process.exitCode = 1;
} finally {
  rl.close();
}
