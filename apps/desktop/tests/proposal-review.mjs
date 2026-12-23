import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {transformWithOxc} from "vite";

const source = await readFile(new URL("../src/proposal-review.ts",import.meta.url),"utf8");
const {code} = await transformWithOxc(source,"proposal-review.ts");
const {proposalFacts} = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
const review = input => proposalFacts({input}).join("\n");
{
const agreement={kind:"provisional_draft",outcome:"Prepare the provisional part <img src=x>",assumptions:["Fit is unmeasured"],constraints:["Preserve manual edits"],losses:["Copy omits construction history"],verification:"Inspect native properties; independent reopen remains pending"};
for(const input of [
 {live_cad_version:1,description:"Owned",before:[],operations:[{action:"edit_object",obj_name:"Box",obj_properties:{Length:12}}]},
 {live_agent_version:1,description:"Owned",before:{name:"Owned.ino",source:"before",dirty:true},source:"after"},
 {live_pcb_version:1,description:"Owned",board_name:"Owned.kicad_pcb",units:"mm",before:{components:[]},export_copy:true},
 {live_drawing_version:1,description:"Owned",units:"mm",before:{title:"Owned",dirty:true},operation:{action:"export_dxf"}},
]){
 const proposed=review({...input,agreement});for(const value of [agreement.outcome,...agreement.assumptions,...agreement.constraints,...agreement.losses,agreement.verification])assert(proposed.includes(value));assert.match(proposed,/no medición/);assert.match(proposed,/No convierte supuestos/);assert.match(review(input),/Propuesta anterior sin resultado y supuestos/);
}
}
for (const units of ["mm","in"]) {
  const drawingExport=review({live_drawing_version:1,description:"Exporta mi dibujo",units,before:{title:"Plano.dxf",dirty:true},operation:{action:"export_dxf"}});
  assert.match(drawingExport,/copia del dibujo abierto de CADCraft a DXF/);
  assert.match(drawingExport,/cambios actuales sin guardar/);
  assert.match(drawingExport,/conserva las unidades y la escala/);
  assert.match(drawingExport,/no cambia de nombre/);
  assert(!drawingExport.includes("Mover el círculo")&&!drawingExport.includes("undefined")&&!drawingExport.includes("puedes deshacerlo"));
const checkedExport=review({live_drawing_version:1,native_export_check_version:1,description:"Conserva el dibujo",units,before:{title:"Plano.dxf",dirty:true},operation:{action:"export_dxf"}});assert.match(checkedExport,/mismos datos DXF/);assert.match(checkedExport,/referencias externas/);assert.match(checkedExport,/función física no se comprueban/);
const checkedMove=review({live_drawing_version:1,native_working_version:1,description:"Mover y conservar",units,before:{title:"Plano.dxf",dirty:true},operation:{action:"move_circle",handle:"100",delta:[1,0]}});assert.match(checkedMove,/incluye una nueva copia DXF/);assert.match(checkedMove,/original permanece sin guardar/);assert.match(checkedMove,/función física no se comprueban/);assert.doesNotMatch(checkedMove,/No se guarda ni exporta/);
}
const pcbExport=review({live_pcb_version:1,export_copy:true,board_name:"Placa.kicad_pcb",description:"Conserva una copia de la placa abierta"});
assert.match(pcbExport,/Exportar una copia editable/);
assert.match(pcbExport,/incluidos sus cambios sin guardar/);
assert.match(pcbExport,/No se guarda ni se cambia el documento abierto/);
assert.match(pcbExport,/No se incluyen archivos externos/);
assert(!pcbExport.includes("Mover un componente")&&!pcbExport.includes("undefined"));

const live=review({live_cad_version:1,description:"Haz la carcasa más larga",before:[{name:"InternalBox",label:"Carcasa",properties:{Length:"25.4 mm"}}],operations:[{action:"edit_object",obj_name:"InternalBox",obj_properties:{Length:30.4}}]});
assert.match(live,/documento abierto de FreeCAD/);
assert.match(live,/Cambiar objeto: Carcasa/);
assert.match(live,/largo: 25.4 mm → 30.4 mm/);
assert.match(live,/No se guarda ni exporta el modelo/);
assert(!live.includes("InternalBox") && !live.includes("archivos originales se conservan"));

