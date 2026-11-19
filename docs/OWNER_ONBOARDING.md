# Onboarding do primeiro proprietário (v10)

## Implementado

O Superadmin pode criar empresa e informar o e-mail e número WhatsApp internacional do primeiro proprietário no mesmo formulário. A operação grava empresa, configurações, workspace **vazio** e convite de proprietário de forma atômica no SQLite, com chave de idempotência. Também pode entrar em **Empresas → Estrutura → Equipe e permissões** para enviar ou reemitir um convite de proprietário com telefone.

O convite tem token aleatório de 256 bits, armazenado somente como SHA-256, e expira em 48h. O link é exibido uma única vez, para envio manual por canal confiável. Se um pedido de criação for repetido com a mesma chave, a API responde com `replayed: true`, não duplica empresa ou convite e **não** retorna o token novamente. A interface mostra instruções de recuperação nesse caso, em vez de fechar silenciosamente. Se o link se perder, o Superadmin deve abrir **Empresas → Estrutura → Equipe e permissões**, revogar o convite pendente (caso exista) e emitir outro.

## Jornada em produção

1. Superadmin autenticado com MFA cria empresa e preenche e-mail e WhatsApp do responsável (com `+` e código do país).
2. O destinatário recebe o link de convite pelo canal externo escolhido pelo operador. O link usa fragmento `#invite=...`, não parâmetro de URL enviado ao servidor.
3. Para **conta nova** com convite de proprietário com telefone, o usuário solicita um código real via WhatsApp Cloud API oficial. A Meta deve estar configurada com token, número remetente e template de autenticação aprovado.
4. Digita código de seis dígitos e define senha forte (12 a 128 caracteres). O backend verifica código HMAC, prazo e tentativas, cria usuário e membership owner **na mesma transação**, e associa o WhatsApp verificado à conta; o convite é consumido atomicamente.
5. A interface faz login normal com a nova senha e abre o workspace isolado da empresa. O Food operacional não existe ainda.

**Convites para contas preexistentes:** usuário precisa estar autenticado com a identidade de e-mail exata da conta e pode aceitar sem um novo OTP. Isso não libera cadastro anônimo. Convites de gerente/garçom/caixa continuam sem autoinscrição pública em produção.

## Regras de segurança

- **Fail-closed:** Meta desabilitada, convite sem telefone ou inválido não permitem criar conta em produção. Nunca liberar pelo link sozinho.
- OTP de 6 dígitos válido por 5 minutos, hash HMAC-SHA256 com chave do backend, até 5 erros, máximo 5 solicitações por convite/hora e intervalo mínimo de 60 segundos. Em produção, o código é validado e os erros são contabilizados **antes** do cálculo custoso de hash de senha; a transação final revalida o código e a identidade.
- Nenhum OTP ou access token retornado ao cliente, logado ou armazenado em claro; telefone é persistido para vínculo da conta e usado para envio.
- Cadastro e convite no mesmo commit SQLite. O aceite verifica convite ativo, tenant ativo, telefone ainda não vinculado, código válido e autorização. Replay, revogação, expiração e tentativa de vínculo cruzado são bloqueados.
- HTTP mutável exige `Origin` exata. Serviço opera sob HTTPS com cookies de sessão seguros em produção.
- A verificação prova **posse temporária do número WhatsApp**, não propriedade legal da empresa nem titularidade independente do endereço de e-mail. O Superadmin deve verificar a identidade comercial do responsável e entregar o link com cuidado.

## Configuração e homologação externa pendente

Configure `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_AUTH_TEMPLATE` e `WHATSAPP_TEMPLATE_LANGUAGE` no arquivo privado de ambiente do servidor. O endpoint de verificação do responsável envia o código diretamente à Meta e responde com falha segura se a API recusar o envio; diferentemente da fila de OTP de login, esse endpoint de onboarding não possui despacho assíncrono persistente. O envio e o recebimento **reais** ainda não foram comprovados, e a Meta pode cobrar mensagens.

Arquivos: `server/team.mjs`, `server/admin.mjs`, `server/app.mjs`, `server/db.mjs`, `src/components/superadmin/create-company-dialog.tsx`, `src/components/tenant/team-management.tsx` e `src/components/tenant/accept-invite.tsx`.

Testes locais de regressão: `tests/owner-onboarding.test.mjs` com transporte Meta simulado, `npm test`, `npm run test:production`, `npm run test:e2e`; CI CircleCI na SHA exata e prova de entrega externa continuam obrigatórios antes de clientes reais.

