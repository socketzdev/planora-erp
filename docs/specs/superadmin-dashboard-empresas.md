# PLANORA — SUPERADMIN ENTERPRISE
## PROMPT MESTRE | Dashboard, Gestão de Empresas e Automação SaaS

### 1. OBJETIVO PRINCIPAL

Desenvolva o **SuperAdmin completo do Planora**, um ERP SaaS multiempresa, modular, automatizado e organizado por produtos e segmentos de negócios.

O sistema precisa apresentar qualidade visual e funcional de um software empresarial premium.

**Prioridades absolutas:**

1. Organização excepcional.
2. Interface limpa, moderna e minimalista.
3. Automação máxima dos processos administrativos.
4. Criação e configuração automatizada de empresas.
5. Controle centralizado de clientes, planos e assinaturas.
6. Isolamento seguro entre empresas.
7. Navegação intuitiva e consistente.
8. Baixa complexidade operacional.
9. Escalabilidade e manutenção simples.
10. Funcionalidades reais, conectadas ao backend.

O projeto não deve ser apenas um dashboard ilustrativo.

Todas as funcionalidades implementadas devem possuir comportamento real, persistência, validações, autorização e tratamento de erros.

Não criar páginas falsas, métricas fictícias apresentadas como reais, botões decorativos ou recursos que aparentem funcionar sem implementação.

O resultado deve parecer um produto SaaS premium pronto para evolução comercial.

---

# 2. FILOSOFIA DO PRODUTO

## 2.1. Organização primeiro

O Planora deve seguir o princípio:

**Poucas ações para realizar tarefas complexas.**

O administrador não deve precisar configurar manualmente dezenas de parâmetros repetitivos.

Sempre que possível, o sistema deverá:

- Preencher valores padrão inteligentes.
- Aplicar modelos de configuração.
- Automatizar tarefas repetitivas.
- Validar dados durante o preenchimento.
- Identificar inconsistências.
- Sugerir configurações adequadas.
- Reduzir etapas desnecessárias.
- Reutilizar dados existentes.
- Executar processos assíncronos com segurança.
- Informar claramente o resultado de cada operação.

Automação não significa ausência de controle. Ações sensíveis, irreversíveis ou financeiras devem exigir autorização adequada e confirmação.

## 2.2. Simplicidade visual

Evitar:

- Menus excessivamente longos.
- Dezenas de gráficos no mesmo espaço.
- Cards desnecessários.
- Cores extremamente saturadas.
- Animações exageradas.
- Informações duplicadas.
- Formulários gigantes em uma única tela.
- Pop-ups em excesso.
- Navegação confusa.

Preferir:

- Agrupamentos inteligentes.
- Hierarquia visual clara.
- Ações contextuais.
- Componentes reutilizáveis.
- Espaçamento consistente.
- Conteúdo progressivamente revelado.
- Busca global.
- Filtros persistentes.
- Estados vazios úteis.
- Atalhos de produtividade.

---

# 3. IDENTIDADE VISUAL E DESIGN SYSTEM

Desenvolver um design premium inspirado na qualidade visual de interfaces modernas como Linear, Stripe e produtos Apple, sem copiá-los.

## Aparência

- Minimalismo empresarial.
- Superfícies limpas.
- Tipografia moderna.
- Bordas delicadas.
- Cantos arredondados de maneira consistente.
- Sombras extremamente sutis.
- Microinterações suaves.
- Ícones lineares.
- Tabelas organizadas.
- Gráficos elegantes.
- Excelente contraste e legibilidade.
- Suporte completo a tema claro e escuro.

## Tipografia

Preferência por Inter, Geist ou outra fonte moderna de excelente legibilidade.

Criar uma escala tipográfica consistente, sem tamanhos exagerados.

## Cores

- Fundo principal neutro.
- Cards ligeiramente destacados.
- Cor de destaque da marca Planora.
- Verde para sucesso.
- Amarelo ou âmbar para atenção.
- Vermelho para erros e ações destrutivas.
- Cinza para informações secundárias.

O uso de cor deve transmitir significado, e não servir apenas como decoração.

## Efeito vidro

Utilizar efeito glassmorphism discreto, inspirado em interfaces Apple, principalmente em:

- Barra superior.
- Menus flutuantes.
- Modais.
- Popovers.
- Painéis sobrepostos.

Não comprometer legibilidade ou desempenho.

## Responsividade

Criar experiências apropriadas para:

- Desktop
- Notebook
- Tablet
- Smartphone

No desktop, privilegiar produtividade e visão geral.

No mobile, priorizar ações fundamentais, reorganizando tabelas e componentes sem simplesmente reduzir a interface.

Atender WCAG 2.2 AA sempre que aplicável, com navegação por teclado, foco visível e suporte a movimento reduzido.

---

# 4. ARQUITETURA DE PRODUTOS

O Planora deve suportar diversas famílias de negócios, cada uma com seus módulos e configurações especializadas.

## Planora Food

Segmentos:

- Pizzaria
- Restaurante
- Hamburgueria
- Pastelaria
- Restaurante japonês
- Lanchonete
- Cafeteria
- Padaria
- Bar
- Açaiteria
- Sorveteria
- Delivery
- Dark kitchen

Módulos disponíveis conforme o segmento e plano:

