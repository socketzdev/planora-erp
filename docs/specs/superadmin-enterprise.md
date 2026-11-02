# PLANORA — SUPERADMIN ENTERPRISE
## Especificação completa do painel central de administração

**Projeto:** Planora ERP SaaS  
**Sistema:** SuperAdmin  
**Arquitetura:** Multi-Tenant, Multiempresa, Multinicho e Modular  
**Objetivo:** Administração centralizada de toda a plataforma Planora.

---

# 1. VISÃO GERAL DO SUPERADMIN

O SuperAdmin será a central administrativa de todo o ecossistema Planora.

Ele deverá permitir o gerenciamento completo de clientes, empresas, estabelecimentos, planos, assinaturas, pagamentos, módulos, ecossistemas, integrações, operadores internos, segurança, infraestrutura e operações comerciais.

O SuperAdmin não será um ERP utilizado para vender produtos, atender mesas ou realizar agendamentos.

Essas atividades pertencem aos ambientes dos clientes.

O SuperAdmin será responsável por configurar, supervisionar, controlar e monitorar todos esses ambientes.

### Princípios fundamentais

- Uma única plataforma central.
- Ecossistemas organizados por segmento de mercado.
- Núcleo tecnológico compartilhado.
- Isolamento seguro entre clientes.
- Administração multiempresa.
- Permissões granulares.
- Recursos liberados conforme assinatura.
- Controle centralizado de módulos.
- Auditoria completa de operações administrativas.
- Arquitetura escalável e extensível.
- Design moderno, profissional e responsivo.
- Processos críticos protegidos por autenticação e aprovações.

# 2. ECOSSISTEMAS PLANORA

O Planora será organizado em grandes ecossistemas de negócios.

Cada ecossistema terá seus segmentos, recursos específicos, configurações iniciais, módulos disponíveis e indicadores administrativos.

Não deverão existir sistemas independentes duplicados para cada nicho.

Todos os ecossistemas compartilharão um núcleo principal, com especializações por segmento.

## 2.1. Planora Food — Alimentação e gastronomia

**Segmentos:**
- Restaurantes.
- Pizzarias.
- Hamburguerias.
- Restaurantes japoneses.
- Pastelarias.
- Cafeterias.
- Padarias.
- Bares.
- Lanchonetes.
- Sorveterias.
- Açaiterias.
- Confeitarias.
- Churrascarias.
- Food trucks.
- Dark kitchens.
- Operações de delivery.
- Outros estabelecimentos alimentícios.

**Módulos compartilhados:**
- PDV.
- Pedidos.
- Mesas e comandas.
- Cardápios.
- Produtos.
- Adicionais e modificadores.
- Combos.
- Estoque.
- Fichas técnicas.
- Delivery.
- Retirada.
- Reservas.
- Clientes e fidelização.
- Financeiro.
- Impressão de pedidos.
- Relatórios operacionais.
- Integrações.

**Especializações:**
- Pizzarias: tamanhos, sabores, bordas, divisão de sabores e regras de preço.
- Restaurantes: mesas, comandas e atendimento presencial.
- Restaurantes japoneses: combinados, peças, porções e modalidades específicas de atendimento.
- Hamburguerias: montagem de lanches, adicionais e combos.
- Pastelarias: personalização de recheios e adicionais.
- Cafeterias: variações, tamanhos e personalização de bebidas.
- Bares: comandas, mesas e controle de consumo.

**Páginas do SuperAdmin Food:**
1. Dashboard Planora Food.
2. Empresas Food.
3. Estabelecimentos Food.
4. Segmentos alimentícios.
5. Cadastro e configuração de segmentos.
6. Módulos Food.
7. Funcionalidades por segmento.
8. Modelos iniciais de configuração.
9. Planos compatíveis.
10. Recursos e limites.
11. Integrações Food.
12. Relatórios agregados.
13. Monitoramento de uso.
14. Incidentes por segmento.
15. Configurações globais do Food.

O administrador deverá conseguir visualizar dados agregados e autorizados de cada segmento, como número de estabelecimentos, assinaturas, adoção de módulos e indicadores de utilização.

## 2.2. Planora Beauty — Beleza e bem-estar

**Segmentos:**
- Barbearias.
- Salões de beleza.
- Esmalterias.
- Clínicas de estética.
- Spas.
- Estúdios de maquiagem.
- Estabelecimentos de serviços de beleza.

**Módulos:**
- Agendamentos.
- Agenda por profissional.
- Catálogo de serviços.
- Pacotes.
- Comissões.
- Clientes.
- Fidelização.
- Produtos.
- Estoque.
- Caixa.
- Financeiro.
- Relatórios.

**Páginas administrativas:**
- Dashboard Beauty.
- Empresas Beauty.
- Segmentos Beauty.
- Módulos e recursos.
- Configurações iniciais.
- Planos e limites.
- Integrações.
- Indicadores.
- Monitoramento.

## 2.3. Planora Retail — Comércio e varejo

**Segmentos:**
- Lojas de roupas.
- Calçados.
- Eletrônicos.
- Acessórios.
- Mercados.
- Minimercados.
- Conveniências.
- Papelarias.
- Lojas de móveis.
- Comércio especializado.
- Lojas em geral.

