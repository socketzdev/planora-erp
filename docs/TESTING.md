# Validação e testes

## O que é testado automaticamente

`node --test tests/*.test.mjs` executa testes reais de HTTP e SQLite em memória, sem serviços pagos e sem dependências npm:

- Saúde do banco, origem de POST, credenciais erradas e login válido.
- Cookie HttpOnly e SameSite=Strict, sessão ativa, logout e revogação.
- Troca de senha, revogação de sessões e rejeição da senha antiga.
- Registro e confirmação de MFA TOTP, códigos de recuperação e não reutilização.
- Proteção de brute-force por conta.
- Validação negativa de JSON/tipos, rotas inexistentes.
- Vetor RFC 6238, cifragem AES-GCM, HMAC de código de recuperação e hash de senha.

## O que ainda exige homologação

- Build e testes reais no navegador da interface com `npm install` e preset `b2pjIZwOW` aplicados. Não estavam disponíveis no ambiente de geração por indisponibilidade do npm.
- TLS/proxy real, cookies Secure com nome `__Host-`, domínio de produção e origens.
- Corridas entre requisições TOTP, carga alta e recursos de banco/limite.
- Testes adversariais de CSRF, XSS, brute-force distribuído e recuperação humana de conta.
- Padrões de observabilidade, integridade de backups, restauração, auditoria e atualização segura.

## Comandos

```bash
node --test tests/*.test.mjs
npm install
npm run build
```

Atenção: Node 22.16 emite aviso experimental de `node:sqlite`. Esse aviso deve ser acompanhado nas atualizações da runtime; não desligue avisos como substituto de homologação.