- PDV
- Mesas
- Comandas
- Pedidos
- Cardápio
- Delivery
- Balcão
- Retirada
- Caixa
- Estoque
- Fichas técnicas
- Compras
- Fornecedores
- Clientes
- CRM
- Financeiro
- Relatórios

Não incluir KDS como dependência obrigatória.

## Planora Beauty

- Barbearias
- Salões de beleza
- Estúdios de estética
- Esmalterias

Módulos:

- Agenda
- Profissionais
- Serviços
- Comissões
- Clientes
- Pacotes
- Caixa
- Financeiro
- Estoque

## Planora Retail

- Lojas de roupas
- Calçados
- Acessórios
- Eletrônicos
- Mercados
- Comércio em geral

Módulos:

- Produtos
- Variações
- Categorias
- Estoque
- PDV
- Caixa
- Fornecedores
- Compras
- Vendas
- Financeiro

## Planora Services

- Prestadores de serviços
- Assistências técnicas
- Empresas de manutenção
- Consultorias

Módulos:

- Ordens de serviço
- Agendamentos
- Contratos
- Propostas
- Clientes
- Financeiro

## Planora Real Estate

- Imobiliárias
- Corretores
- Administradoras de imóveis

Módulos:

- Imóveis
- Leads
- Visitas
- Propostas
- Contratos
- Clientes
- Financeiro

### Regra arquitetural

O produto determina quais funcionalidades são compatíveis com a empresa.

O plano determina quais funcionalidades estão contratadas.

As permissões determinam quais funcionalidades cada usuário está autorizado a executar.

Essas três verificações devem existir independentemente.

---

# 5. ESTRUTURA DA SIDEBAR

Criar uma sidebar refinada, agrupada, recolhível e com navegação hierárquica.

**VISÃO GERAL**
- Dashboard

**CLIENTES**
- Empresas
- Proprietários e usuários
- Convites

**COMERCIAL**
- Produtos e módulos
- Planos
- Assinaturas
- CRM

**FINANCEIRO**
- Receita e cobranças
- Transações
- Inadimplência

**ATENDIMENTO**
- Suporte
- Comunicados

**OPERAÇÕES**
- Monitoramento
- Provisionamento
- Automações
- Logs e auditoria

**ADMINISTRAÇÃO**
- Equipe interna
- Segurança
- Integrações
- Configurações

### Comportamento

- Itens com submenus podem expandir ou recolher.
- A navegação destaca a seção ativa.
- Quando recolhida, a sidebar exibe ícones com tooltips.
- A busca global permite localizar empresas, proprietários, assinaturas e páginas autorizadas.
- Os itens devem respeitar as permissões do administrador.
- Submenus pouco utilizados devem permanecer recolhidos.

---

# 6. DASHBOARD PRINCIPAL

O dashboard é a central operacional do SuperAdmin.

Ele deve responder rapidamente:

- Quantas empresas existem?
- Quantas estão ativas?
- Quantas estão em período de avaliação?
- Qual é a receita recorrente?
- Quantas cobranças estão atrasadas?
- Quais empresas exigem atenção?
- Existem falhas nas automações?
- Quais acontecimentos importantes ocorreram recentemente?

## 6.1. Cabeçalho

No topo:

**Dashboard**

Subtítulo:

"Visão geral da sua plataforma."

À direita:

- Seletor de período
- Busca
- Notificações
- Botão principal **+ Criar empresa**

O botão Criar empresa deve ser visualmente destacado, sem exageros.

## 6.2. Indicadores principais

Primeira linha de métricas:

**Empresas ativas**
- Quantidade atual
- Variação no período
- Tendência

**MRR — Receita recorrente mensal**
- Valor atual
- Crescimento percentual
- Comparação com período anterior

**Assinaturas ativas**
- Quantidade
- Distribuição por planos

**Empresas em avaliação**
- Quantidade
- Avaliações próximas do vencimento

Segunda linha, mais compacta:

- Novas empresas
- Cancelamentos
- Pagamentos pendentes
- Cobranças vencidas
- Tickets em aberto
- Provisionamentos com falha

Todas as métricas devem ter definições claras, períodos consistentes e fontes de dados reais.

Não confundir cobranças emitidas, receita recebida e receita recorrente contratada.

## 6.3. Gráfico financeiro

Adicionar um gráfico moderno e interativo.

Métricas selecionáveis:

- MRR
- Receita recebida
- Novas assinaturas
- Cancelamentos
- Crescimento líquido

Períodos:

- Últimos 7 dias
- Últimos 30 dias
- Últimos 90 dias
- Últimos 12 meses
- Intervalo personalizado

Implementar loading, ausência de dados e tratamento de falhas.

## 6.4. Distribuição por produto

Mostrar empresas por família:

- Food
- Beauty
- Retail
- Services
- Real Estate

Utilizar gráfico de barras horizontais ou outro formato de fácil leitura.

Permitir abrir a listagem de empresas filtrada pelo produto selecionado.

## 6.5. Empresas recentes

Tabela compacta:

| Empresa | Produto | Plano | Situação | Criada em | Ação |
|---|---|---|---|---|---|
| Exemplo | Food | Pro | Ativa | Data | Abrir |

Dados demonstrativos só podem existir no ambiente de desenvolvimento ou em modo de demonstração explicitamente identificado.

Na produção, carregar empresas reais.

