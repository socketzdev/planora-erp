import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import qrcode from '../src/vendor/qrcode-generator.mjs';
import {createMenuPrintMatrix,menuPrintCopies,localMenuPrintWarning} from '../src/food-menu-print.mjs';
const id='44444444-4444-4444-8444-444444444444';
const url='https://food.example/menu/'+id;

test('QR de impressão preserva todos os módulos e os 4 módulos de margem branca',()=>{
 const original=qrcode(0,'M');original.addData(url,'Byte');original.make();
 const vector=createMenuPrintMatrix(url);
 assert.equal(vector.size,original.getModuleCount()+8);
 assert.equal(vector.quiet,4);
 assert.equal(vector.modules,original.getModuleCount());
 assert.ok(Object.isFrozen(vector));
 const cells=new Set(),regex=/M(\d+) (\d+)h(\d+)v1h-(\d+)z/g;
 let match,segments=0;
 while((match=regex.exec(vector.path))){
  const [,x,y,width,returnWidth]=match.map(Number);
  assert.equal(width,returnWidth);
  assert.ok(x>=4&&y>=4&&x+width<=vector.size-4&&y<vector.size-4);
  for(let i=0;i<width;i++)cells.add((y-4)+':'+(x-4+i));
  segments++;
 }
 assert.ok(segments>50);
 for(let y=0;y<original.getModuleCount();y++)for(let x=0;x<original.getModuleCount();x++)
  assert.equal(cells.has(y+':'+x),original.isDark(y,x),'módulo '+x+','+y);
});

test('QR permanece vetorial e legível mesmo com link HTTPS longo',()=>{
 const href='https://cardapio.muito-longo.exemplo.com.br/menu/'+id;
 const matrix=createMenuPrintMatrix(href);
 assert.ok(matrix.modules>20);
 assert.ok(matrix.path.startsWith('M'));
 assert.ok(matrix.path.length>1000);
});

test('não gera QR com rotas arbitrárias, credenciais ou redirecionamentos embutidos',()=>{
 for(const bad of [
  'javascript:alert(1)',
  'https://food.example/conta/'+id,
  'https://food.example/menu/../../logout',
  'https://user:pass@food.example/menu/'+id,
  url+'?next=https://evil.example/',
  url+'#wrong',
  'https://food.example/menu/anything',
 ])assert.throws(()=>createMenuPrintMatrix(bad),/INVALID_PUBLIC_MENU_URL/,'URL inválida: '+bad);
});

test('quatro cartões são opcionais e a placa A4 usa uma única cópia',()=>{
 assert.equal(menuPrintCopies('cards'),4);
 assert.equal(menuPrintCopies('poster'),1);
 assert.throws(()=>menuPrintCopies('unknown'),/INVALID_PRINT_LAYOUT/);
});

test('alerta para QR localhost e para servidores HTTP sem bloquear desenvolvimento',()=>{
 assert.match(localMenuPrintWarning('http://localhost:5173/menu/'+id),/localhost/i);
 assert.match(localMenuPrintWarning('http://127.0.0.1:8443/menu/'+id),/localhost/i);
 assert.match(localMenuPrintWarning('http://192.168.1.15/menu/'+id),/HTTPS/);
 assert.equal(localMenuPrintWarning(url),null);
});

test('prévia real usa Dialog shadcn para foco/Escape e conserva impressão A4',async()=>{
 const view=await readFile(new URL('../src/FoodOptionalMenuPanel.tsx',import.meta.url),'utf8');
 const css=await readFile(new URL('../src/styles/food/public-menu.css',import.meta.url),'utf8');
 const menuPage=await readFile(new URL('../src/FoodCardapioPage.tsx',import.meta.url),'utf8');
 assert.match(view,/Imprimir QR Code/);
 assert.match(view,/window\.print\(\)/);
 assert.match(view,/<Dialog open onOpenChange=\{setPrintOpen\}>/);
 assert.match(view,/<DialogContent/);
 const radix=await readFile(new URL('../src/components/ui/dialog.tsx',import.meta.url),'utf8');
 assert.match(radix,/DialogPrimitive\.Content/);
 assert.match(view,/document\.body\.classList\.remove\('fd-qr-printing'\)/);
 assert.match(view,/printLayout==='cards'|menuPrintCopies\(printLayout\)/);
 assert.match(view,/MenuQr matrix=\{qr\}/);
 assert.match(menuPage,/branchName=\{branches\?\.find/);
 assert.match(css,/@media print/);
 assert.match(css,/@page\{size:A4 portrait;margin:12mm\}/);
 assert.match(css,/body\.fd-qr-printing \.fd-qr-print-toolbar[^\n]*display:none!important/);
 assert.match(css,/body\.fd-qr-printing \.fd-qr-print-sheet[^\n]*position:fixed!important/);
 assert.match(css,/grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.match(css,/body\.fd-qr-printing \*/);
});

test('a função só oferece a impressão quando o QR da unidade está habilitado',async()=>{
 const view=await readFile(new URL('../src/FoodOptionalMenuPanel.tsx',import.meta.url),'utf8');
 const migration=await readFile(new URL('../../api/migrations/0094_food_optional_public_menu.sql',import.meta.url),'utf8');
 assert.match(view,/const href=config\?\.enabled&&config\.publicId/);
 assert.match(view,/\{printOpen&&href&&qr&&/);
 assert.match(migration,/enabled boolean NOT NULL DEFAULT false/);
 assert.match(migration,/p_action='disable'/);
});
