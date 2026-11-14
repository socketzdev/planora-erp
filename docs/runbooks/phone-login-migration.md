# Acesso por celular e senha, migração gradual

## Estado

O Planora permite usar **celular E.164 + senha** na tela de login para **contas com número verificado previamente e vinculadas com segurança**. O caminho existente de e-mail e senha continua ativo para contas antigas e recuperação compatível. Este passo **não** envia mensagens WhatsApp, SMS ou e-mail, portanto não cobra por cada login. Não é uma migração integral de identidade.

### Arquitetura

- API `POST /api/auth/sign-in/phone` aceita `{phoneNumber,password,rememberMe?}`. A API busca no banco de **identidade** um telefone marcado como verificado; então delega o teste da senha, a sessão e o segundo fator ao manipulador oficial já configurado do Better Auth. Nunca devolve o e-mail associado ao número.
- O mesmo controle de tentativas por conta protege a entrada por telefone; o valor de chave é derivado por HMAC, nunca gravado em texto claro. A política de proteção adicional por IP da autenticação existente permanece.
- Alteração SQL é somente aditiva: `phoneNumber` único (nullable), `phoneNumberVerified=false` por padrão. Nada preenche números, altera IDs, redefine senhas, concede acessos ou invalida sessões automaticamente.
- Números só são aceitos em E.164 com DDI explícito, ex.: `+5516999999999`. A interface permite espaços, parênteses e hífens.
- **Sem verificação de posse implementada ainda**, nenhuma conta antiga passa automaticamente a acessar por telefone. Não defina `phoneNumberVerified=true` somente porque alguém digitou um número; é preciso verificar titularidade por canal confiável e autorização do vínculo.

### Pendências antes de remover e-mail

1. Implementar o vínculo por usuário/convite autenticado com confirmação da posse do número, preferivelmente via webhook oficial assinado de mensagens WhatsApp iniciadas pelo usuário; aplicar expiração, uso único, deduplicação e limite de tentativas.
2. Migrar convites, criação de empresa, primeiro administrador e recuperação de senha para celular sem e-mail externo. Senha esquecida não pode ser recuperada só por posse de um chip, especialmente no Superadmin; manter o MFA e duplo controle.
3. Integrar passkeys/WebAuthn usando o plugin auditado compatível com Better Auth, com tabela, UX de registro/revogação e teste real em navegadores e HTTPS. **Passkeys ainda não foram habilitadas**.
4. Testar no localhost HTTPS e no dispositivo físico; só depois retirar a dependência SMTP dos fluxos legados.

WhatsApp permanece opcional. O módulo de parser de webhook existente não é um serviço de verificação ativo. Não use bibliotecas não oficiais do WhatsApp Web para autenticação.
