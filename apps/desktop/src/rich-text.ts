/** Show assistant formatting with DOM nodes only: no HTML, links or images from the model. */
function inline(parent: HTMLElement, text: string) {
  for (const part of text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/)) {
    if (!part) continue;
    const tag = part.length > 2 && part.startsWith("`") && part.endsWith("`") ? "code" : part.length > 4 && part.startsWith("**") && part.endsWith("**") ? "strong" : undefined;
    if (!tag) { parent.append(part); continue; }
    const node = document.createElement(tag); node.textContent = tag === "code" ? part.slice(1,-1) : part.slice(2,-2); parent.append(node);
  }
}
const bullet = /^\s*[-*•]\s+(.*)$/, numbered = /^\s*(\d{1,4})[.)]\s+(.*)$/, heading = /^#{1,6}\s+(.*)$/;
export function richText(text: string): HTMLElement[] {
  const nodes: HTMLElement[] = [], lines = text.replace(/\r\n?/g,"\n").split("\n");
  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (line.trimStart().startsWith("```")) {
      const code: string[] = []; i++;
      while (i < lines.length && !lines[i].trimStart().startsWith("```")) code.push(lines[i++]);
      i++;
      const pre = document.createElement("pre"); pre.textContent = code.join("\n"); nodes.push(pre); continue;
    }
    const title = line.match(heading);
    if (title) { const node = document.createElement("p"), strong = document.createElement("strong"); inline(strong,title[1]); node.append(strong); nodes.push(node); i++; continue; }
    const pattern = bullet.test(line) ? bullet : numbered.test(line) ? numbered : undefined;
    if (pattern) {
      const list = document.createElement(pattern === bullet ? "ul" : "ol");
      if (list instanceof HTMLOListElement) list.start = Number(line.match(numbered)![1]);
      for (let match; i < lines.length && (match = lines[i].match(pattern)); i++) { const item = document.createElement("li"); inline(item,match[match.length-1]); list.append(item); }
      nodes.push(list); continue;
    }
    const paragraph: string[] = [];
    while (i < lines.length && lines[i].trim() && !lines[i].trimStart().startsWith("```") && !heading.test(lines[i]) && !bullet.test(lines[i]) && !numbered.test(lines[i])) paragraph.push(lines[i++]);
    const node = document.createElement("p"); inline(node,paragraph.join("\n")); nodes.push(node);
  }
  return nodes;
}