for(const operations of [[],[{action:"edit_object",obj_name:"Box",obj_properties:{Length:30}}]]){
  const version=review({live_cad_version:1,working_version:{verifier_sha256:"a".repeat(64)},description:"Conserva el trabajo actual",before:[],operations});
  assert.match(version,/nueva copia nativa/);assert.match(version,/proceso aislado/);
  assert.match(version,/ni se sobrescribe el original/);assert.match(version,/la edición no se repite/);
  assert.match(version,/vista gráfica y la función física no se comprueban/);
  assert(!version.includes("No se guarda ni exporta el modelo"));
  if(!operations.length){assert.match(version,/sin repetir ni cambiar su geometría/);assert(!version.includes("Cambiar el documento abierto"));assert(!version.includes("puedes deshacer"));}
}
const save=review({live_cad_version:1,description:"Guarda la carcasa",before:[],operations:[{action:"save_as"}]});
assert.match(save,/Guardar el documento abierto de FreeCAD/);
assert.match(save,/FreeCAD abrirá Guardar como/);
assert.match(save,/Guardar no es una edición de geometría que pueda deshacerse/);
assert(!save.includes("No se guarda ni exporta") && !save.includes("nuevo objeto"));

const exported=review({live_cad_version:1,description:"Exporta la carcasa",before:[{name:"InternalBox",label:"Carcasa",properties:{}}],operations:[{action:"export_step",obj_name:"InternalBox"}]});
assert.match(exported,/Exportar la pieza abierta a STEP/);
assert.match(exported,/Pieza: Carcasa/);
assert.match(exported,/No se sobrescriben destinos existentes/);
assert.match(exported,/documento abierto no cambia ni se guarda/);
assert(!exported.includes("InternalBox") && !exported.includes("transacción que puedes deshacer"));

const coneInput={live_cad_version:1,description:"Ensanchamos los dos extremos del embudo",before:[{name:"InternalCone",label:"Embudo",type:"Part::Cone",properties:{Radius1:"10 mm",Radius2:5}}],operations:[{action:"edit_object",obj_name:"InternalCone",obj_properties:{Radius1:"0.5 in",Radius2:"0.25 in"}}]};
const coneOriginal=JSON.stringify(coneInput), cone=review(coneInput);
assert.match(cone,/diámetro del círculo de la base: 20 mm → 1 in/);
assert.match(cone,/diámetro del círculo del otro extremo: 10 mm → 0.5 in/);
assert(!cone.includes("Radius1") && !cone.includes("Radius2") && !cone.includes("InternalCone"));
assert.equal(cone.split("Diámetro significa ancho completo").length-1,1);
assert.equal(JSON.stringify(coneInput),coneOriginal,"Review must not rescale the approved native payload");
const torus=review({live_cad_version:1,description:"Ajusta el aro",before:[{name:"Ring",label:"Aro",type:"Part::Torus",properties:{Radius1:"10 mm",Radius2:"2 mm"}}],operations:[{action:"edit_object",obj_name:"Ring",obj_properties:{Radius1:"0.5 in",Radius2:"0.125 in"}}]});
assert.match(torus,/distancia del centro del aro al centro del tubo: 10 mm → 0.5 in/);
assert.match(torus,/diámetro del círculo que forma el tubo: 4 mm → 0.25 in/);
assert(!torus.includes("Radius1") && !torus.includes("Radius2"));
for(const [unit,value] of [["mm","0.5"],["cm",".5"],["m","5e-1"],["in","0.5"],["ft","0.5"]]) {
  const facts=review({live_cad_version:1,description:"Crea un cilindro",before:[],operations:[{action:"create_object",obj_type:"Part::Cylinder",obj_name:"Shaft",obj_properties:{Radius:`${value} ${unit}`,Height:`2 ${unit}`}}]});
  assert(facts.includes(`diámetro del círculo de la base: 1 ${unit}.`));
}
const sphere=review({live_cad_version:1,description:"Cambia la esfera",before:[{name:"Sphere",label:"Bola",type:"Part::Sphere",properties:{Radius:5}}],operations:[{action:"edit_object",obj_name:"Sphere",obj_properties:{Radius:10}}]});
assert.match(sphere,/diámetro de la esfera completa: 10 mm → 20 mm/);
for(const value of ["1/2 in","(5 mm + 2 mm)","1,000 mm","Infinity mm"]){
  const facts=review({...coneInput,operations:[{action:"edit_object",obj_name:"InternalCone",obj_properties:{Radius1:value}}]});
  assert(facts.includes(`distancia del centro al borde de la base: 10 mm → ${value}.`));
  assert(!facts.includes("diámetro del círculo"),"Unknown expressions must not be presented as converted diameters");
}
const unknownCircular=review({live_cad_version:1,description:"Revisa otro objeto",before:[{name:"Unknown",label:"Otra pieza",type:"Other::Type",properties:{}}],operations:[{action:"edit_object",obj_name:"Unknown",obj_properties:{Radius1:10,constructor:5}}]});
assert.match(unknownCircular,/primer radio \(del centro al borde\): 10 mm/);
assert.match(unknownCircular,/constructor: 5/);
assert(!unknownCircular.includes("undefined") && !unknownCircular.includes("function Object"));

