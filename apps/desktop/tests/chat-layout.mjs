// The approval, message box and first-run help stay usable at the app's default and minimum window sizes.
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { clientSetup } from "./client-setup.mjs";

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
      if (command === "connect_client") { snapshot.codex_login = { id: `login-${++id}`, sequence: 1, busy: true, cancelled: false, connected: false, auth_url: null, error: null }; window.logins.push(args.events); window.calls.push(command); return structuredClone(snapshot); }
      if (command === "open_login") { window.opened = [...window.opened ?? [], args.id]; return null; }
      if (command === "cancel_login") { window.calls.push(command); snapshot.codex_login = { ...snapshot.codex_login, sequence: snapshot.codex_login.sequence + 1, busy: false, cancelled: true, auth_url: null }; return structuredClone(snapshot.codex_login); }
      return invoke(command, args);
    };
    window.loginEvent = (attempt, change) => { const view = { ...snapshot.codex_login, id: `login-${attempt}`, ...change }; if (attempt === id) snapshot.codex_login = view; window.logins[attempt - 1].onmessage(structuredClone(view)); };
    snapshot.codex = { version: "0.159.2" }; snapshot.client_issues.codex = null;
  });
  await page.locator("#recheck").click();
  await page.locator("#connection-check").getByRole("button", { name: "Conectar cuenta", exact: true }).click();
  await page.evaluate(() => window.loginEvent(1, { sequence: 2, auth_url: "https://auth.openai.com/oauth/authorize?state=fixture" }));
  await page.locator("#open-login").waitFor();
  assert.deepEqual(await page.evaluate(() => window.opened), ["login-1"], "The browser did not open once for this sign-in");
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
  await clientSetup(browser, url);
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

  // A missing program is offered in the chat: what, from whom, how big and where. Only the button installs it.
  await page.evaluate(() => {
    const invoke = window.__TAURI_INTERNALS__.invoke; let route = 0; window.installs = []; window.prompts = []; window.installed = [];
    const item = (name, source, bytes, installer) => ({ name, source, bytes, installer, license: "MIT <img src=x onerror=window.injected=true>" });
    const offers = {
      freecad: { name: "FreeCAD", items: [item("FreeCAD 1.1.4", "github.com", 418088341, false), item("CADPilot 0.7.7", "codeload.github.com", 16412139, false), item("Python 3.12.10", "www.python.org", 11133606, false), item("Bibliotecas", "files.pythonhosted.org", 15123459, false)], disk_bytes: 2371000000, note: "Usa una configuración propia.", open_required: true, can_open: true },
      kicad: { name: "KiCad", items: [item("KiCad 10.0.7", "kicad-downloads.s3.cern.ch", 968953784, true)], disk_bytes: 0, note: null, open_required: false, can_open: false },
    };
    window.needProgram = program => { window.fixture.job = null; window.fixture.program_route = { id: `route-${++route}`, program, status: "unavailable", message: "Hazlo puede instalarlo si lo apruebas.", connection_id: null, transport: null, tools: [], installable: true }; };
    window.__TAURI_INTERNALS__.invoke = async (command, args) => {
      if (command.startsWith("start_")) window.prompts.push(args.prompt);
      if (command === "program_offer") { const offer = offers[args.program], done = window.installed.includes(args.program); return offer ? { ...offer, program: args.program, installed: done, items: done ? [] : offer.items, download_bytes: 0, folder: `C:\\Users\\a\\AppData\\Local\\mx.hazlomexa.desktop\\apps\\${args.program}`, can_open: done && offer.can_open, removable: done } : null; }
      if (command === "install_program") return new Promise((resolve, reject) => { window.installs.push({ ...args, resolve, reject }); args.events.onmessage("install-id"); });
      if (command === "cancel_source_inspection") { window.installs.at(-1).reject("Instalación detenida."); return true; }
      if (command === "connect_native_tools") { args.events.onmessage("connect-id"); if (!window.installed.includes(args.program)) throw "Falta el programa."; window.fixture.program_route = null; return { connection_id: "c", transport: "mcp", tools: [{ name: "list_documents" }] }; }
      if (command === "disconnect_native_tools") { window.fixture.program_route = null; return; }
      if (command === "remove_program") { window.installed = window.installed.filter(name => name !== args.program); window.fixture.program_route = null; return; }
      return invoke(command, args);
    };
    window.needProgram("freecad");
  });
  await send("Quiero una pieza");
  await page.locator("#approve-install:enabled").waitFor();
  assert.match(await page.locator("#install-offer").innerText(), /¿Instalar FreeCAD\?[\s\S]*418 MB de github\.com · licencia: MIT <img[\s\S]*AppData[\s\S]*2,4 GB[\s\S]*Hazlo abre FreeCAD[\s\S]*configuración propia/);
  assert.equal(await page.locator("#install-offer img").count(), 0);
  assert.equal(await page.evaluate(() => window.installs.length), 0, "The AI's choice installed a program without the person's approval");
  for (const size of [{ width: 800, height: 650 }, { width: 1150, height: 820 }]) {
    await page.setViewportSize(size);
    for (const id of ["#approve-install", "#dismiss-install", "#send"]) await inView(id);
  }
  await page.locator("#dismiss-install").click();
  assert.equal(await page.locator("#install-offer").isVisible(), false);
  await page.evaluate(() => window.needProgram("freecad")); await send("Ahora sí");
  // Stopping keeps the offer; accepting shows progress, connects and resumes the same request once.
  await page.locator("#approve-install:enabled").click();
  await page.evaluate(() => window.installs[0].progress.onmessage({ step: "download", name: "FreeCAD 1.1.4", done: 209e6, total: 460e6 }));
  assert.match(await page.locator("#install-status").innerText(), /Descargando FreeCAD 1\.1\.4 · 209 MB de 460 MB/);
  assert.equal(await page.locator("#install-progress").evaluate(node => Math.round(node.position * 100)), 45);
  assert.equal(await page.locator("#stop").innerText(), "Detener instalación"); await inView("#stop");
  assert.equal(await page.locator("#send").isEnabled(), false);
  await page.locator("#stop").click();
  await page.locator("#approve-install:enabled").waitFor();
  assert.match(await page.locator("#chat-progress").innerText(), /Instalación detenida/);
  await page.locator("#approve-install").click();
  const before = await page.evaluate(() => { const count = window.prompts.length; window.installed.push("freecad"); window.installs[1].resolve(false); return count; });
  await page.waitForFunction(count => window.prompts.length > count, before); await page.locator("#send:enabled").waitFor();
  const resumed = await page.evaluate(() => window.prompts);
  assert.equal(resumed.length, before + 1);
  assert.match(resumed.at(-1), /Acepté instalar FreeCAD[\s\S]*Continúa con mi última petición/);
  assert.equal(JSON.parse(resumed.at(-1)).desktop_context.native_tools.connection_id, "c");
  assert.equal(await page.locator("#install-offer").isVisible(), false);
  assert.equal(await page.locator(".message.user").filter({ hasText: "Acepté instalar" }).count(), 0, "Hazlo put words in the person's mouth");
  await page.locator("#setup").click();
  await page.locator("#program-actions").getByRole("button", { name: "Abrir FreeCAD", exact: true }).waitFor();
  await page.locator("#program-actions").getByRole("button", { name: "Quitar la copia instalada por Hazlo", exact: true }).click();
  await page.locator("#status-line").filter({ hasText: /FreeCAD.*falta conectar/ }).waitFor();
  assert.equal(await page.locator("#install-offer").isVisible(), false, "Removing a program offered it again at once");
  await page.locator("#close-side").click();
  // Publisher installers belong to the person: Hazlo waits for them before connecting.
  await page.evaluate(() => window.needProgram("kicad")); await send("Ahora una placa");
  await page.locator("#approve-install").filter({ hasText: "Descargar y abrir instalador" }).click();
  await page.evaluate(() => window.installs.at(-1).resolve(true));
  const finish = page.locator("#approve-install:enabled").filter({ hasText: "Ya terminé, conectar" });
  await finish.click(); await page.locator("#approve-install:enabled").waitFor();
  assert.equal(await page.locator("#install-offer").isVisible(), true, "An unfinished installer was treated as done");
  assert.equal(await page.evaluate(() => window.injected), undefined);

  // Stop appears only while something runs.
  assert.equal(await page.locator("#stop").isVisible(), false);
  await page.evaluate(() => { window.holdReply = true; });
  await page.locator("#prompt").fill("Trabajo largo"); await page.locator("#send").click();
  await page.locator("#stop:enabled").waitFor(); await inView("#stop");

  const diff = await page.evaluate(async () => { const { lineDiff } = await import("/src/change-preview.ts"); return [lineDiff("a", "a"), lineDiff("a\r\nb", "a\nb"), lineDiff("1\n2\n3\n4\n5\n6", "1\n2\n3\n4\nX\n6", 1).map(line => line.kind + line.text), lineDiff("x\n".repeat(1500), "y\n".repeat(1500)).filter(line => line.kind === "added").length]; });
  assert.deepEqual(diff, [[], [], ["same4", "removed5", "addedX", "same6"], 1500]);
  assert.deepEqual(errors, []);
  console.log("PASS: first-run guidance, connection check, sign-in events, safe reply formatting, seven approval reviews with previews at default and minimum window sizes, undo guidance, program installation and stop visibility");
} finally { await browser?.close(); await server.close(); }
