# PLANORA — IMPLEMENTAÇÃO COMPLETA DO NÚCLEO OPERACIONAL SAAS ERP

## 1. OBJETIVO PRINCIPAL

Você é um engenheiro de software sênior, arquiteto SaaS, especialista em sistemas ERP multiempresa, automação de infraestrutura, segurança, pagamentos e desenvolvimento full-stack.

Sua missão é transformar o Planora em um **ERP SaaS funcional, automatizado, seguro, moderno e preparado para produção**.

O sistema já possui uma base visual e funcionalidades parcialmente implementadas. Portanto, **não recrie o projeto do zero, não destrua funcionalidades existentes e não substitua desnecessariamente sua arquitetura**.

Primeiro, analise profundamente o código existente, identifique a stack utilizada, os módulos funcionais, as integrações disponíveis e os recursos ausentes.

Implemente os módulos descritos abaixo de ponta a ponta, incluindo frontend, backend, banco de dados, APIs, validações, permissões, integrações, testes e observabilidade.

**Regra absoluta:** nenhum botão pode ser meramente decorativo. Toda funcionalidade apresentada deve ter comportamento real, com persistência de dados e tratamento de erros.

---

# 2. SUPERADMIN — CENTRAL DE CONTROLE DO PLANORA

Criar um SuperAdmin centralizado e exclusivo para a administração da plataforma SaaS.

O SuperAdmin deve administrar a plataforma, enquanto cada empresa cliente possui seu próprio ambiente operacional isolado.

### Navegação principal

1. Visão Geral
2. Empresas
3. Criar Empresa
4. Provisionamento
5. Clientes e Responsáveis
6. Planos e Produtos
7. Assinaturas
8. Cobranças e Faturas
9. Pagamentos e Transações
10. Inadimplência
11. Módulos e Funcionalidades
12. Usuários Administrativos
13. Permissões e Segurança
14. Integrações
15. Automação
16. Monitoramento
17. Logs e Auditoria
18. Configurações Globais

Organizar os itens em grupos lógicos, com navegação lateral recolhível, busca global, breadcrumbs e hierarquia visual clara.

O design deve ser moderno, minimalista, profissional e consistente com a identidade visual existente do Planora.

---

# 3. GESTÃO COMPLETA DE EMPRESAS

Implementar CRUD completo de empresas, respeitando as regras de exclusão e retenção de dados.

## 3.1 Criar empresa

Adicionar botão destacado **+ Criar Empresa**.

Ao clicar, abrir um fluxo de criação dividido em etapas.

### Etapa 1 — Identificação

Campos:

- Nome fantasia
- Razão social
- CNPJ ou CPF, conforme aplicável
- Inscrição estadual
- Inscrição municipal
- E-mail corporativo
- Telefone
- WhatsApp
- Site
- Logotipo
- Endereço completo
- Cidade, estado e CEP
- Fuso horário
- Moeda
- Idioma

Validar os campos obrigatórios, formatos e duplicidades conforme as regras de negócio.

### Etapa 2 — Segmento

Permitir selecionar o segmento operacional da empresa.

**Planora Food**
- Pizzaria
- Hamburgueria
- Restaurante
- Restaurante japonês
- Pastelaria
- Cafeteria
- Lanchonete
- Delivery
- Bar
- Outros estabelecimentos alimentícios

**Planora Beauty**
- Barbearia
- Salão de beleza
- Estética
- Outros serviços de beleza

**Planora Retail**
- Loja de roupas
- Calçados
- Acessórios
- Comércio varejista

**Planora Services**
- Prestadores de serviços
- Agências
- Consultorias

**Planora Real Estate**
- Imobiliárias
- Administração de imóveis

Cada segmento deve ativar um conjunto configurável de módulos e modelos iniciais, sem duplicar o núcleo do ERP.

### Etapa 3 — Responsável

Permitir:

- Criar um usuário administrador da empresa.
- Associar um usuário existente.
- Definir e-mail de acesso.
- Enviar convite seguro.
- Definir funções e permissões iniciais.
- Exigir configuração de senha no primeiro acesso.
- Habilitar autenticação multifator quando disponível.

Nunca enviar senhas em texto puro por e-mail.

### Etapa 4 — Plano

Selecionar:

- Plano comercial
- Ciclo mensal ou anual
- Quantidade de usuários contratados
- Limites de unidades
- Módulos incluídos
- Período de teste
- Descontos autorizados
- Forma de pagamento
- Data de início

### Etapa 5 — Revisão

Exibir um resumo completo antes da confirmação.

