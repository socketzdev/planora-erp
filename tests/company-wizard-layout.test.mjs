import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = path => readFileSync(new URL('../' + path, import.meta.url),'utf8')
const wizard = source('src/components/superadmin/create-company-dialog.tsx')
  + source('src/components/superadmin/company-creation-progress.tsx')

test('criação em quatro etapas mantém modal shadcn amplo, hero e navegação acessível',()=>{
  for(const token of [
    'data-company-create-wizard','data-company-product-hero','data-company-mobile-illustration',
    'const steps = ["Produto", "Empresa", "Plano", "Revisão"]',
    'aria-current={number === step ? "step" : undefined}',
    'aria-label="Etapas da criação de empresa"',
    'function nextStep()','function previousStep()',
    'const [step, setStep] = useState(1)',
    'max-w-[1180px]','h-[min(94dvh,840px)]',
    'Continuar','Voltar','Criar empresa',
  ]) assert.ok(wizard.includes(token),token)
  assert.match(wizard,/step === 1 &&/)
  assert.match(wizard,/step === 2 &&/)
  assert.match(wizard,/step === 3 &&/)
  assert.match(wizard,/step === 4 &&/)
  assert.match(wizard,/flex-col-reverse/)
})

test('novo visual clean possui DDI fixo e quatro etapas sem responsável',()=>{
  assert.ok(!wizard.includes("Nova organização") && !wizard.includes("Etapa {step} de 4"))
  assert.match(wizard,/grid-cols-4/)
  assert.match(wizard,/formatBrazilPhone\(event\.target\.value\)/)
  assert.match(wizard,/type="tel" autoComplete="tel-national"/)
  assert.match(wizard,/>\+55<\/span>/)
  assert.match(wizard,/data-company-plan-overview/)
  assert.match(wizard,/data-company-review-step/)
  assert.match(wizard,/rounded-2xl border border-\[#c2dfc7\] bg-\[#fbfefb\]/)
  for(const removed of [
    'Quem vai administrar o negócio?',
    'O cadastro receberá identificador próprio e configurações iniciais automaticamente.',
    'Nome visível no diretório administrativo, entre 3 e 100 caracteres.',
    'Telefone de contato da empresa. Pode ser cadastrado depois.',
    'company-owner-email',
    'company-owner-phone',
    'step === 5',
  ]) assert.ok(!wizard.includes(removed),'remover '+removed)
})

test('acentos suaves do Planora sem preencher todo o modal de verde',()=>{
  assert.match(wizard,/bg-\[#a7df91\]/)
  assert.match(wizard,/text-\[#245336\]/)
  assert.match(wizard,/bg-\[#eff8f0\] text-\[#34794b\]/)
  assert.match(wizard,/progress-indicator\]\]:bg-\[#91ca9b\]/)
  assert.match(wizard,/border-\[#c2dfc7\] bg-\[#fbfefb\]/)
  assert.match(wizard,/border-zinc-200 bg-white/)
  assert.doesNotMatch(wizard,/bg-zinc-900/)
})

test('hero usa uma foto de restaurante e segmentos futuros ficam recolhidos',()=>{
  assert.match(wizard, /const foodPhoto = "https:\/\/images\.unsplash\.com\/photo-1713195959066-8698d2aa817e/)
  assert.match(wizard, /<ProductArtwork\/>/)
  assert.match(wizard, /<ProductArtwork compact\/>/)
  assert.match(wizard, /object-cover object-center/)
  assert.match(wizard, /referrerPolicy="no-referrer"/)
  assert.match(wizard, /data-company-selected-product="true"/)
  assert.match(wizard, /data-company-future-products="true"/)
  assert.match(wizard, /<details data-company-future-products/)
  assert.match(wizard, /products\.filter\(item => !item\.available\)/)
  assert.match(wizard, /value="food"/)
  assert.match(wizard, /aria-label="Planora Food"/)
  assert.match(wizard, /product === "food"/)
  assert.doesNotMatch(wizard, /setPreviewProduct|previewProduct|Ver ilustração de/)
  assert.doesNotMatch(wizard, /cdn\.prod\.website-files\.com/)
})

test('painel da fotografia fica limpo, sem títulos ou avisos sobrepostos',()=>{
  const hero = wizard.match(/<aside className="relative hidden[\s\S]*?<\/aside>/)?.[0]
  assert.ok(hero,'painel ilustrativo do desktop existe')
  assert.match(hero, /<ProductArtwork\/>/)
  assert.match(hero, /className="relative m-6 min-h-\[250px\] flex-1/)
  for(const content of [
    'Tudo começa com uma boa estrutura.',
    'O essencial para preparar sua empresa com organização e segurança.',
    'Provisionamento automático',
    'Ambiente técnico isolado e vazio',
  ]) assert.ok(!hero.includes(content),content)
})

test('validação das etapas impede avançar com campos incompletos e mantém segurança real',()=>{
  for(const token of [
    'validForStep(step)','nameValid && companyPhoneValid',
    'companyPhoneDigits === 10 || companyPhoneDigits === 11','planValid',
    'if (step < 4) { nextStep(); return }',
    'if (!eligible) { setValidationError(', 
    'requestKey.current ?? crypto.randomUUID()',
    'adminClient.createCompany(','data-company-create-progress',
    'setPhase("creating")','setPhase("success")','setPhase("error")',
    'onAccessRevoked()',
  ]) assert.ok(wizard.includes(token),token)
  const validation=wizard.slice(0,wizard.indexOf('  return (\n    <>\n'))
  assert.ok(validation.indexOf('const result = await adminClient.createCompany') <
    validation.indexOf('setPhase("success")'))
})

test('cadastro anterior mantém testes E2E para vários passos e cancelamento',()=>{
  const superadmin=source('tests/e2e/superadmin.spec.ts')
  const resilient=source('tests/e2e/responsive-and-resilience.spec.ts')
  const newE2E=source('tests/e2e/company-create-wizard.spec.ts')
  assert.match(superadmin,/confirmWizardCreation/)
  assert.match(superadmin,/openWizardOnCompanyDetails/)
  assert.match(resilient,/reseta etapas/)
  assert.match(newE2E,/data-company-product-hero/)
  assert.match(newE2E,/data-company-future-products/)
  assert.match(newE2E,/width of \[320,375,390\]/)
})

test('foto externa tem fallback e o processamento não pode ser fechado antes da resposta',()=>{
  const dialog=source('src/components/ui/dialog.tsx')
  for(const token of [
    'function ProductArtwork(', 'onError={() => setFailed(true)}',
    'data-company-image-fallback', 'referrerPolicy="no-referrer"',
    'showCloseButton={phase !== "creating"}', 'onEscapeKeyDown=',
    'onInteractOutside=', 'setPlanCode("")', 'setApiErrorCode(',
    'apiErrorCode === "INVALID_PLAN"',
  ]) assert.ok(wizard.includes(token),token)
  assert.match(dialog,/showCloseButton = true/)
  assert.match(dialog,/\{showCloseButton && <DialogPrimitive.Close/)
})

test('validação de telefone do wizard acompanha criação e edição no backend',()=>{
  const server=source('server/admin.mjs')
  assert.match(wizard,/companyPhoneDigits === 10 \|\| companyPhoneDigits === 11/)
  assert.match(wizard,/const normalizedName = name\.trim\(\)\.replace/)
  assert.match(wizard,/document\.getElementById\(invalidField\)\?\.focus/)
  assert.match(server,/function validCompanyPhone\(phone\)/)
  assert.match(server,/digits >= 8 && digits <= 15/)
  assert.equal(server.split('if (phone && !validCompanyPhone(phone))').length-1,2)
  const tests=source('tests/company-creation-workflow.test.mjs')
  assert.match(tests,/creation and edits reject punctuation-only phone/)
})


test('timeout de criação não deixa o modal travado e preserva idempotência',()=>{
  const client=source('src/lib/api/companies.ts')
  const request=source('src/lib/api/request.ts')
  assert.match(client,/AbortSignal\.timeout\(45_000\)/)
  assert.match(request,/AuthApiError\('TIMEOUT'/)
  assert.match(wizard,/requestKey\.current \?\? crypto\.randomUUID\(\)/)
  assert.match(wizard,/if \(pending\.current\) void create\(pending\.current\)/)
  assert.match(wizard,/Fechar e conferir empresas/)
  assert.match(wizard,/MFA_ENROLLMENT_REQUIRED/)
})
