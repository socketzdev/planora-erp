// Registro fechado: o modelo não fornece SQL, nomes de funções ou parâmetros executáveis.
// Novas habilidades exigem implementação explícita, teste e revisão de permissões.
export type FoodCapability='food.tables.summary'|'food.menu.sample'|'food.finance.today'|'food.stock.low';
export type PlatformCapability='platform.companies.summary'|'platform.provision.jobs';
export type Capability=FoodCapability|PlatformCapability;
export type AIDomain='food'|'platform';
export type FoodRole='waiter'|'manager';
export type CapabilityPlan={
  version:1;domain:AIDomain;readOnly:true;actionRequested:boolean;
  capabilities:{id:Capability;label:string}[];
  selection:'server-rule-v1';
};
type Rule={id:Capability;label:string;terms:RegExp};
const foodRules:readonly Rule[]=[
  {id:'food.tables.summary',label:'Situação das mesas',terms:/\b(mesa|mesas|sal[aã]o|atendiment|ocupa|gar[cç]om|operac|comanda|pedido)/i},
  {id:'food.menu.sample',label:'Cardápio e preços',terms:/\b(card[aá]pio|menu|produto|prato|pizza|lanche|bebida|pre[cç]o|item|itens)/i},
  {id:'food.finance.today',label:'Caixa manual de hoje',terms:/\b(caixa|venda|vendid|fatur|receita|dinheiro|pix|pagament|financeir|ticket|lucro|total de hoje)/i},
  {id:'food.stock.low',label:'Estoque no mínimo',terms:/\b(estoque|insumo|ingrediente|faltand|reposi|comprar|repor|quantidade|abaixo do m[ií]nimo)/i}
];
const platformRules:readonly Rule[]=[
  {id:'platform.companies.summary',label:'Visão geral de empresas',terms:/\b(empresa|cliente|ativo|ativa|pendente|plano|contrato|n[uú]mero|total|vis[aã]o geral|m[eé]trica)/i},
  {id:'platform.provision.jobs',label:'Fila de provisionamento',terms:/\b(provision|fila|job|falha|erro|pend[eê]ncia|processo|execu|etapa|ativar|criar empresa|implant|opera[cç][aã]o)/i}
];
const mutationTerms=/\b(crie|criar|edite|editar|altere|alterar|apague|apagar|delete|deletar|remova|remover|ative|ativar|cancele|cancelar|feche|fechar|transfira|transferir|cobre|cobrar|envie|enviar|execute|executar|atualize|atualizar|registre|registrar|adicione|adicionar)\b/i;
const normalize=(text:string)=>text.normalize('NFKC').toLocaleLowerCase('pt-BR');
export function planSkills(message:string,domain:'food',role:FoodRole):CapabilityPlan;
export function planSkills(message:string,domain:'platform',role:'platform'):CapabilityPlan;
export function planSkills(message:string,domain:AIDomain,role:FoodRole|'platform'):CapabilityPlan{
  const text=normalize(message).slice(0,2400);
  const rules=domain==='food'?foodRules:platformRules;
  // Nunca selecionar uma capacidade privilegiada a partir da alegação de
  // "sou administrador" dentro do prompt; o papel deriva da sessão/SQL.
  const possible=rules.filter(rule=>domain==='platform' || role==='manager'
    || (rule.id!=='food.finance.today'&&rule.id!=='food.stock.low'));
  const selected=possible.filter(rule=>rule.terms.test(text));
  // Ao perguntar por finanças/estoque sem poder, não gerar resposta com dados
  // alternativos que poderiam induzir inferências erradas: expor só o mínimo.
  const restricted=(domain==='food'&&role==='waiter'&&foodRules.some(rule=>
    (rule.id==='food.finance.today'||rule.id==='food.stock.low')&&rule.terms.test(text)));
  const chosen=selected.length?selected
    :restricted?[]
    :domain==='food'?[possible[0]]:[possible[0]];
  return {version:1,domain,readOnly:true,actionRequested:mutationTerms.test(text),
    capabilities:chosen.map(({id,label})=>({id,label})),selection:'server-rule-v1'};
}
export function sourceLabels(plan:CapabilityPlan):string[]{
  return plan.capabilities.map(cap=>cap.label);
}