Ao clicar em **Criar e Provisionar Empresa**, iniciar o processo real de criação.

## 3.2 Listagem de empresas

Criar uma tabela com:

- Nome e logotipo
- Identificador
- Segmento
- Responsável
- Plano
- Status operacional
- Status da assinatura
- Situação financeira
- Data de criação
- Última atividade
- Ações

Adicionar pesquisa, filtros avançados, ordenação, paginação e exportação autorizada.

## 3.3 Editar empresa

Permitir alterar informações cadastrais, responsáveis, configurações, módulos, limites e plano contratado, conforme permissões.

Toda alteração relevante deve produzir um registro de auditoria.

## 3.4 Ciclo de vida

Estados operacionais:

- Pendente
- Provisionando
- Ativa
- Suspensa
- Em manutenção
- Falha no provisionamento
- Encerrada

Implementar ações controladas para suspender, reativar, encerrar e solicitar exclusão.

Excluir dados somente por fluxo autorizado, com confirmação reforçada, política de retenção, backup quando aplicável e registro de auditoria.

---

# 4. PROVISIONAMENTO AUTOMÁTICO

O provisionamento deve funcionar sem necessidade de configuração manual para cada novo cliente.

Quando uma empresa for criada:

1. Validar a solicitação.
2. Criar um identificador único de tenant.
3. Registrar a empresa.
4. Preparar o isolamento lógico de dados.
5. Criar configurações iniciais.
6. Associar o plano contratado.
7. Aplicar os limites comerciais.
8. Habilitar os módulos correspondentes.
9. Preparar perfis e permissões.
10. Criar ou convidar o administrador.
11. Configurar parâmetros regionais.
12. Preparar cadastros iniciais apropriados.
13. Executar verificações de integridade.
14. Registrar os resultados.
15. Ativar a empresa somente após as verificações obrigatórias.

Utilizar processamento assíncrono com fila de tarefas e estados persistentes.

### Requisitos técnicos

- Idempotência para evitar empresas duplicadas.
- Retries controlados.
- Backoff exponencial.
- Tratamento de falhas parciais.
- Etapas recuperáveis.
- Logs estruturados.
- Monitoramento de tarefas.
- Identificadores de correlação.
- Compensação ou reconciliação de etapas incompletas.
- Proteção contra execução simultânea duplicada.

O SuperAdmin deve acompanhar o progresso de provisionamento em uma interface com etapas e estados reais.

Nunca exibir 100% de conclusão antes de o backend confirmar a ativação.

---

# 5. ISOLAMENTO MULTITENANT

Implementar separação rigorosa entre empresas.

Uma empresa não pode consultar, alterar ou excluir dados pertencentes a outra empresa.

Requisitos:

- Identificação segura do tenant.
- Autorização por tenant em todas as operações.
- Consultas obrigatoriamente restritas ao contexto autorizado.
- Isolamento de arquivos e documentos.
- Controle de usuários associados a múltiplas empresas.
- Verificação de permissões no backend.
- Proteção contra acesso horizontal indevido.
- Testes automatizados de isolamento.

Não confiar exclusivamente em identificadores enviados pelo frontend.

A arquitetura deve considerar o modelo de dados e a stack existentes antes de decidir entre banco compartilhado, schema separado ou banco por tenant.

---

# 6. PLANOS COMERCIAIS

Criar um módulo completo de administração de planos.

## 6.1 CRUD de planos

Campos:

- Nome
- Código interno
- Descrição
- Segmentos elegíveis
- Preço mensal
- Preço anual
- Moeda
- Quantidade de usuários
- Limite de unidades
- Limite de armazenamento
- Limites operacionais aplicáveis
- Módulos incluídos
- Recursos premium
- Período de teste
- Status de comercialização

Permitir criar, editar, duplicar, arquivar e publicar planos.

### Regras

- Planos utilizados por assinaturas existentes não podem ser excluídos indiscriminadamente.
- Alterações de preço devem preservar histórico e condições contratuais aplicáveis.
- Suportar versões de preços.
- Separar preço comercial de permissões técnicas.
- Aplicar limites no backend.

## 6.2 Controle de funcionalidades

Criar um catálogo de funcionalidades com identificadores estáveis.

Exemplos:

- PDV
- Comandas
- Gestão de mesas
- Estoque
- Financeiro
- CRM
- Agendamentos
- Relatórios avançados
- Integrações
- Multiunidade
- Automação

Cada funcionalidade deve possuir regras de disponibilidade, limites e dependências.

A contratação de um plano não deve, por si só, conceder permissões administrativas a usuários.

---