**Módulos:**
- PDV.
- Estoque.
- Grade de produtos.
- Tamanhos e cores.
- Código de barras.
- Compras.
- Vendas.
- Fornecedores.
- Promoções.
- Fiscal.
- Financeiro.
- CRM.
- Relatórios.
- Integrações com comércio eletrônico.

**Páginas administrativas:**
- Dashboard Retail.
- Empresas Retail.
- Segmentos comerciais.
- Catálogo de módulos.
- Modelos de operação.
- Integrações.
- Planos.
- Limites.
- Monitoramento.

## 2.4. Planora Imob — Mercado imobiliário

**Segmentos:**
- Imobiliárias.
- Corretores.
- Administradoras de imóveis.
- Locação de imóveis.
- Compra e venda.
- Gestão de propriedades.

**Módulos:**
- Cadastro de imóveis.
- Proprietários.
- Clientes.
- CRM imobiliário.
- Funil de negociação.
- Contratos.
- Visitas.
- Comissões.
- Locação.
- Financeiro.
- Documentos.
- Relatórios.

**Páginas administrativas:**
- Dashboard Imob.
- Empresas imobiliárias.
- Segmentos.
- Módulos.
- Modelos iniciais.
- Integrações.
- Planos.
- Limites.
- Indicadores.

## 2.5. Planora Services — Prestadores de serviços

**Segmentos:**
- Assistências técnicas.
- Oficinas.
- Consultorias.
- Manutenção.
- Serviços profissionais.
- Serviços domiciliares.
- Empresas de instalação.
- Outros prestadores.

**Módulos:**
- Ordens de serviço.
- Agendamentos.
- Clientes.
- Orçamentos.
- Contratos.
- Equipes.
- Técnicos.
- Estoque de peças.
- Financeiro.
- CRM.
- Relatórios.

**Páginas administrativas:**
- Dashboard Services.
- Empresas Services.
- Segmentos.
- Módulos.
- Modelos de operação.
- Planos.
- Integrações.
- Monitoramento.

## 2.6. Administração dos ecossistemas

O SuperAdmin poderá:

- Criar novos ecossistemas.
- Adicionar novos segmentos.
- Editar nomes e descrições.
- Definir identidade visual por ecossistema.
- Configurar ícones e categorias.
- Definir módulos disponíveis.
- Criar modelos de configuração por segmento.
- Vincular planos.
- Estabelecer limites.
- Configurar recursos experimentais.
- Publicar novas funcionalidades.
- Descontinuar segmentos com migração planejada.
- Monitorar uso e adoção.

Uma conta cliente poderá possuir empresas de ecossistemas diferentes, conforme suas permissões e assinatura.

# 3. DASHBOARD GLOBAL DO SUPERADMIN

A página inicial exibirá uma visão consolidada de toda a plataforma.

### Indicadores comerciais
- Receita recorrente mensal (MRR).
- Receita recorrente anual (ARR).
- Receita recebida.
- Receita prevista.
- Crescimento mensal.
- Churn de clientes.
- Churn de receita.
- LTV.
- CAC.
- Receita por plano.
- Receita por ecossistema.
- Taxa de conversão de testes.

### Indicadores de clientes
- Total de contas.
- Contas ativas.
- Contas suspensas.
- Contas em teste.
- Novos clientes.
- Cancelamentos.
- Empresas e filiais.
- Estabelecimentos por segmento.
- Distribuição geográfica.

### Indicadores operacionais
- Usuários ativos.
- Utilização dos módulos.
- Operações processadas.
- Requisições de API.
- Consumo de armazenamento.
- Automações executadas.
- Consumo de IA.
- Integrações utilizadas.

### Indicadores técnicos
- Disponibilidade da plataforma.
- Latência.
- Erros de API.
- Filas de processamento.
- Saúde dos bancos.
- Armazenamento.
- Estado dos backups.
- Incidentes ativos.
- Eventos de segurança.

### Visualizações
- Receita por período.
- Crescimento de clientes.
- Distribuição de planos.
- Receita por ecossistema.
- Segmentos com maior adoção.
- Cancelamentos.
- Mapa de clientes.
- Consumo de recursos.
- Saúde dos serviços.
- Atividades administrativas recentes.

Todos os gráficos deverão ter filtros de período, plano, ecossistema, segmento e status, quando aplicável.

**Importante:** faturamento das empresas clientes não poderá ser confundido com a receita do próprio Planora.

# 4. CLIENTES E CONTAS SAAS

**Páginas:**
1. Todos os clientes.
2. Novo cliente.
3. Perfil 360°.
4. Clientes ativos.
5. Clientes em teste.
6. Clientes inadimplentes.
7. Clientes suspensos.
8. Clientes cancelados.
9. Clientes arquivados.
10. Solicitações de exclusão.
11. Importação de clientes.
12. Histórico de alterações.

### Perfil 360° do cliente

Deverá apresentar:

