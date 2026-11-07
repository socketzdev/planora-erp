export function foodContextKey(company, branchId) {
  return JSON.stringify([company.tenantId, company.id, branchId]);
}

export function currentFoodData(data, context, loading) {
  return !loading && data?.context === context ? data : null;
}

export function foodBranchSelection(current, branches) {
  const selected = branches.some(branch => branch.id === current) ? current : branches[0]?.id ?? '';
  return { selected, changed: selected !== current };
}

export function foodRequestPayload(context, payload) {
  return JSON.stringify([context, payload]);
}
