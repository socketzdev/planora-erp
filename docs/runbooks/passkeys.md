# Passkeys oficiais para o Planora

O plugin `@better-auth/passkey` está fixado na versão `1.7.14`, compatível com o Better Auth existente. A migração SQL `0099_passkeys` armazena apenas chaves públicas e metadados WebAuthn no banco de identidade isolado.

## Ativação e segurança

Configure `PLANORA_PASSKEY_ENABLED=true` somente após aplicar as migrações e testar em navegador seguro. WebAuthn exige HTTPS fora de `localhost` e um domínio `rpID` que corresponda ao host da interface. Em desenvolvimento, prefira `localhost` em vez de acessos por IP.

O usuário precisa estar autenticado e informar a senha atual para cadastrar, renomear ou revogar uma passkey. O servidor fornece um cookie HttpOnly assinado, limitado a cinco minutos e à sessão Better Auth, além de limitar tentativas por usuário e IP. Para Superadmin, o TOTP independente continua obrigatório. O login com passkey é opcional, preservando celular+senha e e-mail legado.

## Homologação pendente

Antes de ativar comercialmente, testar em Chrome, Firefox e Safari, Android/iOS, chaves FIDO2 reais, sessões expiradas, dois navegadores, clonagem/replay de respostas, segundo fator de Superadmin, perda do dispositivo, recuperação de conta e revogação de credenciais. A CI não emula todos os autenticadores reais.

Sem a flag ativada, nenhuma rota de cadastro de passkey fica disponível. A verificação de posse de celular por WhatsApp continua um fluxo independente, sem envio de mensagens automáticas.
