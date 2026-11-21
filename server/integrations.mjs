import { DatabaseSync } from 'node:sqlite'

// Same-origin, Superadmin-only export. No external OAuth/account is necessary.
const CSV_HEADER = ['ID', 'Empresa', 'Telefone', 'Status', 'Ambiente', 'Cadastro UTC']

export function parseCompanyExportFilters(params) {
  const search = (params.get('search') ?? '').trim()
  const status = params.get('status') || 'all'
  if (search.length > 100 || /[\x00-\x1f\x7f]/.test(search) ||
      !['all', 'active', 'inactive'].includes(status)) {
    return { error: 'INVALID_FILTER' }
  }
  return { search, status }
}

// Quote every cell and neutralize formula prefixes, including after leading whitespace.
// CSV is for spreadsheet viewing. Spreadsheet re-save/import rules still vary by vendor.
export function csvCell(value) {
  let text = String(value ?? '').replace(/\r\n?|\n/g, ' ')
  if (/^[\s\u200b\ufeff]*[=+\-@＝＋－＠]/u.test(text)) text = '\t' + text
  return '"' + text.replace(/"/g, '""') + '"'
}

function companyCsvLine(row) {
  const stamp = row.created_at
  const date = new Date(typeof stamp === 'number' || typeof stamp === 'bigint' ? Number(stamp) : NaN)
  return [
    row.id,
    row.name,
    row.phone ?? '',
    row.status === 'active' ? 'Ativa' : 'Inativa',
    row.setup_status === 'ready' ? 'Pronto' : 'Não configurado',
    Number.isFinite(date.getTime()) ? date.toISOString() : '',
  ].map(csvCell).join(';') + '\r\n'
}

function waitForDrainOrClose(res) {
  return new Promise(resolve => {
    const done = () => {
      res.off('drain', done)
      res.off('close', done)
      resolve()
    }
    res.once('drain', done)
    res.once('close', done)
  })
}

// A dedicated reader keeps the same SQLite snapshot across backpressure waits.
// The in-memory test database cannot be opened from another connection.
export async function writeCompaniesCsv(db, res, filters) {
  const where = []
  const args = []
  if (filters.status !== 'all') {
    where.push('status = ?')
    args.push(filters.status)
  }
  if (filters.search) {
    where.push("name LIKE ? ESCAPE '\\' COLLATE NOCASE")
    args.push('%' + filters.search.replace(/[\\%_]/g, c => '\\' + c) + '%')
  }
  const sql = 'SELECT id, name, phone, status, setup_status, created_at FROM companies' +
    (where.length ? ' WHERE ' + where.join(' AND ') : '') +
    ' ORDER BY created_at DESC, id DESC'

  const path = db.location()
  const reader = path === null ? null : new DatabaseSync(path, { readOnly: true })
  let rows
  try {
    const statement = (reader ?? db).prepare(sql)
    statement.setReadBigInts(true)
    rows = reader ? statement.iterate(...args) : statement.all(...args).values()
    // Start the read before the response can pause on the outgoing header.
    let current = rows.next()
    if (res.destroyed) return
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', 'attachment; filename="planora-empresas.csv"')
    if (!res.write('\ufeff' + CSV_HEADER.map(csvCell).join(';') + '\r\n') && !res.destroyed)
      await waitForDrainOrClose(res)
    while (!res.destroyed && !current.done) {
      if (!res.write(companyCsvLine(current.value)) && !res.destroyed)
        await waitForDrainOrClose(res)
      if (!res.destroyed) current = rows.next()
    }
    if (!res.destroyed) res.end()
  } finally {
    try { rows?.return?.() }
    finally { reader?.close() }
  }
}

