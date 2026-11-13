import type { ReactNode } from 'react';

export type IconName = 'grid' | 'layers' | 'users' | 'building' | 'briefcase' | 'wallet' | 'package' | 'activity' | 'monitor' | 'shield' | 'chart' | 'settings' | 'search' | 'menu' | 'moon' | 'sun' | 'arrow' | 'logout' | 'person' | 'sparkle';
const iconPaths: Record<IconName, ReactNode> = {
  sparkle:<><path d="m12 2 2.8 7.2L22 12l-7.2 2.8L12 22l-2.8-7.2L2 12l7.2-2.8L12 2Z"/><path d="m19 2 1.1 2.2L22 5l-1.9 1-1.1 2-1-2-2-1 2-1 1-2Z"/></>,
  grid:<><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
  layers:<><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/></>,
  users:<><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6M17 14a5 5 0 0 1 4 5v1"/></>,
  building:<><rect x="4" y="3" width="16" height="18" rx="1"/><path d="M8 7h2M14 7h2M8 11h2M14 11h2M10 21v-5h4v5"/></>,
  briefcase:<><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18"/></>,
  wallet:<><rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 9h18M16 14h2"/></>,
  package:<><path d="m12 3 9 5-9 5-9-5 9-5ZM3 8v9l9 4 9-4V8M12 13v8"/></>,
  activity:<><path d="M3 12h4l3-7 4 14 3-7h4"/></>,
  monitor:<><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></>,
  shield:<><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></>,
  chart:<><path d="M4 20V4M4 20h17M8 16v-4M12 16V8M16 16v-6M20 16V5"/></>,
  settings:<><circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1l1.7-1.4-1.8-3.1-2.1.7a7 7 0 0 0-1.7-1L14.6 4h-3.4l-.4 2.2a7 7 0 0 0-1.7 1L7 6.5 5.2 9.6 7 11a7 7 0 0 0 0 2l-1.8 1.4L7 17.5l2.1-.7a7 7 0 0 0 1.7 1l.4 2.2h3.4l.4-2.2a7 7 0 0 0 1.7-1l2.1.7 1.8-3.1-1.7-1.4a7 7 0 0 0 .1-1Z"/></>,
  search:<><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></>,
  menu:<><path d="M4 7h16M4 12h16M4 17h16"/></>,
  moon:<><path d="M20 15A8 8 0 0 1 9 4a8 8 0 1 0 11 11Z"/></>,
  sun:<><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></>,
  arrow:<><path d="M5 12h14m-6-6 6 6-6 6"/></>,
  logout:<><path d="M10 4H5v16h5M14 8l4 4-4 4M8 12h10"/></>,
  person:<><circle cx="12" cy="8.2" r="3.4"/><path d="M5.8 19.6c1.2-2.8 3.5-4.2 6.2-4.2s5 1.4 6.2 4.2"/></>,
};
export function Icon({ name }: {name: IconName}) { return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{iconPaths[name]}</svg>; }
export const navigation: {label: string; icon: IconName; items: {label: string; icon: IconName; href?: string}[]}[] = [
  {label:'Visão geral',icon:'grid',items:[{label:'Dashboard',icon:'grid',href:'/app'}]},
  {label:'Clientes',icon:'users',items:[{label:'Empresas',icon:'building',href:'/app/empresas'}, {label:'Proprietários e usuários',icon:'users'}, {label:'Convites',icon:'users'}]},
  {label:'Comercial',icon:'briefcase',items:[{label:'Produtos e módulos',icon:'layers',href:'/app/ecossistemas'}, {label:'Planos',icon:'package',href:'/app/planos'}, {label:'Assinaturas',icon:'briefcase',href:'/app/assinaturas'}, {label:'CRM',icon:'users'}]},
  {label:'Financeiro',icon:'wallet',items:[{label:'Receita e cobranças',icon:'wallet'}, {label:'Transações',icon:'chart'}, {label:'Inadimplência',icon:'activity'}]},
  {label:'Atendimento',icon:'users',items:[{label:'Suporte',icon:'users'}, {label:'Comunicados',icon:'activity'}]},
  {label:'Operações',icon:'activity',items:[{label:'Centro de operações',icon:'activity',href:'/app/operacoes'}, {label:'Planora AI',icon:'sparkle',href:'/app/ai'}, {label:'Automações',icon:'activity'}, {label:'Logs e auditoria',icon:'chart'}]},
  {label:'Administração',icon:'settings',items:[{label:'Equipe interna',icon:'users'}, {label:'Segurança',icon:'shield',href:'/app/seguranca'}, {label:'Minhas sessões',icon:'monitor',href:'/app/sessoes'}, {label:'Integrações',icon:'layers'}, {label:'Configurações',icon:'settings'}]},
];
