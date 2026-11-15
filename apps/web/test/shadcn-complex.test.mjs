import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL('../src/' + path, import.meta.url), 'utf8');

test('primitivos complexos do shadcn são gerados localmente (Radix, não CSS fake)', async () => {
  for (const name of [
    'dialog','sheet','alert-dialog','dropdown-menu','popover','tabs','tooltip',
    'accordion','collapsible','command','table','scroll-area','select',
    'separator','checkbox','switch','radio-group','sidebar','sonner'
  ]) {
    const component = await read('components/ui/' + name + '.tsx');
    if (name === "sonner") assert.match(component, /const Toaster/);
    else assert.match(component, /data-slot=|data-slot\s*:/, name);
  }
});

test('Superadmin usa Dialog, AlertDialog, DropdownMenu e Collapsible reais', async () => {
  const [shell, quick, operations] = await Promise.all([
    read('PlatformShell.tsx'),read('PlatformCompanyCreate.tsx'),read('PlatformOperations.tsx')
  ]);
  assert.match(shell, /<Dialog open=\{searchOpen\}/);
  assert.match(shell, /<DropdownMenu open=\{accountOpen\}/);
  assert.match(shell, /<Collapsible key=\{group\.label\}/);
  assert.match(quick, /<DialogContent/);
  assert.match(operations, /<AlertDialogContent/);
  assert.doesNotMatch(shell, /ref=\{searchDialog\}/);
});

test('Food inclui Sheet de mesas, tabs acessíveis, Dialog na impressão e confirmação', async () => {
  const [tables, agent, ticket, queue, menu, reservations, payments] = await Promise.all([
    read('FoodMesasPage.tsx'), read('AIHubSidebar.tsx'), read('FoodTicketPreview.tsx'),
    read('FoodPrintQueue.tsx'), read('FoodOptionalMenuPanel.tsx'),
    read('FoodReservationsPage.tsx'), read('FoodServiceActions.tsx')
  ]);
  assert.match(tables, /<Sheet open=\{showDetail\}/);
  for (const value of ['pedido','clientes','detalhes']) {
    assert.match(tables, new RegExp('<TabsContent value="' + value + '"'));
  }
  for (const value of ['chats','tools','activity','workflows']) {
    assert.match(agent, new RegExp('<TabsContent value="' + value + '"'));
  }
  for (const source of [ticket,queue,menu]) assert.match(source, /<DialogContent/);
  for (const source of [reservations,payments]) assert.match(source, /<AlertDialogContent/);
});

