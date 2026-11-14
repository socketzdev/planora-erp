# Riscos

| Risco | Probabilidade / impacto | Mitigação | Responsável |
|---|---|---|---|
| Vazamento entre tenants | desconhecida / crítico | RLS, autorização e testes A/B com pool | técnico a designar |
| Erro financeiro ou duplicação | desconhecida / crítico | decimal, transações e idempotência | técnico e negócio a designar |
| Cobertura fiscal insuficiente | desconhecida / alto | escopo por jurisdição, parceiro e homologação | fiscal a designar |
| Impressão falha | desconhecida / alto | teste físico e recuperação | operação a designar |
| Offline presumido | desconhecida / alto | definir operações e conflitos antes de prometer | produto a designar |
| Infraestrutura não disponível | alta / médio | obter banco de teste isolado | técnico a designar |
| Dependências incompatíveis | desconhecida / médio | instalar e executar conjunto fixado | técnico a designar |
| Custo do piloto desconhecido | alta / alto | cotações e cenários explícitos | negócio a designar |

| Risco atual | Impacto | Situação |
|---|---|---|
| Perda do autenticador de um administrador | Alto | Recuperação de MFA ainda não implementada; não liberar operação em produção. |
| Credencial de runtime da identidade comprometida | Crítico | Runtime ainda escreve em tabelas de identidade e sessão; segregar credenciais e revisar arquitetura antes de produção. |
| Proxy não substitui o IP do cliente | Alto | Exigir proxy confiável configurado e cabeçalho sobrescrito conforme README; validar implantação real. |
| Concessão ou revogação administrativa sem auditoria | Alto | Não há fluxo de concessão com identificação humana; o registro técnico pode ser alterado pelo proprietário do banco. Implementar auditoria independente e revisão antes de liberar operações sensíveis. |

| Requisição em andamento durante revogação | Médio | A leitura atual valida a autorização no início; operações futuras com dados sensíveis exigem política transacional explícita. |
| Contexto de tenant forjado por SQL arbitrário | Crítico | Variáveis de contexto são definidas pelo runtime; RLS protege contra filtros omitidos, mas não contra credencial comprometida ou injeção SQL. Reforçar a fronteira antes de produção. |
| Cobertura parcial de isolamento | Alto | As verificações atuais cobrem as leituras implementadas de tenants, empresas e unidades e a criação administrativa pendente. Arquivos, filas, relatórios e escritas operacionais por tenant ainda não existem. |
| Comprometimento do runtime de identidade | Crítico | As tabelas de contas e fatores ainda são graváveis pelo runtime. A assinatura SQL da criação não impede um invasor de assumir um administrador pela identidade comprometida; separar a identidade administrativa antes de produção. |
| Dados cadastrais em logs do banco | Alto | A resposta de conflito não inclui CPF/CNPJ, mas parâmetros SQL podem ser registrados conforme a configuração do servidor. Restringir logs e testar redação na infraestrutura real. |
| Chave de assinatura administrativa | Alto | A chave fica fora do repositório e é separada da conexão SQL; comprometimento da chave junto ao acesso de controle permite assinar gravações. Provisionar, rotacionar e monitorar em infraestrutura apropriada. |

| Recuperação de cadastro entre dispositivos ou após limpeza do navegador | Alto | A referência da tentativa é local ao navegador; os 100 últimos comprovantes por operador são retidos. A perda do armazenamento, a troca de dispositivo, dados diferentes ou operadores distintos podem impedir a detecção de duplicidade quando não há CPF/CNPJ. Evoluir a reconciliação durável no servidor. |
| Preparação incompleta de empresa | Alto | A fila cria vínculos de responsáveis com aceite e auditoria, mas ainda não associa planos nem ativa o tenant. A resolução dessas etapas ainda precisa ser implementada e verificada. |
| Identidade dos processos da fila | Médio | O identificador de trabalhador nos eventos é fornecido pelo próprio processo e serve apenas para correlação; não comprova identidade de operador. Os eventos permanecem no mesmo banco e não formam auditoria independente. |
| Recuperação de retomada entre dispositivos | Médio | A referência e o comprovante da retomada ficam no navegador e são limitados aos 100 mais recentes por operador. Outro navegador, outro operador ou limpeza do armazenamento podem impedir a recuperação da intenção anterior. |
| Indisponibilidade dirigida ao login | Médio | Dez tentativas por identificador em quinze minutos bloqueiam temporariamente novas tentativas, mesmo quando bem-sucedidas. Um terceiro que conhece o endereço pode provocar esse bloqueio. Revisar a política, adicionar observabilidade e proteção de rede antes de produção. |
| Acúmulo de limites de login | Médio | Registros com mais de uma hora são removidos em lotes apenas quando há novos logins. Uma enxurrada de identificadores distintos ainda pode consumir banco antes de expirar; controles de borda e retenção operacional precisam de validação. |
| MFA em login social | Alto | Por leitura da versão instalada do Better Auth, o desafio TOTP automático cobre login por senha, mas não o callback social. O console e as três leituras atuais de contexto de tenant exigem prova MFA separada para administradores. Futuras rotas devem preservar essa verificação. A integração Google real não foi exercitada. |
| Alteração administrativa concorrente | Médio | A fronteira entre usuários e administradores recusa imediatamente alguns conflitos de bloqueio para evitar espera circular. Uma operação afetada deve ser repetida após a transação concorrente terminar. |

| Recuperação de MFA sem prova humana de duas identidades | Crítico | PR #70 cria controle de dois papéis DB e auditor externo; operadores, custódia, WORM e testes reais ainda devem ser homologados. |