- Identificação.
- Dados cadastrais.
- Responsáveis.
- Contatos.
- Plano contratado.
- Assinatura.
- Cobranças.
- Empresas vinculadas.
- Estabelecimentos.
- Usuários.
- Módulos disponíveis.
- Consumo de recursos.
- Integrações.
- Tickets de suporte.
- Incidentes.
- Histórico de atividades.
- Auditoria.
- Observações administrativas.

### Ações administrativas
- Criar cliente.
- Editar cadastro.
- Ativar conta.
- Suspender conta.
- Reativar conta.
- Alterar plano.
- Aplicar exceções autorizadas.
- Consultar histórico.
- Iniciar encerramento.
- Exportar dados mediante autorização.
- Registrar bloqueios e justificativas.

# 5. TENANTS, EMPRESAS E FILIAIS

O SuperAdmin precisará diferenciar claramente:

**Tenant:** ambiente isolado de uma conta SaaS.

**Empresa:** organização vinculada ao tenant.

**Filial:** unidade da empresa.

**Estabelecimento:** ponto operacional, físico ou virtual.

### Páginas
1. Diretório de tenants.
2. Provisionamento.
3. Tenants ativos.
4. Tenants suspensos.
5. Empresas.
6. Filiais.
7. Estabelecimentos.
8. Domínios e subdomínios.
9. Recursos por tenant.
10. Saúde dos ambientes.
11. Migrações.
12. Exportações.
13. Recuperação.
14. Diagnóstico técnico.

### Funções
- Provisionamento automatizado.
- Identificadores únicos.
- Isolamento de dados.
- Controle de armazenamento.
- Limites de utilização.
- Monitoramento individual.
- Suspensão controlada.
- Políticas de retenção.
- Recuperação autorizada.
- Registro de alterações.

O servidor deverá validar o tenant e as permissões em todas as operações, inclusive nas APIs, relatórios, filas e arquivos.

# 6. PLANOS E PRECIFICAÇÃO

### Páginas
- Todos os planos.
- Criar plano.
- Editar plano.
- Versões de planos.
- Preços.
- Comparador de planos.
- Módulos incluídos.
- Limites e cotas.
- Complementos pagos.
- Planos por ecossistema.
- Planos personalizados.
- Planos antigos.
- Regras de elegibilidade.

### Funcionalidades
- Preço mensal.
- Preço anual.
- Outras periodicidades.
- Descontos.
- Pacotes por segmento.
- Planos multiempresa.
- Cobrança por estabelecimento.
- Cobrança por usuário.
- Cobrança por consumo.
- Complementos opcionais.
- Teste gratuito.
- Períodos de carência.
- Preços personalizados.
- Histórico de alterações.
- Simulação de upgrade.
- Simulação de downgrade.
- Regras de prorrateamento.

Os planos definirão os recursos contratados, mas nunca concederão automaticamente privilégios administrativos.

# 7. ASSINATURAS

### Páginas
- Todas as assinaturas.
- Assinaturas ativas.
- Períodos de teste.
- Renovações.
- Assinaturas pendentes.
- Inadimplentes.
- Suspensas.
- Canceladas.
- Reativações.
- Alterações de plano.
- Histórico de contratos.

### Funcionalidades
- Criar assinatura.
- Alterar plano.
- Programar renovação.
- Programar cancelamento.
- Reativar assinatura.
- Aplicar descontos.
- Conceder dias extras.
- Configurar carência.
- Controlar cobranças.
- Gerenciar tentativas de recuperação.
- Registrar motivos de cancelamento.
- Visualizar histórico completo.

# 8. FINANCEIRO DA PLATAFORMA

Esse módulo controla exclusivamente as finanças administrativas do Planora.

### Páginas
- Dashboard financeiro.
- Receita.
- Contas a receber.
- Contas a pagar.
- Cobranças.
- Faturas.
- Pagamentos.
- Inadimplência.
- Reembolsos.
- Disputas.
- Conciliação.
- Fluxo de caixa.
- Despesas.
- Projeções.
- Relatórios.
- Documentos fiscais da plataforma.

### Funcionalidades
- Monitoramento de recebimentos.
- Controle de despesas.
- Identificação de pagamentos atrasados.
- Reembolsos autorizados.
- Conciliação financeira.
- Relatórios por período.
- Projeção de receitas.
- Taxas de gateways.
- Fechamento financeiro.
- Exportações contábeis.

# 9. GATEWAYS E PAGAMENTOS

### Integração inicial: Asaas

**Páginas:**
- Configuração Asaas.
- Credenciais.
- Ambientes de teste e produção.
- Clientes sincronizados.
- Assinaturas sincronizadas.
- Cobranças.
- Pix.
- Boletos.
- Cartões.
- Pagamentos.
- Reembolsos.
- Webhooks.
- Falhas de sincronização.
- Conciliação.
- Histórico de eventos.

### Recursos obrigatórios
- Credenciais protegidas.
- Validação de eventos.
- Processamento idempotente.
- Prevenção de duplicidade.
- Retentativas controladas.
- Identificação de divergências.
- Logs técnicos.
- Monitoramento de erros.
- Controle de permissões.
- Auditoria de alterações.

O sistema deverá permitir adicionar outros gateways futuramente por meio de integrações modulares.

