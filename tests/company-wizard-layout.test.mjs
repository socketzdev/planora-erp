import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = path => readFileSync(new URL('../' + path, import.meta.url),'utf8')
const wizard = source('src/components/superadmin/create-company-dialog.tsx')

test('criação em cinco etapas mantém modal shadcn amplo, hero e navegação acessível',()=>{
  for(const token of [
    'data-company-create-wizard','data-company-product-hero','data-company-mobile-illustration',
    'const steps = ["Produto", "Empresa", "Responsável", "Plano", "Revisão"]',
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
  assert.match(wizard,/step === 5 &&/)
  assert.match(wizard,/flex-col-reverse/)
})

test('ilustrações externas de fonte licenciada substituem os SVGs caseiros',()=>{
  const urls = [...wizard.matchAll(/image:\s*"(https:\/\/cdn\.prod\.website-files\.com\/[^"]+\.avif)"/g)]
    .map(match => match[1])
  assert.equal(urls.length,4)
  assert.equal(new Set(urls).size,4)
  assert.ok(urls.every(url => url.startsWith('https://cdn.prod.website-files.com/')))
  assert.ok(urls[0].includes('restaurants-main-image_copy.avif'))
  assert.ok(urls[1].includes('Small_Business_'))
  assert.ok(urls[2].includes('Online_Shopping_'))
  assert.ok(urls[3].includes('Landscape_Scenery_'))
  assert.doesNotMatch(wizard,/image:\s*"\/illustrations\//)
  assert.match(wizard,/referrerPolicy="no-referrer"/)
  assert.match(wizard,/setPreviewProduct\(value\)/)
  assert.match(wizard,/disabled=\{!available\}/)
  assert.match(wizard,/Esta é apenas uma prévia visual/)
  assert.match(wizard,/setPreviewProduct\(product\)/)
  assert.match(wizard,/product === "food"/)
})

test('validação das etapas impede avançar com campos incompletos e mantém segurança real',()=>{
  for(const token of [
    'validForStep(step)','nameValid && companyPhoneValid',
    'const ownerValid = !ownerRequested','emailPattern.test(ownerEmail.trim())',
    'whatsappPattern.test(ownerPhone.trim())','planValid',
    'if (step < 5) { nextStep(); return }',
    'if (!eligible) { setValidationError(', 
    'requestKey.current ?? crypto.randomUUID()',
    'adminClient.createCompany(','data-company-create-progress',
    'setPhase("creating")','setPhase("success")','setPhase("error")',
    'created.replayed && ownerRequested',
    'ownerInvitation','onAccessRevoked()',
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
  assert.match(newE2E,/planora-services\.svg/)
  assert.match(newE2E,/width of \[320,375,390\]/)
})
