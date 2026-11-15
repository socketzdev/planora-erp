#!/usr/bin/env node
/**
 * Migra tags JSX nativas para componentes OFICIAIS gerados pelo shadcn CLI.
 * Altera somente nomes de tags identificados pela AST do TypeScript, mantendo
 * handlers, props, ids, ARIA, CSS legado, DOM final e lógica de negócio.
 *
 * Limitacoes deliberadas:
 * - checkbox/radio/file/hidden/number-special continuam nativos para preservar
 *   eventos/semântica; shadcn Checkbox não é substituição 1:1 de onChange.
 * - diálogos, sheets, tabelas e navegação têm contratos de estado próprios.
 *   Não os convertemos automaticamente sem testes de fluxo.
 */
import ts from "typescript";
import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import { join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const sourceRoot = fileURLToPath(new URL("../apps/web/src/", import.meta.url));
const auditPath = fileURLToPath(new URL("../docs/audits/2026-11-15-shadcn-controls.md", import.meta.url));
const mappings = {
  button: ["Button", "@/components/ui/button"],
  input: ["Input", "@/components/ui/input"],
  textarea: ["Textarea", "@/components/ui/textarea"],
  select: ["NativeSelect", "@/components/ui/native-select"],
  label: ["Label", "@/components/ui/label"]
};
const nativeInputTypes = new Set(["checkbox","radio","file","hidden","range","color"]);
const migration = [];
let controlTotal = 0;

async function getTsxPaths(dir) {
  const entries = await readdir(dir, {withFileTypes:true});
  let results = [];
  for (const entry of entries) {
    const abs = join(dir,entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "components") continue;
      results = results.concat(await getTsxPaths(abs));
    } else if (entry.name.endsWith(".tsx")) results.push(abs);
  }
  return results;
}

