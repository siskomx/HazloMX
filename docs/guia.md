# Guía de Hazlo Mexa: de la A a la Z

[English](guide.md)

Esta guía te lleva desde instalar Hazlo hasta terminar tu primer cambio. No
necesitas saber de CAD, electrónica ni programación.

Las imágenes usan datos de ejemplo.

- [Qué hace Hazlo](#qué-hace-hazlo)
- [1. Instala Hazlo](#1-instala-hazlo)
- [2. Conecta tu IA](#2-conecta-tu-ia)
- [3. Describe tu idea](#3-describe-tu-idea)
- [4. Instala el programa que haga falta](#4-instala-el-programa-que-haga-falta)
- [5. Revisa y aprueba](#5-revisa-y-aprueba)
- [6. Comprueba, deshaz o continúa](#6-comprueba-deshaz-o-continúa)
- [Qué puedes pedir](#qué-puedes-pedir)
- [Proyectos, historial y conexiones](#proyectos-historial-y-conexiones)
- [Privacidad y seguridad](#privacidad-y-seguridad)
- [Si algo sale mal](#si-algo-sale-mal)
- [Quitar Hazlo o sus programas](#quitar-hazlo-o-sus-programas)

## Qué hace Hazlo

Tú describes lo que quieres crear o cambiar. Hazlo conecta tu IA con programas de
ingeniería reales, como FreeCAD, Arduino y KiCad, para que haga el trabajo ahí y
no solo te lo explique.

1. **Lo describes** con tus palabras.
2. **Hazlo busca el programa adecuado.** Si no lo tienes, te ofrece instalarlo y conectarlo.
3. **Apruebas cada cambio** después de ver qué hace.
4. **El programa hace el cambio** y Hazlo revisa el resultado contigo.

Los archivos son tuyos y se abren en esos programas con o sin Hazlo.

## 1. Instala Hazlo

Necesitas Windows 11 de 64 bits, conexión a internet y una cuenta para la IA que
elijas: OpenAI para Codex, o un plan de Claude que incluya Claude Code.

1. Abre la [página de descarga de alpha 6](https://github.com/siskomx/HazloMX/releases/tag/v0.1.0-alpha.6).
2. En **Assets**, descarga el archivo que termina en `windows-x64-setup.exe`.
   "Source code" es el código para desarrolladores y no instala la aplicación.
3. Abre el archivo y sigue los pasos. Se instala solo para tu usuario de Windows.

Windows puede mostrar una advertencia porque esta versión alpha todavía no está
firmada. Continúa solo si la descargaste de la página anterior. Para comprobar el
archivo, ejecuta esto en PowerShell y compara el resultado con `SHA256SUMS`, en la
misma página:

```powershell
Get-FileHash "$HOME\Downloads\Hazlo-Mexa-0.1.0-alpha.6-windows-x64-setup.exe"
```

## 2. Conecta tu IA

Al abrirse, Hazlo busca Codex y Claude Code. Si falta el que elegiste, aparece esta
tarjeta:

![Tarjeta que ofrece instalar y conectar la IA](images/guide/1-connect-ai.png)

1. Pulsa **Instalar y conectar**, o **Usar Claude Code** si prefieres Claude.
2. Tu navegador abre la página oficial. Inicia sesión ahí. Hazlo nunca ve tu contraseña.
3. Vuelve a Hazlo. Continúa solo y recuerda tu cuenta.

![Tarjeta que se muestra mientras inicias sesión](images/guide/2-sign-in.png)

Si Claude te muestra un código, pégalo en la tarjeta y pulsa **Enviar código**. Si
cerraste la página, pulsa **Abrir el navegador de nuevo**.

## 3. Describe tu idea

Escribe qué quieres y para qué lo necesitas, y pulsa **Enviar**. Por ejemplo:

> Quiero un soporte para colgar mis audífonos bajo el escritorio.

- Puedes escribir en español o en inglés, y usar milímetros o pulgadas.
- No necesitas todas las medidas. La IA te pregunta lo que falte.
- Si no sabes una medida, dilo. Con una medida adivinada, la pieza puede no quedar.
- El botón de imagen adjunta un PNG o JPEG. Necesita una IA que pueda ver imágenes;
  la conexión actual con Claude solo admite texto. Incluye una medida conocida como escala.

Una conversación nueva también muestra tres ejemplos. Elegir uno solo escribe el
mensaje; puedes cambiarlo antes de enviarlo.

## 4. Instala el programa que haga falta

La IA elige un programa adecuado para tu idea. Si no lo tienes, Hazlo te muestra
qué descargaría, de dónde, cuánto pesa y su licencia:

![Tarjeta que ofrece instalar FreeCAD](images/guide/3-install-program.png)

No se descarga nada hasta que pulsas **Instalar y conectar**. Después, Hazlo
comprueba los archivos, conecta el programa y continúa con tu petición.
**Ahora no** lo omite y **Detener instalación** para la descarga.

| Programa | Cómo se instala |
|---|---|
| FreeCAD, CADCraft, Arduino CLI, Arduino Agent, OrcaSlicer, pySerial | Hazlo guarda su propia copia. No pide permiso de administrador ni cambia las copias que ya tengas. |
| KiCad, Wireshark, USBPcap | Se abre el instalador de su autor. Termínalo y pulsa **Ya terminé, conectar**. |
| Rea | Ya viene incluido en Hazlo. |

FreeCAD es el más grande: unos 460 MB de descarga y 2,4 GB en disco.

## 5. Revisa y aprueba

Antes de cambiar algo, Hazlo muestra una tarjeta de revisión:

![Tarjeta para revisar un cambio, con vista previa](images/guide/4-approve.png)

| En la tarjeta | Qué te dice |
|---|---|
| **Qué cambia** | Lo que cambiará, con los valores de antes y después |
| **¿Se puede deshacer?** | Si puedes deshacerlo y dónde |
| **Dónde se guarda** | Dónde se guarda, o si queda sin guardar |
| **Antes de aprobar** | Supuestos y riesgos que conviene revisar primero |
| **Vista previa** | Un dibujo sencillo, cuando está disponible |

Si está bien, pulsa el botón que empieza con **Aprobar**. Si no, pulsa **Cancelar**
y explica qué corregir. **Condiciones completas y detalles técnicos** muestra la
acción exacta.

## 6. Comprueba, deshaz o continúa

Después del cambio, Hazlo lee el resultado en el programa y la IA te explica qué
cambió, qué se guardó y qué falta.

- **Míralo en el programa.** Una vista previa o un resumen de la IA no sustituye revisar la pieza.
- **Deshaz** donde indicaba la tarjeta, por ejemplo con Deshacer en KiCad. No todos los programas lo permiten.
- **Guarda** en el programa cuando Hazlo diga que el documento sigue sin guardar.
- **Continúa** en la misma conversación: "hazlo 5 mm más alto".

## Qué puedes pedir

| Quieres… | Programa | Prueba a escribir | Ten en cuenta |
|---|---|---|---|
| Diseñar una pieza | FreeCAD | "Quiero un bloque de 60 × 40 × 5 mm y exportarlo a STEP." | Guarda archivos de FreeCAD y exporta STEP |
| Editar un dibujo 2D | CADCraft | "Mueve el círculo 1 pulgada a la derecha." | La edición en vivo necesita un CADCraft modificado que Hazlo no instala |
| Comprobar código de Arduino | Arduino CLI | "Que el LED de mi Arduino Uno parpadee cada medio segundo." | Compila el código; no lo carga en la placa |
| Editar un sketch abierto | Arduino Agent | "Haz que parpadee el doble de rápido." | Los cambios se guardan de inmediato |
| Mover una pieza en una placa de circuito | KiCad | "Mueve el conector 5 mm a la derecha." | Las pistas no se mueven con ella; todavía no admite esquemas abiertos de KiCad 10 |
| Preparar una impresión 3D | OrcaSlicer | "Prepara este modelo para PLA." | Crea el archivo de impresión; no pone en marcha la impresora |
| Entender un programa o firmware | Rea | "Explícame qué hace este archivo." | Solo análisis |
| Ver datos de red, USB o puerto serie | Wireshark, USBPcap, pySerial | "¿Qué envía este dispositivo por USB?" | Lee datos; no envía órdenes |

No todo se ha probado por igual. Consulta [qué se ha probado](native-flow-status.md) (en inglés).

## Proyectos, historial y conexiones

![Panel de conexiones](images/guide/5-connections.png)

- La línea de arriba muestra si tu IA, programa y proyecto están listos.
- **Conexiones** dice qué falta y tiene un botón para arreglarlo. Ahí puedes cambiar
  de IA o de programa y quitar las copias que instaló Hazlo.
- **Crear proyecto…** y **Abrir proyecto…**, también en Conexiones, eligen la carpeta
  de tus archivos. Si no eliges ninguna, Hazlo usa un espacio local propio.
- **Historial** abre conversaciones y resultados anteriores.
- **Nueva conversación** empieza otra.

## Privacidad y seguridad

- Tus mensajes, y los documentos e imágenes que compartas, pueden enviarse al
  servicio de IA que elijas y consumir tu plan. No incluyas datos privados que no
  quieras enviar.
- La IA no navega por internet por su cuenta. Puede pedir leer una página pública, y
  Hazlo la abre solo si apruebas la dirección.
- Las conversaciones y los proyectos se guardan en tu computadora.
- La IA no puede aprobar sus propios cambios ni instalar programas sin ti.
- Hazlo no carga código en placas ni controla impresoras.
- Hazlo no certifica que una pieza sea resistente, segura o esté lista para fabricarse.
  Revisa las medidas, las cargas y la parte eléctrica por tu cuenta o con alguien capacitado.

## Si algo sale mal

| Problema | Qué hacer |
|---|---|
| Windows advierte sobre el instalador | Es normal por ahora. Comprueba de dónde lo descargaste y su SHA-256, como en el paso 1. |
| Solo descargaste carpetas y código | Descargaste "Source code". Busca el `.exe` en **Assets**. |
| La línea de arriba dice **falta conectar** | Abre **Conexiones** y pulsa el botón junto a lo que falta. |
| Se cerró la página de inicio de sesión | Pulsa **Abrir el navegador de nuevo**. |
| La versión de tu IA no es compatible | Pulsa **Instalar y conectar**. Hazlo agrega la versión con la que se probó y no toca la tuya. |
| Un programa no se conecta | Abre el programa y pulsa **Detectar y conectar** en Conexiones. |
| KiCad u OrcaSlicer está abierto, pero no se conecta | Activa su API en sus propias preferencias. En OrcaSlicer, deja desactivado el acceso LAN. |
| La respuesta tarda demasiado | Pulsa **Detener**. |
| La propuesta no es correcta | Pulsa **Cancelar** y explica qué cambiar. |

¿Sigue sin funcionar? [Informa del problema](https://github.com/siskomx/HazloMX/issues)
con lo que pediste y el mensaje que viste. Los informes son públicos, así que no
incluyas contraseñas ni archivos privados.

## Quitar Hazlo o sus programas

- **Un programa:** elígelo en Conexiones y pulsa **Quitar la copia instalada por
  Hazlo**. Tus proyectos se conservan.
- **KiCad, Wireshark o USBPcap:** desinstálalos desde la Configuración de Windows.
- **Hazlo:** desinstálalo desde la Configuración de Windows. Tus proyectos se
  conservan. Si quieres recuperar el espacio de los programas que instaló, quítalos antes.

Para detalles técnicos, consulta la [guía rápida](quickstart.md) (en inglés).
