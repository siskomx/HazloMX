import type { NativeToolCall, Snapshot } from "./contracts";

const unitNames = {mm:"milímetros", cm:"centímetros", m:"metros", in:"pulgadas", ft:"pies", mils:"milésimas de pulgada"};
const drawingActions: Record<string, string> = {
  line:"Dibujar línea", pline:"Dibujar línea de varios segmentos", circle:"Dibujar círculo", arc:"Dibujar arco",
  rectang:"Dibujar rectángulo", polygon:"Dibujar polígono", ellipse:"Dibujar elipse", point:"Añadir punto",
  "point.multiple":"Añadir varios puntos", xline:"Dibujar línea de construcción", ray:"Dibujar semirrecta", spline:"Dibujar curva",
  donut:"Dibujar anillo", erase:"Borrar elementos", move:"Mover elementos", copy:"Copiar elementos", rotate:"Girar elementos",
  scale:"Cambiar escala", mirror:"Reflejar elementos", stretch:"Estirar elementos", offset:"Crear desplazamiento paralelo",
  trim:"Recortar elementos", extend:"Prolongar elementos", fillet:"Redondear encuentro", chamfer:"Biselar encuentro",
  explode:"Separar elementos compuestos", "draworder.front":"Traer al frente", "draworder.back":"Enviar al fondo",
  break:"Cortar elemento", breakatpoint:"Cortar elemento en un punto", join:"Unir elementos", overkill:"Eliminar duplicados", select:"Seleccionar elementos",
};
const number = (value: number) => value.toLocaleString("es-MX", {useGrouping:false, maximumSignificantDigits:15});
const position = (x: number, y: number) => `horizontal ${number(x)}, vertical ${number(y)} mm`;
const circularMeasures: Record<string, Record<string, readonly [string, string?]>> = {
  "Part::Cylinder": {Radius:["distancia del centro al borde de la base", "diámetro del círculo de la base"]},
  "Part::Sphere": {Radius:["distancia del centro al borde de la esfera", "diámetro de la esfera completa"]},
  "Part::Cone": {
    Radius1:["distancia del centro al borde de la base", "diámetro del círculo de la base"],
    Radius2:["distancia del centro al borde del otro extremo", "diámetro del círculo del otro extremo"],
  },
  "Part::Torus": {
    Radius1:["distancia del centro del aro al centro del tubo"],
    Radius2:["distancia del centro al borde del tubo", "diámetro del círculo que forma el tubo"],
  },
};
function doubledLength(value: unknown): string | undefined {
  const parsed = typeof value === "number" ? [value,"mm"] as const
    : typeof value === "string" ? value.trim().match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s*(mm|cm|m|in|ft)$/)?.slice(1) : undefined;
  if (!parsed) return;
  const doubled = Number(parsed[0])*2;
  if (Number.isFinite(doubled)) return `${number(doubled)} ${parsed[1]}`;
}