Ações:

- Abrir detalhes
- Consultar assinatura
- Ver proprietário
- Ver eventos recentes

## 6.6. Central de atenção

Criar uma área dedicada aos acontecimentos que realmente precisam de intervenção.

Exemplos:

- Falha ao criar empresa
- Convite não entregue
- Pagamento vencido
- Assinatura próxima do vencimento
- Integração indisponível
- Processamento travado
- Alerta de segurança
- Ticket crítico

Cada alerta deve apresentar:

- Gravidade
- Empresa relacionada
- Motivo
- Horário
- Ação recomendada
- Estado de resolução

Ordenar por prioridade e permitir dispensar, atribuir ou resolver alertas de acordo com permissões.

## 6.7. Atividades recentes

Feed de auditoria operacional:

- Empresa criada
- Convite enviado
- Proprietário ativado
- Plano alterado
- Assinatura renovada
- Empresa suspensa
- Módulo habilitado
- Pagamento confirmado

Exibir apenas informações que o administrador pode consultar.

## 6.8. Ações rápidas

Incluir ações contextuais para:

- Criar empresa
- Criar plano
- Convidar proprietário
- Consultar cobranças
- Abrir chamados
- Consultar falhas operacionais

Não transformar a seção em um mural de botões. Priorizar as ações mais frequentes.

---

# 7. FUNCIONALIDADE CENTRAL: CRIAR EMPRESA

Esta é a operação mais importante do sistema.

O botão **+ Criar empresa** deve abrir um assistente guiado, organizado e automatizado.

O administrador não deve precisar acessar cinco páginas diferentes para concluir o cadastro.

### Estrutura do assistente

1. Empresa
2. Produto e segmento
3. Plano
4. Proprietário
5. Revisão
6. Criar e acompanhar

Exibir indicador de progresso, permitir voltar e guardar um rascunho quando autorizado.

Não criar formulários visualmente poluídos.

---

# 8. ETAPA 1 — DADOS DA EMPRESA

Solicitar inicialmente apenas os dados realmente necessários:

- Nome fantasia
- Razão social, se aplicável
- CPF/CNPJ, conforme tipo de cadastro
- E-mail comercial
- Telefone
- País
- Estado
- Cidade
- Fuso horário

Campos adicionais devem aparecer conforme necessidade:

- Endereço completo
- Inscrição estadual
- Inscrição municipal
- Informações fiscais
- Observações internas

### Automação

O sistema deve:

1. Validar CPF/CNPJ quando informado.
2. Verificar possíveis cadastros duplicados.
3. Sugerir slug de acesso.
4. Verificar disponibilidade do slug.
5. Aplicar fuso horário padrão pela localidade, permitindo ajuste.
6. Normalizar telefone, documentos e endereços.
7. Identificar campos obrigatórios conforme país e tipo de negócio.
8. Registrar quem iniciou a operação.

Integrações externas para consulta cadastral devem ser opcionais, configuráveis e utilizadas apenas quando permitidas.

---

# 9. ETAPA 2 — PRODUTO E SEGMENTO

Mostrar cartões simples e elegantes:

- Planora Food
- Planora Beauty
- Planora Retail
- Planora Services
- Planora Real Estate

Após selecionar o produto, exibir os segmentos correspondentes.

**Exemplo:**

Produto: Planora Food

Segmento: Pizzaria

O sistema deve carregar automaticamente um modelo de configuração para pizzarias.

### Configuração automática

Para uma pizzaria, sugerir:

- PDV ativo
- Pedidos ativos
- Cardápio ativo
- Delivery disponível
- Retirada disponível
- Gestão de caixa ativa
- Estoque disponível
- Produtos com tamanhos e adicionais
- Categorias iniciais configuráveis

Para uma barbearia:

- Agenda disponível
- Profissionais
- Serviços
- Comissões
- Clientes
- Pagamentos

Para uma loja de roupas:

- Produtos
- Tamanhos
- Cores
- Variações
- Estoque
- PDV

**IMPORTANTE:** modelos são configurações iniciais, não estruturas rígidas.

O administrador poderá personalizá-las conforme o plano e a compatibilidade do segmento.

Não preencher automaticamente informações comerciais inventadas, como preços, produtos, profissionais ou dados fiscais.

---

# 10. ETAPA 3 — PLANO E ASSINATURA

Apresentar os planos disponíveis para o produto escolhido.

Exemplo de estrutura configurável:

- Starter
- Pro
- Business
- Enterprise
- Personalizado

Esses nomes são sugestões e não devem representar limites comerciais fixos.

Cada plano poderá conter:

- Preço
- Periodicidade
- Número máximo de usuários
- Número de filiais
- Módulos incluídos
- Recursos avançados
- Limites operacionais
- Suporte
- Período de avaliação

### Configurações

O administrador pode:

- Selecionar o plano
- Configurar teste gratuito
- Definir data de início
- Configurar ciclo de cobrança
- Aplicar desconto autorizado
- Definir módulos adicionais
- Registrar condições comerciais
- Configurar renovação

### Automação

Ao escolher o plano:

1. Carregar benefícios automaticamente.
2. Identificar módulos compatíveis.
3. Calcular valores previstos.
4. Mostrar limites.
5. Validar descontos.
6. Preparar o vínculo da assinatura.
7. Determinar se haverá cobrança imediata ou posterior.

