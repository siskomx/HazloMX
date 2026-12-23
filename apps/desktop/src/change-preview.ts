import type { Snapshot } from "./contracts";
import { solidProjection } from "./design";

export type DiffLine = { kind: "same" | "removed" | "added" | "gap"; text: string };
/** Line comparison with nearby context. Very large rewrites are shown as removed, then added. */
export function lineDiff(before: string, after: string, context = 2): DiffLine[] {
  const a = before.replace(/\r\n?/g,"\n").split("\n"), b = after.replace(/\r\n?/g,"\n").split("\n");
  let start = 0, endA = a.length, endB = b.length;
  while (start < endA && start < endB && a[start] === b[start]) start++;
  while (endA > start && endB > start && a[endA-1] === b[endB-1]) { endA--; endB--; }
  const all: DiffLine[] = a.slice(0,start).map(text => ({kind:"same",text}));
  const n = endA-start, m = endB-start;
  if (n*m > 1_000_000) {
    for (let i = start; i < endA; i++) all.push({kind:"removed",text:a[i]});
    for (let j = start; j < endB; j++) all.push({kind:"added",text:b[j]});
  } else {
    const width = m+1, common = new Uint32Array((n+1)*width);
    for (let i = n-1; i >= 0; i--) for (let j = m-1; j >= 0; j--)
      common[i*width+j] = a[start+i] === b[start+j] ? common[(i+1)*width+j+1]+1 : Math.max(common[(i+1)*width+j],common[i*width+j+1]);
    for (let i = 0, j = 0; i < n || j < m;) {
      if (i < n && j < m && a[start+i] === b[start+j]) { all.push({kind:"same",text:a[start+i]}); i++; j++; }
      else if (i < n && (j >= m || common[(i+1)*width+j] >= common[i*width+j+1])) all.push({kind:"removed",text:a[start+i++]});
      else all.push({kind:"added",text:b[start+j++]});
    }
  }
  for (let i = endA; i < a.length; i++) all.push({kind:"same",text:a[i]});
  const shown = new Set<number>();
  all.forEach((line,i) => { if (line.kind !== "same") for (let k = i-context; k <= i+context; k++) shown.add(k); });
  const result: DiffLine[] = [];
  all.forEach((line,i) => { if (shown.has(i)) result.push(line); else if (result.length && result[result.length-1].kind !== "gap") result.push({kind:"gap",text:"…"}); });
  if (result[result.length-1]?.kind === "gap") result.pop();
  return result;
}
function diffView(before: string, after: string): HTMLElement | undefined {
  const lines = lineDiff(before,after);
  if (!lines.length) return;
  const view = document.createElement("pre"); view.className = "diff"; view.tabIndex = 0;
  for (const line of lines) {
    const row = document.createElement("span"); row.className = line.kind;
    row.textContent = ({same:"  ",removed:"− ",added:"+ ",gap:""})[line.kind]+line.text+"\n"; view.append(row);
  }
  return view;
}