/** Describe the approved input, never an assistant's claim that it performed a change. */
export function proposalFacts(run: Snapshot): string[] { return collectFacts(run,[]); }
function collectFacts(run: Snapshot, changes: string[]): string[] {
  const input = run.input;
  const facts: string[] = [];
  // Lines that say what will change also appear in the short review, with identical wording.
  const change = (...lines: string[]) => { facts.push(...lines); changes.push(...lines); };
  if(input.public_document_version){
    return ["Permitir el envío de esta dirección por internet; esta autorización es distinta de editar un programa y solo vale para esta tarea y sus entradas actuales.","Dirección completa que recibirá el sitio: "+input.url,"Para qué: "+input.purpose,"El sitio recibirá también la ruta y todos los valores de la consulta. Pueden revelar información de la tarea: esta dirección es el contenido concreto que autorizas enviar.","No se adjuntan archivos ni se envían cookies, credenciales de sesión o el resto del historial. Eso no garantiza que la dirección esté libre de datos privados.","Una lectura de texto UTF-8 de hasta 512 KiB y 20 segundos. Hazlo no sigue redirecciones, ejecuta scripts ni reintenta automáticamente.","La respuesta queda local con la tarea. Compartirla con una IA requiere un permiso posterior; esta consulta no comparte otras referencias."];
  }
  if(run.audit?.task) facts.push("Esta aprobación solo permite el cambio mostrado en esta conversación. Cambiar la tarea, sus mensajes o referencias invalida la propuesta; no permite instalar herramientas, compartir nuevas referencias ni controlar hardware.");
  if(input.result_checks_version || input.native_tools_version || input.live_cad_version || input.live_agent_version || input.live_pcb_version || input.live_drawing_version){
    const agreement=input.agreement;
    if(agreement){
      facts.push(agreement.kind==="provisional_draft"?"Preparar un borrador provisional con las condiciones indicadas.":"Realizar este lote de software con las condiciones indicadas.","Resultado propuesto: "+agreement.outcome);
      for(const value of agreement.assumptions)facts.push("Supuesto propuesto, no medición: "+value);
      for(const value of agreement.constraints)facts.push("Límite que debe conservarse: "+value);
      for(const value of agreement.losses)facts.push("Pérdida que aceptarías con este lote: "+value);
      facts.push("Cómo se propone comprobarlo: "+agreement.verification,"Aprobar acepta estas condiciones para este lote. No convierte supuestos ni planes de comprobación en hechos verificados.");
    }else facts.push("Propuesta anterior sin resultado y supuestos estructurados; pide a Hazlo que la prepare de nuevo antes de continuar.");
  }
  if(input.result_checks_version){
    if(input.program==="drawing"){
      facts.push("Reanudar solo la comprobación de la misma copia DXF conservada mediante el lector CADCraft compatible y vinculado. No se repite la edición, la exportación del original ni una captura del dibujo actual.",
        "Esta nueva aprobación autoriza un intento adicional de lectura independiente de hasta 60 segundos, con un máximo de dos comprobaciones registradas por copia. Los intentos históricos sin registro siguen desconocidos; no se convierten en permiso reutilizable.",
        "El lector abre la copia en un perfil local aislado y compara geometría, unidades, bytes de la serialización y los metadatos observables de capas, tablas y espacios. El original, sus cambios manuales y la copia conservada quedan intactos. No verifica toda función DWG, recursos visuales ni funcionamiento físico.",
        "Detener o corregir pausa los siguientes pasos; una llamada admitida puede terminar. Si cambió la copia, su tarea o sus vínculos, Hazlo conserva el trabajo y pausa. Este permiso no amplía el límite registrado.",
        "El informe queda local; compartirlo con una IA requiere su permiso separado. Comprobar esta copia no certifica su estado visual ni el resultado completo de la tarea.");return facts;
    }
    if(input.program==="freecad"){
      facts.push("Reanudar solo la comprobación de la misma copia nativa conservada mediante un lector FreeCAD compatible y detectado. No se repite la edición ni se recaptura el editor original.",
        "Esta nueva aprobación autoriza un intento adicional de lectura independiente de hasta 90 segundos, con un máximo de dos comprobaciones registradas por copia. Los intentos históricos sin registro siguen desconocidos; no se reinician ni se convierten en permiso reutilizable.",
        "El lector abre y recalcula la copia en un perfil local aislado y comprueba sus propiedades y geometría. El original, sus cambios manuales y la copia conservada quedan intactos.",
        "Detener o corregir pausa los siguientes pasos; una llamada admitida puede terminar. Si cambió la copia o faltan sus vínculos, Hazlo conserva el trabajo y pausa. Este permiso no amplía el límite registrado.",
        "El informe queda local; compartirlo con una IA requiere su permiso separado. Comprobar esta copia no certifica su estado visual, su función física ni el resultado completo de la tarea.");return facts;
    }
    facts.push("Reanudar solo la comprobación de la misma copia conservada; esta aprobación no repite la edición ni consulta el editor original como sustituto.",
      input.program==="agent"?"Un intento nativo de comprobación mediante el lector Arduino CLI detectado y vinculado a la copia. Se mantiene el límite total original de dos intentos; los archivos parciales anteriores se conservan.":"Un intento nativo de comprobación y exportación mediante el lector KiCad detectado. Se mantiene el límite total original de dos intentos; los archivos parciales anteriores se conservan.",
      input.program==="agent"?"El lector crea un archivo de lectura en un perfil local aislado y compara los archivos de la misma copia. No vuelve a editar, guardar ni recapturar el editor original; no compila, sube código ni usa hardware. Los originales y la copia conservada quedan intactos.":"La revisión puede recalcular las zonas de cobre de otra copia de verificación y generar sus exportaciones. El original y la copia editada conservada quedan intactos.",
      "Si cambió la copia, su alcance o la tarea, Hazlo pausa y conserva el trabajo. Esta aprobación no permite adoptar archivos sin su vínculo original ni ampliar recursos.",
      "Detener o corregir pausa los siguientes pasos; una llamada admitida puede terminar. El informe queda local y compartirlo con una IA requiere su permiso separado.",
      "Comprobar la copia no certifica su funcionamiento físico ni el resultado completo de la tarea.");return facts;
  }
  if(input.native_tools_version){
    if(!input.guard?.checks?.some(check=>check.role==="outcome"))facts.push("No hay comprobaciones automáticas del resultado acordado. Una respuesta del programa no demostrará que la tarea esté terminada.");
    for(const check of input.guard?.checks??[])facts.push(check.role==="identity"?`Mantener la identidad de ${check.label}.`:`Comprobar ${check.label}: ${JSON.stringify(check.expected)}.`);
    // The exact command must not depend on the assistant's description or on opening the details.
    for(const call of [...input.calls??[],input.readback]){const command=exactCommand(call);if(command)facts.push("Comando exacto: "+command);}
    facts.push("Usar las herramientas nativas de " + input.program + ".", "Objetivo: " + input.description,
      "El programa ejecutará las llamadas del catálogo conectado; puedes revisar sus argumentos en los detalles.",
      input.calls?.length?"Las comprobaciones previas y finales usan consultas que el programa declara de solo lectura. Esa declaración no garantiza que el lote esté protegido frente a cambios simultáneos.":"Se ejecutará una sola acción del programa para el objetivo indicado. Aprobarla no significa que sea de solo lectura.",
      "Las respuestas del programa no son una certificación independiente de geometría ni del resultado completo de la tarea.",
      "Cancelar detiene la espera; no revierte cambios ya aceptados. Revisa el programa antes de repetir una llamada.");
    return facts;
  }
  if(input.live_drawing_version){
    const op=input.operation, unit=unitNames[input.units];
    if(op.action==="export_dxf") {
      facts.push("Exportar una copia del dibujo abierto de CADCraft a DXF.","Dibujo: "+input.before.title,"Objetivo: "+input.description,
        "La copia incluye los cambios actuales sin guardar y conserva las unidades y la escala del dibujo.",
        "Hazlo crea un archivo nuevo en este proyecto y verifica su geometría y unidades al abrirlo con CADCraft.",
        "El dibujo abierto no se guarda, no cambia de nombre y conserva su estado. Exportar no añade un paso de deshacer.");
      if(input.native_export_check_version===1)facts.push("La copia debe conservar los mismos datos DXF al reabrirla y serializarla con CADCraft. Si necesita referencias externas, se conserva pendiente de revisión.","La vista, los recursos de representación y la función física no se comprueban.");
      return facts;
    }
    facts.push("Cambiar el dibujo abierto en CADCraft.","Dibujo: "+input.before.title,"Objetivo: "+input.description);
    if(op.action==="circle") change(`Crear un círculo de ${number(op.diameter)} ${unit} de diámetro (ancho completo), con centro horizontal ${number(op.center[0])}, vertical ${number(op.center[1])} ${unit}.`);
    else change(`Mover el círculo ${number(op.delta[0])} ${unit} en horizontal y ${number(op.delta[1])} ${unit} en vertical.`);
    if(input.native_working_version===2)facts.push("La comprobación de esta copia admite como máximo dos intentos registrados del lector nativo, de hasta 60 segundos cada uno. Un intento incierto queda consumido; no se repite automáticamente. Detener o corregir pausa los siguientes pasos y otra revisión necesita una aprobación actualizada.");
    facts.push(input.native_working_version?"Verás el cambio en CADCraft y puedes deshacerlo allí. El original permanece sin guardar; Hazlo incluye una nueva copia DXF y comprueba sus datos, geometría y unidades al reabrirla por separado. Se comparan las capas y los nombres de estilos y hojas; no todas sus propiedades. La vista y la función física no se comprueban.":"Verás el cambio en CADCraft y puedes deshacerlo allí. No se guarda ni exporta el dibujo.","Hazlo comprobará la identidad nativa y releerá la geometría. Cancelar detiene la espera y no deshace una edición aceptada.");
  } else if(input.live_agent_version){
    if(input.save) facts.push("Guardar el sketch abierto con Arduino Agent.", "Sketch: " + input.before.name,
      "Objetivo: " + input.description, "Se guardará el código actual, incluida tu nota y los cambios sin guardar.",
      "El IDE usa el archivo actual; no se elige otra ruta ni se reemplaza el código del editor.",
      "Guardar no se deshace como una edición. Las preferencias del IDE pueden actuar al guardar; si cambian el código, Hazlo pedirá revisar el estado actual.",
      "Hazlo comprobará que el IDE confirmó el guardado y que el mismo código sigue abierto sin cambios pendientes.");
    else {
    facts.push("Cambiar el sketch abierto de Arduino Agent.", "Sketch: " + input.before.name, "Objetivo: " + input.description,
      input.before.dirty ? "La lectura incluye cambios sin guardar. Revisa que el código propuesto conserve lo que necesitas." : "La lectura corresponde al código actual del IDE.",
      "Puedes comparar el código actual y el propuesto en los detalles del cambio.",
      "El IDE conserva su historial de deshacer y sus preferencias de guardado. No se carga código a una placa.",
      "Hazlo releerá el código nativo y comprobará que coincide con el cambio aprobado.");
    }
    if(input.buffer_checkpoint?.working_version) facts.push("Hazlo incluye una nueva copia del proyecto y conserva sus archivos junto al código de las pestañas abiertas. La copia usa otra carpeta; un guardado solicitado explícitamente conserva su destino nativo. Los registros internos de tareas quedan aparte.","En la copia, el texto abierto se guarda en UTF-8 con sus saltos de línea. Los archivos cerrados conservan sus bytes originales. La captura no guarda ni modifica las otras pestañas.","Arduino CLI reabre la estructura del sketch por separado y comprueba los archivos. No se compila ni se comprueban las bibliotecas externas, la vista del IDE o la función física.","La copia admite hasta 256 archivos, 128 carpetas y 32 MiB, con 8 MiB por archivo y hasta dos intentos nuevos. Si cambian las pestañas, Hazlo conserva el trabajo y pide revisar la copia; nunca repite la edición para recuperarla. El contenido permanece local salvo que apruebes compartirlo.");
    else if(input.buffer_checkpoint) facts.push("Hazlo conserva en este proyecto un registro local del código de las pestañas abiertas al terminar, incluidos sus cambios sin guardar. La captura no guarda ni modifica las otras pestañas.","Ese registro no es una copia completa del proyecto: los archivos cerrados, sus dependencias y una reapertura por separado siguen sin comprobarse. Su contenido permanece local salvo que apruebes compartirlo.");
  } else if(input.live_pcb_version){
    if(input.export_copy) facts.push("Exportar una copia editable de la PCB abierta de KiCad.", "PCB: "+input.board_name, "Objetivo: "+input.description, "KiCad aporta el documento actual, incluidos sus cambios sin guardar. Hazlo conserva una copia nueva y verificada en este proyecto.", "No se guarda ni se cambia el documento abierto, ni sus ajustes de proyecto. No se incluyen archivos externos ni se vuelven a trazar pistas.", "Hazlo comprobará la copia completa y que el documento abierto conserve su estado aprobado.");
    else {
    const move=input.movement!;
    const component=input.before.components.find(item=>item.uuid===move.uuid);
    const label=component?.value ? component.value+" ("+move.reference+")" : move.reference;
    const scale=input.units==="in" ? 25.4 : input.units==="mils" ? .0254 : 1;
    const coordinates=(x:number,y:number)=>"horizontal "+number(x/scale)+", vertical "+number(y/scale)+" "+unitNames[input.units];
    const dx=Math.round((move.x_mm-move.expected_x_mm)*1e6)/1e6/scale,dy=Math.round((move.y_mm-move.expected_y_mm)*1e6)/1e6/scale;
    const distance=(v:number)=>number(Math.abs(v))+" "+(Math.abs(v)===1 ? {mm:"milímetro",in:"pulgada",mils:"milésima de pulgada"}[input.units] : unitNames[input.units]);
    const displacement=[dx ? distance(dx)+(dx>0 ? " a la derecha" : " a la izquierda") : "",
      dy ? distance(dy)+(dy>0 ? " hacia abajo" : " hacia arriba") : ""].filter(Boolean).join(" y ");
    facts.push("Mover un componente en la PCB abierta de KiCad.", "PCB: " + input.board_name, "Objetivo: " + input.description);
    change("Desplazamiento: " + displacement + ".",
      label + ": " + coordinates(move.expected_x_mm,move.expected_y_mm) + " → " + coordinates(move.x_mm,move.y_mm) + ".");
    facts.push(
      "KiCad mostrará el cambio en el documento abierto. El archivo todavía no se guardará.",
      "Las pistas conservan su posición; este movimiento no vuelve a conectarlas.",
      "Hazlo comprobará el movimiento y releerá el estado nativo antes de darlo por terminado.");
    }
  } else if(input.live_cad_version){
    const saving = input.operations[0]?.action === "save_as";
    const exporting = input.operations[0]?.action === "export_step";
    facts.push(saving ? "Guardar el documento abierto de FreeCAD." : exporting ? "Exportar la pieza abierta a STEP." : input.working_version && !input.operations.length ? "Conservar una versión del documento abierto de FreeCAD." : "Cambiar el documento abierto de FreeCAD.", "Objetivo: " + input.description);
    const actions:Record<string,string>={create_object:"Crear objeto",edit_object:"Cambiar objeto",delete_object:"Eliminar objeto",boolean:"Combinar sólidos",fillet:"Redondear bordes",chamfer:"Biselar bordes",loft:"Crear forma entre secciones",sweep:"Crear barrido",mirror:"Reflejar",pattern:"Crear patrón",move:"Mover",color:"Cambiar color",variables:"Cambiar variables",sketch:"Crear boceto",pad:"Extruir",pocket:"Crear vaciado",revolution:"Crear revolución",groove:"Crear ranura",thickness:"Cambiar espesor",draft:"Crear ángulo de salida",datum_plane:"Crear plano de referencia",hull:"Crear envolvente"};
    let explainedDiameter=false;
    const names:Record<string,string>={Length:"largo",Width:"ancho",Height:"alto",Radius:"distancia del centro al borde",Radius1:"primer radio (del centro al borde)",Radius2:"segundo radio (del centro al borde)",Placement:"posición"};
    for(const operation of saving || exporting ? [] : input.operations){
      const current=input.before.find(object=>object.name===operation.obj_name);
      change(`${Object.hasOwn(actions,operation.action) ? actions[operation.action] : operation.action}: ${current?.label ?? operation.obj_name ?? "nuevo objeto"}.`);
      for(const [key,value] of Object.entries(operation.obj_properties ?? {})){
        const type=current?.type ?? operation.obj_type ?? "";
        const measure=Object.hasOwn(circularMeasures,type) && Object.hasOwn(circularMeasures[type],key) ? circularMeasures[type][key] : undefined;
        const previous=current && Object.hasOwn(current.properties,key) ? current.properties[key] : undefined;
        const proposedDiameter=measure?.[1] ? doubledLength(value) : undefined;
        const previousDiameter=measure?.[1] ? doubledLength(previous) : undefined;
        const diameter=proposedDiameter!==undefined && (previous===undefined || previousDiameter!==undefined);
        const label=diameter ? measure![1]! : measure?.[0] ?? (Object.hasOwn(names,key) ? names[key] : key);
        const dimension=["Length","Width","Height","Radius","Radius1","Radius2"].includes(key);
        const display=(v:unknown)=>typeof v==="number" && dimension ? `${number(v)} mm` : typeof v==="string" ? v : JSON.stringify(v);
        if(diameter && !explainedDiameter){facts.push("Diámetro significa ancho completo: de un borde al opuesto pasando por el centro del círculo.");explainedDiameter=true;}
        change(`${label}: ${previous!==undefined ? (diameter ? previousDiameter : display(previous)) + " → " : ""}${diameter ? proposedDiameter : display(value)}.`);
      }
    }
    if (saving) facts.push("FreeCAD abrirá Guardar como para que elijas el archivo y confirmes allí cualquier sobrescritura.", "Guardar no es una edición de geometría que pueda deshacerse. Hazlo verificará el archivo guardado y releerá el documento.");
    else if (exporting) {
      const object = input.before.find(object => object.name === input.operations[0].obj_name);
      facts.push("Pieza: " + (object?.label ?? input.operations[0].obj_name) + ".", "FreeCAD pedirá un archivo nuevo. No se sobrescriben destinos existentes.", "Se verifican los sólidos, volumen, tamaño y posición del STEP. El documento abierto no cambia ni se guarda al exportar.");
    }
    else if(input.working_version)facts.push(input.operations.length?"Las ediciones forman una transacción que puedes deshacer en FreeCAD.":"Conservar una nueva versión del documento actual, sin repetir ni cambiar su geometría.","Incluye una nueva copia nativa en la carpeta de esta operación y su comprobación al reabrirla en un proceso aislado, con propiedades, unidades, geometría y recursos nativos.","Se conservan el documento abierto, sus cambios actuales sin guardar y su archivo original. No se usa Guardar como ni se sobrescribe el original.","Esta comprobación admite documentos independientes de cajas, cilindros, esferas, conos y toros. Si no puede capturarse o comprobarse, el trabajo queda pendiente y la edición no se repite.","La vista gráfica y la función física no se comprueban. La carpeta conserva los archivos parciales si falla una etapa.");
    else facts.push("Las acciones forman una transacción que puedes deshacer en FreeCAD. No se guarda ni exporta el modelo.");
    facts.push("Cancelar detiene la espera; una operación ya aceptada puede completarse después. Releeremos FreeCAD antes del siguiente cambio.");
    if(input.working_version?.reader_budget_version===1)facts.push("La comprobación de esta copia admite como máximo dos intentos registrados del lector nativo, de hasta 90 segundos cada uno. Un intento incierto queda consumido; no se repite automáticamente. Detener o corregir pausa los siguientes pasos y otra revisión necesita una aprobación actualizada.");
  } else if (input.konnect_version) {
    facts.push(`Documento: ${input.source.entry}.`);
    if (input.pcb_move) {
      const move = input.pcb_move;
      if(input.native_origin) facts.push("Editar una nueva copia de la PCB abierta, incluidos sus cambios sin guardar. El documento abierto y su archivo original se conservan.","KiCad 10 no protege una actualización del original frente a cambios simultáneos. El movimiento se hará en una copia separada, que KiCad reabrirá y comprobará antes de publicarla.","La geometría procede de la captura nativa; los ajustes y recursos del proyecto proceden de los archivos guardados. Los ajustes pendientes en otras ventanas no se capturan. Los modelos 3D, la vista y la función física quedan sin comprobar.","Las pistas conservan su posición; mover el componente puede desconectarlas. Hazlo mostrará los hallazgos de KiCad sin llamarlos una reparación eléctrica.");
      change(`Mover el componente ${move.reference}.`, `Posición actual: ${position(move.expected_x_mm,move.expected_y_mm)}.`, `Nueva posición: ${position(move.x_mm,move.y_mm)}.`);
      facts.push("Las posiciones son absolutas en la placa; se muestran en milímetros.");
      facts.push("KiCad recalculará las zonas de cobre en la copia comprobada y conservará los informes de reglas. Las pistas mantienen su posición; los errores detectados se muestran para revisión.");
      if(input.copy_checkpoint_version)facts.push("Si la edición se confirma y termina su proceso, Hazlo conserva esa misma copia para completar la revisión. Admite hasta dos intentos de comprobación en carpetas nuevas; conserva los archivos parciales y nunca repite el movimiento para recuperar el informe. Si cambias la copia o falta su confirmación original, el trabajo queda pendiente de revisión.");
    } else change(`Cambiar el valor del componente ${input.edit.reference}: ${input.edit.expected_value} → ${input.edit.value}.`);
  } else if (input.cadpilot_version) {
    const {request} = input, p = request.parameters;
    facts.push(`Documento: ${input.source_name}.`);
    const operations = {inspect:"Inspeccionar y medir",edit_box:"Cambiar las medidas de un bloque",add_box:"Añadir un bloque",add_cylinder:"Añadir un cilindro"};
    change(`${operations[request.operation]} · objeto ${request.object}.`);
    if (request.operation !== "inspect") {
      const current = input.preview?.measurements[request.object]?.dimensions_mm;
      if (request.operation === "edit_box" && current) change(`Medidas actuales en milímetros: largo ${number(current.length)}, ancho ${number(current.width)}, alto ${number(current.height)}.`);
      change(`Medidas en ${unitNames[request.units]}.`);
      if (request.operation === "add_cylinder") change(`Diámetro completo: ${number(p.radius*2)}. Alto: ${number(p.height)}.`);
      else change(`Largo: ${number(p.length)}. Ancho: ${number(p.width)}. Alto: ${number(p.height)}.`);
      if (request.operation.startsWith("add_")) change(`Posición de origen: horizontal ${number(p.x)}, vertical ${number(p.y)}, elevación ${number(p.z)}.`);
    }
  } else if (input.orca_version) {
    const {settings} = input;
    const [min,max] = input.mesh.bounds_mm;
    change(`Modelo: ${input.source_name}.`, `Interpretar las coordenadas del archivo en ${unitNames[input.units]}.`, `Tamaño interpretado en milímetros: largo ${number(max[0]-min[0])}, ancho ${number(max[1]-min[1])}, alto ${number(max[2]-min[2])}.`, `Preparar archivos de impresión para ${settings.machine} con ${settings.filament}.`, `Perfil: ${settings.process}.`, `Cama seleccionada: ${settings.bed}.`, `Boquilla: ${number(settings.nozzle_mm)} mm. Altura de capa: ${number(settings.layer_mm)} mm.`, `Temperaturas: boquilla ${number(settings.nozzle_c)} °C; cama ${number(settings.bed_c)} °C.`);
    facts.push("Solo se generan archivos; no se envían a una impresora.");
  } else if (input.kicad_version) {
    change(`Documento: ${input.entry}.`, "Revisar las reglas del diseño y generar informes y exportaciones.");
    facts.push(`Unidades del informe: ${unitNames[input.units]}. No cambian la escala del diseño.`);
  } else if (input.cadcraft_version) {
    facts.push(`Dibujo: ${input.source_name}.`, `Unidades del dibujo: ${unitNames[input.units]}.`);
    change(`Guardar el resultado como ${input.output_format.toUpperCase()}.`);
    if (input.native_tools) {
      change(`Descripción de la IA: ${input.native_tools.intent}.`);
      for (const [index, call] of input.native_tools.calls.entries()) change(`${index+1}. ${Object.hasOwn(drawingActions,call.command) ? drawingActions[call.command] : call.command}.`);
      facts.push("Los elementos y parámetros exactos de cada acción están en los detalles del cambio.");
    } else if (input.circle) change(`Añadir un círculo de diámetro ${number(input.circle.radius*2)}, con centro horizontal ${number(input.circle.center[0])}, vertical ${number(input.circle.center[1])}.`);
    if (input.allow_loss) facts.push("La conversión permite perder elementos no compatibles. Revisa esta pérdida antes de aprobar.");
  } else if (input.agent_version) {
    change(`Sketch: ${input.source_name}.`);
    facts.push("Guardar una copia con el código propuesto. Puedes comparar el original y el cambio en los detalles.", "No se carga código a una placa ni se modifica el archivo original.");
  } else if (input.dimensions_mm) {
    const d = input.dimensions_mm;
    change("Crear un bloque rectangular en FreeCAD.", `Medidas del resultado en milímetros: largo ${number(d.length)}, ancho ${number(d.width)}, alto ${number(d.height)}.`);
  } else {
    change(`Comprobar que el código compila para ${input.fqbn === "arduino:avr:uno" ? "Arduino Uno" : input.fqbn}.`);
    facts.push("Se generarán el sketch, el informe y los archivos compilados. Revisa el código en los detalles.", "No se carga código a una placa.");
  }
  facts.push(input.live_agent_version || input.live_drawing_version || input.live_cad_version || input.live_pcb_version ? "El informe de la operación nativa se guarda en el proyecto." : "El resultado se guarda en el proyecto; los archivos originales se conservan.");
  if (run.audit?.destination) facts.push(`Carpeta de resultado dentro del proyecto: ${run.audit.destination}`);
  return facts;
}

