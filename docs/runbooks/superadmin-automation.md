# Superadmin: automação de acompanhamento e segurança operacional

Atualizado em **14/11/2026**. Este runbook descreve o comportamento realmente implementado na branch e os testes necessários para homologação local. Ele **não** promete automação de ativação, pagamento, convites WhatsApp ou presença garantida do worker.

## O que já é automático

1. No cadastro de empresa, a transação de criação gera empresa, unidade Matriz e uma entrada persistida na **fila de provisionamento**. O operador não deve criar manualmente uma segunda empresa se houver resposta de rede indefinida: existe controle de tentativa e idempotência.
2. O **worker separado** (`apps/api/src/provisioning/worker.ts`) lê `PROVISION_DATABASE_URL`, faz claim da fila, valida etapas e reconcilia estados com funções SQL. A UI **não** executa o worker. Verifique sua execução antes de atribuir atrasos à interface.
3. Em `/app/empresas/<tenantId>/<companyId>`, a interface consulta automaticamente os detalhes e pré-requisitos **somente por GET**, quando o espaço continua pendente:
   - 15 segundos: `queued`, `running`, `retry_wait`;
   - 45 segundos: `blocked`, `failed`, `completed` ou preparação ainda não criada, caso espaço continue pendente.
   - Ao retornar para uma aba visível ou reconectar, uma atualização é acionada sem iniciar diversas requisições simultâneas.
   - O relógio **não é tempo real**; o resultado depende de conexão, backend, worker e PostgreSQL.
4. A tela mantém os **últimos detalhes confirmados** durante sincronização; se a leitura falhar, a interface explica que dados podem estar desatualizados e oferece tentativa manual. Se acesso for revogado ou empresa deixar de existir, deixa de mostrar o cadastro.
5. O **Centro de Operações** acompanha os jobs a cada 45 segundos enquanto ativo, com proteção contra atualizações concorrentes, suspensão quando invisível/offline e retomada ao voltar. O Dashboard tem proteção equivalente.
6. O modal de **reprocessar** respeita teclado, Escape (exceto envio em andamento), foco inicial e foco restaurado. A referência de idempotência é conservada para reconciliação em caso de conflito ou resultado incerto.
7. Os painéis continuam separados por permissões: o servidor autoriza cada consulta e cada mutação. A UI não cria acessos, não aprova despesas e não habilita planos apenas por estar em modo automático.

## O que deliberadamente NÃO é automático

- **Ativar empresa**: requer validação de responsável, contrato e requisitos de provisionamento, confirmação explícita e MFA recente, além de auditoria. O frontend não deve executar essa ação por polling.
- **Reenfileirar jobs falhos**: exige revisão humana e uso explícito do botão de reprocessamento. Nunca reprocessar uma falha infinitamente via timer.
- **Criar vínculo com responsável**: a pessoa confirma no seu próprio acesso, sem inventar convite enviado por e-mail ou WhatsApp. A migração de identidade baseada em telefone ainda é pendente na [issue #78](https://github.com/socketzdev/planora-erp/issues/78).
- **Pagamento e emissão fiscal**: não existem automações de gateway ou emissão fiscal nesta fase.
- **Concluir implantação em máquina do usuário**: depende de iniciar a API, o PostgreSQL, o worker e o proxy TLS de acordo com [localhost-production.md](localhost-production.md).

## Teste manual de aceitação no localhost

1. Inicie PostgreSQL separado, API e worker pelos comandos do [guia local](localhost-production.md), sem expor o servidor administrativo na internet.
2. Acesse o Superadmin com MFA, crie uma empresa Food usando dados fictícios e observe o resultado de Matriz/fila, sem cliques duplicados.
3. Abra os detalhes e confirme que as etapas se atualizam sem clicar em “Atualizar andamento”. O intervalo é adaptativo e a UI mostra a hora da última consulta.
4. Pare temporariamente apenas o worker num ambiente descartável: as etapas não devem avançar artificialmente, mas a UI deve continuar funcional. Religue o worker e confirme que o estado volta a evoluir.
5. Teste com a aba oculta, desconexão temporária e retorno de foco. As consultas retomam; não deve haver enxurrada de GETs concorrentes.
6. Em uma empresa sem responsável/plano, observe os bloqueios sem a UI ativá-la. Configure os requisitos com acesso autorizado e repita o teste.
7. Force erro de rede no recebimento de uma resposta de cadastro/retry e confirme que a UI preserva a chave de idempotência e instrui a verificar o resultado antes de reenviar.
8. Abra o Centro de Operações, teste filtros/CSV e reprocessamento com teclado: Tab não escapa do modal; Escape cancela antes de enviar e o foco retorna ao botão.
9. Revogue a permissão do operador em uma sessão diferente. A próxima leitura protegida deve solicitar revalidação em vez de exibir dados antigos.
10. Colete screenshots desktop e celular, registros de API e worker, duração das transições, eventuais jobs parados e arquivos de log **sem segredos**.

## Evidência automatizada

- `apps/web/test/platform-auto-refresh.test.mjs`: intervalos de estado e guardas de visibilidade, conexão e mutações; presença das ligações no código de detalhes/operações.
- Suíte web, API e PostgreSQL de CI continuam cobrindo criação, idempotência, ativação MFA, isolamento e provisionamento transacional.

**Limite de evidência:** testes unitários, typecheck e CI não provam operação do worker e da UI no computador local do usuário. UI **não pode ser chamada de 100% livre de bugs** sem uma homologação do fluxo inteiro, inclusive aparelhos físicos e interrupções de rede.
