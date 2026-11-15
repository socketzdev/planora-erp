import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { useEffect, useState } from 'react';
import type { FoodCompany } from './food-company-access.mjs';
import { getFoodBranches, type FoodBranch } from './food-tables-api.mjs';
import { foodBranchSelection } from './food-context.mjs';

export type CompanyPageProps = { company: FoodCompany };

export function useBranches(company: FoodCompany) {
  const [branches, setBranches] = useState<FoodBranch[] | null>(null);
  const [branchId, setBranchId] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    getFoodBranches(fetch, company, controller.signal)
      .then(list => { if (controller.signal.aborted) return; setBranches(list); setBranchId(current => foodBranchSelection(current, list).selected); })
      .catch(() => { if (!controller.signal.aborted) setError('Não foi possível carregar as unidades.'); });
    return () => controller.abort();
  }, [company]);
  return { branches, branchId, setBranchId, error };
}

export function BranchPicker({ branches, branchId, onChange, disabled }: { branches: FoodBranch[] | null; branchId: string; onChange: (id: string) => void; disabled: boolean }) {
  if (branches && branches.length > 1) return <Label className="fd-real-branch">Unidade<NativeSelect value={branchId} disabled={disabled} onChange={event => onChange(event.target.value)}>{branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</NativeSelect></Label>;
  return branches?.length === 1 ? <Badge className="fd-static-chip" variant="outline">{branches[0].name}</Badge> : null;
}