Não executar cobrança irreversível simplesmente por trocar de etapa.

---

# 11. ETAPA 4 — PROPRIETÁRIO

Cadastrar ou vincular a pessoa responsável pela empresa.

Campos:

- Nome completo
- E-mail
- Telefone
- Idioma preferencial

O proprietário será o administrador principal do ambiente da empresa, mas não terá privilégios globais do Planora.

### Automação

Ao informar o e-mail:

- Verificar se a pessoa já possui conta.
- Permitir vincular uma conta existente mediante autorização.
- Evitar contas duplicadas.
- Preparar convite seguro.
- Atribuir papel de proprietário da empresa.
- Definir validade do convite.
- Preparar onboarding inicial.

### Segurança

Nunca enviar senhas em texto puro por e-mail.

Utilizar links de convite de uso único, com prazo de validade, tokens protegidos e autenticação apropriada.

Exigir verificação de e-mail e permitir autenticação multifator.

Uma mesma pessoa poderá administrar várias empresas, desde que possua vínculos explícitos com cada uma.

---

# 12. ETAPA 5 — REVISÃO FINAL

Antes da criação, mostrar um resumo visual:

**Empresa**
- Nome
- Documento
- Identificador de acesso

**Produto**
- Família
- Segmento
- Template

**Assinatura**
- Plano
- Ciclo
- Valor
- Recursos

**Proprietário**
- Nome
- E-mail
- Tipo de convite

**Provisionamento**
- Componentes que serão configurados
- Ações que exigem confirmação
- Avisos relevantes

Botões:

- Voltar e editar
- Salvar rascunho
- **Criar empresa**

O botão Criar empresa deve proteger contra múltiplos envios acidentais.

---

# 13. ETAPA 6 — CRIAÇÃO AUTOMÁTICA

Ao confirmar, executar um fluxo de provisionamento confiável.

## Sequência operacional

**1. Registrar solicitação**

- Criar operação de provisionamento com ID único.
- Registrar o administrador solicitante.
- Aplicar chave de idempotência.
- Validar novamente os dados importantes.

**2. Criar a empresa**

- Gerar tenant_id único.
- Registrar dados organizacionais.
- Reservar identificador de acesso.
- Inicializar status como `provisioning`.

**3. Configurar o ambiente**

- Criar configurações padrão.
- Aplicar idioma e moeda.
- Aplicar fuso horário.
- Criar estrutura inicial de organização.
- Preparar configurações de filiais.
- Configurar recursos compatíveis.

**4. Configurar o produto**

- Vincular família de produto.
- Vincular segmento.
- Aplicar template de configuração.
- Registrar versões dos modelos utilizados.

**5. Configurar o plano**

- Vincular assinatura.
- Aplicar limites.
- Registrar recursos contratados.
- Preparar integração de cobrança, quando exigida.

**6. Configurar acesso**

- Criar ou localizar identidade do proprietário.
- Vincular papel e empresa.
- Criar convite seguro.
- Preparar processo de ativação.

**7. Validar criação**

- Conferir integridade do tenant.
- Conferir permissões.
- Conferir configurações.
- Conferir estado da assinatura.
- Registrar resultado operacional.

**8. Enviar convite**

- Enviar e-mail transacional.
- Registrar status de entrega.
- Permitir reenvio seguro.
- Exibir falhas quando ocorrerem.

**9. Concluir**

Marcar como `ready` quando o ambiente estiver operacional, mesmo que o convite ainda esteja pendente de aceitação.

Diferenciar claramente:

- Estado de provisionamento.
- Estado da empresa.
- Estado da assinatura.
- Estado do convite.

### Tratamento de falhas

Se uma operação falhar:

- Não duplicar a empresa.
- Não duplicar cobranças.
- Registrar o erro.
- Permitir repetição segura da etapa.
- Retomar o processamento quando possível.
- Executar compensações quando necessárias.
- Exibir estado recuperável ao administrador.
- Não deixar um tenant parcialmente configurado disponível para utilização.

Todas as etapas devem ser observáveis e auditáveis.

---

# 14. RESULTADO DA CRIAÇÃO

Após criar a empresa, apresentar uma tela de conclusão:

**Empresa criada com sucesso**

Mostrar:

- Nome da empresa
- Produto
- Plano
- Proprietário
- Status do ambiente
- Status do convite
- Identificador de acesso

Ações:

- Abrir empresa no SuperAdmin
- Reenviar convite
- Copiar endereço de acesso
- Consultar provisionamento
- Criar outra empresa

Caso existam falhas parciais, não apresentar sucesso total. Mostrar o estado real e as ações de recuperação.

---

# 15. JORNADA DO CLIENTE

Depois da criação, o cliente recebe um convite.

## Fluxo

1. O cliente recebe um e-mail com a identidade do Planora e o nome da empresa.
2. Abre o convite.
3. Confirma sua identidade.
4. Cria sua credencial ou utiliza login existente.
5. Conclui as verificações necessárias.
6. Aceita o vínculo com a empresa.
7. Acessa a experiência inicial do seu ERP.

### Primeiro acesso

Mostrar onboarding conforme o produto.

**Exemplo: pizzaria**

