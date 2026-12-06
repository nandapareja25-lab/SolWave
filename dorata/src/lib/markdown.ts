/**
 * Markdown MÍNIMO y SEGURO para políticas editables (##, ###, párrafos, listas con viñeta o numeradas, tablas, citas, **negrita**, [enlaces]).
 * Primero se escapa TODO el HTML; luego se aplican solo las marcas permitidas. Sin HTML crudo.
 */
const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function inline(s: string): string {
  let out = escapeHtml(s);
  out = out.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\[([^\]]+)\]\(((?:https:\/\/|\/)[^\s)]*)\)/g, (_m, text: string, href: string) =>
    `<a href="${href}"${href.startsWith("https://") ? ' rel="noopener noreferrer" target="_blank"' : ""}>${text}</a>`);
  return out;
}

const cells = (row: string) => row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
const isSep = (row: string) => /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?$/.test(row.trim());

export function renderMarkdown(md: string): string {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const html: string[] = [];
  let list: string[] = [];
  let listTag: "ul" | "ol" = "ul";
  let para: string[] = [];
  let table: string[] = [];
  const flushPara = () => { if (para.length) { html.push(`<p>${inline(para.join(" "))}</p>`); para = []; } };
  const flushList = () => { if (list.length) { html.push(`<${listTag}>${list.map((li) => `<li>${inline(li)}</li>`).join("")}</${listTag}>`); list = []; } };
  const flushTable = () => {
    if (!table.length) return;
    if (table.length >= 2 && isSep(table[1]!)) {
      const head = cells(table[0]!);
      const body = table.slice(2).map(cells);
      html.push(`<div class="table-wrap"><table><thead><tr>${head.map((c) => `<th scope="col">${inline(c)}</th>`).join("")}</tr></thead><tbody>${body.map((r) => `<tr>${head.map((_, i) => `<td>${inline(r[i] ?? "")}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
    } else {
      html.push(`<p>${inline(table.join(" "))}</p>`);
    }
    table = [];
  };
  const flush = () => { flushPara(); flushList(); flushTable(); };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) { flush(); continue; }
    if (/^\s*\|/.test(line)) { flushPara(); flushList(); table.push(line); continue; }
    if (table.length) flushTable();
    const h = /^(#{2,3})\s+(.*)$/.exec(line);
    if (h) { flush(); const lvl = h[1]!.length; html.push(`<h${lvl}>${inline(h[2]!)}</h${lvl}>`); continue; }
    const li = /^[-*]\s+(.*)$/.exec(line);
    const ol = /^\d{1,3}[.)]\s+(.*)$/.exec(line);
    if (li || ol) {
      flushPara();
      const tag = ol ? "ol" : "ul";
      if (list.length && tag !== listTag) flushList();
      listTag = tag; list.push((ol ?? li)![1]!); continue;
    }
    const q = /^>\s?(.*)$/.exec(line);
    if (q) { flush(); html.push(`<blockquote>${inline(q[1]!)}</blockquote>`); continue; }
    if (list.length) flushList();
    para.push(line.trim());
  }
  flush();
  return html.join("\n");
}