# 10. CATÁLOGO GLOBAL DE MÓDULOS

### Páginas
- Todos os módulos.
- Criar módulo.
- Editar módulo.
- Categorias de módulos.
- Dependências.
- Versões.
- Compatibilidade.
- Módulos por ecossistema.
- Módulos por plano.
- Complementos.
- Módulos experimentais.
- Uso dos módulos.
- Erros dos módulos.

### Módulos principais
- PDV.
- Vendas.
- Compras.
- Estoque.
- Financeiro.
- CRM.
- Agendamentos.
- Restaurante e comandas.
- Delivery.
- Fiscal.
- Ordens de serviço.
- Gestão imobiliária.
- Relatórios.
- Automação.
- Integrações.
- Inteligência artificial.

O SuperAdmin terá controle sobre a disponibilidade comercial e técnica de cada módulo, preservando as permissões internas das empresas.

# 11. FUNCIONALIDADES E FEATURE FLAGS

Uma central independente permitirá gerenciar funcionalidades específicas sem necessariamente alterar um plano inteiro.

### Páginas
- Todas as funcionalidades.
- Feature flags.
- Funcionalidades experimentais.
- Testes controlados.
- Lançamentos graduais.
- Histórico de alterações.
- Dependências.
- Compatibilidade.

### Recursos
- Ativar por ecossistema.
- Ativar por segmento.
- Ativar por plano.
- Ativar por tenant.
- Liberar para grupos de teste.
- Configurar percentuais de rollout.
- Monitorar falhas.
- Reverter lançamentos.
- Programar disponibilidade.

A liberação de um recurso no catálogo não deverá ignorar validações de autorização do backend.

# 12. LIMITES, COTAS E MEDIÇÃO DE USO

### Páginas
- Limites globais.
- Limites por plano.
- Limites por ecossistema.
- Limites por tenant.
- Medição de consumo.
- Exceções.
- Alertas de consumo.
- Histórico de limites.

### Recursos controlados
- Empresas.
- Filiais.
- Estabelecimentos.
- Usuários.
- Terminais de PDV.
- Produtos.
- Armazenamento.
- Integrações.
- Requisições de API.
- Automações.
- Créditos de IA.
- Recursos premium.

As regras deverão ser validadas no servidor, de maneira consistente e auditável.

# 13. ONBOARDING E PROVISIONAMENTO

### Páginas
- Fluxos de cadastro.
- Modelos de onboarding.
- Etapas de ativação.
- Provisionamentos.
- Configurações iniciais.
- Importações.
- Erros de onboarding.
- Taxa de conclusão.

### Funcionalidades
- Criar ambiente do cliente.
- Selecionar ecossistema.
- Selecionar segmento.
- Criar empresa inicial.
- Configurar módulos.
- Aplicar limites do plano.
- Inicializar permissões.
- Preparar modelos iniciais.
- Validar provisionamento.
- Registrar falhas.
- Permitir retomada segura.

Exemplo: ao contratar o Planora Food para uma pizzaria, o provisionamento poderá preparar automaticamente a estrutura de cardápio, PDV, pedidos e configurações de pizzas.

# 14. OPERADORES INTERNOS E PERMISSÕES

### Páginas
- Equipe Planora.
- Administradores.
- Convites.
- Cargos.
- Permissões.
- Grupos.
- Sessões.
- Dispositivos.
- Políticas de acesso.
- Aprovações administrativas.
- Histórico de autenticação.

### Perfis sugeridos
- Root SuperAdmin.
- Administrador da Plataforma.
- Administrador Financeiro.
- Administrador Comercial.
- Administrador Técnico.
- Operador de Suporte.
- Analista de Segurança.
- Gestor de Produto.
- Auditor.

### Segurança
- Controle de acesso baseado em funções.
- Permissões granulares.
- Escopos por área.
- Princípio do menor privilégio.
- MFA obrigatório para administradores.
- Autenticação reforçada em operações críticas.
- Aprovação dupla quando necessário.
- Sessões revogáveis.
- Logs de auditoria.
- Acesso temporário com expiração.

A conta Root deve ser reservada para recuperação e operações extraordinárias, não para uso cotidiano.

# 15. SUPORTE E ATENDIMENTO

### Páginas
- Dashboard de suporte.
- Todos os tickets.
- Tickets abertos.
- Tickets em andamento.
- Tickets críticos.
- Tickets resolvidos.
- Clientes atendidos.
- Equipe de suporte.
- Categorias.
- Prioridades.
- SLA.
- Base de conhecimento.
- Respostas prontas.
- Histórico de atendimento.

### Funcionalidades
- Atribuir atendentes.
- Definir prioridades.
- Classificar incidentes.
- Registrar interações.
- Anexar arquivos.
- Escalonar chamados.
- Monitorar prazos.
- Gerar relatórios de desempenho.
- Relacionar chamados a clientes, módulos e incidentes.

Acesso técnico aos dados de clientes deverá exigir autorização, justificativa, escopo definido e auditoria.

# 16. CRM COMERCIAL DO PLANORA

Este CRM será utilizado pela própria equipe Planora.