test('primitivos preservam portais no workspace e regras de impressão existentes', async () => {
  const [dialog,sheet,alert,dropdown,foodStyle,ticketStyle,menuStyle] = await Promise.all([
    read('components/ui/dialog.tsx'),read('components/ui/sheet.tsx'),
    read('components/ui/alert-dialog.tsx'),read('components/ui/dropdown-menu.tsx'),
    read('styles/food/shadcn-complex.css'),read('styles/food/ticket-and-waiter.css'),
    read('styles/food/public-menu.css')
  ]);
  for (const source of [dialog,sheet,alert,dropdown]) {
    assert.match(source,/container\?: HTMLElement \| null/);
    assert.match(source,/container=\{container \?\? undefined\}/);
  }
  assert.match(foodStyle, /@media print/);
  assert.match(ticketStyle, /#fd-print-slip/);
  assert.match(menuStyle, /body\.fd-qr-printing \.fd-qr-print-sheet/);
});

test('consentimento e confirmação crítica usam Checkbox controlado', async () => {
  for (const name of [
    'FoodAIPage','PlatformAIPage','FoodDeliveryLocalPrintPanel',
    'FoodLocalPrintPanel','FoodPartialReceiptsPanel'
  ]) {
    const source = await read(name+'.tsx');
    assert.match(source, /from ["']@\/components\/ui\/checkbox["']/);
    assert.match(source, /<Checkbox /);
    assert.doesNotMatch(source, /<input type="checkbox"/);
    assert.match(source, /onCheckedChange=/);
  }
});

test('formas de pagamento e transferência usam RadioGroup Radix, sem role=radio manual', async () => {
  const source=await read('FoodServiceActions.tsx');
  const css=await read('styles/food/shadcn-complex.css');
  assert.match(source, /<RadioGroup className="fd-method-grid"/);
  assert.match(source, /<RadioGroup className="fd-transfer-list"/);
  assert.match(source, /<RadioGroupItem id=/);
  assert.doesNotMatch(source, /role="radio"/);
  assert.doesNotMatch(source, /role="radiogroup"/);
  assert.doesNotMatch(source, /className="fd-flow" role="dialog"/);
  assert.match(css,/fd-radio-choice:has\(\[data-slot="radio-group-item"\]:focus-visible\)/);
});

test('navegação mobile Food e Superadmin é Sheet Radix com foco e overlay isolado',async()=>{
  const [food,platform,foodCss,platformCss]=await Promise.all([
    read('FoodDashboard.tsx'),read('PlatformShell.tsx'),
    read('styles/food/shadcn-complex.css'),read('styles/platform/shadcn-complex.css')
  ]);
  assert.match(food,/<Sheet open=\{sidebar\} onOpenChange=\{setSidebar\}>/);
  assert.match(food,/overlayClassName="fd-mobile-sheet-overlay"/);
  assert.match(platform,/<Sheet open=\{mobileOpen\} onOpenChange=\{setMobileOpen\}>/);
  assert.match(platform,/overlayClassName="platform-mobile-sheet-overlay"/);
  assert.match(platform,/onCloseAutoFocus=\{event=>/);
  assert.doesNotMatch(food,/sidebarElement\.current/);
  assert.doesNotMatch(platform,/mobileSidebar\.current/);
  assert.match(foodCss,/aside\.fd-sidebar \{ display:none!important; \}/);
  assert.match(platformCss,/aside\.platform-sidebar \{ display:none!important; \}/);
});

test('busca global é uma Command Palette filtrada pelas permissões do Superadmin',async()=>{
  const shell=await read('PlatformShell.tsx');
  const css=await read('styles/platform/shadcn-complex.css');
  assert.match(shell, /<Command shouldFilter=\{false\}/);
  assert.match(shell, /<CommandInput id="platform-search"/);
  assert.match(shell, /<CommandList className="platform-search-results"/);
  assert.match(shell, /<CommandEmpty>Nenhuma página encontrada/);
  assert.match(shell, /<CommandItem key=\{item\.href\}/);
  assert.match(shell, /onSelect=\{\(\)=>window\.location\.assign\(item\.href\)\}/);
  assert.match(css, /\[data-slot="command-item"\]\[data-selected="true"\]/);
});

test('parcelamento e pagamento integral têm TabsContent com estados controlados',async()=>{
  const payments=await read('FoodServiceActions.tsx');
  assert.match(payments, /<Tabs value=\{paymentMode\}/);
  assert.match(payments, /<TabsTrigger value="whole"/);
  assert.match(payments, /<TabsTrigger value="partial"/);
  assert.match(payments, /<TabsContent value="whole"/);
  assert.match(payments, /<TabsContent value="partial"/);
  assert.doesNotMatch(payments, /aria-pressed=\{paymentMode===/);
});

test('formulários e painéis expansíveis preservam validação e escopo do Collapsible', async()=>{
  const [company,ecosystems,printLocal,printDelivery,cash,pay,css] = await Promise.all([
    read('PlatformCompanyCreate.tsx'),read('PlatformSections.tsx'),
    read('FoodLocalPrintPanel.tsx'),read('FoodDeliveryLocalPrintPanel.tsx'),
    read('FoodCashShiftsPanel.tsx'),read('FoodServiceActions.tsx'),
    read('styles/shadcn-preset.css')
  ]);
  assert.match(company,/open=\{extraExpanded \|\| issues\.some/);
  assert.match(company,/open=\{optionalExpanded \|\| issues\.some/);
  assert.match(company,/closest\('\.company-quick-extra'\)/);
  assert.match(company,/closest\('\.company-optional'\)/);
  assert.match(ecosystems,/function EcosystemModuleDisclosure/);
  assert.match(ecosystems,/open=\{expanded \|\| matchesSearch\}/);
  for (const source of [printLocal,printDelivery,cash,pay]) {
    assert.match(source,/<Collapsible /);
    assert.match(source,/<CollapsibleContent/);
  }
  assert.match(css,/\[data-slot="collapsible-content"\]\[hidden\]/);
});
