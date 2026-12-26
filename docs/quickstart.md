# Use Hazlo Mexa

New to Hazlo? Start with the [guide from A to Z](guide.md)
([en español](guia.md)), which has pictures.
This page has the connection details and technical limits.

Hazlo is a chat. The connected programs own their editors and documents.

The line at the top shows whether your AI, program and project are ready.
**Conexiones** opens a side panel that says what is missing and how to fix it,
including an installed AI client whose version is not supported. **Historial**
opens saved conversations and results. A new conversation offers three examples;
choosing one only writes the message, so you can edit it before sending.

1. Open or create a local project in **Conexiones**, or skip this and Hazlo uses a
   local space of its own. **Carpeta del proyecto**
   shows its full folder; project files and chat history are kept there.
2. Choose your AI. Hazlo automatically checks installed Codex and Claude Code
   clients. If yours is missing, or is another version, a card above the message
   box offers **Instalar y conectar**: Hazlo downloads the tested version from its publisher,
   checks it and keeps its own copy, which you can remove in **Conexiones**. It
   then opens the official sign-in page in your browser. Hazlo
   never sees your password, and it remembers that you signed in. If Claude shows a
   code instead of returning to Hazlo, paste it in the card. An existing Claude Code
   sign-in is reused. You never need to locate a file; using a copy from another
   folder is under **Opciones avanzadas**.
3. Describe what you want to create or change, and what it is for. You can start
   without measurements, component references or property names. The chat helps
   choose the program and asks for missing information. Use metric or imperial
   units naturally.
4. Open your document in that program and choose it in **Conexiones**. Hazlo
   detects supported installed MCP/CLI tools and creates its local connection
   files. It checks PATH, standard installation folders and Windows installation
   records. Rea and its Node runtime are included with Hazlo. A manually selected
   portable CLI or MCP configuration is remembered for future connections.
   Registered portable runtime folders also work without a Windows installer
   entry; Hazlo creates a separate connection profile for each project. The
   registered copies must remain in their recorded locations. Arduino Agent
   must be running before its authenticated local connection can succeed.
   If a bridge is missing or an API is disabled, follow the connection message;
   manual selection remains available. Orca Remote API must be enabled by you
   with LAN access off. CLI fallback is a file workflow, not live editing.

   If the program is not installed, Hazlo offers it in the chat; see
   [Install a program from the chat](#install-a-program-from-the-chat).
5. Review the proposed operation and save destination, then approve it. The card
   above the message box shows what changes, the exact action, where it is saved,
   whether you can undo it, and a preview for sketches, simple drawings, component
   moves and blocks. **Condiciones completas y detalles técnicos** has the rest. Hazlo
   supplies the selected project folder to the AI, and shows it during native
   operation review. Asking to save "in the Hazlo project" refers to that folder,
   which can differ from the original document's folder. The AI should ask when
   the destination is missing or ambiguous. Check the proposed filename and path.
   Changes appear in the
   connected editor when its tools support live editing. Hazlo reads the native
   result and explains what changed, what was saved and what remains to do.

Some native servers discover/load tool groups on demand. Their first use can
require additional reviewed queries. **Actualizar herramientas y versiones**
refreshes discovery and release information; it does not install software.
Connection-triggered release checks are cached for 24 hours. Installed schemas,
not repository release announcements, determine the available operations.

## Install a program from the chat

When your request needs a program that is missing, a card above the message box
lists what Hazlo would download, from whom, its size, license and folder. Nothing
is downloaded until you press **Instalar y conectar**. Hazlo then checks every
file against a recorded hash, connects the program and continues your request.
**Detener instalación** stops it without changing any program.

- FreeCAD (with CADPilot), CADCraft, Arduino CLI, Arduino Agent, OrcaSlicer,
  pySerial and Konnect are private copies in Hazlo's own folder. They need no
  administrator permission and leave other installations alone. FreeCAD also
  keeps separate settings. **Conexiones** can open or remove each copy; removing
  it keeps your projects.
- KiCad, Wireshark/TShark and USBPcap use their publisher's installer. Hazlo
  opens it, you choose its options, then press **Ya terminé, conectar**.

The AI can only name a program from this list. It cannot install one, choose an
address or approve the card. Installed copies stay at the version Hazlo tested.

**Runtime differences:** FreeCAD/CADPilot, selected patched CADCraft, Arduino
Agent and KiCad PCB have live-editing evidence. Arduino CLI compilation is a
file workflow. KiCad 10 live schematic editing remains deferred. Orca live
tools require the explicitly selected MCP runtime; stock Orca CLI slicing is
a file workflow. That MCP lacks project saving, so save the project in Orca.
Orca transforms also lack native Undo. Arduino's native MCP sketch writer saves
immediately; its separate open-buffer companion has different save semantics.

Attach one PNG/JPEG reference in chat when identifying or recreating a physical
part. Use a vision-capable connection and provide a known size when scale is
unknown. Hazlo does not store image bytes in its chat history; the selected AI
service can retain transmitted context. The current Claude connection is text
only. Rea supplies native software/firmware analysis, not photo-to-CAD conversion.

Verified client versions are Codex 0.159.2 and Claude Code 2.1.285/2.1.302.
Both have real signed-in chat evidence; Codex's [native edit/Save As test](research/codex-real-chat-2026-10-17.md)
uses its separate Hazlo account connection.
The existing Ollama choices remain available; local model quality is experimental.
The AI clients' own web search is turned off. To read public documentation, the AI
proposes one exact HTTPS address and its purpose. Hazlo contacts the site only
after you approve; the page stays local until you allow the AI to read it.
Model-specific compatibility still needs
checking; a manual or search result does not verify a physical repair.
Hazlo includes [hazlo-investigate](../apps/desktop/src-tauri/resources/skills/hazlo-investigate/SKILL.md)
in the shared agent instructions. It guides unfamiliar repairs and adaptations
through evidence, alternative routes and small tests, using Rea or the connected
program's actual tools. Ordinary edits remain direct; no manual skill setup is needed.
Firmware upload, printer control and physical manufacturing readiness are not
established by an editing or slicing test. See [current acceptance](native-flow-status.md)
for the exact tested scope and outstanding account/runtime checks.