# 7. ASSINATURAS — CICLO COMPLETO

Implementar gestão de assinaturas com os seguintes estados:

- Pendente
- Em teste
- Ativa
- Pagamento pendente
- Inadimplente
- Suspensa
- Cancelamento agendado
- Cancelada
- Expirada

As transições precisam ser validadas no backend.

### Funcionalidades

- Criar assinatura.
- Ativar período de teste.
- Renovar automaticamente.
- Alterar plano.
- Fazer upgrade.
- Fazer downgrade.
- Alterar ciclo de cobrança.
- Agendar cancelamento.
- Cancelar imediatamente quando autorizado.
- Reativar assinatura.
- Consultar histórico.
- Consultar próximas cobranças.
- Visualizar faturas.
- Aplicar cupons e descontos.
- Controlar datas de vigência.

Implementar regras explícitas para cobrança proporcional em upgrades e downgrades.

Não alterar direitos de acesso com base apenas em eventos recebidos do frontend.

---

# 8. COBRANÇA E INTEGRAÇÃO ASAAS

Implementar integração com a API oficial do Asaas, caso a arquitetura e as credenciais do projeto permitam.

O sistema deve possuir um adaptador de gateway de pagamento para evitar acoplamento completo a um único provedor.

### Funcionalidades

- Cadastrar ou associar cliente no gateway.
- Criar cobranças.
- Consultar pagamentos.
- Gerenciar vencimentos.
- Suportar Pix.
- Suportar boleto.
- Suportar cartão quando habilitado e compatível.
- Consultar status.
- Cancelar cobranças quando permitido.
- Gerenciar reembolsos conforme regras.
- Registrar taxas.
- Conciliar transações.
- Gerenciar assinaturas recorrentes quando suportadas.

### Webhooks

Criar um endpoint seguro para eventos de pagamento.

Implementar:

1. Autenticação e validação dos eventos conforme documentação oficial.
2. Registro persistente do evento recebido.
3. Identificação de eventos duplicados.
4. Processamento idempotente.
5. Tratamento de eventos fora de ordem.
6. Atualização transacional dos registros.
7. Reconciliação periódica com o gateway.
8. Retry de falhas transitórias.
9. Auditoria completa.

Nunca considerar uma cobrança paga apenas porque o usuário visualizou ou clicou em um botão.

A confirmação deve vir de uma fonte confiável do provedor.

Credenciais devem ficar exclusivamente no backend, em armazenamento seguro.

Criar separação explícita entre sandbox e produção.

---

# 9. CENTRAL FINANCEIRA DO SUPERADMIN

Criar um painel financeiro com indicadores calculados a partir de dados reais.

### Indicadores

- MRR — Receita recorrente mensal
- ARR — Receita recorrente anual
- Receita efetivamente recebida
- Receita prevista
- Assinaturas ativas
- Assinaturas em teste
- Assinaturas inadimplentes
- Churn de clientes
- Churn de receita
- Ticket médio
- Taxa de conversão de teste
- Contas a receber
- Faturas vencidas
- Pagamentos falhos

Definir formalmente cada métrica para evitar inconsistências.

Não confundir receita contratada, faturada e efetivamente recebida.

### Visualizações

- Evolução da receita.
- Crescimento de empresas.
- Distribuição por plano.
- Distribuição por segmento.
- Inadimplência por período.
- Histórico de transações.
- Previsão de receita.

Criar filtros por período, plano, segmento e situação financeira.

---

# 10. AUTOMAÇÃO DE COBRANÇA

Implementar rotinas automáticas configuráveis.

### Antes do vencimento

- Identificar cobranças próximas.
- Enviar lembretes conforme preferências e regras aplicáveis.
- Evitar notificações duplicadas.

### No vencimento

- Atualizar estados.
- Sincronizar situação com o gateway.
- Notificar o responsável quando apropriado.

### Após o vencimento

- Aplicar período de tolerância configurado.
- Enviar lembretes controlados.
- Reconciliar pagamentos pendentes.
- Suspender recursos somente após validação das regras contratuais.
- Permitir reativação após regularização confirmada.

Nunca apagar dados empresariais automaticamente por inadimplência.

Criar uma fila de notificações com histórico, tentativas e resultado da entrega.

---

# 11. PAINEL DO CLIENTE

Após o provisionamento, o administrador da empresa deve acessar seu ambiente individual.

Criar ou completar:

- Dashboard empresarial.
- Configurações da empresa.
- Gestão de usuários.
- Gestão de unidades.
- Módulos contratados.
- Assinatura atual.
- Comparação de planos.
- Upgrade e downgrade.
- Histórico de cobranças.
- Faturas e comprovantes.
- Dados de faturamento.
- Configurações de segurança.
- Central de notificações.

