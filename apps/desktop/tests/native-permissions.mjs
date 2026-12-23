// Real WebView2 check: a second window cannot use app commands, and the chat starts empty in the main one.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { promises as fs } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const [executable] = process.argv.slice(2);
assert(executable, "Usage: native-permissions.mjs <debug-app.exe>");
const root = await fs.mkdtemp(path.join(os.tmpdir(), "Hazlo-permissions-"));
const project = path.join(root, "project"); await fs.mkdir(project);
const listener = net.createServer();
await new Promise(resolve => listener.listen(0, "127.0.0.1", resolve));
const port = listener.address().port;
await new Promise(resolve => listener.close(resolve));
const child = spawn(path.resolve(executable), [], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"],
  env: { ...process.env, HAZLOMEXA_SMOKE_PROJECT: project, WEBVIEW2_USER_DATA_FOLDER: path.join(root, "webview"), WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}` } });
let output = ""; child.stderr.on("data", chunk => { output = (output + chunk).slice(-4000); });
// Tells an app that stopped from a WebView2 that never opened its debugging port.
const startup = async () => {
  const query = "Get-CimInstance Win32_Process -Filter \"Name='msedgewebview2.exe'\" | ForEach-Object { $_.ProcessId.ToString() + ' parent ' + $_.ParentProcessId + ' ' + $_.CommandLine }";
  const processes = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", query], { encoding: "utf8", timeout: 20000 }).stdout ?? "";
  return JSON.stringify({ app: child.exitCode ?? "running", pid: child.pid, port, profile: await fs.readdir(path.join(root, "webview")).catch(() => null), output,
    webviews: processes.split(/\r?\n/).filter(line => line && !line.includes("--type=")).map(line => line.slice(0, 1500)) }, null, 2);
};
const delay = () => new Promise(resolve => setTimeout(resolve, 100));
let browser;
try {
  const deadline = Date.now() + 45000;
  let main, denied;
  while (!browser && Date.now() < deadline) { try { browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { timeout: 1000 }); } catch { await delay(); } }
  if (!browser) assert.fail(`Native WebView2 did not start: ${await startup()}`);
  while ((!main || !denied) && Date.now() < deadline) {
    for (const page of browser.contexts()[0].pages()) {
      const label = await page.evaluate(() => window.__TAURI_INTERNALS__?.metadata?.currentWebview?.label).catch(() => null);
      if (label === "main") main = page; else if (label === "unprivileged") denied = page;
    }
    if (!main || !denied) await delay();
  }
  assert(main && denied, "Expected the main and unprivileged native windows");
  const invoke = (page, command, args) => page.evaluate(async ([command, args]) => { try { await window.__TAURI_INTERNALS__.invoke(command, args); return "ALLOWED"; } catch (error) { return String(error); } }, [command, args]);
  assert.equal(await invoke(main, "get_snapshot", {}), "ALLOWED");
  for (const [command, args] of [["get_snapshot", {}], ["detect_clients", {}], ["cancel_job", { jobId: crypto.randomUUID() }]]) assert.notEqual(await invoke(denied, command, args), "ALLOWED", `The second window could call ${command}`);
  await main.locator("#prompt").waitFor();
  assert.equal(await main.locator("#approval").isVisible(), false);
  console.log("PASS: app commands are limited to the main window");
} finally {
  if (browser) await browser.close().catch(() => {});
  if (child.exitCode === null) child.kill();
  console.log(`Evidence retained at ${root}`);
}