assert.match(review({dimensions_mm:{length:25.4,width:12.7,height:5}}),/milímetros: largo 25.4, ancho 12.7, alto 5/);
assert.match(review({fqbn:"arduino:avr:uno",source:"code"}),/compila para Arduino Uno/);
assert.match(review({fqbn:"arduino:avr:uno",source:"code"}),/No se carga código/);
assert.match(review({agent_version:"0.7.1",source_name:"Sketch.ino"}),/copia con el código propuesto/);
const nativeAgent=review({live_agent_version:1,description:"Reduce el tiempo de espera",before:{name:"Sketch.ino",dirty:true}});
const nativeSave=review({live_agent_version:1,save:true,description:"Guarda mi sketch",before:{name:"Sketch.ino",dirty:true}});
for(const save of [false,true]){
 const facts=review({live_agent_version:1,buffer_checkpoint:{version:1,root:"C:/private-owned-sketch"},save,description:"Conservar trabajo",before:{name:"Sketch.ino",dirty:true}});
 assert.match(facts,/registro local del código de las pestañas/);assert.match(facts,/no es una copia completa/);
 assert.match(facts,/reapertura por separado siguen sin comprobarse/);assert.match(facts,/permanece local/);
 assert.doesNotMatch(facts,/private-owned-sketch/);
}
assert.match(nativeSave,/Guardar el sketch abierto/);assert.match(nativeSave,/no se elige otra ruta/);
assert.match(nativeSave,/Guardar no se deshace/);assert.match(nativeSave,/sin cambios pendientes/);
assert(!nativeSave.includes("Código propuesto"));
assert.match(nativeAgent,/sketch abierto de Arduino Agent/);
assert.match(nativeAgent,/cambios sin guardar/);
assert.match(nativeAgent,/preferencias de guardado/);
assert.match(nativeAgent,/No se carga código a una placa/);
assert(!nativeAgent.includes("Guardar una copia") && !nativeAgent.includes("archivos originales se conservan"));
const projectAgent=review({live_agent_version:1,before:{name:"Sketch.ino",dirty:true},description:"Ajustar el sketch",buffer_checkpoint:{version:1,working_version:{version:1}}});
for(const fact of [/nueva copia del proyecto/,/UTF-8/,/bytes originales/,/Arduino CLI reabre/,/bibliotecas externas/,/dos intentos/,/No se carga código/]) assert.match(projectAgent,fact);
for (const [unit,label] of [["mm","milímetros"],["cm","centímetros"],["m","metros"],["in","pulgadas"],["ft","pies"]]) {
  const request={operation:"add_cylinder",object:"Cylinder",units:unit,parameters:{radius:0.5,height:2,x:0,y:-1,z:3}};
  const facts=review({cadpilot_version:"0.7.7",source_name:"Part.FCStd",request});
  assert(facts.includes(`Medidas en ${label}`));
  assert.match(facts,/Diámetro completo: 1\. Alto: 2/);
  assert.match(facts,/horizontal 0, vertical -1, elevación 3/);
}
for (const operation of ["edit_box","add_box"]) {
  const facts=review({cadpilot_version:"0.7.7",source_name:"Part.FCStd",request:{operation,object:"Box",units:"in",parameters:{length:1,width:2,height:3,x:0,y:0,z:0}}});
  assert.match(facts,/Largo: 1\. Ancho: 2\. Alto: 3/);
  assert.equal(facts.includes("Posición de origen"),operation==="add_box");
}
assert.match(review({cadpilot_version:"0.7.7",source_name:"Part.FCStd",request:{operation:"inspect",object:"Box",units:"mm",parameters:{}}}),/Inspeccionar y medir/);
assert.match(review({cadpilot_version:"0.7.7",source_name:"Part.FCStd",request:{operation:"edit_box",object:"Box",units:"in",parameters:{length:1,width:2,height:3}},preview:{measurements:{Box:{dimensions_mm:{length:10,width:20,height:30}}}}}),/actuales en milímetros: largo 10, ancho 20, alto 30[\s\S]*Medidas en pulgadas[\s\S]*Largo: 1/);
const resumedChecks=review({result_checks_version:1,attempts_before:1,agreement:{kind:"software_operation",outcome:"Check the retained board copy",assumptions:[],constraints:["Preserve the original"],losses:[],verification:"Read the independent native check"}});
for(const phrase of [/Reanudar solo la comprobación/,/no repite la edición/,/Un intento nativo/,/límite total original de dos intentos/,/zonas de cobre/,/quedan intactos/,/permiso separado/,/no certifica/])assert.match(resumedChecks,phrase);
const boundedCad=review({live_cad_version:1,working_version:{verifier_sha256:"a".repeat(64),reader_budget_version:1},description:"Keep the checked native copy",before:[],operations:[]});for(const fact of [/dos intentos registrados/,/90 segundos cada uno/,/incierto queda consumido/,/sin repetir ni cambiar su geometría/])assert.match(boundedCad,fact);
const resumedCad=review({result_checks_version:3,program:"freecad",attempts_before:0,agreement:{kind:"software_operation",outcome:"Check the retained native model",assumptions:[],constraints:["Preserve the original"],losses:[],verification:"Reopen and compare the same copy"}});
for(const phrase of [/FreeCAD/,/no se repite la edición/i,/intento adicional/,/90 segundos/,/históricos sin registro siguen desconocidos/,/dos comprobaciones registradas/,/permiso separado/])assert.match(resumedCad,phrase);
assert.doesNotMatch(resumedCad,/límite total original de dos|KiCad|Arduino CLI|cobre/);
const boundedDrawing=review({live_drawing_version:1,native_working_version:2,description:"Move and retain",units:"mm",before:{title:"Owned.dxf",dirty:true},operation:{action:"move_circle",handle:"100",delta:[1,0]}});for(const fact of [/dos intentos registrados/,/60 segundos cada uno/,/incierto queda consumido/,/incluye una nueva copia DXF/])assert.match(boundedDrawing,fact);
const resumedDrawing=review({result_checks_version:4,program:"drawing",attempts_before:1,agreement:{kind:"software_operation",outcome:"Check the retained native drawing",assumptions:[],constraints:["Preserve the original"],losses:[],verification:"Reopen and compare the same DXF"}});
for(const phrase of [/CADCraft/,/DXF/,/no se repite la edición/i,/60 segundos/,/históricos sin registro siguen desconocidos/,/dos comprobaciones registradas/,/permiso separado/,/No verifica toda función DWG/])assert.match(resumedDrawing,phrase);
assert.doesNotMatch(resumedDrawing,/límite total original de dos|KiCad|Arduino CLI|90 segundos|cobre/);
const resumedArduino=review({result_checks_version:2,program:"agent",attempts_before:1,agreement:{kind:"software_operation",outcome:"Check the retained sketch",assumptions:[],constraints:["Preserve the original"],losses:[],verification:"Check the native reader roundtrip"}});
for(const phrase of [/Arduino CLI/,/no repite la edición/,/no compila, sube código ni usa hardware/,/dos intentos/,/permiso separado/])assert.match(resumedArduino,phrase);
assert.doesNotMatch(resumedArduino,/KiCad|cobre/);
const schematic=review({konnect_version:"0.13.0",source:{entry:"Circuit.kicad_sch"},edit:{reference:"R1",expected_value:"1k",value:"4.7k"}});
assert.match(schematic,/R1: 1k → 4.7k/);
const pcb=review({konnect_version:"0.13.0",source:{entry:"Board.kicad_pcb"},pcb_move:{reference:"J1",expected_x_mm:20,expected_y_mm:-10,x_mm:45.4,y_mm:-10}});
for (const [units,x,y,expected] of [["mm",201,198,"1 milímetro a la derecha y 2 milímetros hacia arriba"],
  ["in",197.46,200,"0.1 pulgadas a la izquierda"],["mils",200,200.254,"10 milésimas de pulgada hacia abajo"]]) {
  const input={live_pcb_version:1,board_name:"Board.kicad_pcb",description:"Mueve la pieza elegida",units,
    before:{components:[{uuid:"chosen",reference:"R1",value:"10k"}]},
    movement:{uuid:"chosen",reference:"R1",expected_x_mm:200,expected_y_mm:200,x_mm:x,y_mm:y}};
  const original=JSON.stringify(input), facts=review(input);
  assert(facts.includes("Desplazamiento: "+expected+"."));
  assert.match(facts,/Las pistas conservan su posición/);
  assert.equal(JSON.stringify(input),original,"Natural movement review must not alter the native proposal");
}
assert.match(pcb,/actual: horizontal 20, vertical -10 mm/);
assert.match(pcb,/Nueva posición: horizontal 45.4, vertical -10 mm/);
assert.match(pcb,/posiciones son absolutas/);
const nativePcbCopy=review({konnect_version:"0.13.0",copy_checkpoint_version:1,source:{entry:"Board.kicad_pcb"},pcb_move:{reference:"J1",expected_x_mm:20,expected_y_mm:10,x_mm:21,y_mm:10},native_origin:{state_sha256:"a".repeat(64)}});
for(const fact of [/cambios sin guardar/,/original se conservan/,/copia separada/,/ajustes pendientes/i,/modelos 3D/,/puede desconectarlas/,/zonas de cobre/])assert.match(nativePcbCopy,fact);
assert.match(nativePcbCopy,/dos intentos/);assert.match(nativePcbCopy,/nunca repite el movimiento/);
for (const [unit,label] of [["mm","milímetros"],["in","pulgadas"],["mils","milésimas de pulgada"]]) {
  const facts=review({kicad_version:"10.0.7",entry:"Board.kicad_pcb",units:unit});
  assert(facts.includes(`Unidades del informe: ${label}. No cambian la escala`));
}
const drawing={cadcraft_version:"0.5.0",source_name:"Plano.dxf",units:"in",output_format:"dxf",circle:{center:[1,2],radius:0.5},allow_loss:false};
assert.match(review(drawing),/pulgadas[\s\S]*diámetro 1, con centro horizontal 1, vertical 2/);
assert(!review(drawing).includes("permite perder"));
assert.match(review({...drawing,allow_loss:true}),/permite perder elementos/);
const rust=await readFile(new URL("../src-tauri/src/cadcraft.rs",import.meta.url),"utf8");
const commands=[...rust.slice(rust.indexOf("fn native_command("),rust.indexOf("fn bounded_params(")).matchAll(/"([a-z.]+)"/g)].map(match=>match[1]);
assert.equal(commands.length,33);
for (const command of commands) {
  const facts=review({...drawing,circle:null,native_tools:{intent:"Descripción que no sustituye las acciones",calls:[{command,params:{}}]}});
  assert(!facts.includes(`1. ${command}.`),`Native command ${command} needs a readable action`);
  assert.match(facts,/parámetros exactos/);
}
const unknown=review({...drawing,native_tools:{intent:"untrusted",calls:[{command:"constructor",params:{}}]}});
assert.match(unknown,/1\. constructor\./);
assert(!unknown.includes("function Object"));
const slice=review({orca_version:"2.4.2",source_name:"Part.stl",units:"in",mesh:{bounds_mm:[[-25.4,0,-1],[0,50.8,2]]},settings:{machine:"Printer",filament:"PLA",process:"Fine",bed:"High Temp Plate",nozzle_mm:0.4,layer_mm:0.2,nozzle_c:210,bed_c:60}});
assert.match(slice,/archivo en pulgadas/);
assert.match(slice,/Cama seleccionada: High Temp Plate/);
assert.match(slice,/interpretado en milímetros: largo 25.4, ancho 50.8, alto 3/);
assert.match(slice,/Boquilla: 0.4 mm\. Altura de capa: 0.2 mm/);
assert.match(slice,/no se envían a una impresora/);
const folder=proposalFacts({input:{fqbn:"arduino:avr:uno"},audit:{destination:"owned-output"}});
assert.equal(folder.at(-1),"Carpeta de resultado dentro del proyecto: owned-output");
assert(!folder.join(" ").includes("undefined"));
const checkedNative={native_tools_version:1,program:"freecad",description:"Ajustar el ancho",calls:[],guard:{checks:[{role:"identity",label:"la pieza elegida",pointer:"/id",expected:"11111111-1111-4111-8111-111111111111"},{role:"outcome",label:"ancho en mm",pointer:"/width",expected:42,step:0}]}};
const nativeBefore=JSON.stringify(checkedNative),checkedFacts=review(checkedNative);
assert.match(checkedFacts,/Mantener la identidad de la pieza elegida/);assert.match(checkedFacts,/Comprobar ancho en mm: 42/);
assert(!checkedFacts.includes("11111111-1111-4111-8111-111111111111"));assert.equal(JSON.stringify(checkedNative),nativeBefore);
const agreement={kind:"provisional_draft",outcome:"Crear una carcasa conceptual <img src=x>",assumptions:["El ajuste físico todavía no se midió"],constraints:["Conservar la pieza original"],losses:["La copia no conservará el historial paramétrico"],verification:"Releer las medidas nativas; reapertura pendiente"};
const planned={...checkedNative,agreement};const originalPlan=JSON.stringify(planned),planFacts=review(planned);assert.match(planFacts,/borrador provisional/);for(const value of [agreement.outcome,agreement.assumptions[0],agreement.constraints[0],agreement.losses[0],agreement.verification])assert(planFacts.includes(value));assert.match(planFacts,/Supuesto propuesto, no medición/);assert.match(planFacts,/No convierte supuestos ni planes/);assert.equal(JSON.stringify(planned),originalPlan);
assert.match(review({...planned,agreement:{...agreement,kind:"software_operation"},guard:undefined}),/No hay comprobaciones automáticas/);assert.match(review({...planned,agreement:undefined}),/Propuesta anterior/);

