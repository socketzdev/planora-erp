// Source of truth for the three initial commercial tiers.
// After schema v15 migration, billing_plans holds the editable versions.
export const PLAN_CATALOG = Object.freeze([
  Object.freeze({
    code: 'core', name: 'Core', monthlyCents: 7990, annualCents: 79900,
    maxUsers: 4, maxTerminals: 1, locations: 1,
    features: ['Mesas e comandas', 'Caixa manual e turnos', 'Impressão de comandas',
      'Equipe com permissões', 'Relatórios essenciais', 'Pedidos sem comissão da plataforma'],
    releaseState: 'planned_food',
  }),
  Object.freeze({
    code: 'pro', name: 'Pro', monthlyCents: 14990, annualCents: 149900,
    maxUsers: 15, maxTerminals: 3, locations: 1,
    features: ['Tudo do Core', 'Gestão de estoque', 'Relatórios avançados',
      'Clientes e CRM', 'Automação de rotinas', 'Suporte prioritário'],
    releaseState: 'planned_food',
  }),
  Object.freeze({
    code: 'prime', name: 'Prime', monthlyCents: 24990, annualCents: 249900,
    maxUsers: 40, maxTerminals: 8, locations: 1,
    features: ['Tudo do Pro', 'Análises gerenciais ampliadas',
      'Automação avançada', 'Integrações sob disponibilidade',
      'Auditoria estendida', 'Atendimento prioritário ampliado'],
    releaseState: 'planned_food',
  }),
])

