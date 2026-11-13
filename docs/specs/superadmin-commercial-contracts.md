# Planora | Contratos comerciais manuais (0064)

Esta funcionalidade **não realiza cobrança, não valida pagamento, não libera licenças nem ativa o tenant**.

## O que fica registrado

Cada empresa pode ter um vínculo comercial com um plano publicado. O banco captura nome do plano, valor em centavos, moeda BRL e periodicidade **no instante da atribuição**. Se o catálogo for alterado depois, o valor registrado permanece histórico.

Situações:
- `proposed`: proposta registrada, sem acesso automático;
- `trial`: período de teste apenas administrativo, com validade computada no servidor (1 a 90 dias);
- `manual`: acordo manual registrado por operador, sem prova de liquidação;
- `cancelled`: acordo encerrado, preservado para auditoria.

Consultas marcam um trial expirado como `expired`, sem mutar estado nem alterar permissões. **Não inferir receita recorrente a partir do valor de contratos manuais.**

## Controles de segurança

- MFA + sessão + papel `platform.commercial.read` ou `platform.commercial.manage`.
- Papel `planora_control` continua sem SELECT/INSERT/UPDATE em tabelas comerciais. Acesso somente por funções SECURITY DEFINER incluídas explicitamente na allowlist.
- Gravação assinada com HMAC, origem e ator verificados, `Idempotency-Key` UUID, verificação de versão para evitar sobrescrever alterações de outro operador.
- Auditoria de transições com estado anterior, próximo e identificação do operador.
- O controle de idempotência persiste no PostgreSQL. Chaves repetidas com payload alterado são rejeitadas.
- Validação de empresa existente e plano publicado; cancelamento conserva o preço/periodicidade original.
- A UI usa valores de banco e nunca produz valores fictícios de faturamento.

## Limitações para comercialização

**Decisão atual: não usar Asaas nem gateways.** Para habilitar uma empresa com acordo manual ainda faltam: aceite verificável do responsável, regras explícitas de direitos/cotas e módulos, aprovação administrativa com MFA, fluxo transacional de provisionamento, auditoria e testes de restauração. Qualquer obrigação fiscal continua exigindo procedimento válido externo. Não conectar automaticamente o estado `manual` à ativação do tenant nem presumir cobrança ou liquidação bancária.

## Implantação

1. Fazer backup verificado e aplicar migrações 0063 (planos) e 0064 (contratos) **antes** de publicar a API.
2. Confirmar `planora_control` isolado e testes de autorização.
3. Conferir usuário administrador com MFA e permissão comercial.
4. Testar cadastro de plano publicado, proposta de contrato, trial, expiração, replay e cancelamento em ambiente de teste.
5. Monitorar eventos de auditoria, erros 409 e tentativas rejeitadas.