const singleNativeAction=review({native_tools_version:1,program:"drawing",description:"Run one approved native action",calls:[],readback:{tool:"native_edit",arguments:{value:7}}});assert.match(singleNativeAction,/una sola acción del programa/);assert.match(singleNativeAction,/no significa que sea de solo lectura/);assert.doesNotMatch(singleNativeAction,/native_edit/);assert.doesNotMatch(singleNativeAction,/pedirá una lectura nativa/);
const cliCommand=review({native_tools_version:1,program:"arduino",description:"Compilar",calls:[],readback:{tool:"cli",arguments:{args:["compile","-b","arduino:avr:uno","C:\\Mis sketches\\Blink","<img src=x>"]}}});assert(cliCommand.includes('Comando exacto: compile -b arduino:avr:uno "C:\\Mis sketches\\Blink" "<img src=x>"'),cliCommand);
const nativeQueryRoles=review({native_tools_version:1,program:"drawing",description:"Apply the native batch",calls:[{tool:"native_edit",arguments:{value:7}}],readback:{tool:"native_query",arguments:{}}});assert.match(nativeQueryRoles,/consultas que el programa declara de solo lectura/);assert.match(nativeQueryRoles,/no garantiza que el lote esté protegido/);
console.log("PASS: source-derived Spanish approval facts; all operations, 33 native drawing actions, explicit units, diameter, absolute PCB positions, compile/slice scope and destination");
