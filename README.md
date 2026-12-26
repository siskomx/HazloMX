# Hazlo Mexa

**Describe what you want to make. Hazlo connects your AI to the real programs that make it.**

Hazlo Mexa is a free, open-source Windows app for DIY and engineering projects. It
is one chat, for people who don't know CAD or electronics as well as those who do.

**[Website](https://siskomx.github.io/HazloMX/)** · **[Sitio en español](https://siskomx.github.io/HazloMX/es/)**

![Hazlo offering to install FreeCAD after someone asks for a headphone bracket](docs/images/guide/3-install-program.png)

*Example conversation. The app is in Spanish.*

## What it does

1. **You describe an idea**, such as "I want a bracket to hang my headphones". The AI asks for missing measurements.
2. **Hazlo gets the right program.** If it's missing, Hazlo shows its source, size and license, then installs and connects it once you accept.
3. **You review each change** before it happens: what changes, where it is saved and whether you can undo it.
4. **The program does the work**, and Hazlo reads the result back. The files are yours.

It works with your own Codex or Claude Code account, and can install either one and
open its official sign-in page. Ollama is available as an experimental option.

## Get started

1. [Download the Windows alpha](https://github.com/siskomx/HazloMX/releases): in the newest version, under **Assets**, choose the `.exe`, not "Source code".
2. Follow the **[guide from A to Z](docs/guide.md)** · **[guía en español](docs/guia.md)**, with pictures of each step.

You need Windows 11 x64 and an OpenAI account or a Claude plan that includes Claude Code.

## What you can make

| Goal | Program | Current limit |
|---|---|---|
| Design a part and export it to STEP | FreeCAD with CADPilot | Check measurements and strength yourself |
| Edit 2D drawings | CADCraft | Live editing needs a separately patched CADCraft |
| Write and check Arduino code | Arduino CLI, Arduino Agent | Doesn't upload to the board |
| Move components on a circuit board | KiCad with Konnect | Live KiCad 10 schematics are not supported yet |
| Prepare a 3D print | OrcaSlicer | Creates the file; doesn't control the printer |
| Analyze software or firmware | Rea, included | Not a photo-to-CAD tool |
| Inspect network, USB or serial data | Wireshark, USBPcap, pySerial | Reads only |

## Status

This is an alpha. The installer is unsigned, so Windows may show a warning.
Automated Windows checks install Hazlo, both AI clients and the programs above, except
Wireshark and USBPcap, whose own installers have not been run to completion.
Signing in with a real account and finishing a part from a conversation have not
been tested yet in alpha 6; [earlier versions passed real conversations](docs/native-flow-status.md).
Hazlo does not certify that anything is ready to manufacture.

## Documentation

- [Guide from A to Z](docs/guide.md) / [Guía de la A a la Z](docs/guia.md): for everyone
- [Quickstart](docs/quickstart.md): connection details and technical limits
- [What has been tested](docs/native-flow-status.md) and [supported combinations](docs/supported-combinations.md)
- [Application goal](docs/application-goal.md) and [finishing evidence](docs/research/app-finish-2026-10-17.md)
- [Build it yourself](apps/desktop/README.md): a Rust and Tauri app
- [Website source](website/README.md): build, preview and hosting

## License

Hazlo Mexa's original code is licensed under the [MIT License](LICENSE).
Third-party applications and dependencies retain their own licenses.
