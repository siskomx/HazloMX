// A person without any AI installed gets from the first screen to a connected account.
import assert from "node:assert/strict";

const folder = "C:\\Users\\ana\\AppData\\Local\\mx.hazlomexa.desktop\\apps";
export async function openClientSetup(browser, url, options = {}) {
  const page = await browser.newPage({ viewport: { width: 1150, height: 820 }, ...options });
  await page.addInitScript(folder => {
    const snapshot = window.fixture = { project: null, codex: null, claude: null, codex_login: null, claude_login: null, client_issues: { codex: null, claude: null }, job: null, inference: null, recovered: [], freecad: "", freecad_available: false };
    const packages = { codex: ["Codex", "Codex 0.159.2", "Apache-2.0", "registry.npmjs.org", 161768064, 448415619], claude: ["Claude Code", "Claude Code 2.1.302", "condiciones comerciales de Anthropic", "downloads.claude.ai", 290211488, 290211488] };
    const installed = new Set(), calls = window.calls = []; let id = 0;
    window.__TAURI_INTERNALS__ = { transformCallback: () => 1, unregisterCallback: () => {}, invoke: async (command, args) => {
      calls.push([command, args.client ?? args.program, args.code]);
      if (command === "conversation_history") return null;
      if (command === "program_offer") {
        const found = packages[args.program]; if (!found) return null;
        const [name, item, license, source, bytes, disk_bytes] = found, done = installed.has(args.program);
        return { program: args.program, name, installed: done, items: done ? [] : [{ name: item, license, source, bytes, installer: false }], download_bytes: bytes, disk_bytes, folder: `${folder}\\${args.program}`, note: "Necesitas una cuenta.", can_open: false, open_required: false, removable: done };
      }
      if (command === "install_program") {
        args.events.onmessage("install"); args.progress.onmessage({ step: "download", name: packages[args.program][1], done: 8e7, total: packages[args.program][4] });
        await new Promise((resolve, reject) => { window.finishInstall = () => { installed.add(args.program); resolve(); }; window.failInstall = reject; }); return false;
      }
      if (command === "remove_program") { installed.delete(args.program); snapshot[args.program] = snapshot[`${args.program}_login`] = null; return null; }
      if (command === "detect_clients") for (const client of installed) { snapshot[client] ??= { version: "1" }; if (client === "claude") snapshot.claude_login ??= { id: "saved", sequence: 1, busy: false, cancelled: false, connected: false, auth_url: null, error: null }; }
      if (command === "connect_client") {
        const key = `${args.client}_login`; snapshot[key] = { id: `login-${++id}`, sequence: 1, busy: true, cancelled: false, connected: false, auth_url: null, error: null };
        window.login = change => { snapshot[key] = { ...snapshot[key], sequence: snapshot[key].sequence + 1, ...change }; args.events.onmessage(structuredClone(snapshot[key])); };
      }
      if (command === "cancel_login") { const key = `${args.client}_login`; return structuredClone(snapshot[key] = { ...snapshot[key], sequence: snapshot[key].sequence + 1, busy: false, cancelled: true, auth_url: null }); }
      if (["open_login", "submit_login_code"].includes(command)) return null;
      return structuredClone(snapshot);
    } };
  }, folder);
  await page.goto(url);
  await page.locator("#install-offer").waitFor();
  return page;
}
export async function clientSetup(browser, url) {
  const page = await openClientSetup(browser, url), text = id => page.locator(id).innerText(), called = name => page.evaluate(name => window.calls.filter(call => call[0] === name), name);
  const button = name => page.locator("#install-offer").getByRole("button", { name, exact: true });
  // Nothing is downloaded or opened until the person asks.
  assert.match(await text("#install-heading"), /Conecta tu IA para empezar: Codex/);
  assert.match(await text("#install-items"), /Codex 0\.159\.2 · 162 MB de registry\.npmjs\.org · licencia: Apache-2\.0/);
  assert.deepEqual([await called("install_program"), await called("connect_client")], [[], []]);
  await button("Ahora no").click();
  assert.equal(await page.locator("#install-offer").isVisible(), false);
  await page.locator("#setup").click();
  await page.locator("#connection-check").getByRole("button", { name: "Instalar Codex", exact: true }).click();
  // A failed download explains itself and can be repeated.
  await button("Instalar y conectar").click();
  await page.locator("#install-step").filter({ hasText: "Descargando Codex 0.159.2 · 80 MB de 162 MB" }).waitFor();
  await page.evaluate(() => window.failInstall("La descarga quedó incompleta. No se instaló nada."));
  await page.locator("#error").filter({ hasText: "No se instaló nada" }).waitFor();
  await button("Instalar y conectar").click();
  await page.locator("#install-status").waitFor();
  await page.evaluate(() => window.finishInstall());
  // The same click goes on to the sign-in, which opens the browser once and continues alone.
  await button("Detener conexión").waitFor();
  await page.evaluate(() => window.login({ auth_url: "https://auth.openai.com/a" }));
  await button("Abrir el navegador de nuevo").waitFor();
  await page.evaluate(() => window.login({}));
  assert.equal((await called("open_login")).length, 1);
  assert.equal(await page.locator("#login-code-form").isVisible(), false, "Codex does not use a code");
  await page.evaluate(() => window.login({ busy: false, connected: true, auth_url: null }));
  await page.locator("#install-offer").waitFor({ state: "hidden" });
  assert.match(await text("#chat-progress"), /Codex está conectado/);
  assert.match(await text("#status-line"), /Codex ✓/);
  // Hazlo's own copy can be removed, and the other AI can be used instead.
  await page.locator("#setup").click();
  await page.locator("#remove-client:enabled").click();
  await page.locator("#connection-check").getByRole("button", { name: "Instalar Codex", exact: true }).click();
  await button("Usar Claude Code").click();
  await page.locator("#install-heading").filter({ hasText: "Claude Code" }).waitFor();
  await button("Instalar y conectar").click();
  await page.locator("#install-status").waitFor();
  await page.evaluate(() => window.finishInstall());
  await button("Detener conexión").waitFor();
  await page.evaluate(() => window.login({ auth_url: "https://claude.com/a" }));
  await page.locator("#login-code").fill("codigo#estado");
  await button("Enviar código").click();
  assert.deepEqual((await called("submit_login_code")).map(call => call[2]), ["codigo#estado"]);
  assert.equal((await called("open_login")).length, 1, "Claude Code already opens the browser itself");
  await page.evaluate(() => window.login({ busy: false, auth_url: null, error: "Claude no completó el inicio de sesión. Vuelve a conectar para reintentar." }));
  await page.locator("#install-text").filter({ hasText: "no completó" }).waitFor();
  await button("Conectar cuenta").click();
  await button("Detener conexión").click();
  await button("Conectar cuenta").click();
  await page.evaluate(() => window.login({ busy: false, connected: true }));
  await page.locator("#install-offer").waitFor({ state: "hidden" });
  assert.match(await text("#status-line"), /Claude Code ✓/);
  assert(!(await page.evaluate(() => window.calls)).some(call => call[0].startsWith("select_")), "Connecting an AI asked for a file");
  // A copy that is installed but does not start is replaced, again without asking for a file.
  await page.evaluate(() => { window.fixture.claude = null; const invoke = window.__TAURI_INTERNALS__.invoke; window.broken = true; window.__TAURI_INTERNALS__.invoke = async (command, args) => { const result = await invoke(command, args); if (command === "remove_program") window.broken = false; if (command === "detect_clients" && window.broken) { window.fixture.claude = result.claude = null; } return result; }; });
  await page.locator("#setup").click();
  await page.locator("#recheck:enabled").click();
  await page.locator("#connection-check").getByRole("button", { name: "Reparar Claude Code", exact: true }).click();
  await button("Reparar y conectar").click();
  await page.locator("#install-status").waitFor();
  await page.evaluate(() => window.finishInstall());
  await button("Detener conexión").waitFor();
  await page.close();
  // An AI that already works is used directly.
  const ready = await browser.newPage();
  await ready.addInitScript(() => {
    const snapshot = { project: null, codex: null, claude: { version: "2.1.302" }, claude_login: { id: "saved", sequence: 1, busy: false, cancelled: false, connected: true, auth_url: null, error: null }, job: null, inference: null, recovered: [], freecad: "", freecad_available: false };
    window.__TAURI_INTERNALS__ = { transformCallback: () => 1, unregisterCallback: () => {}, invoke: async command => ["conversation_history", "program_offer"].includes(command) ? null : structuredClone(snapshot) };
  });
  await ready.goto(url);
  await ready.locator("#status-line").filter({ hasText: "Claude Code ✓" }).waitFor();
  assert.equal(await ready.locator("#install-offer").isVisible(), false);
  await ready.close();
}