- Confirmar informações da empresa
- Configurar horários de funcionamento
- Configurar pagamentos
- Configurar cardápio
- Cadastrar produtos
- Configurar delivery e retirada
- Configurar funcionários
- Finalizar configuração inicial

**Exemplo: barbearia**

- Configurar horários
- Cadastrar profissionais
- Cadastrar serviços
- Configurar agenda
- Configurar pagamentos

O usuário deve visualizar um checklist de progresso e poder retomar a configuração posteriormente.

Os dados devem ser salvos progressivamente.

O sistema precisa distinguir funcionalidades configuradas, pendentes e não contratadas.

---

# 16. PÁGINA DE EMPRESAS

Criar uma página dedicada à gestão de todos os clientes.

## Cabeçalho

Título: **Empresas**

Descrição: "Gerencie as empresas da sua plataforma."

Ações:

- Buscar
- Filtrar
- Exportar, se autorizado
- + Criar empresa

## Indicadores resumidos

- Total
- Ativas
- Em avaliação
- Suspensas

## Tabela principal

Colunas:

- Empresa
- Identificador
- Produto
- Segmento
- Plano
- Proprietário
- Estado
- Data de criação
- Última atividade, quando disponível
- Ações

### Recursos

- Pesquisa
- Ordenação
- Paginação
- Filtros combinados
- Seleção múltipla
- Filtros salvos
- Colunas configuráveis
- Exportação autorizada

### Ações individuais

- Abrir detalhes
- Editar dados
- Gerenciar assinatura
- Gerenciar módulos
- Consultar usuários
- Consultar auditoria
- Suspender
- Reativar
- Arquivar

Ações em massa só podem ser disponibilizadas quando seguras, justificadas e devidamente autorizadas.

---

# 17. PÁGINA DE DETALHES DA EMPRESA

Ao abrir uma empresa, apresentar um painel individual.

## Cabeçalho

- Nome fantasia
- Identificador
- Produto e segmento
- Estado operacional
- Plano contratado
- Data de criação

Ações contextuais:

- Editar
- Gerenciar assinatura
- Abrir menu de operações

## Abas internas

### Visão geral

Mostrar:

- Dados da empresa
- Produto contratado
- Plano
- Proprietário
- Quantidade de usuários
- Filiais
- Estado da assinatura
- Alertas
- Últimas atividades relevantes

### Dados cadastrais

Permitir editar informações da organização, respeitando validações, auditoria e permissões.

### Proprietários e usuários

- Pessoas vinculadas
- Convites
- Papéis
- Estados das contas
- Ações autorizadas

### Assinatura

- Plano atual
- Recursos contratados
- Periodicidade
- Datas relevantes
- Histórico de alterações
- Cobranças associadas

### Módulos

Mostrar módulos separados por:

- Incluídos
- Ativos
- Disponíveis
- Não contratados
- Incompatíveis

### Cobranças

- Faturas
- Pagamentos
- Pendências
- Eventos financeiros

### Atividade

Histórico de acontecimentos relacionados à empresa.

### Segurança

- Sessões e acessos relevantes
- Alterações de permissões
- Convites
- Eventos de segurança

### Configurações

- Idioma
- Fuso horário
- Identidade
- Recursos permitidos
- Dados operacionais

---

# 18. CICLO DE VIDA DA EMPRESA

Definir estados consistentes para a organização.

Exemplos:

- Draft
- Provisioning
- Ready
- Active
- Suspended
- Archived
- Closed

Esses estados não devem ser confundidos com os estados de assinatura ou convite.

## Regras

O sistema deve controlar quais transições são permitidas.

Exemplos:

- Uma empresa ainda em provisionamento não pode acessar módulos operacionais.
- Uma empresa suspensa deve apresentar uma experiência apropriada conforme o motivo da suspensão.
- Uma assinatura inadimplente não precisa causar suspensão imediata.
- A suspensão deve respeitar regras de cobrança e eventuais períodos de tolerância.
- O arquivamento não deve apagar automaticamente dados.
- Exclusões definitivas devem seguir políticas de retenção, autorização e obrigações aplicáveis.

Todas as transições administrativas relevantes devem gerar eventos de auditoria.

---

# 19. GESTÃO DE PLANOS

Criar um painel de administração dos planos comerciais.

## Listagem

- Nome
- Produto associado
- Preço
- Periodicidade
- Número de assinantes
- Estado
- Data de criação

## Criar plano

Campos:

- Nome
- Descrição
- Produto compatível
- Preço
- Ciclo de cobrança
- Limite de usuários
- Limite de filiais
- Módulos disponíveis
- Limites operacionais
- Recursos adicionais
- Período de avaliação
- Estado de publicação

## Regras comerciais

- Planos podem possuir versões.
- Alterações de preço não devem modificar silenciosamente contratos antigos.
- Assinaturas existentes devem manter referência às condições aplicáveis.
- Mudanças de plano precisam calcular seus efeitos financeiros.
- Recursos personalizados devem respeitar regras explícitas de autorização.
- O sistema deve registrar o histórico de alterações.

---

# 20. ASSINATURAS E COBRANÇAS

Criar um painel financeiro da plataforma.

## Funcionalidades

- Assinaturas ativas
- Avaliações gratuitas
- Renovação
- Upgrade
- Downgrade
- Cancelamento
- Inadimplência
- Histórico de pagamentos
- Descontos
- Reembolsos autorizados
- Faturas
- Conciliação