### Páginas
- Leads.
- Prospects.
- Empresas interessadas.
- Funil comercial.
- Oportunidades.
- Propostas.
- Demonstrações.
- Contatos.
- Atividades.
- Conversões.
- Histórico comercial.
- Relatórios.

### Funcionalidades
- Captura de leads.
- Qualificação.
- Segmentação por ecossistema.
- Atribuição de vendedores.
- Propostas comerciais.
- Histórico de negociações.
- Conversão em cliente.
- Automação de acompanhamento.
- Indicadores comerciais.

# 17. CUPONS, PROMOÇÕES E CAMPANHAS

### Páginas
- Cupons.
- Campanhas.
- Descontos.
- Promoções por plano.
- Promoções por ecossistema.
- Ofertas temporárias.
- Indicações.
- Histórico de utilização.

### Funcionalidades
- Descontos percentuais e fixos.
- Data de validade.
- Limite de utilização.
- Elegibilidade por plano.
- Elegibilidade por segmento.
- Cupom individual.
- Cupom de primeira assinatura.
- Regras de combinação de promoções.
- Indicadores de conversão.

# 18. NOTIFICAÇÕES E COMUNICAÇÕES

### Páginas
- Central de notificações.
- Templates de e-mail.
- Templates de mensagens.
- Notificações internas.
- Campanhas de comunicação.
- Eventos automatizados.
- Histórico de envios.
- Entregabilidade.
- Preferências de comunicação.

### Eventos
- Boas-vindas.
- Ativação de conta.
- Vencimento de assinatura.
- Pagamento confirmado.
- Falha de cobrança.
- Suspensão.
- Renovação.
- Alteração de plano.
- Manutenção programada.
- Alertas de segurança.
- Novas funcionalidades.

Comunicações transacionais deverão ser separadas das promocionais, respeitando preferências e bases legais aplicáveis.

# 19. INTEGRAÇÕES E CONECTORES

### Páginas
- Catálogo de integrações.
- Integrações disponíveis.
- Integrações instaladas.
- Integrações por ecossistema.
- Configurações globais.
- Credenciais.
- Webhooks.
- Sincronizações.
- Falhas.
- Logs.
- Saúde das integrações.

### Categorias
- Pagamentos.
- Fiscal.
- Mensageria.
- Delivery.
- Comércio eletrônico.
- Automação.
- Armazenamento.
- Inteligência artificial.
- Contabilidade.
- Serviços externos.

Cada integração deverá ter configurações específicas por escopo: plataforma, tenant ou empresa, quando aplicável.

# 20. API E PLATAFORMA PARA DESENVOLVEDORES

### Páginas
- Dashboard de API.
- Aplicações.
- Clientes de API.
- Credenciais.
- Escopos.
- Webhooks.
- Eventos.
- Rate limits.
- Logs de requisições.
- Documentação.
- Versões.
- Depreciações.
- Ambiente de testes.

### Funcionalidades
- Criar aplicações.
- Conceder escopos limitados.
- Revogar credenciais.
- Monitorar consumo.
- Controlar limites.
- Visualizar falhas.
- Controlar versões.
- Administrar integrações externas.

# 21. INTELIGÊNCIA ARTIFICIAL

Caso o Planora disponibilize recursos de IA, eles deverão possuir administração própria.

### Páginas
- Dashboard de IA.
- Provedores.
- Modelos.
- Funcionalidades de IA.
- Agentes e assistentes.
- Consumo de tokens.
- Custos.
- Limites.
- Cotas por plano.
- Logs operacionais.
- Falhas.
- Políticas de uso.
- Avaliações de qualidade.

### Funcionalidades
- Selecionar provedores.
- Configurar modelos permitidos.
- Definir cotas.
- Controlar custos.
- Configurar limites de requisições.
- Monitorar latência.
- Definir recursos disponíveis por ecossistema.
- Desabilitar funcionalidades problemáticas.
- Controlar acesso a dados por tenant.
- Proteger informações sensíveis.

# 22. AUTOMAÇÕES E PROCESSAMENTO ASSÍNCRONO

### Páginas
- Automações globais.
- Jobs.
- Filas.
- Agendamentos.
- Tarefas recorrentes.
- Execuções.
- Falhas.
- Tentativas.
- Dead-letter queues.
- Histórico.

### Funcionalidades
- Monitoramento de execução.
- Retentativas controladas.
- Identificação de falhas.
- Cancelamento autorizado.
- Reprocessamento seguro.
- Limites de concorrência.
- Alertas.
- Rastreamento de dependências.

# 23. INFRAESTRUTURA E MONITORAMENTO

### Páginas
- Visão geral da infraestrutura.
- Ambientes.
- Aplicações e serviços.
- Servidores.
- Bancos de dados.
- Armazenamento.
- Cache.
- Filas.
- Processos.
- Requisições.
- Disponibilidade.
- Latência.
- Erros.
- Incidentes.
- Capacidade.
- Custos técnicos.

### Funcionalidades
- Monitorar saúde da plataforma.
- Detectar degradação.
- Configurar alertas.
- Consultar métricas.
- Identificar gargalos.
- Monitorar consumo por tenant.
- Visualizar dependências.
- Consultar custos de infraestrutura.
- Acompanhar incidentes.