O cliente não pode acessar recursos internos do SuperAdmin.

Os módulos operacionais devem variar conforme o segmento e as funcionalidades efetivamente habilitadas.

---

# 12. EXPERIÊNCIA VISUAL E ORGANIZAÇÃO

Preservar a identidade visual atual do Planora.

Aprimorar a interface com:

- Layout clean e corporativo.
- Tipografia moderna.
- Hierarquia visual consistente.
- Sidebar organizada.
- Cards informativos.
- Tabelas profissionais.
- Modais acessíveis.
- Formulários em etapas.
- Estados de carregamento.
- Mensagens de sucesso e erro.
- Confirmações para ações destrutivas.
- Estados vazios úteis.
- Design responsivo.
- Acessibilidade por teclado.
- Suporte a telas mobile.

Utilizar efeitos de vidro sutis somente onde melhorarem a experiência.

Evitar excesso de animações, sombras e elementos decorativos.

Todas as páginas devem compartilhar um design system consistente.

---

# 13. BANCO DE DADOS E MODELOS

Analisar os modelos existentes e criar apenas as entidades ou extensões necessárias.

Cobrir conceitualmente:

- Empresas
- Tenants
- Responsáveis
- Usuários
- Vínculos usuário-empresa
- Papéis
- Permissões
- Planos
- Versões de preços
- Funcionalidades
- Limites
- Assinaturas
- Histórico de assinaturas
- Faturas
- Cobranças
- Pagamentos
- Transações do gateway
- Eventos de webhook
- Provisionamentos
- Etapas de provisionamento
- Notificações
- Logs de auditoria

Definir chaves, índices, constraints, relacionamentos e políticas de exclusão adequadas.

Criar migrações seguras e reversíveis quando tecnicamente possível.

Não destruir dados existentes.

---

# 14. SEGURANÇA EMPRESARIAL

Implementar:

- Autenticação robusta.
- RBAC no backend.
- Isolamento por tenant.
- Validação de entradas.
- Proteção contra CSRF quando aplicável.
- Proteção contra XSS.
- Proteção contra SQL Injection.
- Rate limiting.
- Gestão segura de sessões.
- Expiração e revogação de tokens.
- Segredos fora do repositório.
- Auditoria de ações críticas.
- Confirmação reforçada para ações sensíveis.
- Privilégio mínimo.
- Backup e recuperação.
- Tratamento adequado de dados pessoais conforme LGPD.

O SuperAdmin deve possuir controles reforçados de autenticação e auditoria.

Não criar mecanismos de acesso irrestrito ou impersonação sem autorização explícita, escopo, registro e proteção adequada.

---

# 15. TESTES OBRIGATÓRIOS

Criar testes automatizados cobrindo:

1. Criação de empresa.
2. Validação de CNPJ e campos cadastrais.
3. Duplicidade de empresas.
4. Provisionamento completo.
5. Falha parcial de provisionamento.
6. Retry sem duplicação.
7. Convite do administrador.
8. Isolamento entre tenants.
9. Criação e edição de planos.
10. Alteração de preços.
11. Criação de assinatura.
12. Renovação.
13. Upgrade e downgrade.
14. Cancelamento.
15. Cobrança confirmada.
16. Cobrança recusada.
17. Webhook duplicado.
18. Webhook fora de ordem.
19. Inadimplência.
20. Suspensão e reativação.
21. Controle de permissões.
22. Restrições de módulos.
23. Concorrência e consistência de dados.
24. Fluxo completo de onboarding.
25. Segurança de endpoints críticos.

Criar testes de integração com o sandbox do gateway, além de testes unitários e end-to-end.

Não executar cobranças reais durante os testes.

---

# 16. MONITORAMENTO E OPERAÇÃO

Criar mecanismos para identificar:

- Empresas com falha no provisionamento.
- Filas paradas.
- Jobs com muitas tentativas.
- Webhooks não processados.
- Divergências financeiras.
- Falhas de autenticação.
- Problemas de integração.
- Erros de banco de dados.
- Assinaturas com estado inconsistente.

Implementar health checks, logs estruturados, métricas operacionais e alertas para falhas críticas.

Permitir reprocessamento seguro de operações recuperáveis.

---

# 17. ORDEM DE IMPLEMENTAÇÃO

Trabalhar em fases para manter o projeto funcional.

**Fase 1 — Auditoria e arquitetura**

