// Verifica que docs/FILE_MAP.md reflete a árvore real do repositório.
// Uso: node scripts/check-file-map.mjs [--root <dir>]
// Saída 0 quando: toda referência do FILE_MAP existe, e todo arquivo em
// server/, src/, tests/, scripts/, deploy/, docs/, public/ e na raiz está
// mapeado (referência direta, glob, diretório, snapshot datado em docs/ ou
// link em docs/README.md). Saída 1 caso contrário, listando os problemas.
//
// Regras de referência (trechos entre crases no FILE_MAP.md):
// - Caminhos HTTP (`/...`) e nomes de branch (`a/b` sem `.`) não são arquivos
//   e são ignorados.
// - `dir/` mapeia tudo abaixo do diretório, recursivamente.
// - `dir/*` também mapeia tudo abaixo do diretório, recursivamente.
// - Glob `*` fora disso casa dentro de um segmento (`[^/]*`).
// - Nome sem `/` (ex.: `AGENTS.md`, `sidebar-*.test.mjs`) casa pelo basename.
// Arquivos locais não commitados (vite.preview/tunnel.config.ts) são
// ignorados explicitamente: existem só no ambiente de desenvolvimento.
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs'
import { join, resolve, dirname, basename, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const DEFAULT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const WALK_DIRS = ['server', 'src', 'tests', 'scripts', 'deploy', 'docs', 'public']
const WALK_DOT_DIRS = ['.circleci', '.github', '.cursor', '.clinerules']
const IGNORED_ROOT_FILES = new Set(['vite.preview.config.ts', 'vite.tunnel.config.ts'])
const SNAPSHOT = /(?:_\d{4}-\d{2}-\d{2}|^(?:HOMOLOGATION|SECURITY_AUDIT|AUDIT)_)/

function walk(dir, out = []) {
  if (!existsSync(dir)) return out
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else if (entry.isFile()) out.push(full)
  }
  return out
}

function listFiles(root) {
  const files = []
  for (const dir of WALK_DIRS) files.push(...walk(join(root, dir)))
  for (const dir of WALK_DOT_DIRS) files.push(...walk(join(root, dir)))
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (entry.isFile() && !IGNORED_ROOT_FILES.has(entry.name) && entry.name !== '.git') {
      files.push(join(root, entry.name))
    }
  }
  return files.map(file => relative(root, file).split(sep).join('/')).sort()
}

function extractRefs(root) {
  const text = readFileSync(join(root, 'docs', 'FILE_MAP.md'), 'utf8')
  const refs = new Set()
  for (const match of text.matchAll(/`([^`]+)`/g)) {
    const ref = match[1].trim()
    if (!ref || ref.startsWith('/')) continue // caminho HTTP, não arquivo
    // Nome de branch (`a/b` sem `.` nem `*`): não é arquivo.
    if (ref.includes('/') && !ref.includes('.') && !ref.includes('*') && !ref.endsWith('/')) continue
    // Nome sem `/`: só é referência quando tem extensão, é glob ou é dotfile.
    if (!ref.includes('/') && !ref.includes('*') && !ref.startsWith('.') &&
      !/^[\w-]+(\.[\w-]+)+$/.test(ref)) continue
    refs.add(ref)
  }
  return [...refs]
}

function globToRegExp(glob) {
  const escaped = glob.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp('^' + escaped.replace(/\*/g, '[^/]*') + '$')
}

function refMatchesFile(ref, file) {
  if (ref.endsWith('/')) return file.startsWith(ref)
  if (ref.endsWith('/*')) return file.startsWith(ref.slice(0, -1))
  if (ref.includes('*')) {
    if (ref.includes('/')) return globToRegExp(ref).test(file)
    return globToRegExp(ref).test(basename(file))
  }
  if (ref.includes('/')) return ref === file
  return ref === basename(file)
}

function refExists(ref, root, files) {
  if (ref.endsWith('/')) {
    const full = join(root, ref)
    return existsSync(full) && statSync(full).isDirectory()
  }
  if (ref.endsWith('/*')) return existsSync(join(root, ref.slice(0, -2)))
  if (ref.includes('*')) return files.some(file => refMatchesFile(ref, file))
  if (ref.includes('/')) return existsSync(join(root, ref))
  return files.some(file => basename(file) === ref)
}

function readmeLinks(root) {
  const readme = join(root, 'docs', 'README.md')
  if (!existsSync(readme)) return new Set()
  const links = new Set()
  for (const match of readFileSync(readme, 'utf8').matchAll(/\]\(([^)]+)\)/g)) {
    const target = match[1].split('#')[0]
    if (!target || /^https?:/.test(target)) continue
    links.add(join(root, 'docs', target))
  }
  return links
}

export function checkFileMap(root = DEFAULT_ROOT) {
  const files = listFiles(root)
  const refs = extractRefs(root)
  const missingRefs = refs.filter(ref => !refExists(ref, root, files))
  const links = readmeLinks(root)
  const unmapped = files.filter(file => {
    if (file === 'docs/FILE_MAP.md' || file === 'docs/README.md') return false
    if (file.startsWith('docs/') && SNAPSHOT.test(basename(file))) return false
    if (links.has(join(root, file))) return false
    return !refs.some(ref => refMatchesFile(ref, file))
  })
  return { files: files.length, refs: refs.length, missingRefs, unmapped }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])
if (isMain) {
  const rootArg = process.argv.indexOf('--root')
  const root = rootArg >= 0 ? resolve(process.argv[rootArg + 1]) : DEFAULT_ROOT
  const { files, refs, missingRefs, unmapped } = checkFileMap(root)
  if (missingRefs.length === 0 && unmapped.length === 0) {
    console.log(`docs:check OK — ${refs} referências no FILE_MAP, ${files} arquivos mapeados.`)
    process.exit(0)
  }
  if (missingRefs.length > 0) {
    console.log(`Referências do FILE_MAP sem arquivo (${missingRefs.length}):`)
    for (const ref of missingRefs) console.log(`  - ${ref}`)
  }
  if (unmapped.length > 0) {
    console.log(`Arquivos sem entrada no FILE_MAP (${unmapped.length}):`)
    for (const file of unmapped) console.log(`  - ${file}`)
  }
  process.exit(1)
}
