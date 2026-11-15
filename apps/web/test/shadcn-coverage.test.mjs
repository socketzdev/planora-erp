import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../src/', import.meta.url));
const nativeControls = /<\s*(button|input|textarea|select|label|table|thead|tbody|tfoot|tr|td|th|details|summary)\b/g;
const uiComponents = [
  'Button','Input','Textarea','NativeSelect','Label','Card','Badge',
  'Dialog','DialogContent','Sheet','SheetContent','AlertDialog','AlertDialogContent',
  'DropdownMenu','DropdownMenuContent','Tabs','TabsList','TabsTrigger','TabsContent',
  'Collapsible','CollapsibleContent','CollapsibleTrigger','Checkbox',
  'RadioGroup','RadioGroupItem','Command','CommandInput','CommandItem',
  'TableHeader','TableBody','TableHead','TableRow','TableCell'
];

test('todas as telas usam componentes React/shadcn para controles, tabelas e painéis', async () => {
  const entries = await readdir(src,{withFileTypes:true});
  const paths = entries.filter(item => item.isFile() && item.name.endsWith('.tsx'))
    .map(item => join(src,item.name));
  assert.ok(paths.length >= 55, 'a árvore de telas diminuiu inesperadamente');
  const obsolete = [];
  for (const path of paths) {
    const body = await readFile(path,'utf8');
    for (const match of body.matchAll(nativeControls)) obsolete.push(path + ': <' + match[1] + '>');
  }
  assert.deepEqual(obsolete,[], 'controles nativos ainda precisam da migração oficial');
});

test('componentes complexos usados nas telas são importados explicitamente', async () => {
  const entries = await readdir(src,{withFileTypes:true});
  const missing=[];
  for (const item of entries) {
    if (!item.isFile() || !item.name.endsWith('.tsx')) continue;
    const source=await readFile(join(src,item.name),'utf8');
    const uiImports=[...source.matchAll(/import\s*\{([^}]+)\}\s*from\s*["']@\/components\/ui\/[\w-]+["']/g)]
      .flatMap(match=>match[1].split(',').map(x=>x.trim().split(/\s+as\s+/)[1]||x.trim().split(/\s+as\s+/)[0]));
    const imported=new Set(uiImports);
    for (const name of uiComponents) {
      if (new RegExp('<'+name+'(?:\\s|>|/)').test(source) && !imported.has(name)) {
        missing.push(item.name+': '+name);
      }
    }
  }
  assert.deepEqual(missing,[],'componentes shadcn utilizados sem importação');
});

test('diretório de empresas usa Table shadcn e não a tag HTML antiga', async()=>{
  const source=await readFile(join(src,'PlatformCompanies.tsx'),'utf8');
  assert.match(source,/from ["']@\/components\/ui\/table["']/);
  assert.match(source,/<Table className="company-table"/);
  assert.match(source,/<TableHeader>/);
  assert.match(source,/<TableBody>/);
  assert.match(source,/<TableRow/);
  assert.doesNotMatch(source,/<table\b/);
});