/** The command as the program receives it, quoting only arguments that need it. */
function exactCommand(call: NativeToolCall | undefined): string | undefined {
  if(call?.tool!=="cli" || !Array.isArray(call.arguments.args))return;
  return call.arguments.args.map(arg=>/^[\w.,:=@%+/\\-]+$/.test(String(arg))?String(arg):JSON.stringify(arg).replaceAll("\\\\","\\")).join(" ");
}

export type Undo = { possible: "yes" | "unneeded" | "no"; text: string };
/** Whether a change can be reversed, and where. Shown before approval and again afterwards. */
export function undoGuidance(run: Snapshot): Undo {
  const input=run.input;
  const native=(program:string):Undo=>({possible:"yes",text:`Sí. Usa Deshacer en ${program}.`});
  const file:Undo={possible:"unneeded",text:"No hace falta: el resultado es un archivo nuevo y el original se conserva."};
  if(input.result_checks_version)return {possible:"unneeded",text:"No hace falta: solo se comprueba una copia, sin editarla."};
  if(input.public_document_version)return {possible:"no",text:"No. Una dirección ya enviada por internet no se puede retirar."};
  if(input.native_tools_version)return {possible:"no",text:"No está garantizado. Hazlo no puede revertirlo; revisa si el programa ofrece Deshacer."};
  if(input.live_drawing_version)return input.operation.action==="export_dxf"?file:native("CADCraft");
  if(input.live_agent_version)return input.save?{possible:"no",text:"No. Guardar reemplaza el contenido anterior del archivo."}:native("Arduino Agent");
  if(input.live_pcb_version)return input.export_copy?file:native("KiCad");
  if(input.live_cad_version){
    const action=input.operations[0]?.action;
    if(action==="save_as")return {possible:"no",text:"No. Guardar no se deshace como una edición; FreeCAD te preguntará antes de sobrescribir."};
    return action==="export_step" || !action?file:native("FreeCAD");
  }
  return file;
}
function saveDestination(run: Snapshot): string {
  const input=run.input;
  if(input.result_checks_version)return "Solo un informe local en el proyecto.";
  if(input.public_document_version)return "La respuesta queda en este equipo. Compartirla con una IA necesita otro permiso.";
  if(input.native_tools_version)return "Lo decide el programa; revisa las rutas de la acción exacta. Hazlo guarda su informe en el proyecto.";
  if(input.live_drawing_version)return input.operation.action==="export_dxf"?"Un DXF nuevo en el proyecto. El dibujo abierto no se guarda.":input.native_working_version?"Una copia DXF nueva en el proyecto. El dibujo abierto queda sin guardar.":"El dibujo abierto queda sin guardar.";
  if(input.live_agent_version)return (input.save?"En el archivo actual del sketch.":"En el sketch abierto; el IDE decide cuándo guardarlo.")+(input.buffer_checkpoint?.working_version?" Además, una copia nueva en el proyecto.":"");
  if(input.live_pcb_version)return input.export_copy?"Una PCB nueva en el proyecto. El documento abierto no se guarda.":"La PCB abierta queda sin guardar.";
  if(input.live_cad_version){
    const action=input.operations[0]?.action;
    return action==="save_as"?"En el archivo que elijas en FreeCAD.":action==="export_step"?"En un STEP nuevo que elijas en FreeCAD.":input.working_version?"Una copia nueva en el proyecto. El documento abierto queda sin guardar.":"El documento abierto queda sin guardar.";
  }
  return "Archivos nuevos en el proyecto.";
}
export type Review = { changes: string[]; commands: string[]; saves: string; undo: Undo; warnings: string[]; facts: string[] };
/** The short approval review. Everything omitted here stays in `facts`, shown under the details. */
export function proposalReview(run: Snapshot): Review {
  const input=run.input, changes:string[]=[], commands:string[]=[], warnings:string[]=[];
  const facts=collectFacts(run,changes);
  if(input.public_document_version){
    changes.push("Enviar esta dirección por internet: "+input.url,"Para qué: "+input.purpose);
    warnings.push("La dirección puede revelar información de la tarea.");
  }else if(input.result_checks_version)changes.push("Comprobar la copia conservada. No se repite la edición.");
  else if(input.native_tools_version){
    changes.push(input.description);
    for(const call of [...input.calls??[],input.readback])if(call)commands.push(exactCommand(call)??`${call.tool} ${JSON.stringify(call.arguments??{})}`);
    if(!input.guard?.checks?.some(check=>check.role==="outcome"))warnings.push("No hay comprobación automática del resultado; revísalo en el programa.");
  }else if(!changes.length && "description" in input && typeof input.description==="string")changes.push(input.description);
  const agreement="agreement" in input?input.agreement:undefined;
  if(agreement){
    for(const loss of agreement.losses)warnings.push("Se perdería: "+loss);
    for(const assumption of agreement.assumptions)warnings.push("Supuesto sin medir: "+assumption);
  }else if(input.result_checks_version || input.native_tools_version || input.live_cad_version || input.live_agent_version || input.live_pcb_version || input.live_drawing_version)warnings.push("Esta propuesta no indica resultado ni supuestos. Pide a Hazlo que la prepare de nuevo.");
  if(input.live_pcb_version && input.movement || input.konnect_version && input.pcb_move)warnings.push("Las pistas no se mueven con la pieza; pueden quedar desconectadas.");
  if(input.cadcraft_version && input.allow_loss)warnings.push("La conversión puede omitir elementos no compatibles.");
  return {changes,commands,saves:saveDestination(run),undo:undoGuidance(run),warnings,facts};
}
