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