## Integração Asaas

Preparar uma integração com Asaas, utilizando suas APIs oficiais, contratos vigentes e credenciais configuradas.

Implementar:

- Criação e associação de clientes de cobrança
- Criação de cobranças ou assinaturas compatíveis
- Sincronização de estados
- Processamento de webhooks
- Histórico financeiro
- Tratamento de falhas

### Segurança financeira

- Validar autenticidade de notificações conforme o mecanismo oficial.
- Processar eventos de forma idempotente.
- Não confiar apenas na interface para confirmar pagamentos.
- Registrar referências externas.
- Evitar criação duplicada de cobranças.
- Proteger credenciais.
- Separar ambientes de teste e produção.

Não armazenar dados sensíveis de cartões sem necessidade ou autorização adequada.

---

# 21. CENTRAL DE AUTOMAÇÕES

Criar uma página específica para acompanhar e configurar processos automatizados.

## Automações essenciais

**Criação de empresas**
- Provisionamento
- Configuração inicial
- Convites

**Onboarding**
- Convite pendente
- Primeiro acesso
- Progresso da configuração
- Lembretes permitidos

**Assinaturas**
- Início de avaliação
- Avaliação próxima do fim
- Renovação
- Pagamento confirmado
- Pagamento vencido
- Mudança de plano

**Operações**
- Falhas em integrações
- Processamentos pendentes
- Erros repetidos
- Alertas de indisponibilidade

**Suporte**
- Atribuição de tickets
- Notificações de resposta
- Escalonamento conforme prioridade

## Interface de automações

Mostrar uma tabela com:

- Automação
- Categoria
- Gatilho
- Situação
- Última execução
- Próxima execução, quando aplicável
- Quantidade de falhas
- Ações

Permitir:

- Inspecionar execução
- Consultar histórico
- Reprocessar tarefas elegíveis
- Desabilitar automações configuráveis
- Configurar notificações

Automações críticas de segurança, integridade ou faturamento não devem ser desabilitadas livremente.

---

# 22. CENTRAL DE NOTIFICAÇÕES

Implementar notificações dentro do SuperAdmin.

Categorias:

- Empresas
- Assinaturas
- Financeiro
- Suporte
- Sistema
- Segurança

Recursos:

- Notificações não lidas
- Prioridade
- Agrupamento
- Filtros
- Marcar como lida
- Acesso direto ao contexto
- Preferências por categoria

Evitar notificações duplicadas e excesso de alertas.

Eventos repetitivos podem ser agrupados.

Não enviar informações sensíveis desnecessárias por e-mail.

---

# 23. EQUIPE ADMINISTRATIVA

Separar claramente:

**SuperAdmin de recuperação**
Conta altamente privilegiada, utilizada sob controles reforçados.

**Administrador da plataforma**
Gerencia operações autorizadas.

**Financeiro**
Gerencia planos, faturamento e cobranças conforme permissões.

**Suporte**
Consulta informações necessárias e administra atendimentos permitidos.

**Operações**
Monitora serviços, tarefas e integrações.

**Auditor**
Consulta registros e evidências autorizadas.

## Requisitos

- RBAC
- Permissões granulares
- Princípio do menor privilégio
- MFA para operações sensíveis
- Sessões seguras
- Registro de alterações administrativas
- Aprovação adicional em operações críticas, quando definida

Nunca conceder acesso global apenas porque o usuário possui um papel administrativo dentro de uma empresa cliente.

---

# 24. SEGURANÇA MULTIEMPRESA

A segurança de isolamento entre empresas é obrigatória.

Cada empresa deve possuir um identificador interno imutável.

Todos os dados de negócio devem ser vinculados ao tenant correto.

### Regras obrigatórias

- Consultas protegidas por contexto de tenant.
- Verificações de autorização no backend.
- Controle de acesso independente da interface.
- Filtragem consistente por empresa.
- Proteção contra acesso cruzado por alteração de URLs ou IDs.
- Isolamento de arquivos e armazenamento.
- Isolamento dos processos em fila por contexto.
- Logs com identificadores necessários para investigação.
- Testes automatizados de isolamento.
- Políticas seguras de backup e restauração.

O administrador global poderá consultar informações conforme permissões específicas, mas não deve possuir acesso irrestrito e invisível aos dados operacionais dos clientes.

Qualquer acesso excepcional a ambientes de clientes deve ser controlado, justificado, temporário e auditado.

---

# 25. ARQUITETURA TÉCNICA

Priorizar arquitetura modular, bem documentada e preparada para evolução.

Se o projeto já possuir stack definida, respeitar a arquitetura existente e justificar alterações.

Para implementação do zero, selecionar tecnologias maduras e compatíveis com o escopo, documentando as decisões.

Separar responsabilidades:

- Interface
- Autenticação
- Autorização
- Administração de tenants
- Produtos e módulos
- Planos
- Assinaturas
- Cobrança
- Provisionamento
- Notificações
- Automações
- Auditoria
- Monitoramento

### Entidades fundamentais

- User
- Tenant
- TenantMembership
- TenantProduct
- Product
- Segment
- Module
- ProductTemplate
- Plan
- PlanVersion
- PlanEntitlement
- Subscription
- BillingCustomer
- Invoice
- Payment
- Invitation
- ProvisioningJob
- Automation
- AutomationRun
- Notification
- AuditLog
- SupportTicket
- PlatformRole
- PlatformPermission

