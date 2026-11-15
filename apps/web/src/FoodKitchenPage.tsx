import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { useEffect, useRef, useState } from 'react';
import { Clock } from '@phosphor-icons/react';
import { FoodHeading } from './FoodDashboardUI';
import { getFoodBranches, type FoodBranch } from './food-tables-api.mjs';
import { advanceSessionItem, getKitchen, FoodSessionError, type FoodKitchenItem } from './food-session-api.mjs';
import { foodBranchSelection, foodContextKey } from './food-context.mjs';
import type { CompanyPageProps } from './FoodPageShared';

export function KitchenPage({ company }: CompanyPageProps) {
  const [branches, setBranches] = useState<FoodBranch[] | null>(null); const [branchId, setBranchId] = useState('');
  const [items, setItems] = useState<FoodKitchenItem[] | null>(null); const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [busy, setBusy] = useState<string | null>(null); const [revision, setRevision] = useState(0); const silentRef = useRef(false);
  const refreshSilent = () => { silentRef.current = true; setRevision(value => value + 1); };
  const context = foodContextKey(company, branchId); const activeContext = useRef(context);
  activeContext.current = context;
  useEffect(() => {
    const timer = window.setInterval(() => { if (!document.hidden) refreshSilent(); }, 5000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const silent = silentRef.current;
    silentRef.current = false;
    if (!silent) setLoading(true);
    async function load() {
      const units = await getFoodBranches(fetch, company, controller.signal);
      if (controller.signal.aborted) return;
      setBranches(units);
      const { selected, changed } = foodBranchSelection(branchId, units);
      if (changed) { setItems(null); setBranchId(selected); if (selected) return; }
      if (!selected) { setItems(null); setError(''); if (!silent) setLoading(false); return; }
      const result = await getKitchen(fetch, company, selected, controller.signal);
      if (!controller.signal.aborted) { setItems(result.items); setError(''); if (!silent) setLoading(false); }
    }
    void load().catch((reason:unknown) => { if (!controller.signal.aborted) {
      if(!silent||(reason instanceof FoodSessionError&&[401,403,404,428].includes(reason.status)))setItems(null);
      if(!silent)setLoading(false);
      setError('Não foi possível carregar a cozinha. Tente novamente.');
    } });
    return () => controller.abort();
  }, [company, branchId, revision]);
  const groups: { state: FoodKitchenItem['state']; title: string }[] = [{ state: 'sent', title: 'Aguardando preparo' }, { state: 'preparing', title: 'Em preparo' }, { state: 'ready', title: 'Prontos para servir' }];
  const advance = async (item: FoodKitchenItem, action: 'preparing' | 'ready') => {
    if (busy !== null) return;
    setBusy(item.id); setError('');
    try {
      await advanceSessionItem(fetch, company, branchId, item.tableId, item.id, action);
      setItems(previous => previous ? previous.map(entry => entry.id === item.id ? { ...entry, state: action } : entry) : previous);
      refreshSilent();
    }
    catch { setError('Não foi possível atualizar o item. Tente novamente.'); }
    finally { setBusy(null); }
  };
  return <><FoodHeading title="Cozinha" description={`Itens em preparo em ${company.name}.`}>{branches && branches.length > 1 ? <Label className="fd-real-branch">Unidade<NativeSelect value={branchId} onChange={event => setBranchId(event.target.value)}>{branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</NativeSelect></Label> : branches?.length === 1 ? <Badge className="fd-static-chip" variant="outline">{branches[0].name}</Badge> : null}</FoodHeading>
    {loading && <section className="fd-panel fd-real-empty" role="status">Carregando cozinha…</section>}
    {error && <div className="fd-real-feedback is-error" role="alert">{error}{!items && <Button type="button" className="fd-secondary" onClick={() => { setError(''); setLoading(true); setRevision(value => value + 1); }} variant="ghost">Tentar novamente</Button>}</div>}
    {items && <div className="fd-kitchen-grid">{groups.map(group => <section key={group.state} className={`fd-panel fd-kitchen-col is-${group.state}`}><h2>{group.title}<span className="fd-kitchen-count">{items.filter(item => item.state === group.state).length}</span></h2>{items.filter(item => item.state === group.state).length === 0 ? <p className="fd-inline-empty">Nenhum item neste estágio.</p> : <ul className="fd-kitchen-list">{items.filter(item => item.state === group.state).map(item => <li key={item.id} className="fd-kitchen-item"><div><strong>{item.quantity}× {item.name}</strong><small>{item.tableName} · {item.tableArea}{item.notes ? ` · ${item.notes}` : ''}</small></div>{item.state === 'sent' ? <Button type="button" className="fd-secondary fd-mini" disabled={busy !== null} onClick={() => void advance(item, 'preparing')} variant="ghost">Em preparo</Button> : item.state === 'preparing' ? <Button type="button" className="fd-primary fd-mini" disabled={busy !== null} onClick={() => void advance(item, 'ready')} variant="ghost">Pronto</Button> : <Badge className="fd-item-badge is-ready" variant="outline"><Clock size={13}/> Aguardando garçom</Badge>}</li>)}</ul>}</section>)}</div>}
    {items && items.length === 0 && <p className="fd-demo-note">Nenhum item enviado à cozinha no momento. O garçom envia pelo painel da mesa.</p>}
  </>;
}
