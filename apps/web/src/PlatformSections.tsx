import { useState } from "react";
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Icon } from './PlatformNavigation';

export type Ecosystem = { id: string; name: string; description: string; segments: {name: string}[]; modules: {id: string; name: string}[] };
export type PlatformRole = { id: string; name: string; recoveryOnly: boolean; permissions: {code: string; description: string}[] };

export function PlatformSecurityPage({ roles, rolesError, rolesLoading, rolesUpdatedAt, onReload }: {
  roles: PlatformRole[] | null; rolesError: boolean; rolesLoading: boolean; rolesUpdatedAt: Date | null;
  onReload: () => void;
}) {
  return <><div className="platform-intro"><div><p className="platform-eyebrow">SEGURANÇA DA PLATAFORMA</p><h1>Papéis e permissões</h1><p>Veja os acessos internos definidos para a equipe Planora.</p></div><span className="platform-version">CONSULTA DE ACESSO</span></div>
          <section className="platform-lock"><div className="platform-lock-icon"><Icon name="shield"/></div><div><span className="platform-lock-tag">ACESSOS INTERNOS</span><h2>Clareza sobre cada papel.</h2><p>Estas são as permissões cadastradas para o console. A criação e a alteração de acessos ainda não estão disponíveis aqui.</p></div></section>
          <div className="platform-catalog-tools"><div><h2>Perfis cadastrados</h2><p>{rolesUpdatedAt ? `Atualizado às ${rolesUpdatedAt.toLocaleTimeString('pt-BR')}` : 'Consulte os acessos disponíveis.'}</p></div><Button className="platform-security-refresh" type="button" onClick={onReload} disabled={rolesLoading} variant="ghost">{rolesLoading ? 'Atualizando…' : 'Atualizar'}</Button></div>
          {rolesError ? <div className="platform-empty-state" role="alert">Não foi possível carregar os papéis. <Button onClick={onReload} variant="ghost">Tentar novamente</Button></div> : roles === null ? <div className="platform-empty-state" role="status">Carregando papéis…</div> : roles.length === 0 ? <div className="platform-empty-state">Nenhum papel cadastrado.</div> : <div className="platform-ecosystem-list">{roles.map(role=><article className="platform-ecosystem-card" key={role.id}><div className="ecosystem-symbol symbol-food"><Icon name="shield"/></div><div className="ecosystem-content"><div className="ecosystem-card-title"><div><span className="platform-eyebrow">PAPEL INTERNO</span><h3>{role.name}</h3><p>{role.recoveryOnly ? 'Reservado para recuperação; sem acesso cotidiano.' : 'Acesso definido pelas permissões abaixo.'}</p></div><span className="platform-pill">{role.recoveryOnly ? 'Recuperação' : 'Interno'}</span></div><div className="ecosystem-segments"><span>PERMISSÕES CADASTRADAS</span><div>{role.permissions.length ? role.permissions.map(permission=><span className="segment-tag" key={permission.code} title={permission.code}>{permission.description}</span>) : <span className="segment-tag">Nenhuma permissão cadastrada</span>}</div></div></div></article>)}</div>}
          <p className="platform-caption">A concessão de papéis e a revisão de operadores serão disponibilizadas após a implementação do fluxo auditável.</p>
</>;
}

function EcosystemModuleDisclosure({ item, query }: { item: Ecosystem; query: string }) {
  const [expanded, setExpanded] = useState(false);
  const matchesSearch = Boolean(query && item.modules.some(module =>
    module.name.toLocaleLowerCase('pt-BR').includes(query)));
  return <Collapsible open={expanded || matchesSearch} onOpenChange={setExpanded}
    className="ecosystem-modules">
    <CollapsibleTrigger asChild>
      <Button type="button" className="ecosystem-modules-trigger" variant="ghost">
        Módulos planejados <span>{item.modules.length}</span>
      </Button>
    </CollapsibleTrigger>
    <CollapsibleContent className="ecosystem-module-list">
      {item.modules.map(module => <span className="segment-tag" key={module.id}>
        {module.name}
      </span>)}
    </CollapsibleContent>
  </Collapsible>;
}

export function PlatformCatalogPage({ selected, catalogError, catalog, visibleCatalog, filter, query, onFilterChange, onReload }: {
  selected: string; catalogError: boolean; catalog: Ecosystem[] | null; visibleCatalog: Ecosystem[];
  filter: string; query: string; onFilterChange: (value: string) => void; onReload: () => void;
}) {
  return <><div className="platform-intro"><div><p className="platform-eyebrow">CATÁLOGO DA PLATAFORMA</p><h1>Ecossistemas</h1><p>Um núcleo compartilhado, preparado para diferentes formas de operar.</p></div><span className="platform-version">CATÁLOGO INICIAL</span></div>
          <div className="platform-catalog-tools"><div><h2>Explore os segmentos</h2><p>Os ecossistemas abaixo estão cadastrados como referência para a construção do produto.</p></div><Label className="platform-filter"><Icon name="search"/><span className="sr-only">Buscar ecossistema, segmento ou módulo</span><Input value={filter} onChange={event=>onFilterChange(event.target.value)} placeholder="Buscar no catálogo"/></Label></div>
          {selected && <a className="platform-back" href="/app/ecossistemas">← Ver todos os ecossistemas</a>}
          {catalogError ? <div className="platform-empty-state" role="alert">Não foi possível carregar o catálogo. <Button onClick={onReload} variant="ghost">Tentar novamente</Button></div> : catalog === null ? <div className="platform-empty-state" role="status">Carregando ecossistemas…</div> : visibleCatalog.length === 0 ? <div className="platform-empty-state">Nenhum segmento encontrado para essa busca.</div> : <div className="platform-ecosystem-list">{visibleCatalog.map(item=><article className="platform-ecosystem-card" key={item.id}><div className={`ecosystem-symbol symbol-${item.id}`} aria-hidden="true">{item.name.split(' ').at(-1)?.slice(0,1)}</div><div className="ecosystem-content"><div className="ecosystem-card-title"><div><span className="platform-eyebrow">ECOSSISTEMA</span><h3>{item.name}</h3><p>{item.description}</p></div><span className="platform-pill">Planejado</span></div><div className="ecosystem-segments"><span>SEGMENTOS</span><div>{item.segments.map(segment=><span className="segment-tag" key={segment.name}>{segment.name}</span>)}</div></div><EcosystemModuleDisclosure key={item.id} item={item} query={query}/></div></article>)}</div>}
          <p className="platform-caption">Catálogo inicial da especificação. Os módulos e operações de cada ecossistema serão disponibilizados nas próximas etapas.</p>
</>;
}
