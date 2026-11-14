/**
 * Superadmin: passive, READ-ONLY progress synchronization.
 * The worker manages its own queue. Browser polling must never call a write endpoint.
 */
export const PROVISION_ACTIVE_MS = 15000;
export const PROVISION_PENDING_MS = 45000;

export function companyProgressInterval(company) {
  if (!company || company.tenantStatus !== 'pending') return null;
  // No need to spam the API for completed/failed jobs. Still check outstanding
  // owner, plan and activation prerequisites while the tenant is pending.
  return ['queued', 'running', 'retry_wait'].includes(company.provisioning?.state)
    ? PROVISION_ACTIVE_MS : PROVISION_PENDING_MS;
}

/** Never poll while the operator is editing, approving or submitting a mutation. */
export function mayRefreshCompanyProgress({
  visible, online, editing, approving, retrying, confirming,
}) {
  return visible === true && online === true && editing !== true
    && approving !== true && retrying !== true && confirming !== true;
}

export function safePlatformRefresh(fn, {visible, online, inFlight, writing}) {
  if (!visible || !online || inFlight || writing) return false;
  fn();
  return true;
}
