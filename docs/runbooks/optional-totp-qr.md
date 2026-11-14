# Autenticador opcional com QR Code (Superadmin)

## Comportamento por conta

- **Sem TOTP configurado:** na primeira visita ao console, o sistema oferece cadastro do autenticador com QR Code e chave manual. O usuário pode clicar em **Pular por enquanto · somente leitura**. O botão faz POST com origem validada; o backend emite cookie HttpOnly e SameSite=Strict (Secure em HTTPS), atrelado a usuário, sessão, concessões e geração de MFA, válido por até 60 minutos.
- **Ao pular:** acesso apenas às permissões de consulta da plataforma (visão geral, catálogo, papéis) que a conta já possua. Cadastros, alterações e ativação de empresas, planos, sessões administrativas e dados de clientes permanecem bloqueados. A página /app/autenticador permite ativar posteriormente.
- **TOTP já ativado:** não é possível pular. Better Auth exige o código durante login com senha, e o Superadmin exige uma segunda comprovação por sessão, como antes.
- **Fator pendente:** começar uma configuração altera a geração de MFA e invalida qualquer adiamento anterior.
- **Conta ou concessão revogada, sessão expirada, origem inválida ou token adulterado:** acesso recusado.

## QR Code

A URL otpauth://totp é gerada só após confirmar a senha atual. O QR Code é produzido em memória no navegador com a biblioteca MIT já incluída no repositório. Nenhum serviço externo recebe a chave. Também há chave manual e link de abertura do aplicativo. O segredo nunca é salvo em armazenamento permanente do navegador.

## Testes e homologação

CI: assinatura, expiração, sessão/usuário, revogação, CSRF, controle das permissões de consulta, integração com fator já configurado e QR local. Para testar no localhost, use uma conta administrativa ainda sem TOTP e depois outra já configurada. Confirme leitura do QR com celular e código válido. Não desligue o MFA de administradores existentes.

O adiamento não é um bypass de operações sensíveis. A recuperação controlada de segundo fator continua em seu procedimento próprio.