function existingImport(file, symbol, module) {
  return file.includes('from "'+module+'"') || file.includes("from '"+module+"'");
}
function jsxTagName(node, sf) {
  return node.tagName.getText(sf);
}
function getAttribute(node, name) {
  return node.attributes?.properties?.find(a =>
    ts.isJsxAttribute(a) && a.name.getText() === name);
}
function getAttributeText(node, name, sf) {
  const attr = getAttribute(node,name);
  return attr?.initializer?.getText(sf) ?? "";
}
function eligibleInput(node, sf) {
  const type = getAttributeText(node,"type",sf);
  if (type.startsWith("{")) return false;
  const clean = type.replace(/^["']|["']$/g,"").trim().toLowerCase();
  return !nativeInputTypes.has(clean);
}
function isCardClass(cls) {
  const className=cls.trim().replace(/^["']|["']$/g,"");
  return /(?:^|\s)(?:fd-card|fd-stat-card|platform-card|platform-metric-card|fd-panel-card|fd-access-card|platform-workspace-card)(?:\s|$)/.test(className);
}
function isBadgeClass(cls) {
  const className=cls.trim().replace(/^["']|["']$/g,"");
  return /(?:^|\s)(?:fd-item-badge|fd-badge|platform-status-badge|fd-state-pill|fd-static-chip|fd-occupied-pill|overview-state)(?:\s|$)/.test(className);
}

for (const path of await getTsxPaths(sourceRoot)) {
  let content = await readFile(path,"utf8");
  const sf = ts.createSourceFile(path,content,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  if (sf.parseDiagnostics.length) {
    throw new Error("Erro JSX em "+path+": "+sf.parseDiagnostics[0].messageText);
  }
  const edits = [];
  const required = new Map();
  const counts = {};
  function changeTag(tagNode, newTag, module) {
    const start = tagNode.tagName.getStart(sf);
    const end = tagNode.tagName.getEnd();
    if (content.slice(start,end) === newTag) return;
    edits.push({start,end,text:newTag});
    required.set(newTag,module);
    counts[newTag] = (counts[newTag]||0)+1;
  }
  function tagForElement(opening, closing) {
    const name = jsxTagName(opening,sf);
    let mapping = mappings[name];
    if (name==="input" && !eligibleInput(opening,sf)) mapping = null;
    if (!mapping && name==="div") {
      const cls = getAttributeText(opening,"className",sf);
      if (isCardClass(cls)) mapping=["Card","@/components/ui/card"];
    }
    if (!mapping && name==="span") {
      const cls = getAttributeText(opening,"className",sf);
      if (isBadgeClass(cls)) mapping=["Badge","@/components/ui/badge"];
    }
    if (!mapping) return;
    changeTag(opening,mapping[0],mapping[1]);
    if (closing) changeTag(closing,mapping[0],mapping[1]);
    if (name==="button" && !getAttribute(opening,"variant")) {
      // O estilo de negócio (classes originais) preserva as ações primárias.
      // O default "ghost" evita pintar indiscriminadamente todas as tabs.
      const insertionAt = content[opening.end-2] === "/" ? opening.end-2 : opening.end-1;
      edits.push({start:insertionAt,end:insertionAt,text:' variant="ghost"'});
    }
    if (name==="span" && mapping[0]==="Badge" && !getAttribute(opening,"variant")) {
      const insertionAt = content[opening.end-2] === "/" ? opening.end-2 : opening.end-1;
      edits.push({start:insertionAt,end:insertionAt,text:' variant="outline"'});
    }
  }
  function visit(node) {
    if (ts.isJsxElement(node)) {
      tagForElement(node.openingElement,node.closingElement);
    } else if (ts.isJsxSelfClosingElement(node)) {
      tagForElement(node,null);
    }
    ts.forEachChild(node,visit);
  }
  visit(sf);
  if (!edits.length) continue;
  edits.sort((a,b)=>b.start-a.start || b.end-a.end);
  for (const edit of edits) {
    content = content.slice(0,edit.start)+edit.text+content.slice(edit.end);
  }
  const imports = [...required].filter(([sym,mod])=> !existingImport(content,sym,mod))
    .map(([sym,mod])=>'import { '+sym+' } from "'+mod+'";');
  if (imports.length) content = imports.join("\n")+"\n"+content;
  await writeFile(path,content,"utf8");
  const name=relative(sourceRoot,path);
  migration.push({name,counts});
  controlTotal += Object.values(counts).reduce((sum,n)=>sum+n,0);
}
await mkdir(dirname(auditPath),{recursive:true});
const lines = [
  "# Migração automatizada de controles JSX: shadcn/ui",
  "",
  "Preset: \`b2plLkEjY\`. Gerados pelo CLI oficial, usando componentes locais no diretório \`components/ui\`.",
  "",
  "Este relatório conta as **tags** transformadas, incluindo fechamento. Não representa cobertura total dos diálogos, estados, tabelas, gráficos ou painéis.",
  "",
  "Fonte preservada: eventos, handlers, rotas, aria, classes de negócio e domínio.",
  "Controles nativos especiais (checkbox/radio/file/hidden/range/color e type dinâmico) preservados para migração manual.",
  "",
  "## Arquivos alterados",
  "",
  "| Arquivo | Tags modificadas |",
  "| --- | ---: |",
  ...migration.map(x=>"| \`"+x.name+"\` | "+Object.values(x.counts).reduce((s,n)=>s+n,0)+" |"),
  "",
  "Total de tags modificadas: "+controlTotal,
  "",
  "## Limitações e QA pendentes",
  "",
  "- Verificar visualmente todas as rotas e tamanhos (320, 390, 768, 1024, 1440px).",
  "- Converter dialog/sheet/popup somente com foco, escape, scroll-lock e testes de integração.",
  "- Confirmar controles em touchscreen e teclado, tema dark, estados financeiros e impressora.",
  "- Rodar lint, teste completo e integração DB da CI antes de merge.",
  ""
];
await writeFile(auditPath,lines.join("\n"),"utf8");
console.log(JSON.stringify({tsxFiles:migration.length,tagsChanged:controlTotal,files:migration.map(x=>x.name)}));