Operações sobre serviços de produção deverão exigir permissões técnicas específicas.

# 24. BACKUP E RECUPERAÇÃO

### Páginas
- Dashboard de backups.
- Políticas.
- Execuções.
- Backups concluídos.
- Backups com falha.
- Testes de restauração.
- Recuperação.
- Retenção.
- Relatórios.

### Funcionalidades
- Backups programados.
- Cópias criptografadas.
- Monitoramento de sucesso.
- Retenção configurável.
- Proteção contra exclusão indevida.
- Recuperação por ambiente.
- Recuperação por tenant quando suportada.
- Testes periódicos.
- Procedimentos de desastre.
- Registro de responsáveis.

# 25. SEGURANÇA CENTRAL

### Páginas
- Dashboard de segurança.
- Políticas.
- Administradores.
- Autenticação.
- MFA.
- Sessões.
- Dispositivos.
- Eventos suspeitos.
- Tentativas de login.
- Bloqueios.
- Incidentes.
- Revisões de acesso.
- Segredos e credenciais.
- Auditoria.

### Funcionalidades
- MFA obrigatório.
- Controle de sessões.
- Revogação de dispositivos.
- Detecção de comportamentos suspeitos.
- Limites de tentativas.
- Alertas de autenticação.
- Revisões periódicas de permissões.
- Rotação de credenciais.
- Segregação de funções.
- Proteção de operações críticas.

# 26. AUDITORIA GLOBAL

Toda operação administrativa relevante deverá ser rastreável.

### Páginas
- Todos os eventos.
- Alterações de clientes.
- Alterações de planos.
- Alterações de permissões.
- Eventos financeiros.
- Alterações técnicas.
- Acessos administrativos.
- Exportações.
- Operações críticas.
- Investigações.

### Dados dos registros
- Identificador do evento.
- Data e hora.
- Operador.
- Tipo da ação.
- Entidade afetada.
- Tenant afetado.
- Origem.
- Resultado.
- Justificativa.
- Identificador de correlação.
- Aprovação, quando exigida.

Os logs deverão ser protegidos contra alterações não autorizadas e seguir políticas de retenção.

# 27. PRIVACIDADE, LGPD E GOVERNANÇA

### Páginas
- Central de privacidade.
- Políticas.
- Solicitações de titulares.
- Exportação de dados.
- Eliminação de dados.
- Retenção.
- Consentimentos, quando aplicável.
- Incidentes de privacidade.
- Registros de tratamento.
- Fornecedores e subprocessadores.

### Funcionalidades
- Registrar solicitações.
- Verificar legitimidade.
- Gerenciar prazos.
- Controlar exportações.
- Aplicar políticas de retenção.
- Registrar exclusões.
- Administrar acessos sensíveis.
- Manter evidências de atendimento.

O tratamento de dados deve considerar os papéis do Planora e dos clientes como agentes de tratamento, conforme cada operação.

# 28. DOCUMENTOS FISCAIS E CONFIGURAÇÕES BRASILEIRAS

O SuperAdmin precisará administrar as capacidades fiscais oferecidas pela plataforma, sem substituir a responsabilidade tributária das empresas clientes.

### Páginas
- Integrações fiscais.
- Provedores.
- Disponibilidade por município e estado.
- Tipos de documento.
- Configurações globais.
- Ambientes de homologação.
- Eventos.
- Falhas.
- Atualizações.
- Relatórios técnicos.

### Capacidades possíveis
- NF-e.
- NFC-e.
- NFS-e.
- Gestão de provedores fiscais.
- Certificados digitais por empresa.
- Monitoramento de emissão.
- Eventos de autorização e rejeição.
- Disponibilidade regional.

As regras fiscais devem ser implementadas conforme a legislação e os provedores efetivamente suportados.

# 29. RELATÓRIOS E BUSINESS INTELLIGENCE

### Páginas
- Central de relatórios.
- Relatórios comerciais.
- Relatórios financeiros.
- Relatórios de assinaturas.
- Relatórios por ecossistema.
- Relatórios por segmento.
- Relatórios de módulos.
- Relatórios de uso.
- Relatórios de suporte.
- Relatórios de segurança.
- Relatórios técnicos.
- Relatórios personalizados.

### Funcionalidades
- Filtros avançados.
- Comparação entre períodos.
- Agendamento de relatórios.
- Exportação CSV e Excel.
- Exportação PDF.
- Visualização gráfica.
- Agrupamentos.
- Métricas padronizadas.
- Permissões por relatório.

# 30. CONFIGURAÇÕES GLOBAIS

### Páginas
- Dados da plataforma.
- Marca e identidade.
- Domínios.
- Idiomas.
- Moedas.
- Fusos horários.
- Formatos regionais.
- Configurações comerciais.
- Configurações de assinatura.
- Políticas de acesso.
- E-mails.
- Serviços externos.
- Integrações.
- Limites globais.
- Manutenção.
- Preferências administrativas.

Alterações sensíveis deverão ter histórico, validação e, quando possível, capacidade de reversão.