Inspecionar o repositório, documentar o estado atual, identificar dependências e elaborar o plano de migração.

**Fase 2 — Núcleo de empresas**

Implementar modelos, APIs, criação, edição, listagem e controle de permissões.

**Fase 3 — Provisionamento**

Implementar filas, estados, inicialização automática e recuperação de falhas.

**Fase 4 — Planos e funcionalidades**

Implementar catálogo comercial, preços versionados, limites e habilitação de módulos.

**Fase 5 — Assinaturas**

Implementar máquina de estados, renovações, alterações e cancelamentos.

**Fase 6 — Pagamentos**

Implementar integração Asaas, cobranças, webhooks e conciliação.

**Fase 7 — Painéis**

Conectar SuperAdmin e painel do cliente aos serviços reais.

**Fase 8 — Automações**

Implementar lembretes, inadimplência, notificações e tarefas recorrentes.

**Fase 9 — Qualidade e segurança**

Executar testes, corrigir falhas e validar isolamento, consistência financeira e permissões.

**Fase 10 — Preparação para produção**

Validar infraestrutura, backups, observabilidade, migrações, credenciais, documentação e procedimentos operacionais.

---

# 18. CRITÉRIOS DE ACEITAÇÃO

A implementação somente poderá ser considerada concluída quando:

- O SuperAdmin conseguir criar uma empresa real.
- O provisionamento ocorrer sem configuração manual por cliente.
- O administrador receber um convite seguro.
- O cliente conseguir entrar em seu ambiente.
- Os dados estiverem isolados entre empresas.
- O SuperAdmin conseguir criar e editar planos.
- Uma empresa puder contratar uma assinatura.
- As regras comerciais forem aplicadas corretamente.
- O gateway conseguir processar cobranças em sandbox.
- Os webhooks atualizarem os estados corretamente.
- As faturas aparecerem nos painéis.
- O sistema tratar pagamentos falhos e inadimplência.
- As alterações de assinatura respeitarem as regras financeiras.
- Os logs registrarem operações críticas.
- Os testes essenciais passarem.
- Os principais fluxos end-to-end forem comprovados.

Não confundir código implementado com funcionalidade validada.

Não afirmar que o ERP está pronto para produção sem evidências dos testes, segurança, recuperação, integração e operação.

---

# 19. INSTRUÇÕES FINAIS AO AGENTE

Você não foi contratado para criar apenas um protótipo visual.

Sua responsabilidade é **implementar o núcleo operacional de um SaaS ERP empresarial real**.

Regras obrigatórias:

1. Não substituir a arquitetura existente sem justificativa técnica.
2. Não reescrever módulos funcionais desnecessariamente.
3. Não utilizar dados simulados como se fossem dados reais.
4. Não criar botões sem funcionalidades.
5. Não deixar operações críticas exclusivamente no frontend.
6. Não armazenar credenciais no código.
7. Não fazer alterações destrutivas sem autorização.
8. Não utilizar pagamentos reais durante desenvolvimento.
9. Não omitir testes de isolamento e segurança.
10. Não declarar funcionalidades concluídas sem validá-las.

Ao finalizar cada fase, apresentar:

- Arquivos criados ou modificados.
- Funcionalidades implementadas.
- Migrações realizadas.
- Endpoints criados.
- Testes executados e resultados.
- Problemas encontrados.
- Dependências pendentes.
- Próxima fase recomendada.

Caso alguma funcionalidade dependa de credenciais, infraestrutura ou decisões ainda não fornecidas, implementar a parte segura e testável, documentar a dependência e solicitar somente as informações necessárias.

**RESULTADO FINAL ESPERADO:**

O Planora deverá permitir que um operador autorizado entre no SuperAdmin, clique em **Criar Empresa**, preencha os dados, selecione o segmento e o plano, inicie o provisionamento automático, convide o administrador e disponibilize um ambiente ERP individual.

O cliente deverá conseguir acessar seu ERP, utilizar os módulos contratados, visualizar sua assinatura, pagar suas cobranças e administrar seus dados.

O SuperAdmin deverá conseguir acompanhar todas as empresas, assinaturas, cobranças, pagamentos, falhas e operações por meio de uma interface centralizada.

Tudo deverá funcionar de ponta a ponta, com dados persistentes, regras de negócio reais, segurança, auditoria e testes.

**COMECE PELA AUDITORIA DO CÓDIGO EXISTENTE E, EM SEGUIDA, EXECUTE AS FASES DE IMPLEMENTAÇÃO EM ORDEM. NÃO SE LIMITE A GERAR UM PLANO OU DESENHAR TELAS.**
