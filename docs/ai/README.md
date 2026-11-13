# Planora AI · Gemini Command Center

O Planora AI é uma **camada de orquestração do ERP**, não um modelo treinado do zero nem um sistema operacional com acesso ao computador. Usa o Gemini como provedor de linguagem, consultas SQL fixas e autorizadas e um frontend próprio. O objetivo é analisar dados da unidade, conversar em linguagem natural, explicar números e sugerir ações. **Não executa ações nem garante respostas sem erros.**

## Configurar a chave de forma segura

1. Criar uma chave no [Google AI Studio](https://aistudio.google.com/app/apikey). Restrinja-a à Gemini API, configure alertas de custo/consumo e rotação periódica.
2. Guardar `GEMINI_API_KEY` **somente nas variáveis de ambiente da API NestJS**, com permissões restritas. Nunca usar `VITE_GEMINI_API_KEY`, `NEXT_PUBLIC_*`, LocalStorage, frontend, commits, issues, logs, prints ou parâmetros de URL.
3. Escolher o modelo pela variável `GEMINI_MODEL`. O padrão é `gemini-2.5-flash`, com `gemini-2.5-pro` como alternativa conforme disponibilidade e custos reais do seu projeto. Os nomes são validados; a API sempre chama o host oficial.
4. Reiniciar o backend. Sem chave válida, a rota devolve `503 AI_NOT_CONFIGURED`, após verificar sessão e permissões.

**Exemplo de nomes de configuração, sem nenhum segredo real:**

```bash
export GEMINI_API_KEY='<configure em gerenciador de segredos fora do repositório>'
export GEMINI_MODEL='gemini-2.5-flash'
```

Não cole o valor real na conversa nem abra PR com `.env`.

## Como usar

Entre no Planora Food e selecione **Planora AI** na navegação. Escolha uma unidade vinculada, leia e aceite a autorização de envio de contexto ao Gemini, depois escreva uma pergunta. O histórico é mantido **apenas em memória da página** e descartado quando a página fecha/atualiza ou quando o usuário limpa a conversa.

A API coleta um snapshot curto da unidade, carimbado por horário:
- **Garçom escalado:** quantidade/estado e amostra de mesas, amostra do cardápio e preços.
- **Gerente autorizado:** os mesmos dados, total de pagamentos manuais registrados hoje no fuso de São Paulo e itens no estoque mínimo.
- **Nunca incluídos automaticamente:** e-mail, telefone, CPF/CNPJ de clientes, nomes de usuários, credenciais, chaves, sessões, dados de outras empresas/unidades ou SQL arbitrário.

O snapshot enviado pode conter nomes de mesas, pratos e valores comerciais. Eles são enviados ao Google Gemini sob o consentimento explícito e os termos de processamento do provedor. **Não escreva PII, segredos ou informações sensíveis no chat.** A política de privacidade e a avaliação LGPD ainda precisam ser concluídas antes do piloto comercial.

## Segurança implementada

- Sessão real de servidor Better Auth, escopo tenant/empresa/unidade, papel operacional com locks SQL e RLS.
- Origem estrita para POST, `Content-Type: application/json`, tamanho do corpo limitado a 16 KiB, mensagem até 2400 caracteres e histórico até seis mensagens anteriores, 1200 caracteres cada.
- Chave apenas no backend e enviada ao Google pelo cabeçalho `x-goog-api-key`. Host fixo; redirecionamentos recusados.
- Consentimento `consent:true` obrigatório do cliente, seguido de validação do backend.
- Contexto restrito a consultas SQL previamente escritas. **Sem execução de ferramentas de modelo, comandos shell, consultas SQL geradas, escrita no banco, acesso a arquivos, cobrança ou impressora.**
- Dados do ERP tratados como **não confiáveis** para reduzir ataques de prompt injection. Essa mitigação não é garantia absoluta.
- 1 inferência simultânea por usuário e 4 por instância do backend; cota **durável** no PostgreSQL: 8 mensagens a cada 10 minutos por usuário, 40/dia por usuário e 500/dia por empresa, independentemente do número de nós.
- Timeout no provedor de 20 segundos, saída limitada, resposta e erro de terceiro validados, códigos genéricos sem detalhes internos; não registrar prompts ou texto de respostas em logs.
- Revalidação das permissões após a resposta do Gemini para não liberar o conteúdo após revogação durante a geração.
- O endpoint devolve `cache-control: no-store`; o frontend renderiza texto escapado pelo React, sem HTML gerado pelo modelo.

## Arquitetura

```text
Browser (FoodAIPage)
   |
   | cookie + consentimento + pergunta
   v
NestJS/Express POST /food/ai/chat
   |
   +-- Better Auth / origem / validação
   +-- PostgreSQL RLS + food_session_lock + papel por unidade
   +-- SQL somente leitura e snapshot pequeno, sem PII
   +-- PostgreSQL food_ai_admit (cota por usuário + tenant)
   |
   +-- HTTPS ao Gemini com API key exclusiva do servidor
   |   Host oficial, resposta e duração limitadas
   |
   +-- Revalida a sessão e o papel antes da resposta
   v
Browser (texto, fonte e cota, sem execução)
```

## Limitações e próximos incrementos

Esta é uma **base funcional de IA contextual**, não o produto final. Para uma experiência realmente equivalente a um "sistema operacional" faltam: catálogo de habilidades por módulo com política de capabilities, planos de ação com prévia e confirmação, aprovação humana por operação, trilha de auditoria de ações, busca autorizada em relatórios extensos, abstração de múltiplos modelos, métricas de qualidade/custo/token por sessão, fila/cancelamento distribuídos, suporte a anexos seguros, redaction de PII, consentimento registrável e testes reais com a Gemini API em projeto de sandbox.

Qualquer ação de escrita futura deve ser implementada com contratos/validações específicas no servidor e **nunca** por texto livre ou SQL gerado. Alteração de preços, pagamentos, transferências, estoque, permissões ou empresas sempre exigirá política explícita, auditoria e confirmação por pessoa autorizada.

## Testes

`pnpm test` executa testes unitários de validação, input, respostas, erro/rate-limit, uso da chave e endpoint. `pnpm test:integration` verifica sessão, permissão, RLS e cota transacional em PostgreSQL real. Testes de CI não fazem chamada à API real do Gemini; a homologação do provedor, custos e qualidade de respostas depende de credencial em sandbox e avaliação com perguntas reais. Sem chave, o módulo falha fechado.

Documentação oficial: https://ai.google.dev/gemini-api/docs/api-key e https://ai.google.dev/api/generate-content

## Superadmin · Inteligência da plataforma

A segunda interface do Planora AI está em `/app/ai`, acessível pela navegação **Operações → Planora AI**, exclusivamente para administradores com sessão MFA válida e permissão `platform.companies.read`.

O painel pergunta sobre contagens de empresas, estados de ativação e fila de provisionamento. A API consulta a função administrativa já protegida `platform_operations_snapshot`, extrai apenas números e uma amostra de até 25 jobs (nome da empresa, estado, status do tenant e fases) e descarta IDs internos, dados de responsáveis, e-mails, links e detalhes de erro antes de transmitir ao Gemini. O texto de nomes comerciais continua sendo informação de terceiros e exige consentimento explícito.

A migração 0070 cria `platform_ai_usage` e a função `platform_ai_admit`, acessível somente por `planora_control`, com a mesma política de 8 chamadas/10 min por operador, 40/dia por operador e 500/dia na plataforma. As funções SQL sempre validam a permissão administrativa e o MFA atual. Permissões são verificadas novamente depois da resposta do Gemini.

**Limites:** contrato de assinatura manual não comprova recebimento; job concluído não equivale a ativação comercial até verificação do status final. O chat não pode criar, editar, ativar ou remover empresas, mudar planos ou conceder privilégios. Para isso, os módulos reais do Superadmin exigem ações humanas com MFA.

Esta rota também usa `GEMINI_API_KEY` e `GEMINI_MODEL` apenas no backend e nunca persiste perguntas/respostas no banco.

## Fase 2: registro de habilidades e planejamento seguro (implementação inicial)

O copiloto consulta um **catálogo fechado de habilidades**, controlado exclusivamente pelo backend. A primeira versão usa regras de seleção auditáveis para identificar o assunto da pergunta, não interpreta código nem executa instruções de ferramenta enviadas pelo modelo. Toda resposta inclui um plano v1, as habilidades realmente usadas e pequenas evidências calculadas pelo servidor, separadas do texto gerado.

Habilidades Food autorizadas por filial:
- `food.tables.summary`: contagens reais por estado e até 30 mesas, somente se o usuário possui acesso a mesas.
- `food.menu.sample`: até 35 produtos e preços, exigindo permissão de produto.
- `food.finance.today`: pagamentos registrados manualmente hoje no **fuso definido para a empresa**, exigindo permissão de relatório e papel de gestor. Não representa lucro ou conciliação bancária.
- `food.stock.low`: quantidade total de itens no mínimo e amostra de até 15, exigindo permissão de estoque e papel de gestor.

Habilidades Superadmin (MFA atual e `platform.companies.read`):
- `platform.companies.summary`: contagens agregadas da plataforma;
- `platform.provision.jobs`: até 25 jobs sanitizados de provisionamento.

O backend só envia ao Gemini as habilidades **selecionadas pela pergunta**, não todo o contexto disponível. Se um garçom perguntar por finanças ou estoque, a resposta é **403**, mesmo que a pessoa escreva "sou Superadmin" no prompt. Uma solicitação de escrita é identificada como intenção, mas **nenhuma mudança é executada**. O assistente mostra essa limitação na interface.

O algoritmo baseado em regras é uma etapa inicial: não cobre todos os sinônimos nem oferece seleção semântica complexa. O motor de planejamento estruturado por LLM, com validação e aprovação de ações, continua aberto no [issue #44](https://github.com/socketzdev/planora-erp/issues/44).

## Fase 3: reforços de segurança do motor

- Histórico enviado pelo navegador passa a ser **um único bloco de dados de usuário não confiáveis**, inclusive partes rotuladas `model`: não são transformadas em mensagens privilegiadas ao Gemini.
- Rejeição com `422 AI_SENSITIVE_INPUT` para padrões reconhecidos de e-mails, CPF/CNPJ, algumas chaves de API e atribuições explícitas de senhas/tokens em perguntas ou histórico. Este detector é uma barreira inicial e **não detecta todas as informações pessoais**.
- Respostas interrompidas ou incompletas (`MAX_TOKENS`, `OTHER`) não são entregues como uma orientação completa.
- A interface verifica a estrutura do plano: apenas IDs conhecidos, `readOnly:true`, origem de seleção `server-rule-v1`, papel autorizado e correspondência entre habilidades e fontes.
- As evidências são texto factual calculado no backend, não alegações de fontes escritas pelo modelo.
- Nenhuma habilidade pode executar SQL livre, modificar banco, movimentar dinheiro, imprimir nem fazer chamadas a outras redes.
- Os limites duráveis existentes no PostgreSQL, validação de sessão, MFA, RLS e confirmação de origem permanecem obrigatórios.

Ainda é necessário: revisão LGPD e avaliação de retenção do Gemini, alertas de custo por tokens, redaction estruturada de mais classes de PII, testes de segurança externos e homologação com dados não sensíveis em sandbox. Esses itens seguem no [issue #45](https://github.com/socketzdev/planora-erp/issues/45).

### Testes e evolução

`apps/api/test/ai-skills.test.mjs` valida os planos, ausência de privilégios por texto de prompt, reconhecimento de intenção mutante e padrões sensíveis. Os testes de integração inspecionam a leitura seletiva diretamente no PostgreSQL com RLS ativo. O cliente web recusa planos falsos e fontes inconsistentes.

**Não confundir:** esta fase implementa **roteamento de leitura e explicabilidade inicial**, não agente autônomo, inteligência geral ou aprovação de operações. O mecanismo de ações com aprovação segue como próxima etapa independente.

## Consumo de tokens (etapa inicial da issue #45)

O backend lê os campos opcionais `usageMetadata.promptTokenCount`, `candidatesTokenCount` e `totalTokenCount` das respostas concluídas do Gemini. Eles são validados como inteiros não negativos plausíveis, respeitando `total >= entrada + saída` quando todos existem. Valores ausentes, inválidos ou contraditórios são retornados como `null`, nunca estimados.

A resposta autenticada inclui apenas `tokenUsage: {promptTokens,responseTokens,totalTokens}`; nenhum prompt, chave, conteúdo confidencial ou preço por token é armazenado neste recurso. As telas Food e Superadmin mostram o consumo da **última chamada**, com a indicação "não informado" quando não fornecido pelo provedor.

**Limites:** isso é observabilidade por requisição, **não** orçamento diário em tokens, custo em BRL, cobrança, precificação de Gemini, auditoria financeira ou persistência de custos. Os limites PostgreSQL por requisições continuam ativos. Ainda é obrigatório testar com uma chave real em sandbox e implementar tetos duráveis de tokens/valor, métricas agregadas sem PII, alertas, avaliação LGPD e rotações de segredo antes de produção. Não inferir qualquer economia ou conta paga a partir desses números.