const SVG = "http://www.w3.org/2000/svg";
type Attributes = Record<string, string | number>;
function shape(tag: string, attributes: Attributes): SVGElement {
  const node = document.createElementNS(SVG,tag);
  for (const [name,value] of Object.entries(attributes)) node.setAttribute(name,String(value));
  return node;
}
type Item = { kind: "context" | "before" | "after" } & ({ circle: [number,number,number] } | { line: [number,number][] } | { point: [number,number] });
/** Scale mixed geometry to one small drawing. `up` is true when the source's vertical axis points up. */
function drawing(label: string, items: Item[], up: boolean, arrow?: [[number,number],[number,number]]): SVGElement | undefined {
  const points = items.flatMap(item => "circle" in item ? [[item.circle[0]-item.circle[2],item.circle[1]-item.circle[2]],[item.circle[0]+item.circle[2],item.circle[1]+item.circle[2]]] : "line" in item ? item.line : [item.point]);
  if (!points.length || !points.flat().every(Number.isFinite)) return;
  const min = [0,1].map(i => Math.min(...points.map(p => p[i]))), max = [0,1].map(i => Math.max(...points.map(p => p[i])));
  const spanX = max[0]-min[0], spanY = max[1]-min[1], scale = Math.min(290/(spanX||1),130/(spanY||1),spanX || spanY ? Infinity : 1);
  const at = ([x,y]: number[]) => [160+(x-(min[0]+max[0])/2)*scale, 75+(y-(min[1]+max[1])/2)*scale*(up ? -1 : 1)];
  const svg = shape("svg",{viewBox:"0 0 320 150",role:"img","aria-label":label,class:"drawing"});
  for (const item of items) {
    if ("circle" in item) { const [cx,cy] = at(item.circle); svg.append(shape("circle",{cx,cy,r:Math.max(item.circle[2]*scale,1.5),class:item.kind})); }
    else if ("line" in item) svg.append(shape("polyline",{points:item.line.map(p => at(p).join(",")).join(" "),class:item.kind}));
    else { const [x,y] = at(item.point), size = item.kind === "context" ? 5 : 9; svg.append(shape("rect",{x:x-size/2,y:y-size/2,width:size,height:size,class:item.kind+" solid"})); }
  }
  if (arrow) { const [x1,y1] = at(arrow[0]), [x2,y2] = at(arrow[1]); if (Math.hypot(x2-x1,y2-y1) > 1) svg.append(shape("line",{x1,y1,x2,y2,class:"arrow"})); }
  return svg;
}
const xy = (value: unknown): [number,number] | undefined => {
  const p = value as {x?:unknown;y?:unknown}|undefined;
  return p && typeof p.x === "number" && typeof p.y === "number" ? [p.x,p.y] : undefined;
};
/** Draw only geometry this preview understands; report the rest instead of implying it is absent. */
function entityItem(entity: Record<string,unknown>): Item | undefined {
  const g = entity.geometry as Record<string,unknown>|undefined, center = xy(g?.center), start = xy(g?.start), end = xy(g?.end);
  if (g?.type === "circle" && center && typeof g.radius === "number") return {kind:"context",circle:[...center,g.radius]};
  if (g?.type === "line" && start && end) return {kind:"context",line:[start,end]};
}
type Preview = { node: Element; note: string };
function preview(run: Snapshot): Preview | undefined {
  const input = run.input;
  if (input.result_checks_version || input.public_document_version || input.native_tools_version) return;
  if (input.live_agent_version) { const node = input.save ? undefined : diffView(input.before.source,input.source); return node && {node,note:"− código actual · + código propuesto"}; }
  if (input.agent_version) { const node = diffView(input.original_source,input.source); return node && {node,note:"− código original · + código de la copia"}; }
  if (input.live_drawing_version) {
    const op = input.operation;
    if (op.action === "export_dxf") return;
    // Operations use the reviewed units; the native geometry uses the drawing's own units.
    const native = input.before.insunits === 1 ? 25.4 : 1, factor = (input.units === "in" ? 25.4 : 1)/native;
    const items: Item[] = [];
    let missing = 0, arrow: [[number,number],[number,number]] | undefined;
    for (const entity of input.before.entities) {
      const item = entityItem(entity);
      if (!item) { missing++; continue; }
      if (op.action === "move_circle" && entity.handle === op.handle && "circle" in item) {
        const [x,y,r] = item.circle, to: [number,number] = [x+op.delta[0]*factor,y+op.delta[1]*factor];
        items.push({kind:"before",circle:[x,y,r]},{kind:"after",circle:[...to,r]}); arrow = [[x,y],to];
      } else items.push(item);
    }
    if (op.action === "circle") items.push({kind:"after",circle:[op.center[0]*factor,op.center[1]*factor,op.diameter*factor/2]});
    if (!items.some(item => item.kind === "after")) return;
    const node = drawing("Vista previa del cambio en el dibujo",items,true,arrow);
    return node && {node,note:(op.action === "circle" ? "Verde: círculo nuevo." : "Punteado: posición actual. Verde: posición propuesta.")+(missing ? ` No se dibujan otros ${missing} elementos.` : "")};
  }
  if (input.live_pcb_version || input.konnect_version && input.pcb_move) {
    const move = input.live_pcb_version ? input.movement : input.pcb_move, components = input.live_pcb_version ? input.before.components : input.pcb_move && input.native_origin?.components || [];
    if (!move) return;
    const from: [number,number] = [move.expected_x_mm,move.expected_y_mm], to: [number,number] = [move.x_mm,move.y_mm];
    const node = drawing(`Vista previa del movimiento de ${move.reference}`,[...components.filter(c => c.uuid !== move.uuid).map(c => ({kind:"context" as const,point:[c.x_mm,c.y_mm] as [number,number]})),{kind:"before",point:from},{kind:"after",point:to}],false,[from,to]);
    return node && {node,note:`Punteado: posición actual de ${move.reference}. Verde: posición propuesta. Solo se muestran posiciones, no el tamaño de las piezas ni las pistas.`};
  }
  if (input.dimensions_mm) {
    const d = input.dimensions_mm, solid = solidProjection(d);
    if (!solid) return;
    const node = shape("svg",{viewBox:"0 0 420 310",role:"img","aria-label":"Vista previa del bloque propuesto",class:"drawing"});
    for (const side of ["top","left","right"] as const) node.append(shape("path",{d:solid[side],class:"face "+side}));
    return {node,note:"Proporciones del bloque propuesto."};
  }
}
export function changePreview(run: Snapshot): HTMLElement | undefined {
  const result = preview(run);
  if (!result) return;
  const figure = document.createElement("figure"), caption = document.createElement("figcaption");
  caption.textContent = result.note; figure.append(result.node,caption);
  return figure;
}
