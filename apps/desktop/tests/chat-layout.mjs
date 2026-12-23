// The approval, message box and first-run help stay usable at the app's default and minimum window sizes.
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const server = await createServer({ root, server: { host: "127.0.0.1", port: 0 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.HAZLOMEXA_TEST_BROWSER ?? "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: true });
  const page = await browser.newPage({ viewport: { width: 1150, height: 820 } });
  const errors = []; page.on("pageerror", error => errors.push(String(error)));
  page.setDefaultTimeout(15000);
  await page.addInitScript(() => {
    const snapshot = window.fixture = { project: null, task_support: false, job: null, inference: null, recovered: [], freecad: "", freecad_available: false, client_issues: { codex: null, claude: null } };
    window.calls = [];
    window.reply = "# Plan\nUsa **5 mm** y `compile`:\n- largo\n- ancho\n\n```\nvoid setup() {}\n```\n<img src=x onerror=window.injected=true> [enlace](https://example.org)";
    window.__TAURI_INTERNALS__ = { transformCallback: () => 1, unregisterCallback: () => {}, invoke: async (command, args) => {
      window.calls.push(command);
      if (command === "detect_clients" && window.installCodex) { snapshot.codex = { version: "0.159.2" }; snapshot.codex_login = { id: "l", sequence: 1, connected: true, busy: false }; snapshot.client_issues.codex = null; }
      if (command === "conversation_history") return null;
      if (command === "start_codex_chat") snapshot.chat = { provider: "codex", id: crypto.randomUUID(), project_id: "p", sequence: 1, busy: !!window.holdReply, cancelled: false, text: window.reply, error: null };
      if (command === "approve_operation") { snapshot.job.sequence++; snapshot.job.approval_id = null; snapshot.job.snapshot.phase = "completed"; return structuredClone(snapshot.job); }
      return structuredClone(snapshot);
    } };
  });
  const url = server.resolvedUrls.local[0];
  const inView = async selector => assert(await page.locator(selector).evaluate(node => { const r = node.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && node.contains(hit); }), `${selector} is not visible in the window`);

  // First run: what is missing, how to fix it, and examples that never send anything.
  await page.goto(url);
  await page.locator("#onboarding").waitFor();
  assert.match(await page.locator("#status-line").innerText(), /Codex · falta conectar[\s\S]*Sin proyecto/);
  await page.locator("#examples button").first().click();
  assert.match(await page.locator("#prompt").inputValue(), /FreeCAD/);
  assert(!await page.evaluate(() => window.calls.some(call => call.startsWith("start_"))), "An example was sent without the person asking");
  assert.equal(await page.locator("#side").isVisible(), false);
  assert.equal(await page.locator("#stop").isVisible(), false);
  await page.getByRole("button", { name: "Abrir conexiones", exact: true }).click();
  assert.match(await page.locator("#connection-check").innerText(), /No encontramos Codex/);
  await page.evaluate(() => { window.fixture.client_issues.codex = "Encontramos Codex 0.160.0, pero esta conexión requiere Codex 0.159.2."; });
  await page.locator("#recheck").click();
  await page.locator("#connection-check").filter({ hasText: "Encontramos Codex 0.160.0" }).waitFor();
  // Sign-in: only events from the current attempt count, and cancelling removes the link.
  await page.evaluate(() => {
    const snapshot = window.fixture, invoke = window.__TAURI_INTERNALS__.invoke; let id = 0; window.logins = [];
    window.__TAURI_INTERNALS__.invoke = async (command, args) => {
      if (command === "connect_codex") { snapshot.codex_login = { id: `login-${++id}`, sequence: 1, busy: true, cancelled: false, connected: false, auth_url: null, error: null }; window.logins.push(args.events); window.calls.push(command); return structuredClone(snapshot); }
      if (command === "cancel_codex_login") { window.calls.push(command); snapshot.codex_login = { ...snapshot.codex_login, sequence: snapshot.codex_login.sequence + 1, busy: false, cancelled: true, auth_url: null }; return structuredClone(snapshot.codex_login); }
      return invoke(command, args);
    };
    window.loginEvent = (attempt, change) => { const view = { ...snapshot.codex_login, id: `login-${attempt}`, ...change }; if (attempt === id) snapshot.codex_login = view; window.logins[attempt - 1].onmessage(structuredClone(view)); };
    snapshot.codex = { version: "0.159.2" }; snapshot.client_issues.codex = null;
  });
  await page.locator("#recheck").click();
  await page.locator("#connection-check").getByRole("button", { name: "Conectar cuenta", exact: true }).click();
  await page.evaluate(() => window.loginEvent(1, { sequence: 2, auth_url: "https://auth.openai.com/oauth/authorize?state=fixture" }));
  await page.locator("#open-login").waitFor();
  await page.locator("#cancel-login").click();
  await page.locator("#open-login").waitFor({ state: "hidden" });
  await page.locator("#connect-account:enabled").click();
  await page.locator("#connect-account:disabled").waitFor();
  await page.evaluate(() => window.loginEvent(1, { sequence: 9, busy: false, connected: true }));
  assert.match(await page.locator("#status-line").innerText(), /Codex · falta conectar/, "An abandoned sign-in connected the account");
  await page.evaluate(() => window.loginEvent(2, { sequence: 3, busy: false, connected: true }));
  await page.locator("#connection-check").filter({ hasText: "cuenta conectada" }).waitFor();
  await page.evaluate(() => { window.installCodex = true; });
  await page.locator("#recheck").click();
  await page.locator("#connection-check").filter({ hasText: "cuenta conectada" }).waitFor();
  assert.deepEqual(await page.locator("#program optgroup").evaluateAll(groups => groups.map(group => [group.label, group.children.length])), [["Diseño", 2], ["Electrónica", 3], ["Impresión 3D", 1], ["Avanzado · análisis y diagnóstico", 4]]);
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#side").isVisible(), false, "Escape did not close the side panel");
  await page.locator("#open-history").click();
  await page.locator("#results > summary").waitFor();
  await page.locator("#close-side").click();

  // Replies are formatted without giving model text any HTML, links or images.
  await page.evaluate(() => { window.fixture.project = ["p", "C:\\owned\\project"]; });
  await page.locator("#setup").click(); await page.locator("#recheck").click(); await page.locator("#close-side").click();
  const send = async text => { await page.locator("#prompt").fill(text); await page.locator("#send").click(); await page.locator("#send:enabled").waitFor(); };
  await send("Hola **sin formato**");
  assert.equal(await page.locator("#onboarding").isVisible(), false);
  const answer = page.locator(".message:not(.user)").last();
  assert.deepEqual(await answer.evaluate(node => ["strong", "code", "li", "pre", "img", "a"].map(tag => node.querySelectorAll(tag).length)), [2, 1, 2, 1, 0, 0]);
  assert.equal(await page.locator(".message.user strong").count(), 0, "The person's own words were reformatted");
  assert.equal(await page.evaluate(() => window.injected), undefined);
  for (let i = 0; i < 4; i++) await send(`Mensaje ${i}`);

  // Every proposal stays reviewable: action, destination, undo and warnings, with the buttons on screen.
  const agreement = { kind: "software_operation", outcome: "Resultado", assumptions: ["Ajuste sin medir <img src=x>"], constraints: ["Conservar original"], losses: ["Historial"], verification: "Leer de nuevo" };
  const components = [{ uuid: "a", reference: "J1", value: "USB", x_mm: 10, y_mm: 10, locked: false }, { uuid: "b", reference: "R1", value: "1k", x_mm: 40, y_mm: 25, locked: false }];
  const proposals = {
    cli: [{ native_tools_version: 1, program: "arduino", description: "Compilar", agreement, calls: [], readback: { tool: "cli", arguments: { args: ["compile", "-b", "arduino:avr:uno", "C:\\Mis sketches\\Blink"] } } }, /compile -b arduino:avr:uno "C:\\Mis sketches\\Blink"[\s\S]*No está garantizado[\s\S]*No hay comprobación automática/, undefined],
    mcp: [{ native_tools_version: 1, program: "freecad", description: "Cambiar", agreement, calls: [{ tool: "edit_object", arguments: { Length: 12 } }], readback: { tool: "get_object", arguments: {} } }, /edit_object \{"Length":12\}[\s\S]*get_object \{\}/, undefined],
    sketch: [{ live_agent_version: 1, description: "Parpadeo", agreement, before: { name: "Blink.ino", source: "a\nb\nc\nd\ne\nf\ndelay(1);\n<img src=x>", dirty: true }, source: "a\nb\nc\nd\ne\nf\ndelay(2);\n<img src=x>" }, /Deshacer en Arduino Agent[\s\S]*− delay\(1\);\s*\+ delay\(2\);/, ".diff"],
    pcb: [{ live_pcb_version: 1, description: "Mover", agreement, units: "mm", board_name: "P", before: { components }, movement: { uuid: "a", reference: "J1", expected_x_mm: 10, expected_y_mm: 10, x_mm: 15, y_mm: 10 } }, /5 milímetros a la derecha[\s\S]*Deshacer en KiCad[\s\S]*sin guardar[\s\S]*pistas/, "svg.drawing"],
    circle: [{ live_drawing_version: 1, description: "Mover círculo", agreement, units: "in", before: { title: "D", insunits: 4, dirty: false, entities: [{ handle: "1", geometry: { type: "circle", center: { x: 0, y: 0 }, radius: 5 } }, { handle: "2", geometry: { type: "spline" } }] }, operation: { action: "move_circle", handle: "1", delta: [1, 0] } }, /1 pulgadas en horizontal[\s\S]*Deshacer en CADCraft[\s\S]*No se dibujan otros 1/, "svg.drawing"],
    block: [{ dimensions_mm: { length: 60, width: 40, height: 5 } }, /largo 60[\s\S]*No hace falta/, "svg.drawing"],
    web: [{ public_document_version: 1, url: "https://example.org/a?b=c", purpose: "Consultar" }, /https:\/\/example\.org\/a\?b=c[\s\S]*no se puede retirar/, undefined],
  };
  for (const [name, [input, expected, preview]] of Object.entries(proposals)) {
    await page.setViewportSize({ width: 1150, height: 820 });
    await page.evaluate(([name, input]) => { window.fixture.job = { sequence: 1, busy: false, error: null, approval_id: name, snapshot: { schema_version: 1, project_id: "p", phase: "awaiting_approval", input: { job_id: name, ...input } } }; }, [name, input]);
    await send(`Prepara ${name}`);
    await page.locator("#approve:enabled").waitFor();
    const review = await page.locator("#change-review").innerText();
    assert.match(review, expected, `${name}: ${review}`);
    assert(!/undefined|NaN/.test(review), review);
    for (const label of ["Qué cambia", "Dónde se guarda", "¿Se puede deshacer?"]) assert(review.includes(label), `${name} omits ${label}`);
    if (input.agreement) assert.match(review, /Se perdería: Historial[\s\S]*Supuesto sin medir: Ajuste sin medir <img src=x>/);
    assert.equal(await page.locator("#change-review img").count(), 0);
    assert.equal(await page.locator(`#change-review ${preview ?? "figure"}`).count(), preview ? 1 : 0, `${name} preview`);
    for (const size of [{ width: 1150, height: 820 }, { width: 800, height: 650 }]) {
      await page.setViewportSize(size);
      for (const id of ["#approve", "#cancel-job", "#send"]) await inView(id);
      assert.equal(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth), true, `${name} scrolls the page`);
    }
    assert(await page.locator("#change-review dt").filter({ hasText: "¿Se puede deshacer?" }).evaluate(node => node.getBoundingClientRect().bottom <= document.getElementById("approval-body").getBoundingClientRect().bottom), `${name} hides the undo note below the card`);
    // Full conditions remain one step away, and stay open while background updates arrive.
    await page.locator("#change-more > summary").click();
    assert((await page.locator("#change-facts li").count()) > 0);
    await page.evaluate(() => document.getElementById("prompt").dispatchEvent(new Event("input")));
    await page.setViewportSize({ width: 1150, height: 820 });
    if (name === "circle" || name === "pcb") {
      const [before, after] = await page.locator(name === "pcb" ? "#change-review rect:not(.context)" : "#change-review circle").evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().x));
      assert(after > before, `${name} preview moves the wrong way`);
    }
  }
  // A late "running" update never replaces the finished result.
  await page.evaluate(() => {
    const invoke = window.__TAURI_INTERNALS__.invoke;
    window.__TAURI_INTERNALS__.invoke = async (command, args) => { const reply = await invoke(command, args); if (command === "approve_operation") window.lateUpdate = () => args.events.onmessage({ ...structuredClone(reply), sequence: 0, busy: true, snapshot: { ...structuredClone(reply.snapshot), phase: "running" } }); return reply; };
  });
  await page.evaluate(input => { window.fixture.job.snapshot.input = { job_id: "undo", ...input }; window.fixture.job.approval_id = "undo"; }, proposals.sketch[0]);
  await send("Prepara el último"); await page.locator("#approve:enabled").click();
  await page.locator("#undo-status").filter({ hasText: "Deshacer en Arduino Agent" }).waitFor();
  assert.equal(await page.locator("#approval").isVisible(), false);
  await page.locator("#send:enabled").waitFor();
  await page.evaluate(() => window.lateUpdate());
  assert.equal(await page.locator("#cancel-running").isVisible(), false);
  assert.match(await page.locator("#undo-status").innerText(), /Deshacer en Arduino Agent/);

  // Stop appears only while something runs.
  assert.equal(await page.locator("#stop").isVisible(), false);
  await page.evaluate(() => { window.holdReply = true; });
  await page.locator("#prompt").fill("Trabajo largo"); await page.locator("#send").click();
  await page.locator("#stop:enabled").waitFor(); await inView("#stop");

  const diff = await page.evaluate(async () => { const { lineDiff } = await import("/src/change-preview.ts"); return [lineDiff("a", "a"), lineDiff("a\r\nb", "a\nb"), lineDiff("1\n2\n3\n4\n5\n6", "1\n2\n3\n4\nX\n6", 1).map(line => line.kind + line.text), lineDiff("x\n".repeat(1500), "y\n".repeat(1500)).filter(line => line.kind === "added").length]; });
  assert.deepEqual(diff, [[], [], ["same4", "removed5", "addedX", "same6"], 1500]);
  assert.deepEqual(errors, []);
  console.log("PASS: first-run guidance, connection check, sign-in events, safe reply formatting, seven approval reviews with previews at default and minimum window sizes, undo guidance and stop visibility");
} finally { await browser?.close(); await server.close(); }
