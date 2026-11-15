import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { useEffect, useRef, useState } from 'react';
import {FoodOnboardingPanel} from './FoodOnboardingPanel';
import {FoodPrintDevicePanel} from './FoodPrintDevicePanel';
import { Minus, Plus } from '@phosphor-icons/react';
import { FoodHeading, money } from './FoodDashboardUI';
import type { FoodCompany } from './food-company-access.mjs';
import { getFoodBranches, type FoodBranch } from './food-tables-api.mjs';
import { getFoodConfig, setFoodServiceFee } from './food-config-api.mjs';
import { foodBranchSelection, foodContextKey } from './food-context.mjs';

type Loaded = { context: string; saved: number; canManage: boolean };
const exampleCents = 10000;

export function SettingsPage({ company }: { company: FoodCompany }) {
  const [branches, setBranches] = useState<FoodBranch[] | null>(null); const [branchId, setBranchId] = useState('');
  const [loaded, setLoaded] = useState<Loaded | null>(null); const [draft, setDraft] = useState(0);
  const [loading, setLoading] = useState(true); const [saving, setSaving] = useState(false);
  const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [revision, setRevision] = useState(0);
  const context = foodContextKey(company, branchId); const activeContext = useRef(context);
  activeContext.current = context;

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    (async () => {
      const units = await getFoodBranches(fetch, company, controller.signal);
      if (controller.signal.aborted) return;
      setBranches(units);
      const { selected, changed } = foodBranchSelection(branchId, units);
      if (changed) { setLoaded(null); setBranchId(selected); if (selected) return; }
      if (!selected) { setLoaded(null); setLoading(false); return; }
      const config = await getFoodConfig(fetch, company, selected, controller.signal);
      if (controller.signal.aborted) return;
      setLoaded({ context: foodContextKey(company, selected), saved: config.serviceFeePercent, canManage: config.canManage });
      setDraft(config.serviceFeePercent); setLoading(false);
    })().catch(() => { if (!controller.signal.aborted) { setError('Não foi possível carregar as configurações desta unidade.'); setLoading(false); } });
    return () => controller.abort();
  }, [company, branchId, revision]);

  const current = loaded?.context === context ? loaded : null;
  const dirty = current !== null && draft !== current.saved;
  const save = async () => {
    if (!current || !dirty) return;
    const requestContext = context; setSaving(true); setError(''); setNotice('');
    try {
      const result = await setFoodServiceFee(fetch, company, branchId, draft);
      if (activeContext.current !== requestContext) return;
      setLoaded({ ...current, saved: result.serviceFeePercent }); setDraft(result.serviceFeePercent);
      setNotice(result.serviceFeePercent === 0 ? 'Taxa de serviço desativada.' : `Taxa de serviço definida em ${result.serviceFeePercent}%.`);
    } catch (reason) {
      if (activeContext.current !== requestContext) return;
      const status = (reason as { status?: number }).status;
      setError(status === 403 ? 'Você não tem permissão para alterar esta configuração.' : 'Não foi possível salvar. Tente novamente.');
    } finally { if (activeContext.current === requestContext) setSaving(false); }
  };

  const fee = Math.floor((exampleCents * draft + 50) / 100);
  return <><FoodHeading title="Configurações" description="Regras de atendimento aplicadas a esta unidade.">{branches && branches.length > 1 ? <Label className="fd-real-branch">Unidade<NativeSelect value={branchId} onChange={event => setBranchId(event.target.value)}>{branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</NativeSelect></Label> : branches?.length === 1 ? <Badge className="fd-static-chip" variant="outline">{branches[0].name}</Badge> : null}</FoodHeading>
    {loading && <section className="fd-panel fd-real-empty" role="status">Carregando configurações…</section>}
    {error && <div className="fd-real-feedback is-error" role="alert">{error}{!current && <Button type="button" className="fd-secondary" onClick={() => setRevision(value => value + 1)} variant="ghost">Tentar novamente</Button>}</div>}
    {notice && <div className="fd-real-feedback" role="status">{notice}</div>}
    {!loading && branches?.length === 0 && <section className="fd-panel fd-real-empty">Nenhuma unidade disponível para esta empresa.</section>}
    {current && <div className="fd-settings">
      <h2 className="fd-settings-group-title" id="fd-settings-service">Atendimento de mesas</h2>
      <section className="fd-settings-group" aria-labelledby="fd-settings-service">
        <div className="fd-settings-row">
          <div className="fd-settings-label"><span id="fd-fee-label">Taxa de serviço</span><small>{draft === 0 ? 'Desativada' : `${draft}% sobre os itens`}</small></div>
          {current.canManage ? <div className="fd-stepper" role="group" aria-labelledby="fd-fee-label">
            <output className="fd-stepper-value" aria-live="polite">{draft}%</output>
            <div className="fd-stepper-buttons">
              <Button type="button" aria-label="Diminuir taxa" disabled={saving || draft <= 0} onClick={() => setDraft(value => Math.max(0, value - 1))} variant="ghost"><Minus size={16} weight="bold"/></Button>
              <Button type="button" aria-label="Aumentar taxa" disabled={saving || draft >= 20} onClick={() => setDraft(value => Math.min(20, value + 1))} variant="ghost"><Plus size={16} weight="bold"/></Button>
            </div>
          </div> : <strong className="fd-settings-value">{current.saved}%</strong>}
        </div>
        <div className="fd-settings-row">
          <div className="fd-settings-label"><span>Exemplo</span><small>{draft === 0 ? `${money(exampleCents)} em itens, sem taxa` : `${money(exampleCents)} em itens + ${money(fee)} de taxa`}</small></div>
          <span className="fd-settings-value">{money(exampleCents + fee)}</span>
        </div>
      </section>
      <p className="fd-settings-footer">A taxa aparece em linha separada na comanda e na conta, nunca embutida no preço dos itens. Vale para contas pedidas a partir da alteração; o atendente pode remover a taxa de uma conta específica. Limite de 0 a 20%.</p>
      {current.canManage ? <div className="fd-settings-actions">
        <Button type="button" className="fd-secondary" disabled={!dirty || saving} onClick={() => setDraft(current.saved)} variant="ghost">Descartar</Button>
        <Button type="button" className="fd-primary" disabled={!dirty || saving} onClick={save} variant="ghost">{saving ? 'Salvando…' : 'Salvar alterações'}</Button>
      </div> : <p className="fd-settings-footer">Somente quem gerencia as mesas desta unidade pode alterar a taxa.</p>}
    </div>}
    {current?.canManage && <FoodOnboardingPanel key={context} company={company} branchId={branchId}/>}
    {current?.canManage && <FoodPrintDevicePanel key={context} company={company} branchId={branchId}/>}
  </>;
}
