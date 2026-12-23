import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { createServer } from "vite";
import { chromium } from "playwright-core";
import {checkInitialChat} from "./initial-chat-check.mjs";

const root = path.resolve(import.meta.dirname, "..");
const mainSource = await readFile(path.join(root, "src-tauri/src/main.rs"), "utf8");
const buildSource = await readFile(path.join(root, "src-tauri/build.rs"), "utf8");
const capability = JSON.parse(await readFile(path.join(root, "src-tauri/capabilities/main.json"), "utf8"));
const handlers = mainSource.match(/generate_handler!\[([^\]]+)\]/)[1].split(",").map(name => name.trim().split("::").at(-1)).sort();
const declared = [...buildSource.match(/\.commands\(&\[([^\]]+)\]/)[1].matchAll(/"([a-z_]+)"/g)].map(match => match[1]).sort();
assert.deepEqual(declared, handlers, "Desktop permission declarations must cover the actual command handler");
assert.deepEqual([...capability.permissions].sort(), declared.map(command => `allow-${command.replaceAll("_", "-")}`).sort(), "Bundled chat permissions must match the declared app commands");
assert.deepEqual(capability.webviews, ["main"]);
assert.equal(capability.remote, undefined, "App commands must not be granted to remote pages");
const server = await createServer({ root, server: { host: "127.0.0.1", port: 0 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.HAZLOMEXA_TEST_BROWSER ?? "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: true });
  const initialPage = await browser.newPage();
  await initialPage.addInitScript(() => {
    window.initialCalls = [];
    const snapshot = {project:null,job:null,inference:null,recovered:[],freecad:"",freecad_available:false};
    window.__TAURI_INTERNALS__ = {transformCallback:()=>1,unregisterCallback:()=>{},invoke:async command=>{
      window.initialCalls.push(command);
      if(command==="detect_clients") { snapshot.codex={version:"0.159.2"}; snapshot.claude={version:"2.1.302"}; }
      if(command==="program_offer")return null;
      if(!["get_snapshot","detect_clients"].includes(command)) throw Error("Initial chat dispatched an unexpected command");
      return structuredClone(snapshot);
    }};
  });
  for (let reload = 0; reload < 2; reload++) {
    if (reload) await initialPage.reload(); else await initialPage.goto(server.resolvedUrls.local[0]);
    await initialPage.locator("#open-project:enabled").waitFor({state:"attached"});
    await checkInitialChat(initialPage,await initialPage.evaluate(()=>window.__TAURI_INTERNALS__.invoke("get_snapshot")));
    assert.equal((await initialPage.evaluate(()=>window.initialCalls)).filter(command=>command==="detect_clients").length,1,"Discover clients once on startup without authentication");
    assert((await initialPage.evaluate(()=>window.initialCalls)).every(command=>["get_snapshot","detect_clients","program_offer"].includes(command)));
  }
  await initialPage.close();
  const page = await browser.newPage({ viewport: { width: 1200, height: 1000 } });
  const errors = []; page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => {
    let callback = 0;
    const snapshot = { project: ["project-one", "C:\\owned\\project"], job: null, inference: null, recovered: [], freecad: "owned-freecad", freecad_available: true, codex: { version: "fixture" }, codex_login: { id: "login", sequence: 1, busy: false, cancelled: false, connected: true, auth_url: null, error: null }, claude: { version: "fixture" } };
    const copy = () => structuredClone(snapshot);
    window.setCompletedJob = input => {
      snapshot.job = { snapshot: { schema_version: input.native_tools_version ? 17 : input.live_drawing_version ? 16 : input.live_agent_version ? 15 : input.live_pcb_version ? 14 : input.live_cad_version ? 13 : 12, project_id: snapshot.project[0], input, phase: "completed", audit: { created_unix_ms: 3000, files_verified: true, source: { provider: "mcp" } } }, approval_id: null, sequence: 1, busy: false, error: null };
    };
    window.setPendingJob = input => { window.setCompletedJob(input); snapshot.job.snapshot.phase = "awaiting_approval"; snapshot.job.approval_id = "private-approval"; };
    window.calls = []; window.approvals = 0;
    window.__TAURI_INTERNALS__ = { transformCallback: () => ++callback, unregisterCallback: () => {}, invoke: async (command, args) => {
      window.calls.push({ command, args });
      if ((command === "get_snapshot" || command === "detect_clients")) return copy();
      if (command === "connect_native_tools") {args.events.onmessage(crypto.randomUUID());if(args.automatic&&!window.autoNativeInstalled&&!window.preparedPrograms?.includes(args.program)) throw "No se encontraron herramientas compatibles instaladas.";snapshot.program_route=null;return {connection_id:"native-connection",catalog_sha256:"d".repeat(64),transport:args.mcp ? "mcp" : "cli",tools:[{name:"program_owned_tool"},{name:"observe_native_state"}]};}
      if (command === "program_offer") {
        const missing=!window.preparedPrograms?.includes(args.program),installer=args.program!=="serial";
        return ["tshark","usbpcap","serial"].includes(args.program) ? {program:args.program,name:args.program,installed:!missing,items:missing?[{name:args.program,license:"GPL",source:"example.org",bytes:2e6,installer}]:[],download_bytes:2e6,disk_bytes:0,folder:"C:\\owned\\apps",note:null,can_open:false,open_required:false,removable:false} : null;
      }
      if (command === "install_program") {
        args.events.onmessage(crypto.randomUUID());
        if(window.prepareCancelled) throw "Instalación detenida.";
        if(args.program==="serial") window.preparedPrograms=[...(window.preparedPrograms??[]),args.program];
        return args.program!=="serial";
      }
      if (command === "disconnect_native_tools") {snapshot.program_route=null;return;}
      if (command === "install_agent_companion") {
        if (window.refuseCompanionInstall) throw "No se reemplazó el complemento existente.";
        return "Complemento instalado. Guarda tu trabajo y reinicia Arduino Agent para activarlo.";
      }
      if (["discover_cad_document","discover_drawing","discover_slice","discover_live_pcb","discover_live_drawing"].includes(command)) {
        if(window.rejectInspectionPicker) throw "Selección cancelada.";
        window.previousInspectionEvent = window.inspectionEvent;
        window.inspectionEvent = id => args.events.onmessage(id);
        window.inspectionId = crypto.randomUUID(); args.events.onmessage(window.inspectionId);
        if(window.holdInspection) await new Promise(resolve=>{window.finishInspection=resolve;});
      }
      if(command === "cancel_source_inspection") {
        if(args.id!==window.inspectionId) throw Error("Stale inspection cancellation");
        window.finishInspection();
        await new Promise(resolve=>setTimeout(resolve,20));
        return window.cancelInspectionAccepted ?? true;
      }
      if (command === "select_codex" || command === "select_claude" || command === "select_freecad" || command === "select_cadcraft" || command === "select_arduino" || command === "connect_agent" || command === "select_kicad" || command === "select_konnect" || command === "select_orca") return copy();
      if (command === "discover_schematic") return { id: "selected-sheet", project_id: snapshot.project[0], name: "Circuito.kicad_sch", sha256: "a".repeat(64), components: [] };
      if (command === "discover_pcb") return { id: "selected-board", project_id: window.foreignSource ? "foreign-project" : snapshot.project[0], name: "Placa.kicad_pcb", sha256: "b".repeat(64), components: [] };
      if (command === "discover_live_pcb") { if (args.connection.endpoint !== "ipc://C:/owned/kicad/api.sock" || args.connection.token !== "fixture-api-secret") throw Error("Incorrect native connection fixture"); return { id: window.holdInspection ? "late-live-board" : "live-board", project_id: snapshot.project[0], name: "Placa.kicad_pcb", observation: { document_sha256: "2".repeat(64), job_id: "native-read", native_pcb_version: 1, instance_sha256: "a".repeat(64), state_sha256: "d".repeat(64), source_is_untrusted_data: true, components: [] } }; }
      if (command === "discover_live_drawing") {
        if(args.port!==47321) throw Error("Wrong selected native port");
        return {id:"selected-native-drawing",project_id:snapshot.project[0],observation:{instance_id:"native-instance",binding_sha256:"d".repeat(64),title:"Plano abierto.dxf",insunits:4,dirty:true,entities:[]}};
      }
      if (command === "discover_drawing") return { id: window.holdInspection ? "late-selected-drawing" : "selected-drawing", project_id: snapshot.project[0], inspection: { source_name: "Plano.dxf", source_sha256: "c".repeat(64) } };
      if (command === "discover_cad_document") return { id: window.holdInspection ? "late-selected-cad-document" : "selected-cad-document", project_id: window.foreignCad ? "foreign-project" : snapshot.project[0], inspection: { source_name: "Pieza.FCStd", source_sha256: "1".repeat(64), preview: {catalog:{Target:"Part::Box"},measurements:{Target:{dimensions_mm:{length:10,width:20,height:30}}}} } };
      if (command === "discover_slice") return { id: window.holdInspection ? "late-selected-slice" : "selected-slice", project_id: window.foreignSlice ? "foreign-project" : snapshot.project[0], preview: { source_name: "Pieza.stl", source_sha256: "e".repeat(64), selection_sha256: "f".repeat(64), triangles: 12, bounds_file_coordinates: [[0,0,0],[10,10,10]], declared_bed: null, bed_profiles: [] } };
      if (command === "select_agent_sketch") { snapshot.agent_source = { project_id: snapshot.project[0], source_name: "Sketch.ino", source: "void setup() {}" }; return copy(); }
      if (command === "select_project") { snapshot.project = window.otherFolder ? ["project-one", "C:\\owned\\other-folder"] : ["project-one", "C:\\owned\\project"]; snapshot.job = null; if (snapshot.chat) snapshot.chat.text = "PREVIOUS FOLDER RESPONSE"; return copy(); }
      if (command === "start_codex_chat" || command === "start_claude_chat" || command === "start_ollama_chat") {
        if (window.chatFailure === "start") throw Error("No se pudo conectar con la IA. <img src=x onerror=window.failureInjected=true>");
        const provider = command === "start_codex_chat" ? "codex" : command === "start_claude_chat" ? "claude" : args.profile === "cloud" ? "ollama_cloud" : "ollama_local";
        snapshot.chat = { provider, id: crypto.randomUUID(), project_id: snapshot.project[0], sequence: 1, busy: true, cancelled: false, text: "", error: null };
        const chat = snapshot.chat;
        const finish = () => {
          if (snapshot.chat?.id !== chat.id || chat.cancelled) return;
          if(window.nextProgramRoute) {snapshot.program_route=window.nextProgramRoute;delete window.nextProgramRoute;}
          chat.sequence++; chat.busy = false; chat.question = null; chat.text = window.replyText ?? "Primero revisemos el documento. <img src=x onerror=window.injection=true>";
          if (window.chatFailure === "event") { chat.text = ""; chat.error = "La IA interrumpió la conexión. <img src=x onerror=window.failureInjected=true>"; }
          if (provider === "codex" || provider === "claude") snapshot[provider === "codex" ? "codex_conversation_ready" : "claude_conversation_ready"] = true;
          if (window.makeProposal) {
            window.makeProposal = false;
            snapshot.job = { snapshot: { schema_version: 2, project_id: snapshot.project[0], input: { schema_version: 1, job_id: "native-job", dimensions_mm: { length: 25.4, width: 10, height: 5 } }, phase: "awaiting_approval", audit: { created_unix_ms: 1000, source: { provider: "mcp" } } }, approval_id: "private-approval", sequence: 1, busy: false, error: null };
          }
          if (window.makeNativePlan) {
            window.makeNativePlan = false;
            snapshot.job = { snapshot: { schema_version: 10, project_id: snapshot.project[0], input: { schema_version: 3, job_id: "drawing-native-job", cadcraft_version: "0.5.0", source_name: "Plano.dxf", output_format: "dxf", units: "mm", circle: null, allow_loss: false, native_tools: { intent: "Mover la pieza <img src=x>", calls: [{ command: "move", params: { handles: ["100"], delta: [25.4, 0] } }] } }, phase: "awaiting_approval", audit: { created_unix_ms: 2000, source: { provider: "mcp" } } }, approval_id: "private-approval", sequence: 1, busy: false, error: null };
            snapshot.job.snapshot.input.native_source = [{ handle: "100", type: "Circle", geometry: { type: "circle", center: { x: 0, y: 0, z: 0 }, radius: 10 } }];
          }
          args.events.onmessage(structuredClone(chat));
        };
        window.staleChatEvent = window.chatEvent;
        window.chatEvent = view => args.events.onmessage(view);
        window.finishChat = finish;
        if (window.askQuestion) {
          window.askQuestion = false; chat.sequence++;
          chat.question = { id: "question-one", questions: [{ id: "unit", question: "¿Milímetros o pulgadas?", options: [{ label: "mm", description: "Milímetros" }, { label: "in", description: "Pulgadas" }], isOther: false, isSecret: false }, { id: "private", question: "Dato privado de prueba", options: null, isOther: true, isSecret: true }] };
        } else if (!window.holdChat) setTimeout(finish, 20);
        return copy();
      }
      if (command === "answer_codex_question") { assertAnswers(); window.finishChat(); return copy().chat; function assertAnswers() { if (args.answers.unit !== "in" || args.answers.private !== "fixture-private-answer") throw Error("Incorrect fixture answers"); } }
      if (command === "cancel_chat") { snapshot.chat.sequence++; snapshot.chat.cancelled = true; snapshot.chat.busy = false; snapshot.chat.question = null; return copy().chat; }
      if (command === "approve_operation") {
        if (args.approvalId !== "private-approval" || snapshot.job.snapshot.phase !== "awaiting_approval") throw Error("Approval replay");
        if (window.rejectApproval) throw Error("Fixture approval failed");
        window.approvals++; const running = copy().job; running.sequence++; running.busy = true; running.snapshot.phase = "running";
        snapshot.job = structuredClone(running);
        window.finishJob = () => { snapshot.job.sequence++; snapshot.job.busy = false; snapshot.job.snapshot.phase = window.jobOutcome ?? "completed"; snapshot.job.snapshot.audit.files_verified = snapshot.job.snapshot.phase === "completed"; snapshot.job.error = snapshot.job.snapshot.phase === "failed" ? window.jobError ?? "Native operation outcome is uncertain" : null; snapshot.job.approval_id = null; args.events.onmessage(copy().job); };
        if (!window.delayJob) window.finishJob();
        return running;
      }
      if (command === "cancel_job") { snapshot.job.sequence++; snapshot.job.busy = false; snapshot.job.snapshot.phase = "cancelled"; snapshot.job.approval_id = null; return copy().job; }
      if (command === "conversation_history") {
        const key = `project-history:${JSON.stringify([args.projectId,args.projectDirectory,args.provider])}`;
        if(args.value!==null) {localStorage.setItem(key,args.value);return null;}
        return localStorage.getItem(key);
      }
      if (command === "open_artifact") return "Resultado <img src=x onerror=window.reportInjection=true>";
      throw Error(`Unexpected IPC: ${command}`);
    } };
  });
  await page.goto(server.resolvedUrls.local[0]);
  await page.locator("#send:enabled").waitFor();
  assert.equal(await page.locator("#connections").getAttribute("open"), null);
  assert.equal(await page.locator("#length, #pcb-x, #konnect-value, #sketch-source, #workflow").count(), 0, "Editing forms leaked into the new production entry");
  assert.match(await page.locator("#conversation").innerText(), /No necesitas conocer/);
  await page.locator("#setup").click();
  await page.locator("#program").selectOption("agent");
  assert.equal(await page.evaluate(() => window.calls.filter(call => call.command === "install_agent_companion").length), 0);
  const installCompanion = page.getByRole("button", {name:"Instalar complemento para el sketch abierto",exact:true});
  await installCompanion.click();
  await page.locator("#send:enabled").waitFor();
  assert.match(await page.locator("#chat-progress").innerText(), /Guarda tu trabajo y reinicia Arduino Agent/);
  assert.equal(await page.evaluate(() => window.calls.filter(call => call.command === "install_agent_companion").length), 1);
  assert.deepEqual(await page.evaluate(() => window.calls.find(call => call.command === "install_agent_companion").args), {});
  await page.evaluate(() => { window.refuseCompanionInstall = true; });
  await installCompanion.click();
  await page.locator("#send:enabled").waitFor();
  assert.match(await page.locator("#error").innerText(), /No se reemplazó/);
  const send = async text => { await page.locator("#prompt").fill(text); await page.locator("#send").click(); await page.locator("#send:enabled").waitFor(); };
  await page.setViewportSize({width:1200,height:760});
  for (const provider of ["codex","claude","ollama_local","ollama_cloud"]) {
    await page.locator("#provider").selectOption(provider);
    await page.locator("#program").selectOption("planning");
    if(await page.locator("#connections").getAttribute("open")!==null) await page.locator("#connections > summary").click();
    for(const failure of ["start","event"]) {
      await page.evaluate(failure=>{window.chatFailure=failure;},failure);
      await send("Quiero modificar mi diseño, pero no sé las medidas.");
      await page.locator("#error:visible").waitFor();
      assert.match(await page.locator("#error").innerText(),/conexión|conectar/);
      assert(await page.locator("#error").evaluate(node=>{const r=node.getBoundingClientRect();return r.top>=0 && r.bottom<=innerHeight;}),"Chat failure explanation was outside the message viewport");
      assert.equal(await page.locator("#error img").count(),0);
      assert.equal(await page.evaluate(()=>window.failureInjected),undefined);
      assert.equal(await page.evaluate(()=>window.approvals),0);
      await page.locator("#new-chat").click();
    }
    await page.locator("#setup").click();
  }
  await page.evaluate(()=>{delete window.chatFailure;});
  await page.setViewportSize({width:1200,height:1000});
  for (const provider of ["codex", "claude", "ollama_local", "ollama_cloud"]) {
    await page.locator("#provider").selectOption(provider);
    await page.locator("#program").selectOption("planning");
    assert.equal(await page.locator("#program-actions button").count(), 0);
    await send("Quiero crear algo para sujetar una planta y no sé qué programa usar.");
    const call = await page.evaluate(() => window.calls.filter(call => call.command.startsWith("start_")).at(-1));
    assert.equal(call.args.program, "planning");
    const prompt = JSON.parse(call.args.prompt);
    assert.equal(prompt.desktop_context.program_selection_required, false);
    assert.equal(prompt.desktop_context.live_mutations_allowed, false);
    assert.equal(prompt.desktop_context.document_scope, "agent_program_routing");
    assert.equal(prompt.desktop_context.current_job, null);
    assert.equal(prompt.desktop_context.cad_document_source, undefined);
    assert.deepEqual(Object.keys(prompt.desktop_context.available_programs), ["freecad", "drawing", "arduino", "agent", "kicad", "slice", "rea", "tshark", "usbpcap", "serial"]);
    assert.match(prompt.instruction, /usa select_program tú mismo/);
    assert.equal(await page.locator("#choose-program").count(),0);
    await page.evaluate(()=>{window.nextProgramRoute={id:crypto.randomUUID(),program:"rea",status:"connected",message:null,connection_id:"agent-rea",transport:"mcp",tools:["observe_native_state"]};});
    await send("Investiga el software con la herramienta adecuada.");
    await page.waitForFunction(()=>document.querySelector("#program").value==="rea");
    assert.match(await page.locator("#connection-status").innerText(),/Rea integrado/);
    await send("Continúa leyendo lo que encontraste.");
    const routed=await page.evaluate(()=>window.calls.filter(call=>call.command.startsWith("start_")).at(-1));
    assert.equal(routed.args.program,"rea");
    assert.equal(JSON.parse(routed.args.prompt).desktop_context.native_tools.connection_id,"agent-rea");
    await page.evaluate(()=>{window.nextProgramRoute={id:crypto.randomUUID(),program:"tshark",status:"unavailable",message:"Falta herramienta; no se descargó nada.",connection_id:null,transport:null,tools:[]};});
    await send("Prepara la observación de red si es posible.");
    await page.waitForFunction(()=>document.querySelector("#program").value==="tshark");
    assert.match(await page.locator("#chat-progress").innerText(),/Falta herramienta/);
    await send("Continúa con la investigación pública.");
    const unavailable=await page.evaluate(()=>window.calls.filter(call=>call.command.startsWith("start_")).at(-1));
    assert.equal(JSON.parse(unavailable.args.prompt).desktop_context.native_tools,undefined);
    assert.equal(JSON.parse(unavailable.args.prompt).desktop_context.document_scope,"native_connection_unavailable");
    await page.evaluate(()=>{window.autoNativeInstalled=true;});
    await page.locator("#setup").click();
    await page.getByRole("button",{name:"Detectar y conectar automáticamente",exact:true}).click();
    await page.locator("#send:enabled").waitFor();
    await send("Ya está disponible; continúa con sus herramientas.");
    const reconnected=await page.evaluate(()=>window.calls.filter(call=>call.command.startsWith("start_")).at(-1));
    assert.equal(JSON.parse(reconnected.args.prompt).desktop_context.native_tools.connection_id,"native-connection");
    assert.equal(JSON.parse(reconnected.args.prompt).desktop_context.document_scope,"device_diagnostics");
    await page.evaluate(()=>{window.autoNativeInstalled=false;});
    assert.equal(await page.evaluate(()=>window.calls.filter(call=>call.command==="install_program").length),0);
    assert.equal(await page.evaluate(() => window.approvals), 0);
    await page.locator("#setup").click();
  }
  for (const provider of ["codex", "claude", "ollama_local", "ollama_cloud"]) {
    await page.locator("#provider").selectOption(provider);
    if (provider.startsWith("ollama_")) {
      assert.equal(await page.locator("#select-client").isVisible(), false);
      assert.equal(await page.locator("#connect-account").isVisible(), false);
      assert.match(await page.locator("#login-status").innerText(), /No se descargan modelos/);
    }
    for (const program of ["freecad", "drawing", "arduino", "agent", "kicad", "slice"]) {
      await page.locator("#program").selectOption(program);
      await send(`Quiero cambiar mi diseño con ${program}; todavía no conozco las medidas. Usa pulgadas cuando confirmemos su tamaño.`);
      const call = await page.evaluate(() => window.calls.filter(call => call.command.startsWith("start_")).at(-1));
      assert.equal(call.command, provider === "codex" ? "start_codex_chat" : provider === "claude" ? "start_claude_chat" : "start_ollama_chat");
      assert.equal(call.args.program,program,"Selected program must bind the backend tool connection");
      if (provider.startsWith("ollama_")) assert.equal(call.args.profile, provider === "ollama_local" ? "local_experimental" : "cloud");
      const prompt = JSON.parse(call.args.prompt);
      assert.equal(prompt.desktop_context.live_document_connection, program === "freecad" || program === "agent" ? null : false);
      assert.equal(prompt.desktop_context.live_mutations_allowed, program === "freecad" || program === "agent");
      if (program === "freecad") assert.equal(prompt.desktop_context.native_connection_check, "inspect_open_cad_documents");
      if (program === "agent") {
        assert.equal(prompt.desktop_context.native_connection_check,"inspect_open_agent_documents");
        assert.match(prompt.instruction,/propose_open_agent_change/);
        assert.match(await page.locator("#document-scope").innerText(),/incluso sin guardar/);
      }
      assert.equal(prompt.desktop_context.document_scope, program === "agent" ? "open_agent_and_explicit_saved_copies" : program === "freecad" ? "open_freecad_and_explicit_saved_copies" : "saved_files_and_verified_copies");
      assert.equal(prompt.desktop_context.draft_fields, undefined, "Hidden form defaults were sent to the agent");
      assert.match(prompt.instruction, /no pidas rellenar formularios/);
      assert.match(prompt.instruction, /documento abierto/);
      assert.equal(await page.evaluate(() => window.approvals), 0);
    }
  }
  assert.equal(await page.locator("#conversation img").count(), 0);
  assert.equal(await page.evaluate(() => window.injection), undefined);
  for (const provider of ["ollama_local", "ollama_cloud"]) {
    await page.locator("#provider").selectOption(provider);
    await page.locator("#new-chat").click();
    await send("Quiero recrear una pieza; todavía no sé sus dimensiones.");
    await send("La usaré como soporte. Pregunta qué información necesitas.");
    const call = await page.evaluate(() => window.calls.filter(call => call.command === "start_ollama_chat").at(-1));
    const context = JSON.parse(call.args.prompt).recovered_conversation;
    assert.equal(call.args.newSession, true, "Ollama must refresh visible conversation and document context on each turn");
    assert(context.some(turn => turn.role === "user" && turn.content.includes("recrear una pieza")), "Ollama lost the earlier user intent");
    assert(context.some(turn => turn.role === "assistant" && turn.content.includes("revisemos el documento")), "Ollama lost the clarification context");
    assert(!await page.evaluate(() => Object.values(localStorage).join(" ").includes("private-approval")));
    await page.evaluate(() => { window.holdChat = true; });
    await page.locator("#prompt").fill("Voy a detener esta consulta de Ollama."); await page.locator("#send").click();
    await page.locator("#stop:enabled").waitFor(); await page.locator("#stop").click(); await page.locator("#send:enabled").waitFor();
    assert.match(await page.locator("#conversation").innerText(), /Conversación detenida/);
    await page.evaluate(() => { window.holdChat = false; });
  }
  for (const provider of ["codex", "claude", "ollama_local", "ollama_cloud"]) {
    await page.locator("#provider").selectOption(provider);
    await page.locator("#program").selectOption("slice");
    await page.evaluate(() => { window.foreignSlice = true; });
    await page.getByRole("button", { name: "Seleccionar modelo y perfiles…", exact: true }).click();
    assert.match(await page.locator("#error").innerText(), /otro proyecto/);
    await page.evaluate(() => { window.foreignSlice = false; });
    await page.getByRole("button", { name: "Seleccionar modelo y perfiles…", exact: true }).click();
    await send("Quiero preparar este modelo para imprimir, pero todavía no sé su escala. Inspecciona sus perfiles antes de preguntar lo que falte.");
    const call = await page.evaluate(() => window.calls.filter(call => call.command.startsWith("start_")).at(-1));
    assert.equal(call.command, provider === "codex" ? "start_codex_chat" : provider === "claude" ? "start_claude_chat" : "start_ollama_chat");
    const context = JSON.parse(call.args.prompt).desktop_context;
    assert.deepEqual(context.slice_source, { selection: "selected-slice", selection_sha256: "f".repeat(64), units_require_confirmation: true });
    for (const invented of ["units", "bed", "bed_temperature_c", "draft_fields"]) assert.equal(context[invented], undefined);
    assert.equal(await page.evaluate(() => window.approvals), 0);
    assert.match(await page.locator("#source-status").innerText(), /sin unidad declarada/);
  }
  await page.locator("#provider").selectOption("codex");
  await page.locator("#program").selectOption("kicad");
  await page.evaluate(() => { window.foreignSource = true; });
  await page.getByRole("button", { name: "Seleccionar PCB…", exact: true }).click();
  assert.match(await page.locator("#error").innerText(), /otro proyecto/);
  await page.evaluate(() => { window.foreignSource = false; });
  await page.getByRole("button", { name: "Seleccionar PCB…", exact: true }).click();
  await send("Aleja la resistencia del conector; primero inspecciona cuál es y pregunta lo necesario.");
  const board = await page.evaluate(() => JSON.parse(window.calls.filter(call => call.command === "start_codex_chat").at(-1).args.prompt));
  assert.equal(board.desktop_context.pcb_source.selection, "selected-board");
  assert.equal(board.desktop_context.schematic_source, undefined);
  assert(!JSON.stringify(board).includes("private-approval"));
  await page.locator("#program").selectOption("freecad");
  await page.getByRole("button",{name:"Seleccionar documento guardado e inspeccionar…",exact:true}).click();
  assert.equal(await page.locator("#approval").isVisible(),false,"Selecting FreeCAD created an inspection proposal");
  await send("Todavía no conozco sus medidas; revisa lo que hay y pregunta para qué lo necesito.");
  const cadSource = await page.evaluate(()=>JSON.parse(window.calls.filter(call=>call.command==="start_codex_chat").at(-1).args.prompt).desktop_context);
  assert.deepEqual(cadSource.cad_document_source,{selection:"selected-cad-document",source_sha256:"1".repeat(64)});
  assert.equal(cadSource.current_job,null);
  assert.equal(cadSource.live_document_connection,null);
  assert.equal(cadSource.live_mutations_allowed,true);
  assert.equal(await page.evaluate(()=>window.calls.filter(call=>call.command==="prepare_cadpilot").length),0);
  const sourcePick = await page.evaluate(()=>window.calls.filter(call=>call.command==="discover_cad_document").at(-1));
  assert.deepEqual(Object.keys(sourcePick.args),["events"],"Source selection invented user measurements or units");
  await page.evaluate(()=>{window.foreignCad=true;});
  await page.getByRole("button",{name:"Seleccionar documento guardado e inspeccionar…",exact:true}).click();
  await page.locator("#error:visible").waitFor();
  assert.match(await page.locator("#error").innerText(),/otro proyecto/);
  assert.equal(await page.locator("#approval").isVisible(),false);
  await page.evaluate(()=>{window.foreignCad=false;});
  await page.evaluate(() => { window.makeProposal = true; });
  await send("Prepara un cambio que pueda revisar.");
  await page.locator("#approval:visible").waitFor();
  assert.match(await page.locator("#change-summary").innerText(), /25.4 × 10 × 5 mm/);
  assert.equal(await page.evaluate(() => window.approvals), 0);
  await page.locator("#approve").click();
  await page.waitForFunction(() => document.querySelector("#job-status").textContent.includes("verificado"));
  assert.equal(await page.evaluate(() => window.approvals), 1);
  assert.equal(await page.locator("#approval").isVisible(), false, "A stale running reply replaced the completed event");
  await send("Ahora consulta el resultado antes de proponer otro cambio.");
  const followup = await page.evaluate(() => JSON.parse(window.calls.filter(call => call.command === "start_codex_chat").at(-1).args.prompt));
  assert.deepEqual(followup.desktop_context.current_job, { id: "native-job", phase: "completed" });
  for (const program of ["drawing", "arduino", "agent", "kicad", "slice"]) {
    await page.locator("#program").selectOption(program);
    await send("Inspecciona el documento de este programa antes de modificarlo.");
    const context = await page.evaluate(() => JSON.parse(window.calls.filter(call => call.command === "start_codex_chat").at(-1).args.prompt).desktop_context);
    assert.equal(context.current_job, null, `A FreeCAD result crossed into ${program}`);
  }
  await page.locator("#program").selectOption("slice");
  await page.getByRole("button", { name: "Seleccionar modelo y perfiles…", exact: true }).click();
  await send("Este es otro modelo; inspecciónalo antes de preparar su primer laminado.");
  const initialSlice = await page.evaluate(() => JSON.parse(window.calls.filter(call => call.command === "start_codex_chat").at(-1).args.prompt));
  assert.equal(initialSlice.desktop_context.current_job, null, "An old job was treated as the selected STL's result");
  assert.equal(initialSlice.desktop_context.slice_source.units_require_confirmation, true);
  await page.locator("#results > summary").click();
  await page.getByRole("button", { name: "Informe", exact: true }).click();
  assert.match(await page.locator("#report-text").innerText(), /<img/);
  assert.equal(await page.locator("#report-text img").count(), 0);
  assert(await page.locator("#report-image").isHidden());assert.equal(await page.locator("#report-image").getAttribute("src"),null);
  await page.locator("#report").getByRole("button",{name:"Cerrar",exact:true}).click();
  await page.evaluate(() => { window.askQuestion = true; });
  await page.locator("#prompt").fill("Tengo una respuesta para la aclaración."); await page.locator("#send").click();
  await page.locator("#question-form:visible").waitFor();
  await page.locator('[name="unit"]').selectOption("in"); await page.locator('[name="private"]').fill("fixture-private-answer");
  await page.waitForTimeout(1100);
  assert.equal(await page.locator('[name="unit"]').inputValue(), "in");
  await page.locator("#answer-question").click(); await page.locator("#send:enabled").waitFor();
  assert(!await page.locator("#conversation").innerText().then(text => text.includes("fixture-private-answer")));
  assert(!await page.evaluate(() => Object.values(localStorage).join(" ").includes("fixture-private-answer")));
  const messages = await page.locator("#conversation .message").allTextContents();
  assert(messages.at(-2).includes("Respuesta privada enviada."));
  assert(messages.at(-1).includes("Primero revisemos"));
  await page.locator("#program").selectOption("kicad");
  await page.locator("#kicad-endpoint").fill("ipc://C:/owned/kicad/api.sock");
  await page.locator("#kicad-api-token").fill("fixture-api-secret");
  await page.getByRole("button", { name: "Conectar PCB abierta en KiCad…", exact: true }).click();
  await page.locator("#send:enabled").waitFor();
  assert.equal(await page.locator("#kicad-api-token").inputValue(), "");
  await send("Lee la posición actual del conector sin guardar ni modificar la PCB.");
  const nativeContext = await page.evaluate(() => JSON.parse(window.calls.filter(call => call.command === "start_codex_chat").at(-1).args.prompt));
  assert.equal(nativeContext.desktop_context.document_scope, "open_native_pcb");
  assert.equal(nativeContext.desktop_context.live_document_connection, true);
  assert.equal(nativeContext.desktop_context.live_mutations_allowed, true);
  assert.equal(nativeContext.desktop_context.native_connection_check,"inspect_selected_live_pcb");
  assert.equal(nativeContext.desktop_context.live_pcb_source.human_approval_required,true);
  assert.match(nativeContext.instruction,/propose_selected_live_pcb_move/);
  assert.equal(nativeContext.desktop_context.live_pcb_source.selection, "live-board");
  assert.equal(nativeContext.desktop_context.live_pcb_source.document_sha256, "2".repeat(64));
  assert.equal(nativeContext.desktop_context.pcb_source, undefined);
  assert.equal(nativeContext.desktop_context.current_job, null);
  assert(!JSON.stringify(nativeContext).includes("fixture-api-secret"));
  assert(!await page.evaluate(() => Object.values(localStorage).join(" ").includes("fixture-api-secret")));
  assert.match(await page.locator("#document-scope").innerText(), /prepara movimientos para tu aprobación/);
  await page.getByRole("button", { name: "Seleccionar PCB…", exact: true }).click();
  await send("Ahora consulta la copia guardada que seleccioné expresamente.");
  const savedContext = await page.evaluate(() => JSON.parse(window.calls.filter(call => call.command === "start_codex_chat").at(-1).args.prompt));
  assert.equal(savedContext.desktop_context.live_document_connection, false);
  assert.equal(savedContext.desktop_context.live_pcb_source, undefined);
  assert.equal(savedContext.desktop_context.pcb_source.selection, "selected-board");
  await page.locator("#program").selectOption("drawing");
  await page.getByRole("button", { name: "Seleccionar dibujo…", exact: true }).click();
  await page.evaluate(() => { window.makeNativePlan = true; });
  await send("Mueve la pieza una pulgada usando las herramientas del programa.");
  await page.locator("#approval:visible").waitFor();
  assert.match(await page.locator("#change-summary").innerText(), /Mover la pieza <img src=x>/);
  assert.equal(await page.locator("#change-summary img").count(), 0);
  assert.match(await page.locator("#change-details").textContent(), /"command": "move"/);
  assert.match(await page.locator("#change-details").textContent(), /"current_entities"/);
  assert.match(await page.locator("#change-facts").textContent(), /Unidades del dibujo: milímetros/);
  assert.match(await page.locator("#change-facts").textContent(), /1\. Mover elementos/);
  assert.equal(await page.locator("#change-facts img").count(), 0);
  assert.equal(await page.locator("#approval input, #approval textarea").count(), 0);
  assert.equal(await page.evaluate(() => window.approvals), 1, "A native tool plan was automatically approved");
  await page.locator("#approve").click();
  await page.locator("#approval").waitFor({ state: "hidden" });
  assert.equal(await page.evaluate(() => window.approvals), 2);
  await page.evaluate(() => { window.holdChat = true; });
  await page.locator("#prompt").fill("Una consulta que voy a detener."); await page.locator("#send").click();
  await page.locator("#stop:enabled").waitFor(); await page.locator("#stop").click(); await page.locator("#send:enabled").waitFor();
  assert.match(await page.locator("#conversation").innerText(), /Conversación detenida/);
  await page.evaluate(() => { window.holdChat = false; });
  await send("Este mensaje debe conservarse entre programas.");
  await page.evaluate(() => window.staleChatEvent({ provider: "codex", id: "stale", project_id: "project-one", sequence: 999, busy: false, cancelled: false, text: "STALE SHOULD NOT APPEAR", error: null }));
  assert(!await page.locator("#conversation").innerText().then(text => text.includes("STALE SHOULD NOT APPEAR")));
  await page.locator("#program").selectOption("freecad");
  assert.match(await page.locator("#conversation").innerText(), /conservarse entre programas/);
  await page.reload(); await page.locator("#send:enabled").waitFor();
  assert.match(await page.locator("#conversation").innerText(), /conservarse entre programas/);
  await page.locator("#setup").click(); await page.evaluate(() => { window.otherFolder = true; });
  await page.locator("#open-project").click(); await page.locator("#send:enabled").waitFor();
  assert(!await page.locator("#conversation").innerText().then(text => text.includes("conservarse entre programas")), "A copied project ID mixed histories from different folders");
  assert(!await page.locator("#conversation").innerText().then(text => text.includes("PREVIOUS FOLDER RESPONSE")), "A chat view without folder identity crossed project folders");
  await send("Conversación del otro proyecto.");
  await page.locator("#new-chat").click();
  assert(!await page.locator("#conversation").innerText().then(text => text.includes("Conversación del otro proyecto")));
  const cases = [
    ["freecad", { dimensions_mm: { length: 10, width: 10, height: 10 } }, "Seleccionar documento guardado e inspeccionar…"],
    ["freecad", { cadpilot_version: "fixture", source_name: "Part.FCStd", request: { operation: "inspect", object: "Target", units: "mm", parameters: {} }, preview: { measurements: {} } }, "Seleccionar documento guardado e inspeccionar…"],
    ["drawing", { cadcraft_version: "fixture", source_name: "Plano.dxf", units: "in", output_format: "dxf" }, "Seleccionar dibujo…"],
    ["arduino", { fqbn: "arduino:avr:uno", source: "void setup() {}" }],
    ["agent", { agent_version: "fixture", source_name: "Sketch.ino", original_source: "void setup() {}", source: "void setup() {}" }, "Seleccionar copia guardada del sketch…"],
    ["kicad", { kicad_version: "10.0.7", entry: "Board.kicad_pcb", units: "mm", files: [] }, "Seleccionar PCB…"],
    ["kicad", { konnect_version: "fixture", source: {entry:"Circuit.kicad_sch"}, edit: { reference: "R1", expected_value: "1k", value: "2k" } }, "Seleccionar esquema…"],
    ["kicad", { konnect_version: "fixture", source: {entry:"Board.kicad_pcb"}, pcb_move: { reference: "R1", expected_x_mm: 10, expected_y_mm: 10, x_mm: 20, y_mm: 10 } }, "Seleccionar PCB…"],
    ["slice", { orca_version: "fixture", source_name: "Part.stl", units: "mm", mesh: { bounds_mm: [[0,0,0],[10,10,10]] }, settings: { machine: "Printer", filament: "PLA", process:"0.20 mm", bed:"High Temp Plate", nozzle_mm:0.4, layer_mm:0.2, nozzle_c:210, bed_c:60 } }, "Seleccionar modelo y perfiles…"],
  ];
  for (const provider of ["codex", "claude"]) {
    await page.locator("#provider").selectOption(provider);
    for (const [index, [program, fields, picker]] of cases.entries()) {
      await page.locator("#new-chat").click();
      const job = { schema_version: 1, job_id: `${provider}-${index}`, ...fields };
      await page.evaluate(input => window.setCompletedJob(input), job);
      await page.locator("#client-advanced").evaluate(node=>{node.open=true;}); await page.locator("#select-client").click(); await page.locator("#send:enabled").waitFor();
      await page.locator("#program").selectOption(program);
      await send("Lee el resultado verificado de este programa.");
      const lastContext = () => page.evaluate(() => JSON.parse(window.calls.filter(call => call.command === "start_codex_chat" || call.command === "start_claude_chat").at(-1).args.prompt).desktop_context);
      assert.deepEqual((await lastContext()).current_job, { id: job.job_id, phase: "completed" });
      if(program==="arduino") {
        if(await page.locator("#results").getAttribute("open")===null) await page.locator("#results > summary").click();
        const before = await page.evaluate(()=>window.calls.filter(call=>call.command.startsWith("start_")).length);
        await page.getByRole("button",{name:"Informe de compilación",exact:true}).click();
        await page.locator("#report:visible").waitFor();
        assert.match(await page.locator("#report-text").innerText(),/Resultado <img/);
        assert.equal(await page.locator("#report-text img").count(),0);assert(await page.locator("#report-image").isHidden());assert.equal(await page.locator("#report-image").getAttribute("src"),null);
        const call = await page.evaluate(()=>window.calls.filter(call=>call.command==="open_artifact").at(-1));
        assert.deepEqual(call.args,{jobId:job.job_id,format:"compile_report"});
        assert.equal(await page.evaluate(()=>window.calls.filter(call=>call.command.startsWith("start_")).length),before);
        await page.locator("#report").getByRole("button",{name:"Cerrar",exact:true}).click();
      }
      await page.locator("#program").selectOption(program === "freecad" ? "drawing" : "freecad");
      await send("Consulta este otro programa.");
      assert.equal((await lastContext()).current_job, null, `${provider}: unrelated ${program} job leaked`);
      await page.locator("#program").selectOption(program);
      if (picker) {
        await page.getByRole("button", { name: picker, exact: true }).click();
        await send("Este es otro documento; empieza inspeccionándolo.");
        assert.equal((await lastContext()).current_job, null, `${provider}: replaced ${program} source retained old result`);
        await page.evaluate(input => window.setCompletedJob(input), { ...job, job_id: `${job.job_id}-new` });
        await page.locator("#client-advanced").evaluate(node=>{node.open=true;}); await page.locator("#select-client").click(); await page.locator("#send:enabled").waitFor();
        await send("Consulta el nuevo resultado verificado.");
        assert.deepEqual((await lastContext()).current_job, { id: `${job.job_id}-new`, phase: "completed" });
      }
    }
  }
  const chatCalls = () => page.evaluate(() => window.calls.filter(call => ["start_codex_chat","start_claude_chat","start_ollama_chat"].includes(call.command)));
  for(const [program,picker,field,selection] of [
    ["freecad","Seleccionar documento guardado e inspeccionar…","cad_document_source","selected-cad-document"],
    ["drawing","Seleccionar dibujo…","drawing_source","selected-drawing"],
    ["slice","Seleccionar modelo y perfiles…","slice_source","selected-slice"],
    ["kicad","Conectar PCB abierta en KiCad…","pcb_source","selected-board"],
  ]) {
    await page.locator("#program").selectOption(program);
    if(program==="kicad") {
      await page.getByRole("button",{name:"Seleccionar PCB…",exact:true}).click();
      await page.locator("#kicad-endpoint").fill("ipc://C:/owned/kicad/api.sock");
      await page.locator("#kicad-api-token").fill("fixture-api-secret");
    } else await page.getByRole("button",{name:picker,exact:true}).click();
    await page.locator("#send:enabled").waitFor();
    const statusBefore = await page.locator("#source-status").innerText();
    const before = (await chatCalls()).length;
    const cancels = await page.evaluate(()=>window.calls.filter(call=>call.command==="cancel_source_inspection").length);
    const approvals = await page.evaluate(()=>window.approvals);
    await page.evaluate(()=>{window.holdInspection=true;window.cancelInspectionAccepted=true;});
    await page.getByRole("button",{name:picker,exact:true}).click(); await page.locator("#stop:enabled").waitFor();
    assert.match(await page.locator("#stop").innerText(),/Detener inspección/);
    assert.equal(await page.locator("#provider").isEnabled(),false);
    await page.evaluate(()=>window.previousInspectionEvent?.("stale-inspection-id"));
    await page.locator("#stop").click(); await page.locator("#send:enabled").waitFor();
    assert.equal((await chatCalls()).length,before,"Inspecting/cancelling dispatched a model turn");
    assert.equal(await page.evaluate(()=>window.approvals),approvals);
    assert.equal(await page.evaluate(()=>window.calls.filter(call=>call.command==="cancel_source_inspection").length),cancels+1);
    assert.equal(await page.locator("#source-status").innerText(),statusBefore);
    assert.match(await page.locator("#chat-progress").innerText(),/Se conserva la selección anterior/);
    assert.equal(await page.locator("#error").isVisible(),false);
    await page.evaluate(()=>{window.holdInspection=false;});
    await send("Consulta la selección anterior; la nueva inspección fue cancelada.");
    const context = JSON.parse((await chatCalls()).at(-1).args.prompt).desktop_context;
    assert.equal(context[field].selection,selection);
    assert(!JSON.stringify(context).includes("late-"));
    assert(!JSON.stringify(context).includes("fixture-api-secret"));
    if(program==="kicad") assert.equal(context.live_pcb_source,undefined);
  }
  await page.locator("#program").selectOption("drawing");
  await page.evaluate(()=>{window.holdInspection=true;window.cancelInspectionAccepted=false;});
  await page.getByRole("button",{name:"Seleccionar dibujo…",exact:true}).click(); await page.locator("#stop:enabled").waitFor();
  await page.locator("#stop").click(); await page.locator("#send:enabled").waitFor();
  assert.match(await page.locator("#chat-progress").innerText(),/Documento inspeccionado/);
  await page.evaluate(()=>{window.holdInspection=false;});
  await send("Consulta el dibujo cuya inspección terminó antes de la solicitud de detener.");
  assert.equal(JSON.parse((await chatCalls()).at(-1).args.prompt).desktop_context.drawing_source.selection,"late-selected-drawing");
  const beforePickerCancel = await page.evaluate(()=>window.calls.filter(call=>call.command==="cancel_source_inspection").length);
  await page.evaluate(()=>{window.rejectInspectionPicker=true;});
  await page.getByRole("button",{name:"Seleccionar dibujo…",exact:true}).click(); await page.locator("#send:enabled").waitFor();
  await page.evaluate(()=>{window.rejectInspectionPicker=false;});
  assert.equal(await page.locator("#error").isVisible(),false);
  assert.equal(await page.locator("#stop").isEnabled(),false);
  assert.equal(await page.evaluate(()=>window.calls.filter(call=>call.command==="cancel_source_inspection").length),beforePickerCancel);
  for (const provider of ["codex","claude","ollama_local","ollama_cloud"]) {
    await page.locator("#provider").selectOption(provider);
    for (const [index,[program,fields]] of cases.entries()) {
      await page.locator("#new-chat").click(); await page.locator("#program").selectOption(program);
      const jobId = `review-${provider}-${index}`;
      await page.evaluate(input => window.setPendingJob(input),{schema_version:1,job_id:jobId,...fields});
      await page.locator("#program-actions button").filter({hasNotText:/Detectar y conectar|Conectar MCP nativo|Usar herramientas de la CLI/}).first().click();
      await page.locator("#approve:enabled").waitFor();
      assert.match(await page.locator("#change-facts").textContent(),/El resultado se guarda en el proyecto/);
      assert(!/undefined|NaN/.test(await page.locator("#change-facts").textContent()));
      if(program==="slice") assert.match(await page.locator("#change-facts").textContent(),/Cama seleccionada: High Temp Plate/);
      assert.match(await page.locator("#approve").innerText(),/pedir revisión/);
      const before = (await chatCalls()).length;
      await page.locator("#prompt").fill("Mi siguiente pregunta todavía es un borrador.");
      await page.locator("#approve").click(); await page.locator("#send:enabled").waitFor();
      assert.equal(await page.locator("#prompt").inputValue(),"Mi siguiente pregunta todavía es un borrador.");
      assert(!await page.locator("#conversation").innerText().then(text=>text.includes("read_verified_result") || text.includes(jobId)),"Internal result review appeared as a user message");
      const calls = await chatCalls(); assert.equal(calls.length,before+1,"Approval must request exactly one result review");
      const prompt = JSON.parse(calls.at(-1).args.prompt);
      assert.equal(calls.at(-1).args.program,program,"Automatic result review changed its tool scope");
      assert.deepEqual(prompt.desktop_context.current_job,{id:jobId,phase:"completed"});
      assert.match(prompt.user_request,/Lee read_verified_result/); assert(prompt.user_request.includes(jobId));
      assert.match(prompt.user_request,/2 a 4 frases de lenguaje cotidiano/);
      assert.match(prompt.user_request,/guardado, exportado o sin guardar/);
      assert.match(prompt.user_request,/omite UUID, hashes, nombres de herramientas y claves internas/);
      assert.match(prompt.user_request,/No prepares ni ejecutes otro cambio/);
      assert(!JSON.stringify(prompt).includes("private-approval"));
      const approvals = await page.evaluate(()=>window.approvals);
      await page.evaluate(()=>window.finishJob());
      assert.equal((await chatCalls()).length,before+1,"Duplicate completion replayed the review");
      assert.equal(await page.evaluate(()=>window.approvals),approvals,"Review automatically approved another operation");
    }
  }
  await page.locator("#program").selectOption("freecad");
  for (const outcome of ["completed","failed","cancelled","rejected","cancel-running"]) {
    await page.locator("#new-chat").click();
    await page.evaluate(outcome=>{window.delayJob=true;window.rejectApproval=outcome==="rejected";window.jobOutcome=outcome;window.setPendingJob({schema_version:1,job_id:`late-${outcome}`,dimensions_mm:{length:10,width:10,height:10}});},outcome);
    await page.locator("#program-actions button").filter({hasNotText:/Detectar y conectar|Conectar MCP nativo|Usar herramientas de la CLI/}).first().click(); await page.locator("#approve:enabled").waitFor();
    const before = (await chatCalls()).length;
    await page.locator("#approve").click();
    if(outcome==="rejected") { await page.locator("#error:visible").waitFor(); await page.locator("#cancel-job").click(); }
    else {
      await page.locator("#cancel-running:enabled").waitFor();
      assert.equal((await chatCalls()).length,before,"Review started before the native operation finished");
      if(outcome==="cancel-running") await page.locator("#cancel-running").click();
      else await page.evaluate(()=>window.finishJob());
    }
    await page.locator("#send:enabled").waitFor();
    assert.equal((await chatCalls()).length,before+(outcome==="completed"?1:0),`Incorrect review for ${outcome}`);
  }
  const uncertainNativeCases = [
    ["freecad",{live_cad_version:1,document_name:"Enclosure",document_token:"11111111-1111-4111-8111-111111111111",state_sha256:"a".repeat(64),before:[],operations:[{action:"save_as"}]}],
    ["agent",{live_agent_version:1,before:{editor_version:1,instance_id:"11111111-1111-4111-8111-111111111111",document_token:"22222222-2222-4222-8222-222222222222",name:"Sketch.ino",version:1,state_sha256:"a".repeat(64),source:"void loop() {}",eol:1,dirty:true,source_is_untrusted_data:true},source:"void loop() { delay(500); }"}],
    ["kicad",{live_pcb_version:1,board_name:"Board.kicad_pcb",units:"mm",before:{components:[]},export_copy:true}],
  ];
  for(const provider of ["codex","claude","ollama_local","ollama_cloud"]) {
    await page.locator("#provider").selectOption(provider);
    for(const [program,fields] of uncertainNativeCases) for(const outcome of ["failed","cancelled","interrupted","cancel-running","rejected","cancel-pending"]) {
      await page.locator("#new-chat").click();await page.locator("#program").selectOption(program);
      const jobId=`uncertain-${provider}-${program}-${outcome}`;
      await page.evaluate(({input,outcome})=>{window.delayJob=true;window.rejectApproval=outcome==="rejected";window.jobOutcome=outcome;window.setPendingJob(input);},{input:{schema_version:1,job_id:jobId,description:"Cambio nativo solicitado",...fields},outcome});
      await page.locator("#program-actions button").filter({hasNotText:/Detectar y conectar|Conectar MCP nativo|Usar herramientas de la CLI/}).first().click();await page.locator("#approve:enabled").waitFor();
      const before=(await chatCalls()).length,approvals=await page.evaluate(()=>window.approvals);
      await page.locator("#prompt").fill("Mi siguiente idea sigue siendo un borrador.");
      if(outcome==="cancel-pending") await page.locator("#cancel-job").click();
      else {
        await page.locator("#approve").click();
        if(outcome==="rejected") {await page.locator("#error:visible").waitFor();await page.locator("#cancel-job").click();}
        else {
          await page.locator("#cancel-running:enabled").waitFor();
          assert.equal((await chatCalls()).length,before,"Native readback started before terminal state");
          if(outcome==="cancel-running") await page.locator("#cancel-running").click();
          else await page.evaluate(()=>window.finishJob());
        }
      }
      await page.locator("#send:enabled").waitFor();
      const shouldReview=!["rejected","cancel-pending"].includes(outcome),calls=await chatCalls();
      assert.equal(calls.length,before+Number(shouldReview),`Incorrect native-state review for ${provider}/${program}/${outcome}`);
      assert.equal(await page.locator("#prompt").inputValue(),"Mi siguiente idea sigue siendo un borrador.");
      assert.equal(await page.evaluate(()=>window.approvals),approvals+Number(outcome!=="rejected"&&outcome!=="cancel-pending"));
      if(shouldReview) {
        const prompt=JSON.parse(calls.at(-1).args.prompt);
        assert.equal(calls.at(-1).args.program,program);
        assert.deepEqual(prompt.desktop_context.current_job,{id:jobId,phase:outcome==="cancel-running"?"cancelled":outcome});
        assert.match(prompt.user_request,/resultado puede ser incierto/);
        assert.match(prompt.user_request,new RegExp(program==="freecad"?"inspect_open_cad_documents":program==="agent"?"inspect_open_agent_documents":"inspect_selected_live_pcb"));
        assert.match(prompt.user_request,/No prepares ni ejecutes otro cambio/);
        assert(!prompt.user_request.includes("Lee read_verified_result"));
        assert(!JSON.stringify(prompt).includes("private-approval"));
        assert(!await page.locator("#conversation").innerText().then(text=>text.includes(jobId)));
        await page.evaluate(()=>window.finishJob());
        assert.equal((await chatCalls()).length,calls.length,"Terminal native replay repeated the readback");
      }
    }
  }
  await page.evaluate(()=>{window.delayJob=false;window.rejectApproval=false;delete window.jobOutcome;});
  await page.locator("#program").selectOption("freecad");
  await page.locator("#new-chat").click();
  await page.evaluate(()=>{window.holdChat=true;window.setPendingJob({schema_version:1,job_id:"cancel-result-review",dimensions_mm:{length:10,width:10,height:10}});});
  await page.locator("#program-actions button").filter({hasNotText:/Detectar y conectar|Conectar MCP nativo|Usar herramientas de la CLI/}).first().click(); await page.locator("#approve:enabled").waitFor();
  const beforeReviewCancel = (await chatCalls()).length;
  await page.locator("#approve").click(); await page.locator("#stop:enabled").waitFor();
  await page.locator("#stop").click(); await page.locator("#send:enabled").waitFor();
  await page.evaluate(()=>window.finishJob());
  assert.equal((await chatCalls()).length,beforeReviewCancel+1,"Cancelled result review was retried");
  assert.match(await page.locator("#conversation").innerText(),/Conversación detenida/);
  await page.evaluate(()=>{window.holdChat=false;});
  const beforeRecovered = (await chatCalls()).length;
  await page.locator("#program-actions button").filter({hasNotText:/Detectar y conectar|Conectar MCP nativo|Usar herramientas de la CLI/}).first().click(); await page.locator("#send:enabled").waitFor();
  assert.equal((await chatCalls()).length,beforeRecovered,"An existing completed result started a new review");
  await page.locator("#provider").selectOption("ollama_cloud");
  await page.locator("#new-chat").click();
  await page.evaluate(()=>{window.replyText="Respuesta extensa conservada: "+"La copia usa milímetros; lee el resultado antes de continuar. ".repeat(70);});
  await send("Primera intención que debe seguir guardada.");
  await send("Segunda intención, con datos confirmados del documento.");
  const longBefore=await page.locator("#conversation .message").allTextContents();
  await page.evaluate(()=>window.setPendingJob({schema_version:1,job_id:"long-history-review",dimensions_mm:{length:25.4,width:10,height:5}}));
  await page.locator("#program-actions button").filter({hasNotText:/Detectar y conectar|Conectar MCP nativo|Usar herramientas de la CLI/}).first().click(); await page.locator("#approve:enabled").waitFor();
  const beforeLongReview=(await chatCalls()).length;
  await page.locator("#approve").click(); await page.locator("#send:enabled").waitFor();
  const longCalls=await chatCalls(); assert.equal(longCalls.length,beforeLongReview+1);
  const longPrompt=JSON.parse(longCalls.at(-1).args.prompt);
  assert(Buffer.byteLength(longCalls.at(-1).args.prompt)<=8192);
  assert(longPrompt.omitted_conversation_turns>0);
  assert.deepEqual(longPrompt.desktop_context.current_job,{id:"long-history-review",phase:"completed"});
  assert.match(longPrompt.user_request,/Lee read_verified_result/);
  assert(!JSON.stringify(longPrompt).includes("private-approval"));
  assert.match(await page.locator("#context-status").innerText(),/parte del historial/);
  assert.deepEqual(longPrompt.recovered_conversation.filter(t=>t.role==="user").map(t=>`Tú: ${t.content}`),longBefore.filter(t=>t.startsWith("Tú:")),"Long replies displaced confirmed user requests");
  assert.equal(await page.locator("#error").isVisible(),false);
  const longAfter=await page.locator("#conversation .message").allTextContents();
  assert.deepEqual(longAfter.slice(0,longBefore.length),longBefore,"Request trimming erased visible history");
  assert.match(await page.locator("#storage-status").innerText(),/Conversación guardada localmente/);
  const longProject=await page.evaluate(async()=>(await window.__TAURI_INTERNALS__.invoke("get_snapshot")).project);
  await page.reload(); await page.locator("#setup").click(); await page.locator("#provider").selectOption("ollama_cloud");
  assert(!await page.locator("#conversation").innerText().then(text=>text.includes("Primera intención que debe seguir guardada")),"Other-folder history leaked into the default project");
  await page.evaluate(project=>{window.otherFolder=project[1]==="C:\\owned\\other-folder";},longProject);
  await page.locator("#open-project").click();
  await page.locator("#send:enabled").waitFor();
  assert.deepEqual(await page.locator("#conversation .message").allTextContents(),longAfter,"History beyond 8 KiB did not recover intact");
  assert.equal((await chatCalls()).length,0,"Reload replayed a model request");
  await page.locator("#new-chat").click(); assert.equal(await page.locator("#context-status").innerText(),"");
  for(const provider of ["codex","claude","ollama_local","ollama_cloud"]){
    await page.locator("#provider").selectOption(provider);
    await page.locator("#program").selectOption("freecad");
    await page.locator("#new-chat").click();
    await page.evaluate(()=>window.setPendingJob({schema_version:1,live_cad_version:1,job_id:crypto.randomUUID(),document_name:"Enclosure",document_token:"11111111-1111-4111-8111-111111111111",state_sha256:"a".repeat(64),description:"Haz la carcasa más larga",before:[{name:"InternalBox",label:"Carcasa",type:"Part::Box",properties:{Length:"25.4 mm"}}],operations:[{action:"edit_object",obj_name:"InternalBox",obj_properties:{Length:30.4}}]}));
    await page.locator("#program-actions button").filter({hasNotText:/Detectar y conectar|Conectar MCP nativo|Usar herramientas de la CLI/}).first().click();
    await page.locator("#approve:enabled").waitFor();
    const facts=await page.locator("#change-facts").textContent();
    assert.match(facts,/Carcasa[\s\S]*25.4 mm → 30.4 mm/);
    assert.match(facts,/No se guarda ni exporta el modelo/);
    assert(!facts.includes("InternalBox")&&!facts.includes("archivos originales se conservan"));
    assert.equal(await page.locator("#change-details").isVisible(),false);
    const before=(await chatCalls()).length;
    await page.locator("#approve").click();await page.locator("#send:enabled").waitFor();
    const calls=await chatCalls();assert.equal(calls.length,before+1);
    assert.equal(calls.at(-1).args.program,"freecad");
    assert.match(JSON.parse(calls.at(-1).args.prompt).user_request,/inspect_open_cad_documents/);
    assert.match(await page.locator("#job-status").innerText(),/documento abierto de FreeCAD[\s\S]*no se guardó ni exportó/);
    if(!await page.locator("#history").isVisible())await page.locator("#results > summary").click();
    const history=await page.locator("#history").innerText();
    assert.match(history,/Informe de la transacción/);assert(!history.includes("STEP")&&!history.includes("HEX"));
  }
  for (const provider of ["codex","claude","ollama_local","ollama_cloud"]) {
    await page.locator("#provider").selectOption(provider);
    await page.locator("#new-chat").click();
    await page.evaluate(()=>window.setPendingJob({schema_version:1,live_cad_version:1,job_id:crypto.randomUUID(),document_name:"Enclosure",document_token:"11111111-1111-4111-8111-111111111111",state_sha256:"a".repeat(64),description:"Guarda la carcasa terminada",before:[],operations:[{action:"save_as"}]}));
    await page.locator("#program-actions button").filter({hasNotText:/Detectar y conectar|Conectar MCP nativo|Usar herramientas de la CLI/}).first().click();
    await page.locator("#approve:enabled").waitFor();
    const facts=await page.locator("#change-facts").textContent();
    assert.match(facts,/FreeCAD abrirá Guardar como/);
    assert.match(facts,/Guardar no es una edición de geometría/);
    assert(!facts.includes("No se guarda ni exporta"));
    const before=(await chatCalls()).length;
    await page.locator("#approve").click();await page.locator("#send:enabled").waitFor();
    assert.equal((await chatCalls()).length,before+1);
    assert.match(await page.locator("#job-status").innerText(),/FreeCAD confirmó el guardado/);
    if (!await page.locator("#history").isVisible()) await page.locator("#results > summary").click();
    assert.match(await page.locator("#history").innerText(),/Informe del guardado/);
  }
  for (const provider of ["codex","claude","ollama_local","ollama_cloud"]) {
    await page.locator("#provider").selectOption(provider);
    await page.locator("#new-chat").click();
    await page.evaluate(()=>window.setPendingJob({schema_version:1,live_cad_version:1,job_id:crypto.randomUUID(),document_name:"Enclosure",document_token:"11111111-1111-4111-8111-111111111111",state_sha256:"a".repeat(64),description:"Exporta la carcasa a STEP",before:[{name:"InternalBox",label:"Carcasa",properties:{}}],operations:[{action:"export_step",obj_name:"InternalBox"}]}));
    await page.locator("#program-actions button").filter({hasNotText:/Detectar y conectar|Conectar MCP nativo|Usar herramientas de la CLI/}).first().click();
    await page.locator("#approve:enabled").waitFor();
    const facts=await page.locator("#change-facts").textContent();
    assert.match(facts,/Exportar la pieza abierta a STEP/);
    assert.match(await page.locator("#document-scope").textContent(),/exportar una pieza a STEP/);
    assert(!(await page.locator("#document-scope").textContent()).includes("exportar en vivo sigue pendiente"));
    assert.match(facts,/Pieza: Carcasa/);
    assert.match(facts,/No se sobrescriben destinos existentes/);
    assert(!facts.includes("InternalBox") && !facts.includes("transacción que puedes deshacer"));
    const before=(await chatCalls()).length;
    await page.locator("#approve").click();await page.locator("#send:enabled").waitFor();
    assert.equal((await chatCalls()).length,before+1);
    assert.match(await page.locator("#job-status").innerText(),/STEP exportado y verificado/);
    if (!await page.locator("#history").isVisible()) await page.locator("#results > summary").click();
    assert.match(await page.locator("#history").innerText(),/Informe de la exportación/);
  }
  for (const provider of ["codex","claude","ollama_local","ollama_cloud"]) {
    await page.locator("#provider").selectOption(provider);
    await page.locator("#program").selectOption("kicad");
    await page.locator("#new-chat").click();
    await page.evaluate(()=>window.setPendingJob({schema_version:1,live_pcb_version:1,job_id:crypto.randomUUID(),board_name:"Placa.kicad_pcb",
      description:"Desplaza la resistencia una pulgada a la derecha",units:"in",
      before:{job_id:crypto.randomUUID(),native_pcb_version:1,instance_sha256:"a".repeat(64),document_sha256:"b".repeat(64),
        state_sha256:"c".repeat(64),source_is_untrusted_data:true,
        components:[{uuid:"1390739f-0b91-4d50-b8ae-92acd725ec51",reference:"R1",value:"10k",x_mm:25.4,y_mm:0,locked:false}]},
      movement:{uuid:"1390739f-0b91-4d50-b8ae-92acd725ec51",reference:"R1",expected_x_mm:25.4,expected_y_mm:0,x_mm:50.8,y_mm:0}}));
    await page.locator("#program-actions button").filter({hasNotText:/Detectar y conectar|Conectar MCP nativo|Usar herramientas de la CLI/}).first().click();
    await page.locator("#approve:enabled").waitFor();
    const facts=await page.locator("#change-facts").textContent();
    assert.match(facts,/10k \(R1\)[\s\S]*horizontal 1, vertical 0 pulgadas → horizontal 2, vertical 0 pulgadas/);
    assert.match(facts,/archivo todavía no se guardará/);
    assert(!facts.includes("1390739f"));
    const before=(await chatCalls()).length;
    await page.locator("#approve").click();await page.locator("#send:enabled").waitFor();
    const calls=await chatCalls();
    assert.equal(calls.length,before+1);
    assert.equal(calls.at(-1).args.program,"kicad");
    assert.match(JSON.parse(calls.at(-1).args.prompt).user_request,/inspect_selected_live_pcb/);
    assert.match(await page.locator("#job-status").innerText(),/PCB abierta de KiCad[\s\S]*todavía no se guardó/);
    if(!await page.locator("#history").isVisible())await page.locator("#results > summary").click();
    const history=await page.locator("#history").innerText();
    assert.match(history,/Informe del cambio PCB/);
    assert(!history.includes("Gerber")&&!history.includes("HEX"));
    await page.locator("#kicad-endpoint").fill("ipc://C:/owned/kicad/api.sock");
    await page.locator("#kicad-api-token").fill("fixture-api-secret");
    await page.getByRole("button",{name:"Conectar PCB abierta en KiCad…",exact:true}).click();
    await send("Inspecciona la PCB que acabo de conectar antes de sugerir cambios.");
    const reconnected=JSON.parse((await chatCalls()).at(-1).args.prompt).desktop_context;
    assert.equal(reconnected.live_pcb_source.selection,"live-board");
    assert.equal(reconnected.current_job,null,`${provider}: reconnected native PCB retained the previous document's result`);
    await page.evaluate(async()=>{const previous=(await window.__TAURI_INTERNALS__.invoke("get_snapshot")).job.snapshot.input;window.setCompletedJob({...previous,job_id:"reconnected-board-result"});});
    await page.locator("#program-actions button").filter({hasNotText:/Detectar y conectar|Conectar MCP nativo|Usar herramientas de la CLI/}).first().click();
    await send("Lee el resultado nuevo de esta PCB.");
    assert.deepEqual(JSON.parse((await chatCalls()).at(-1).args.prompt).desktop_context.current_job,{id:"reconnected-board-result",phase:"completed"});
  }
  for (const provider of ["codex","claude","ollama_local","ollama_cloud"]) {
    await page.locator("#provider").selectOption(provider);
    await page.locator("#program").selectOption("agent");
    await page.locator("#new-chat").click();
    await page.evaluate(()=>window.setPendingJob({schema_version:1,live_agent_version:1,job_id:crypto.randomUUID(),
      description:"Reduce el tiempo de espera <img src=x onerror=window.nativeInjected=true>",
      before:{editor_version:1,instance_id:crypto.randomUUID(),document_token:crypto.randomUUID(),name:"Sketch.ino",version:3,
        state_sha256:"a".repeat(64),source:"// unsaved note\nvoid loop() { delay(1000); }\n",eol:1,dirty:true,source_is_untrusted_data:true},
      source:"// unsaved note\nvoid loop() { delay(500); }\n"}));
    await page.locator("#program-actions button").filter({hasNotText:/Detectar y conectar|Conectar MCP nativo|Usar herramientas de la CLI/}).first().click();
    await page.locator("#approve:enabled").waitFor();
    const facts=await page.locator("#change-facts").textContent();
    assert.match(facts,/sketch abierto de Arduino Agent/);
    assert.match(facts,/cambios sin guardar/);
    assert(!facts.includes("Guardar una copia") && !facts.includes("archivos originales se conservan"));
    assert.equal(await page.locator("#change-facts img").count(),0);
    assert.equal(await page.evaluate(()=>window.nativeInjected),undefined);
    const before=(await chatCalls()).length;
    await page.locator("#approve").click();await page.locator("#send:enabled").waitFor();
    const calls=await chatCalls();assert.equal(calls.length,before+1);assert.equal(calls.at(-1).args.program,"agent");
    assert.match(await page.locator("#job-status").innerText(),/sketch abierto de Arduino Agent[\s\S]*guardado lo gestiona el IDE/);
    if(!await page.locator("#history").isVisible())await page.locator("#results > summary").click();
    const history=await page.locator("#history").innerText();assert.match(history,/Informe del cambio en Arduino Agent/);
    assert(!history.includes("HEX") && !history.includes("ELF"));
    await page.evaluate(()=>{
      const source="// my unsaved note\nvoid loop() { delay(500); }\n";
      window.setPendingJob({schema_version:1,live_agent_version:1,save:true,job_id:crypto.randomUUID(),description:"Guarda el sketch actual",
        before:{editor_version:1,instance_id:crypto.randomUUID(),document_token:crypto.randomUUID(),name:"Sketch.ino",version:4,
          state_sha256:"b".repeat(64),source,eol:1,dirty:true,source_is_untrusted_data:true},source});
    });
    await page.locator("#program-actions button").filter({hasNotText:/Detectar y conectar|Conectar MCP nativo|Usar herramientas de la CLI/}).first().click();await page.locator("#approve:enabled").waitFor();
    const savingFacts=await page.locator("#change-facts").textContent();
    assert.match(savingFacts,/Guardar el sketch abierto/);assert.match(savingFacts,/Guardar no se deshace/);
    assert.match(await page.locator("#change-details").textContent(),/Código actual que guardará Arduino Agent/);
    const beforeSaving=(await chatCalls()).length;
    await page.locator("#approve").click();await page.locator("#send:enabled").waitFor();
    const savedCalls=await chatCalls();assert.equal(savedCalls.length,beforeSaving+1);
    assert.match(JSON.parse(savedCalls.at(-1).args.prompt).instruction,/propose_open_agent_save/);
    assert.match(await page.locator("#job-status").innerText(),/confirmó el guardado[\s\S]*sin cambios pendientes/);
  }
  for (const provider of ["codex","claude","ollama_local","ollama_cloud"]) {
    await page.locator("#provider").selectOption(provider);
    await page.locator("#program").selectOption("freecad");
    await page.locator("#new-chat").click();
    await page.evaluate(()=>window.setPendingJob({schema_version:1,live_cad_version:1,job_id:crypto.randomUUID(),document_name:"Embudo",document_token:crypto.randomUUID(),state_sha256:"a".repeat(64),
      description:"Ensanchamos los dos extremos del embudo",before:[{name:"InternalCone",label:"Embudo",type:"Part::Cone",properties:{Radius1:"10 mm",Radius2:5}}],
      operations:[{action:"edit_object",obj_name:"InternalCone",obj_properties:{Radius1:"0.5 in",Radius2:"0.25 in"}}]}));
    await page.locator("#program-actions button").filter({hasNotText:/Detectar y conectar|Conectar MCP nativo|Usar herramientas de la CLI/}).first().click();
    await page.locator("#approve:enabled").waitFor();
    const facts=await page.locator("#change-facts").textContent();
    assert.match(facts,/diámetro del círculo de la base: 20 mm → 1 in/);
    assert.match(facts,/diámetro del círculo del otro extremo: 10 mm → 0.5 in/);
    assert.match(facts,/Diámetro significa ancho completo/);
    assert(!facts.includes("Radius1") && !facts.includes("Radius2") && !facts.includes("InternalCone"));
    const before=(await chatCalls()).length;
    await page.locator("#approve").click();await page.locator("#send:enabled").waitFor();
    assert.equal((await chatCalls()).length,before+1);
    const approved=await page.evaluate(async()=>(await window.__TAURI_INTERNALS__.invoke("get_snapshot")).job.snapshot.input.operations[0].obj_properties);
    assert.deepEqual(approved,{Radius1:"0.5 in",Radius2:"0.25 in"});
  }
  for (const provider of ["codex","claude","ollama_local","ollama_cloud"]) {
    await page.locator("#provider").selectOption(provider);
    await page.locator("#program").selectOption("kicad");
    await page.locator("#new-chat").click();
    await page.evaluate(()=>window.setPendingJob({schema_version:1,live_pcb_version:1,export_copy:true,job_id:crypto.randomUUID(),
      board_name:"Placa.kicad_pcb",description:"Exporta una copia de la placa actual",units:"mm",
      before:{job_id:crypto.randomUUID(),native_pcb_version:1,instance_sha256:"a".repeat(64),document_sha256:"b".repeat(64),
        state_sha256:"c".repeat(64),source_is_untrusted_data:true,components:[]}}));
    await page.locator("#program-actions button").filter({hasNotText:/Detectar y conectar|Conectar MCP nativo|Usar herramientas de la CLI/}).first().click();
    await page.locator("#approve:enabled").waitFor();
    const facts=await page.locator("#change-facts").textContent();
    assert.match(facts,/Exportar una copia editable/);
    assert.match(facts,/No se guarda ni se cambia el documento abierto/);
    assert(!facts.includes("Mover un componente"));
    const before=(await chatCalls()).length;
    await page.locator("#approve").click();await page.locator("#send:enabled").waitFor();
    assert.equal((await chatCalls()).length,before+1);
    assert.match(await page.locator("#job-status").innerText(),/PCB exportada y verificada/);
    if (!await page.locator("#history").isVisible()) await page.locator("#results > summary").click();
    await page.getByRole("button",{name:"PCB exportada",exact:true}).last().click();
    assert.equal(await page.evaluate(()=>window.calls.filter(call=>call.command==="open_artifact").at(-1).args.format),"kicad_source");
    if (await page.locator("#report").isVisible()) await page.locator("#report").getByRole("button",{name:"Cerrar",exact:true}).click();
  }
  for(const provider of ["codex","claude","ollama_local","ollama_cloud"]) {
    await page.locator("#provider").selectOption(provider);
    await page.locator("#program").selectOption("drawing");
    await page.locator("#new-chat").click();
    await page.locator("#cadcraft-port").fill("47321");
    await page.getByRole("button",{name:"Conectar dibujo abierto en CADCraft parcheado…",exact:true}).click();
    await send("Lee el dibujo abierto y pregunta lo que falta; todavía no prepares cambios.");
    const context=JSON.parse((await chatCalls()).at(-1).args.prompt).desktop_context;
    assert.equal(context.live_drawing_source.selection,"selected-native-drawing");
    assert.equal(context.drawing_source,undefined);
    assert.equal(context.document_scope,"open_native_drawing");
    assert.equal(context.live_document_connection,true);
    assert.equal(context.live_mutations_allowed,true);
    assert.equal(context.native_connection_check,"inspect_open_drawing");
    assert.equal(context.current_job,null);
    assert(!JSON.stringify(context).includes("47321"),"Connection details leaked into model context");
    await page.evaluate(()=>window.setPendingJob({schema_version:1,live_drawing_version:1,job_id:crypto.randomUUID(),
      description:"Mueve el círculo <img src=x onerror=window.nativeInjected=true>",units:"in",
      before:{instance_id:"native-instance",binding_sha256:"d".repeat(64),title:"Plano abierto.dxf",dirty:true,insunits:4,entities:[]},
      operation:{action:"move_circle",handle:"100",delta:[0.1,0]}}));
    await page.getByRole("button",{name:"Elegir CADCraft CLI para copias…",exact:true}).click();
    await page.locator("#approve:enabled").waitFor();
    const facts=await page.locator("#change-facts").textContent();
    assert.match(facts,/dibujo abierto en CADCraft/);
    assert.match(facts,/0[.,]1 pulgadas en horizontal/);
    assert.match(facts,/No se guarda ni exporta/);
    assert.equal(await page.locator("#change-facts img").count(),0);
    const count=(await chatCalls()).length;
    await page.locator("#approve").click();await page.locator("#send:enabled").waitFor();
    assert.equal((await chatCalls()).length,count+1);
    const review=JSON.parse((await chatCalls()).at(-1).args.prompt);
    assert.match(review.user_request,/inspect_open_drawing/);
    assert.equal(review.desktop_context.current_job.phase,"completed");
    assert.match(await page.locator("#job-status").innerText(),/CADCraft[\s\S]*todavía no se guardó/);
    if(!await page.locator("#history").isVisible()) await page.locator("#results > summary").click();
    assert.match(await page.locator("#history").innerText(),/Informe del cambio en CADCraft/);
    assert(!/Mostrar PNG|Mostrar HEX/.test(await page.locator("#history").innerText()));
    await page.evaluate(()=>window.setPendingJob({schema_version:1,live_drawing_version:1,job_id:crypto.randomUUID(),
      description:"Exporta mi dibujo a DXF",units:"mm",
      before:{instance_id:"native-instance",binding_sha256:"e".repeat(64),document_sha256:"f".repeat(64),title:"Plano abierto.dxf",dirty:true,insunits:4,entities:[]},
      operation:{action:"export_dxf"}}));
    await page.getByRole("button",{name:"Elegir CADCraft CLI para copias…",exact:true}).click();
    await page.locator("#approve:enabled").waitFor();
    assert.match(await page.locator("#change-facts").textContent(),/copia del dibujo abierto de CADCraft a DXF[\s\S]*sin guardar[\s\S]*no cambia de nombre/);
    const exportCount=(await chatCalls()).length;
    await page.locator("#approve").click();await page.locator("#send:enabled").waitFor();
    assert.equal((await chatCalls()).length,exportCount+1);
    assert.match(JSON.parse((await chatCalls()).at(-1).args.prompt).user_request,/inspect_open_drawing/);
    assert.match(await page.locator("#job-status").innerText(),/DXF exportado y verificado/);
    assert.match(await page.locator("#history").innerText(),/Copia DXF verificada[\s\S]*Informe de exportación de CADCraft/);
    await page.getByRole("button",{name:"Seleccionar dibujo…",exact:true}).click();
    await send("Ahora inspecciona solamente la copia que elegí.");
    const copy=JSON.parse((await chatCalls()).at(-1).args.prompt).desktop_context;
    assert.equal(copy.live_drawing_source,undefined);
    assert.equal(copy.live_document_connection,false);
    assert.equal(copy.drawing_source.selection,"selected-drawing");
  }
  // The same chat UI handles arbitrary native schemas for every program and provider.
  for(const provider of ["codex","claude","ollama_local","ollama_cloud"]) {
    await page.locator("#provider").selectOption(provider);
    for(const program of ["freecad","drawing","arduino","agent","kicad","slice","rea","tshark","usbpcap","serial"]) {
      await page.locator("#new-chat").click();await page.locator("#program").selectOption(program);
      if(program==="rea") assert.deepEqual(await page.locator("#program-actions button").allTextContents(),["Detectar y conectar automáticamente","Conectar MCP nativo…"],"Rea inherited another program's file controls");
      await page.getByRole("button",{name:"Conectar MCP nativo…",exact:true}).click();await page.locator("#send:enabled").waitFor();
      assert.match(await page.locator("#program-actions").innerText(),/Catálogo del programa/);
      assert.match(await page.locator("#connection-status").innerText(),/herramientas MCP conectadas/);
      assert.match(await page.locator("#chat-progress").innerText(),/Catálogo de herramientas conectado/);
      await page.getByRole("button",{name:"Actualizar herramientas y versiones",exact:true}).click();await page.locator("#send:enabled").waitFor();
      assert((await page.evaluate(()=>window.calls)).some(c=>c.command==="connect_native_tools"&&c.args.refresh===true));
      await send("Quiero cambiar esta pieza usando las herramientas de su programa.");
      const nativePrompt=JSON.parse((await chatCalls()).at(-1).args.prompt);
      assert.equal(nativePrompt.desktop_context.native_tools.program,program);
      assert.equal(nativePrompt.desktop_context.project_directory,"C:\\owned\\other-folder","The save folder must follow the current selection, not the previous folder with the same project ID");
      assert.match(await page.locator("#project-name").innerText(),/Carpeta del proyecto: C:\\owned\\other-folder/);
      assert.equal(nativePrompt.desktop_context.document_scope,["tshark","usbpcap","serial"].includes(program) ? "device_diagnostics" : "selected_native_mcp_server");
      assert.equal(nativePrompt.desktop_context.current_job,null,"A new program connection inherited another program result");
      assert.match(nativePrompt.instruction,/inputSchema[\s\S]*propose_native_tool_calls/);
      const jobId=`native-router-${provider}-${program}`;
      await page.evaluate(input=>window.setPendingJob(input),{schema_version:1,native_tools_version:1,job_id:jobId,connection_id:"native-connection",program,
        catalog_sha256:"d".repeat(64),description:"Cambiar con la herramienta propia <img src=x>",calls:["tshark","usbpcap","serial"].includes(program) ? [] : [{tool:"program_owned_tool",arguments:{new_parameter:"0.1 in"}}],
        readback:{tool:"observe_native_state",arguments:{}},guard:{call:{tool:"observe_native_state",arguments:{}},result_sha256:"e".repeat(64)}});
      if(["rea","tshark","usbpcap","serial"].includes(program)) await send("Muestra la propuesta pendiente."); else await page.locator("#program-actions button").filter({hasNotText:/Detectar y conectar|Conectar MCP nativo|Desconectar herramientas|Actualizar herramientas|Usar herramientas de la CLI/}).first().click();
      await page.locator("#approve:enabled").waitFor();assert.match(await page.locator("#change-facts").textContent(),/herramientas nativas[\s\S]*no son una certificación independiente/);
      assert.equal(await page.locator("#change-facts img").count(),0);
      assert((await page.locator("#change-facts").textContent()).includes("Carpeta del proyecto de Hazlo: C:\\owned\\other-folder"));
      const before=(await chatCalls()).length;await page.locator("#approve").click();await page.locator("#send:enabled").waitFor();
      assert.equal((await chatCalls()).length,before+1);
      assert.match(JSON.parse((await chatCalls()).at(-1).args.prompt).user_request,/sin afirmar verificación independiente/);
      assert.match(await page.locator("#job-status").innerText(),/lectura final/);
      assert.match(await page.locator("#history").innerText(),/Informe y lectura nativa/);
      await page.evaluate(()=>{window.jobOutcome="failed";window.jobError='Native target_unavailable {"message":"No analysis target"}';});
      await page.evaluate(input=>window.setPendingJob(input),{schema_version:1,native_tools_version:1,job_id:`failure-${provider}-${program}`,connection_id:"native-connection",program,catalog_sha256:"d".repeat(64),description:"Inspect current target",calls:[],readback:{tool:"observe_native_state",arguments:{}}});
      await send("Consulta el estado actual.");await page.locator("#approve:enabled").waitFor();
      const beforeFailure=(await chatCalls()).length;
      await page.locator("#prompt").fill("Borrador conservado");
      await page.locator("#approve").click();await page.locator("#send:enabled").waitFor();
      const failures=await chatCalls();assert.equal(failures.length,beforeFailure+1,"Failed native query needed another user message");
      const failurePrompt=JSON.parse(failures.at(-1).args.prompt);
      assert.match(failurePrompt.user_request,/target_unavailable/);
      assert.match(failurePrompt.user_request,/No reintentes llamadas/);
      assert.match(failurePrompt.user_request,/no prepares otra propuesta/);
      assert.equal(await page.locator("#prompt").inputValue(),"Borrador conservado");
      assert(!(await page.locator("#job-status").innerText()).includes("target_unavailable"),"Raw JSON leaked into main chat status");
      await page.evaluate(()=>window.finishJob());assert.equal((await chatCalls()).length,failures.length,"Duplicate failure repeated explanation");
      await page.evaluate(()=>{delete window.jobOutcome;delete window.jobError;});
      await page.getByRole("button",{name:"Desconectar herramientas nativas",exact:true}).click();await page.locator("#send:enabled").waitFor();
      if(["drawing","arduino","kicad","slice"].includes(program)) {
        await page.getByRole("button",{name:"Usar herramientas de la CLI instalada",exact:true}).click();await page.locator("#send:enabled").waitFor();
        await send("Primero consulta la ayuda de esta CLI.");
        const cliPrompt=JSON.parse((await chatCalls()).at(-1).args.prompt);
        assert.equal(cliPrompt.desktop_context.native_tools.transport,"cli");
        assert.match(await page.locator("#connection-status").innerText(),/CLI instalada · archivos guardados/);
        assert.equal(cliPrompt.desktop_context.document_scope,"native_cli_not_live_editor");
        assert.equal(cliPrompt.desktop_context.live_document_connection,null);
        assert.equal(cliPrompt.desktop_context.native_tools.catalog_sha256,undefined,"An initial catalog digest must not override refreshed discovery");
        await page.getByRole("button",{name:"Desconectar herramientas nativas",exact:true}).click();await page.locator("#send:enabled").waitFor();
      }
    }
  }
  // Optional diagnostics setup is an explicit UI action, never a native-operation approval.
  const setupApprovals=await page.evaluate(()=>window.approvals);
  for(const program of ["tshark","usbpcap","serial"]) {
    await page.locator("#program").selectOption(program);await page.locator("#send:enabled").waitFor();
    await page.evaluate(()=>{window.prepareCancelled=true;});
    await page.locator("#approve-install:enabled").click();await page.locator("#send:enabled").waitFor();
    assert.match(await page.locator("#error").innerText(),/Instalación detenida/);
    assert.equal(await page.getByRole("button",{name:"Desconectar herramientas nativas",exact:true}).count(),0);
    await page.evaluate(()=>{window.prepareCancelled=false;});
    await page.locator("#approve-install:enabled").click();await page.locator("#send:enabled").waitFor();
    const prepared=await page.evaluate(()=>window.calls.filter(c=>c.command==="install_program").at(-1));
    assert.equal(prepared.args.program,program);
    if(program!=="serial") {
      assert.equal(await page.getByRole("button",{name:"Desconectar herramientas nativas",exact:true}).count(),0,"Downloading installer claimed a connection");
      await page.evaluate(program=>{window.preparedPrograms=[...(window.preparedPrograms??[]),program];},program);
      await page.getByRole("button",{name:"Detectar y conectar automáticamente",exact:true}).click();await page.locator("#send:enabled").waitFor();
    }
    assert.equal(await page.getByRole("button",{name:"Desconectar herramientas nativas",exact:true}).count(),1);
    await page.getByRole("button",{name:"Desconectar herramientas nativas",exact:true}).click();await page.locator("#send:enabled").waitFor();
  }
  assert.equal(await page.evaluate(()=>window.approvals),setupApprovals,"Tool setup approved a diagnostic operation");
  // Selecting software connects discovered tools without a config-file picker or an approval.
  await page.evaluate(()=>{window.autoNativeInstalled=true;});
  const priorApprovals=await page.evaluate(()=>window.approvals);
  for(const program of ["freecad","drawing","arduino","agent","kicad","slice","rea","tshark","usbpcap","serial"]) {
    await page.locator("#program").selectOption(program);await page.locator("#send:enabled").waitFor();
    assert.match(await page.locator("#connection-status").innerText(),/herramientas MCP conectadas/);
    const call=await page.evaluate(()=>window.calls.filter(c=>c.command==="connect_native_tools").at(-1));
    assert.equal(call.args.automatic,true);assert.equal(call.args.program,program);
  }
  assert.equal(await page.evaluate(()=>window.approvals),priorApprovals,"Automatic setup approved a native operation");
  const evidence = path.resolve(root, "../../target/chat-first"); await mkdir(evidence, { recursive: true });
  await page.locator("#connections > summary").click();
  await page.screenshot({ path: path.join(evidence, "chat.png"), fullPage: true });
  assert.deepEqual(errors, []);
  console.log("PASS: 40 native catalog routing approval/review cases; production chat entry; all four AI choices and ten program groups; 36 saved-copy, four open-FreeCAD edit four native Save As and four native STEP export and four internal native PCB and four internal native Arduino Agent, four patched CADCraft edits, four native DXF export and four circular-measurement approval/review handoffs; native facts, scope and report-only actions; delayed/duplicate completion, visible connection failures, rejection and cancellation; selected context, no automatic approvals, verified-result access, question privacy, stale-event refusal and scoped history; IPC fixtures only");
} finally { await browser?.close(); await server.close(); }