Criar entidades adicionais quando houver justificativa técnica.

Não colocar toda a lógica do sistema em um único serviço, controlador ou componente.

### Processamento assíncrono

Operações longas devem utilizar processamento em fila quando apropriado.

Implementar:

- Idempotência
- Retentativas limitadas
- Backoff
- Detecção de falhas permanentes
- Rastreamento de execução
- Recuperação
- Dead-letter queue, quando apropriado

O frontend deve acompanhar o estado real desses processos.

---

# 26. BUSCA GLOBAL

A barra de pesquisa do SuperAdmin deve localizar:

- Empresas
- Proprietários
- Usuários autorizados
- Assinaturas
- Cobranças
- Tickets
- Páginas administrativas

Exibir resultados agrupados e contextualizados.

Recursos:

- Pesquisa progressiva
- Debounce
- Navegação por teclado
- Histórico local de itens recentes, quando apropriado
- Estados de carregamento
- Mensagens para buscas vazias

Respeitar autorização e políticas de privacidade em todos os resultados.

---

# 27. CONFIGURAÇÕES GLOBAIS

Criar uma área de configurações com categorias.

**Geral**
- Nome da plataforma
- Identidade visual
- URL base
- Idioma
- Fuso horário

**Comercial**
- Planos
- Regras de avaliação
- Políticas de assinatura
- Configurações de cobrança

**Comunicação**
- E-mails transacionais
- Templates
- Remetentes autorizados
- Preferências de notificação

**Integrações**
- Asaas
- Provedores de e-mail
- Armazenamento
- Serviços externos

**Segurança**
- Sessões
- Convites
- MFA
- Políticas de acesso

**Operações**
- Filas
- Provisionamento
- Monitoramento
- Políticas de recuperação

Configurações críticas devem ser versionadas, validadas e auditadas.

---

# 28. EXPERIÊNCIA DE USO E MICROINTERAÇÕES

Implementar uma experiência consistente em todas as páginas.

### Tabelas

- Busca integrada
- Filtros discretos
- Paginação
- Skeleton loading
- Estados vazios
- Ordenação
- Menu de ações

### Formulários

- Validação contextual
- Mensagens claras
- Máscaras apropriadas
- Indicador de campos obrigatórios
- Confirmação antes de descartar alterações
- Salvamento de rascunho, quando aplicável

### Modais

- Cabeçalhos claros
- Botões previsíveis
- Cancelamento disponível
- Foco controlado
- Fechamento acessível

### Operações

Após uma ação, o usuário deve perceber:

- Que a operação começou.
- Se está processando.
- Se foi concluída.
- Se falhou.
- Como corrigir ou repetir, quando permitido.

Não exibir mensagens genéricas como "Algo deu errado" quando existir contexto técnico seguro e útil.

---

# 29. DESEMPENHO

O sistema deve funcionar adequadamente com grandes quantidades de empresas.

Aplicar, quando pertinente:

- Paginação no servidor.
- Consultas indexadas.
- Carregamento progressivo.
- Cache com invalidação adequada.
- Processamento assíncrono.
- Otimização de componentes.
- Evitar consultas repetidas.
- Monitoramento de latência.
- Limites de requisições.
- Tratamento de indisponibilidade.

Não carregar a base completa de empresas para realizar filtros na interface.

---

# 30. CONFIABILIDADE E OBSERVABILIDADE

Implementar mecanismos para detectar problemas antes que se tornem falhas generalizadas.

### Monitoramento

- Disponibilidade de serviços
- Latência de APIs
- Erros de autenticação
- Falhas de provisionamento
- Eventos financeiros não processados
- Filas atrasadas
- Falhas de integração
- Erros de banco de dados

### Auditoria

Registrar:

- Identidade do responsável
- Ação executada
- Recurso afetado
- Data e horário
- Resultado
- Identificador de correlação
- Alterações relevantes, sem registrar segredos

Prever retenção, proteção e consulta dos registros.

---

# 31. TESTES OBRIGATÓRIOS

Não considerar a funcionalidade concluída sem testes.

## Testes de criação de empresas

- Cadastro válido
- Dados inválidos
- Documento duplicado
- Slug indisponível
- Plano incompatível
- Proprietário existente
- Proprietário novo
- Falha no envio de convite
- Falha no provisionamento
- Reprocessamento da operação
- Clique duplo em Criar empresa

## Testes de permissões

- Administrador autorizado
- Usuário sem privilégio
- Proprietário de empresa
- Acesso cruzado entre tenants
- Alteração indevida de IDs
- Acesso após suspensão
- Tentativa de utilizar módulo não contratado

## Testes financeiros

- Pagamento confirmado
- Pagamento pendente
- Webhook repetido
- Evento fora de ordem
- Falha temporária da integração
- Upgrade e downgrade
- Cancelamento

## Testes de interface

- Desktop
- Mobile
- Navegação por teclado
- Loading
- Estado vazio
- Erros
- Sucesso
- Responsividade
- Acessibilidade

---

# 32. ORDEM DE IMPLEMENTAÇÃO

Não tentar implementar todos os produtos e módulos de negócio ao mesmo tempo.

