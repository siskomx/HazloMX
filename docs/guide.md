# Hazlo Mexa guide: from A to Z

[Español](guia.md)

This guide takes you from installing Hazlo to your first finished change. You
don't need to know CAD, electronics or programming.

Hazlo's buttons are in Spanish, so this guide shows each one exactly as it
appears, with its meaning in English. The screenshots use example data.

- [What Hazlo does](#what-hazlo-does)
- [1. Install Hazlo](#1-install-hazlo)
- [2. Connect your AI](#2-connect-your-ai)
- [3. Describe your idea](#3-describe-your-idea)
- [4. Install the program it needs](#4-install-the-program-it-needs)
- [5. Review and approve](#5-review-and-approve)
- [6. Check, undo or continue](#6-check-undo-or-continue)
- [What you can ask for](#what-you-can-ask-for)
- [Projects, history and connections](#projects-history-and-connections)
- [Privacy and safety](#privacy-and-safety)
- [If something goes wrong](#if-something-goes-wrong)
- [Remove Hazlo or its programs](#remove-hazlo-or-its-programs)

## What Hazlo does

You describe what you want to make or change. Hazlo connects your AI to real
engineering programs such as FreeCAD, Arduino and KiCad, so the AI can do the
work there instead of only explaining it.

1. **You describe it** in your own words.
2. **Hazlo finds the right program.** If it's missing, Hazlo offers to install and connect it.
3. **You approve each change** after seeing what it does.
4. **The program makes the change**, and Hazlo checks the result with you.

The files belong to you and open in those programs with or without Hazlo.

## 1. Install Hazlo

You need Windows 11 (64-bit), an internet connection and an account for the AI
you choose: OpenAI for Codex, or a Claude plan that includes Claude Code.

1. Open the [alpha 6 download page](https://github.com/siskomx/HazloMX/releases/tag/v0.1.0-alpha.6).
2. Under **Assets**, download the file ending in `windows-x64-setup.exe`.
   "Source code" is for developers and does not install the app.
3. Open the file and follow the steps. It installs for your Windows user only.

Windows may warn you because this alpha is not signed yet. Continue only if you
downloaded it from the page above. To check the file, run this in PowerShell and
compare the result with `SHA256SUMS` on the same page:

```powershell
Get-FileHash "$HOME\Downloads\Hazlo-Mexa-0.1.0-alpha.6-windows-x64-setup.exe"
```

## 2. Connect your AI

Hazlo looks for Codex and Claude Code when it opens. If the one you chose is
missing, this card appears:

![The card that offers to install and connect the AI](images/guide/1-connect-ai.png)

1. Press **Instalar y conectar** (install and connect), or **Usar Claude Code**
   if you prefer Claude.
2. Your browser opens the official sign-in page. Sign in there. Hazlo never sees
   your password.
3. Go back to Hazlo. It continues by itself and remembers your account.

![The card shown while you sign in](images/guide/2-sign-in.png)

If Claude shows you a code, paste it into the card and press **Enviar código**
(send code). If you closed the page, press **Abrir el navegador de nuevo** (open
the browser again).

## 3. Describe your idea

Write what you want and what it's for, then press **Enviar** (send). For example:

> Quiero un soporte para colgar mis audífonos bajo el escritorio.
>
> *(I want a bracket to hang my headphones under the desk.)*

- You can write in Spanish or English and use millimetres or inches.
- You don't need every measurement. The AI asks for what's missing.
- If you don't know a measurement, say so. A guess can produce a part that doesn't fit.
- The picture button attaches a PNG or JPEG. It needs an AI that can see images;
  the current Claude connection is text only. Include one known size for scale.

A new conversation also shows three examples. Choosing one only fills in the
message, so you can change it before sending.

## 4. Install the program it needs

The AI chooses a program that fits your idea. If you don't have it, Hazlo shows
what it would download, from where, its size and its license:

![The card that offers to install FreeCAD](images/guide/3-install-program.png)

Nothing is downloaded until you press **Instalar y conectar**. Hazlo then checks
the files, connects the program and continues with your request.
**Ahora no** (not now) skips it, and **Detener instalación** stops a download.

| Program | How it installs |
|---|---|
| FreeCAD, CADCraft, Arduino CLI, Arduino Agent, OrcaSlicer, pySerial | Hazlo keeps its own copy. It needs no administrator permission and doesn't change copies you already have. |
| KiCad, Wireshark, USBPcap | The publisher's installer opens. Finish it, then press **Ya terminé, conectar** (I'm done, connect). |
| Rea | Already included in Hazlo. |

FreeCAD is the largest: about 460 MB to download and 2.4 GB on disk.

## 5. Review and approve

Before anything changes, Hazlo shows a review card:

![The card for reviewing a change, with a preview](images/guide/4-approve.png)

| On the card | What it tells you |
|---|---|
| **Qué cambia** | What will change, with old and new values |
| **¿Se puede deshacer?** | Whether you can undo it, and where |
| **Dónde se guarda** | Where it is saved, or that it stays unsaved |
| **Antes de aprobar** | Assumptions and risks to check first |
| **Vista previa** | A simple preview, when one is available |

Press the approve button (**Aprobar…**) if it's right. If it isn't, press
**Cancelar** and say what to correct. **Condiciones completas y detalles
técnicos** shows the exact action.

## 6. Check, undo or continue

After the change, Hazlo reads the result from the program, and the AI explains
what changed, what was saved and what is left.

- **Look at it in the program.** A preview or an AI summary doesn't replace checking the part.
- **Undo** where the card said, for example with Undo in KiCad. Not every program can.
- **Save** in the program when Hazlo says the document is still unsaved.
- **Keep going** in the same conversation: "make it 5 mm taller".

## What you can ask for

| You want to… | Program | Try saying | Good to know |
|---|---|---|---|
| Design a part | FreeCAD | "Quiero un bloque de 60 × 40 × 5 mm y exportarlo a STEP." | Saves FreeCAD files and exports STEP |
| Edit a 2D drawing | CADCraft | "Mueve el círculo 1 pulgada a la derecha." | Live editing needs a specially patched CADCraft that Hazlo doesn't install |
| Check Arduino code | Arduino CLI | "Que el LED de mi Arduino Uno parpadee cada medio segundo." | Compiles the code; doesn't send it to the board |
| Edit an open sketch | Arduino Agent | "Haz que parpadee el doble de rápido." | Changes are saved immediately |
| Move a part on a circuit board | KiCad | "Mueve el conector 5 mm a la derecha." | The tracks don't move with it; open KiCad 10 schematics aren't supported yet |
| Prepare a 3D print | OrcaSlicer | "Prepara este modelo para PLA." | Makes the print file; doesn't start the printer |
| Understand software or firmware | Rea | "Explícame qué hace este archivo." | Analysis only |
| Look at network, USB or serial data | Wireshark, USBPcap, pySerial | "¿Qué envía este dispositivo por USB?" | Reads data; doesn't send commands |

Not all of these have been tested equally. See [what has been tested](native-flow-status.md).

## Projects, history and connections

![The connections panel](images/guide/5-connections.png)

- The line at the top shows whether your AI, program and project are ready.
- **Conexiones** (connections) says what is missing and has a button to fix it.
  Here you can change the AI or program and remove copies Hazlo installed.
- **Crear proyecto…** and **Abrir proyecto…**, also in Conexiones, choose the
  folder for your files. Without one, Hazlo uses a local space of its own.
- **Historial** (history) opens earlier conversations and results.
- **Nueva conversación** starts a new one.

## Privacy and safety

- Your messages, and the documents and images you share, may be sent to the AI
  service you choose and count toward your plan. Don't include private data you
  don't want to send.
- The AI can't browse the web on its own. It can ask to read one public page, and
  Hazlo opens it only if you approve the address.
- Conversations and projects are stored on your computer.
- The AI can't approve its own changes or install programs without you.
- Hazlo doesn't upload code to boards or control printers.
- Hazlo doesn't certify that a part is strong, safe or ready to manufacture.
  Check measurements, loads and electrical work yourself or with someone qualified.

## If something goes wrong

| Problem | What to do |
|---|---|
| Windows warns about the installer | Expected for now. Check where you downloaded it and its SHA-256 as shown in step 1. |
| You only got folders and code | You downloaded "Source code". Get the `.exe` under **Assets**. |
| The line at the top says **falta conectar** | Open **Conexiones** and press the button next to what's missing. |
| The sign-in page closed | Press **Abrir el navegador de nuevo**. |
| The AI's version isn't supported | Press **Instalar y conectar**. Hazlo adds the version it was tested with and leaves yours alone. |
| A program doesn't connect | Open the program, then press **Detectar y conectar** in Conexiones. |
| KiCad or OrcaSlicer is open but doesn't connect | Turn on its API in its own preferences. In OrcaSlicer, keep LAN access off. |
| An answer is taking too long | Press **Detener** (stop). |
| The proposal is wrong | Press **Cancelar** and explain what to change. |

Still stuck? [Report a problem](https://github.com/siskomx/HazloMX/issues) with
what you asked and the message you saw. Reports are public, so leave out
passwords and private files.

## Remove Hazlo or its programs

- **One program:** choose it in Conexiones and press **Quitar la copia instalada
  por Hazlo**. Your projects stay.
- **KiCad, Wireshark or USBPcap:** uninstall them from Windows Settings.
- **Hazlo:** uninstall it from Windows Settings. Your projects are kept. Remove
  the programs it installed first if you want that space back.

For technical details, see the [quickstart](quickstart.md).
