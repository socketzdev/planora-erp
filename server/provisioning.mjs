import { randomUUID } from 'node:crypto'
import { inTransaction } from './db.mjs'
import { validCompanyId } from './tenancy.mjs'
import { platformWriteAllowed, sessionIsActive } from './store.mjs'
import { notifyCompanyAudit } from './notifications.mjs'

// 'ready' means that the isolated workspace foundation exists, NOT that the
// restaurant product (ordering, POS, kitchen, payments) is operational.
export function workspaceStatus(db, companyId) {
  if (!validCompanyId(companyId)) return null
  const company = db.prepare('SELECT id,status,setup_status FROM companies WHERE id=?').get(companyId)
  if (!company) return null
  const provisioning = db.prepare('SELECT status,attempts,updated_at,ready_at,error_code FROM company_provisioning WHERE company_id=?').get(companyId)
  const workspace = db.prepare('SELECT schema_version,created_at FROM food_workspaces WHERE company_id=?').get(companyId)
  const consistent = provisioning?.status === 'ready' && Boolean(workspace) && company.setup_status === 'ready'
  const status = consistent ? 'ready' : provisioning?.status === 'ready' ? 'failed' : (provisioning?.status ?? 'pending')
  return {
    companyId,
    companyActive: company.status === 'active',
    status,
    schemaVersion: workspace?.schema_version ?? null,
    attempts: provisioning?.attempts ?? 0,
    readyAt: consistent ? provisioning.ready_at : null,
    errorCode: status === 'failed' ? (provisioning?.error_code ?? 'INCONSISTENT_WORKSPACE') : null,
    counts: {
      categories: workspace ? db.prepare('SELECT COUNT(*) AS n FROM food_categories WHERE company_id=?').get(companyId).n : 0,
      tables: workspace ? db.prepare('SELECT COUNT(*) AS n FROM food_tables WHERE company_id=?').get(companyId).n : 0,
    },
  }
}

function auditProvision(db, userId, companyId, replayed) {
  if (replayed) return
  const last = db.prepare('SELECT MAX(created_at) AS stamp FROM admin_audit').get().stamp ?? 0
  const id = randomUUID(), stamp = Math.max(Date.now(), last+1)
  db.prepare(`INSERT INTO admin_audit(id,actor_id,entity_type,entity_id,event,details_json,created_at)
    VALUES(?,?,?,?,?,?,?)`).run(id,userId,'company',companyId,'admin.company_workspace_provisioned',
      JSON.stringify({schemaVersion:1}),stamp)
  notifyCompanyAudit(db, id, 'admin.company_workspace_provisioned', companyId, stamp)
}

// Call this only inside the surrounding BEGIN IMMEDIATE / COMMIT transaction.
export function provisionWorkspaceTx(db, actorId, companyId) {
  if (!validCompanyId(companyId)) return { error:'COMPANY_NOT_FOUND' }
  const company = db.prepare('SELECT status,setup_status FROM companies WHERE id=?').get(companyId)
  if (!company) return { error:'COMPANY_NOT_FOUND' }
  if (company.status !== 'active') return { error:'COMPANY_INACTIVE' }
  const prior = db.prepare('SELECT status FROM company_provisioning WHERE company_id=?').get(companyId)
  const existing = db.prepare('SELECT 1 FROM food_workspaces WHERE company_id=?').get(companyId)
  const replayed = prior?.status === 'ready' && Boolean(existing) && company.setup_status === 'ready'
  if (replayed) return { workspace: workspaceStatus(db,companyId), replayed: true }

  const now = Date.now()
  db.prepare(`INSERT INTO company_provisioning(company_id,status,attempts,updated_at)
    VALUES(?,'pending',0,?) ON CONFLICT(company_id) DO NOTHING`).run(companyId,now)
  db.prepare(`UPDATE company_provisioning SET status='provisioning',attempts=attempts+1,
    updated_at=?,error_code=NULL WHERE company_id=?`).run(now,companyId)

  // Provisioning does not invent menus or tables. Those are added explicitly later.
  db.prepare(`INSERT OR IGNORE INTO food_workspaces(company_id,schema_version,created_at,provisioned_by)
    VALUES(?,1,?,?)`).run(companyId,now,actorId)
  db.prepare("UPDATE companies SET setup_status='ready' WHERE id=?").run(companyId)
  db.prepare(`UPDATE company_provisioning SET status='ready',updated_at=?,ready_at=?,error_code=NULL
    WHERE company_id=?`).run(now,now,companyId)
  auditProvision(db,actorId,companyId,false)
  return { workspace: workspaceStatus(db,companyId), replayed:false }
}

export function provisionWorkspace(db, actor, companyId, config = null) {
  if (!validCompanyId(companyId)) return { error:'COMPANY_NOT_FOUND' }
  try {
    return inTransaction(db,()=>{
      if (actor?.sessionToken !== undefined && !sessionIsActive(db, actor.sessionToken, actor.id)) return { error:'UNAUTHENTICATED' }
      if (!platformWriteAllowed(db, actor?.id, config?.mode === 'production')) return { error:'ADMIN_READ_ONLY' }
      return provisionWorkspaceTx(db,actor.id,companyId)
    })
  } catch (error) {
    // The failed transaction was rolled back. Best-effort safe retry status:
    // no partial tables or false 'ready' flag may be committed.
    try {
      inTransaction(db, () => {
        const company = db.prepare("SELECT id,setup_status FROM companies WHERE id=? AND status='active'").get(companyId)
        if (!company) return
        // A competing transaction may have successfully provisioned the company
        // after this attempt rolled back. Never overwrite an already-ready state.
        const latest = db.prepare('SELECT status FROM company_provisioning WHERE company_id=?').get(companyId)
        const workspace = db.prepare('SELECT 1 FROM food_workspaces WHERE company_id=?').get(companyId)
        if (latest?.status === 'ready' && workspace && company.setup_status === 'ready') return
        const now = Date.now()
        db.prepare(`INSERT INTO company_provisioning(company_id,status,attempts,updated_at,error_code)
          VALUES(?,'failed',1,?,'PROVISION_FAILED')
          ON CONFLICT(company_id) DO UPDATE SET status='failed',attempts=attempts+1,
          updated_at=excluded.updated_at,error_code='PROVISION_FAILED'`).run(companyId,now)
        db.prepare("UPDATE companies SET setup_status='not_configured' WHERE id=?").run(companyId)
      })
    } catch { /* Original failure still surfaces as a sanitized HTTP 500. */ }
    throw error
  }
}