Executar o desenvolvimento de forma incremental.

### Fase 1 — Base e interface

- Design system
- Layout do SuperAdmin
- Sidebar
- Topbar
- Autenticação
- Permissões internas
- Estrutura de rotas
- Componentes compartilhados

### Fase 2 — Gestão de empresas

- Banco de dados
- Cadastro
- Listagem
- Busca
- Filtros
- Detalhes da empresa
- Edição
- Estados da organização

### Fase 3 — Criação automatizada

- Assistente de criação
- Produtos e segmentos
- Templates
- Provisionamento
- Convites
- Proprietários
- Recuperação de falhas

### Fase 4 — Planos e assinaturas

- Catálogo de planos
- Benefícios
- Assinaturas
- Integração financeira
- Cobranças
- Webhooks

### Fase 5 — Dashboard operacional

- KPIs reais
- Gráficos
- Empresas recentes
- Alertas
- Atividades

### Fase 6 — Operações avançadas

- Automações
- Monitoramento
- Notificações
- Suporte
- Auditoria
- Segurança adicional

### Fase 7 — Qualidade e produção

- Testes
- Revisão de segurança
- Otimização
- Documentação
- Migrações
- Observabilidade
- Preparação de implantação

Cada fase deve entregar funcionalidades integradas e verificáveis.

Não utilizar dados falsos para simular que funcionalidades incompletas estão prontas.

---

# 33. CRITÉRIOS DE ACEITAÇÃO

O SuperAdmin estará funcional para o fluxo principal quando:

1. Um administrador autorizado conseguir entrar no painel.
2. O Dashboard apresentar métricas reais ou estados vazios apropriados.
3. O botão **+ Criar empresa** abrir o assistente completo.
4. O administrador conseguir selecionar produto, segmento e plano.
5. O sistema validar os dados da empresa.
6. O sistema criar o tenant sem duplicações.
7. Os módulos corretos forem associados.
8. O proprietário receber um convite válido.
9. O proprietário conseguir ativar a conta.
10. O proprietário conseguir acessar somente suas empresas autorizadas.
11. As permissões impedirem acesso indevido.
12. O administrador conseguir consultar o estado do provisionamento.
13. Falhas puderem ser identificadas e recuperadas.
14. As operações relevantes forem auditadas.
15. Os testes essenciais estiverem passando.

---

# 34. RESULTADO VISUAL ESPERADO

A aplicação deve transmitir a sensação de um produto altamente refinado.

Imagine o seguinte:

Ao acessar o Planora SuperAdmin, o administrador encontra uma interface extremamente limpa.

Uma sidebar elegante organiza os principais departamentos da plataforma.

No topo, um cabeçalho discreto mostra o nome da página e um botão destacado **+ Criar empresa**.

Os principais indicadores aparecem em cards pequenos, alinhados e bem espaçados.

Logo abaixo, um gráfico de receita apresenta informações claras, acompanhado por dados de distribuição dos clientes.

Na parte inferior, uma tabela compacta exibe empresas recentes, enquanto uma central de atenção informa apenas acontecimentos realmente importantes.

Ao clicar em **+ Criar empresa**, abre-se um assistente refinado, com indicadores de etapas e formulários objetivos.

O administrador escolhe uma pizzaria, seleciona o plano Pro, cadastra o proprietário e confirma.

O Planora executa as configurações automaticamente, mostra o progresso real e prepara o acesso.

O cliente aceita o convite e encontra seu próprio ERP, pronto para iniciar as configurações comerciais específicas da pizzaria.

**Esse é o nível de integração, automação, simplicidade e acabamento esperado.**

---

# 35. INSTRUÇÃO FINAL PARA A IA DESENVOLVEDORA

Você deve atuar como arquiteto de software, engenheiro full-stack sênior, especialista em produtos SaaS e designer de interfaces empresariais.

Não simplifique o projeto transformando-o em uma demonstração superficial.

Não gere centenas de arquivos sem organização.

Não misture lógica financeira, autorização, cadastro de empresas e interface dentro de um único módulo.

Não utilize botões sem ações reais.

Não ignore testes, falhas, segurança ou estados intermediários.

Não crie configurações desnecessárias quando puder automatizá-las de maneira segura.

Primeiro, analise a base de código existente, caso exista.

Depois:

1. Estabeleça a arquitetura modular.
2. Defina as entidades e os relacionamentos.
3. Planeje a organização das rotas e páginas.
4. Implemente o design system.
5. Desenvolva o fluxo fundamental de criação de empresas.
6. Integre autenticação, planos, módulos e convites.
7. Implemente o Dashboard com informações reais.
8. Adicione operações administrativas e automações.
9. Execute testes e corrija falhas.
10. Documente o funcionamento.

Ao término de cada etapa, informe o que foi efetivamente implementado, o que foi testado e o que permanece pendente.

**PRINCÍPIO DEFINITIVO DO PLANORA:**

> O SuperAdmin deve permitir que uma equipe pequena administre milhares de empresas com organização, segurança, automação e o mínimo possível de trabalho manual.

A experiência deve ser limpa como um produto premium, funcional como um ERP empresarial e automatizada como uma plataforma SaaS moderna.

**Comece pela arquitetura, pelo layout do SuperAdmin e pelo fluxo completo de criação automatizada de empresas.**