# 31. STATUS, MANUTENÇÃO E INCIDENTES

### Páginas
- Status da plataforma.
- Incidentes ativos.
- Histórico de incidentes.
- Manutenções programadas.
- Componentes.
- Comunicação de incidentes.
- Pós-incidente.
- Indicadores de disponibilidade.

### Funcionalidades
- Declarar incidente.
- Definir severidade.
- Identificar serviços afetados.
- Notificar clientes afetados.
- Registrar atualizações.
- Encerrar incidente.
- Documentar causas.
- Registrar ações preventivas.

# 32. ROADMAP E LANÇAMENTOS

### Páginas
- Versões.
- Lançamentos.
- Changelog.
- Novas funcionalidades.
- Beta testers.
- Rollouts.
- Compatibilidade.
- Depreciações.
- Feedback dos clientes.

### Funcionalidades
- Planejar lançamentos.
- Comunicar novidades.
- Disponibilizar recursos gradualmente.
- Monitorar estabilidade.
- Suspender funcionalidades com problemas.
- Manter histórico de mudanças.

# 33. DESIGN E EXPERIÊNCIA DO SUPERADMIN

O SuperAdmin deverá possuir uma interface premium, minimalista e profissional.

### Direção visual
- Estética de SaaS empresarial moderno.
- Influência visual de interfaces Apple.
- Tipografia contemporânea.
- Hierarquia clara.
- Efeitos sutis de vidro translúcido.
- Superfícies bem definidas.
- Bordas discretas.
- Sombras suaves.
- Microinterações.
- Animações leves.
- Modo claro e escuro.
- Responsividade completa.

### Componentes
- Sidebar recolhível.
- Busca global.
- Command palette.
- Breadcrumbs.
- Tabelas avançadas.
- Filtros persistentes.
- Gráficos interativos.
- Dashboards.
- Modais de confirmação.
- Drawers laterais.
- Formulários por etapas.
- Histórico de atividades.
- Notificações.
- Estados de carregamento.
- Estados vazios.
- Confirmações de ações críticas.

### Regras de usabilidade
- Navegação consistente.
- Poucos níveis de profundidade.
- Busca em grandes tabelas.
- Filtros salvos.
- Paginação.
- Ordenação.
- Ações em lote autorizadas.
- Acessibilidade por teclado.
- Layout adaptado ao celular.
- Informações sensíveis ocultas conforme permissão.

# 34. MENU COMPLETO DO SUPERADMIN

```text
PLANORA SUPERADMIN
│
├── 01. VISÃO GERAL
│   ├── Dashboard Global
│   ├── Indicadores
│   ├── Atividades Recentes
│   └── Central de Alertas
│
├── 02. ECOSSISTEMAS
│   │
│   ├── Planora Food
│   │   ├── Dashboard Food
│   │   ├── Empresas Food
│   │   ├── Estabelecimentos
│   │   ├── Segmentos
│   │   │   ├── Restaurantes
│   │   │   ├── Pizzarias
│   │   │   ├── Hamburguerias
│   │   │   ├── Japonesa
│   │   │   ├── Pastelarias
│   │   │   ├── Cafeterias
│   │   │   ├── Padarias
│   │   │   ├── Bares
│   │   │   └── Outros
│   │   ├── Módulos
│   │   ├── Modelos
│   │   ├── Integrações
│   │   ├── Planos e Limites
│   │   └── Relatórios
│   │
│   ├── Planora Beauty
│   │   ├── Dashboard Beauty
│   │   ├── Empresas
│   │   ├── Segmentos
│   │   ├── Módulos
│   │   ├── Modelos
│   │   ├── Planos
│   │   └── Relatórios
│   │
│   ├── Planora Retail
│   │   ├── Dashboard Retail
│   │   ├── Empresas
│   │   ├── Segmentos
│   │   ├── Módulos
│   │   ├── Modelos
│   │   ├── Planos
│   │   └── Relatórios
│   │
│   ├── Planora Imob
│   │   ├── Dashboard Imob
│   │   ├── Empresas
│   │   ├── Segmentos
│   │   ├── Módulos
│   │   ├── Modelos
│   │   ├── Planos
│   │   └── Relatórios
│   │
│   └── Planora Services
│       ├── Dashboard Services
│       ├── Empresas
│       ├── Segmentos
│       ├── Módulos
│       ├── Modelos
│       ├── Planos
│       └── Relatórios
│
├── 03. CLIENTES
│   ├── Todos os Clientes
│   ├── Novo Cliente
│   ├── Ativos
│   ├── Em Teste
│   ├── Inadimplentes
│   ├── Suspensos
│   ├── Cancelados
│   └── Histórico
│
├── 04. ESTRUTURA SAAS
│   ├── Tenants
│   ├── Empresas
│   ├── Filiais
│   ├── Estabelecimentos
│   ├── Domínios
│   └── Provisionamento
│
├── 05. COMERCIAL
│   ├── CRM
│   ├── Leads
│   ├── Oportunidades
│   ├── Propostas
│   ├── Planos
│   ├── Assinaturas
│   ├── Complementos
│   ├── Cupons
│   └── Campanhas
│
├── 06. FINANCEIRO
│   ├── Dashboard
│   ├── Receitas
│   ├── Despesas
│   ├── Cobranças
│   ├── Pagamentos
│   ├── Inadimplência
│   ├── Reembolsos
│   ├── Conciliação
│   ├── Asaas
│   └── Relatórios
│
├── 07. PRODUTO
│   ├── Catálogo de Módulos
│   ├── Funcionalidades
│   ├── Feature Flags
│   ├── Limites e Cotas
│   ├── Modelos Iniciais
│   ├── Versões
│   └── Lançamentos
│
├── 08. OPERAÇÕES
│   ├── Suporte
│   ├── Tickets
│   ├── Notificações
│   ├── Automações
│   ├── Jobs
│   ├── Filas
│   └── Incidentes
│
├── 09. TECNOLOGIA
│   ├── Integrações
│   ├── API
│   ├── Webhooks
│   ├── Inteligência Artificial
│   ├── Infraestrutura
│   ├── Monitoramento
│   ├── Backups
│   └── Recuperação
│
├── 10. SEGURANÇA
│   ├── Equipe Interna
│   ├── Administradores
│   ├── Cargos e Permissões
│   ├── Autenticação
│   ├── Sessões
│   ├── Eventos de Segurança
│   ├── Auditoria
│   ├── Privacidade
│   └── LGPD
│
├── 11. INTELIGÊNCIA DE NEGÓCIO
│   ├── Relatórios
│   ├── Analytics
│   ├── Receita por Segmento
│   ├── Crescimento
│   ├── Retenção
│   ├── Consumo
│   └── Exportações
│
└── 12. CONFIGURAÇÕES
    ├── Plataforma
    ├── Identidade Visual
    ├── Domínios
    ├── Idiomas e Moedas
    ├── Comunicação
    ├── Políticas
    ├── Serviços Externos
    ├── Manutenção
    └── Configurações Avançadas
```

# 35. REGRAS ARQUITETURAIS OBRIGATÓRIAS

1. O Planora deverá possuir um núcleo compartilhado para autenticação, autorização, clientes, empresas, planos, assinaturas, auditoria e serviços fundamentais.

2. Os ecossistemas serão agrupamentos funcionais, não aplicações inteiramente duplicadas.

3. Cada segmento possuirá suas configurações e especializações.

4. A mesma conta poderá contratar recursos de múltiplos ecossistemas.

5. A autorização será validada no backend.

6. O catálogo comercial de planos será separado do sistema de permissões.

7. O SuperAdmin não deverá visualizar dados operacionais sensíveis dos clientes sem finalidade legítima e autorização apropriada.

8. Ações financeiras, exclusões e alterações críticas deverão ser auditadas e protegidas.

9. O sistema deverá garantir isolamento entre tenants.

10. Alterações em planos, módulos, configurações e integrações não poderão comprometer outros clientes indevidamente.

11. Todos os processos assíncronos deverão oferecer rastreabilidade, retentativas e tratamento de falhas.

12. O projeto deverá permitir expansão para novos segmentos sem reconstrução do núcleo.

# 36. ORDEM RECOMENDADA DE DESENVOLVIMENTO

## Fase 1 — Fundação
- Autenticação.
- Administradores internos.
- Permissões.
- Tenants.
- Empresas.
- Auditoria.
- Estrutura global.

## Fase 2 — Ecossistemas
- Catálogo de ecossistemas.
- Segmentos.
- Modelos iniciais.
- Catálogo de módulos.
- Regras de disponibilidade.
- Planora Food como primeiro ecossistema operacional.

## Fase 3 — Comercialização
- Planos.
- Assinaturas.
- Asaas.
- Cobranças.
- Cotas.
- Provisionamento automático.

## Fase 4 — Operações
- Dashboard.
- Suporte.
- Notificações.
- Monitoramento.
- Relatórios.
- Incidentes.

## Fase 5 — Expansão
- Demais ecossistemas.
- Integrações adicionais.
- API pública.
- Automações avançadas.
- Recursos de IA.
- Analytics avançado.

# RESULTADO ESPERADO

O Planora SuperAdmin deverá ser uma plataforma administrativa empresarial capaz de controlar todo o SaaS por meio de uma arquitetura centralizada, modular, segura e escalável.

O produto será organizado em ecossistemas como **Planora Food, Planora Beauty, Planora Retail, Planora Imob e Planora Services**, cada um com segmentos, modelos, módulos e indicadores próprios.

Pizzarias, restaurantes, hamburguerias, restaurantes japoneses e pastelarias, por exemplo, deverão permanecer agrupados no **Planora Food**, compartilhando um núcleo de funcionalidades e utilizando especializações quando necessárias.

O SuperAdmin deverá manter controle global sobre clientes, empresas, planos, assinaturas, cobranças, módulos, integrações, operadores, segurança, infraestrutura e evolução do produto.

**A arquitetura deverá possibilitar que o Planora cresça para dezenas de segmentos e milhares de estabelecimentos sem transformar a administração em um conjunto de sistemas desconectados.**