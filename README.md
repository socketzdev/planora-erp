# Planora

**Escopo atual: somente uma tela de login do shadcn/ui e seu backend real de autenticação.** Sem Superadmin, dashboard, Planora Food ou componentes visuais legados.

## Iniciar no Fedora / Linux

Requisitos: Node.js **22.16+** (preferencialmente Node.js 24 LTS para ambientes novos), npm e um navegador. O backend usa `node:sqlite`, ainda experimental no Node.js 22; os avisos de experimentalidade não significam que a autenticação seja fictícia.

```bash
npm install
npm run auth:setup
npm run auth:create -- seu@email.com
```

O comando `auth:create` solicita a senha **sem exibi-la no terminal**. O mínimo é 12 caracteres; guarde-a em um gerenciador de senhas. Nunca passe a senha como argumento na linha de comando.

Abra dois terminais na raiz do projeto:

```bash
# Terminal 1: backend real
npm run dev:api
```

```bash
# Terminal 2: tela shadcn/ui
npm run dev
```

Abra `http://localhost:5173`. Entre com o e-mail e a senha criados. A tela passa a mostrar a sessão autenticada e um botão para sair. Nenhuma outra página é criada.

Se você **já tiver** um arquivo `.env`, `auth:setup` não o modifica. Para recuperar uma senha perdida, um operador com acesso à máquina pode executar:

```bash
npm run auth:reset -- seu@email.com
```

Para executar testes **sem instalar dependências frontend**, rode `node --test tests/*.test.mjs`. Para validar também a interface, rode `npm run build` depois de `npm install`.

## Preset do visual

O visual é derivado do bloco oficial `login-01` do shadcn/ui. Os componentes estão em `src/components/ui`, sem CSS legado.

**Preset solicitado:** `b2pjIZwOW`.

```bash
npm run setup:preset
```

Esse comando executa `shadcn apply --preset b2pjIZwOW --yes` para aplicar a configuração exata do preset à base. **Não foi possível executá-lo neste ambiente**, porque o registro npm não estava acessível; aplique-o localmente e verifique com `npm run build`.

## Funcionalidades realmente implementadas

- Login por e-mail e senha com hash scrypt (memória intensiva, sal individual).
- Sessão aleatória armazenada por hash no SQLite, cookie HttpOnly / SameSite=Strict e Secure em produção.
- Consulta da sessão (`/api/auth/me`), logout e revogação de todas as sessões.
- Troca de senha com reautenticação e encerramento de todas as sessões antigas.
- Limitação de tentativas por IP **e** por conta, mensagens de credenciais genéricas e auditoria mínima.
- Autenticação opcional em dois fatores por aplicativo TOTP, com segredo cifrado AES-GCM e códigos de recuperação de uso único.
- Criação de contas e recuperação emergencial de senha pelo terminal, **sem cadastro público**.
- API local sem serviços pagos ou keys expostas no navegador.

A configuração do 2FA é feita via endpoints documentados. A interface continua **somente o login** e pede código automaticamente se o usuário já habilitou o autenticador. Não existe uma tela de configurações nem QR code visual nesta fase.

## Documentação essencial

- [Arquitetura e modelo de ameaças](docs/AUTH_ARCHITECTURE.md)
- [Contrato da API](docs/API.md)
- [Operação e recuperação](docs/RUNBOOK.md)
- [Implantação segura](docs/DEPLOYMENT.md)
- [Estratégia e limites de testes](docs/TESTING.md)
- [Regras permanentes do projeto](AGENTS.md)

## Limites e produção

O login já tem backend funcional e testes de integração locais. **Isso não equivale a uma homologação de produção.** O banco SQLite foi escolhido para um servidor simples e local; para múltiplas instâncias/alto volume, será necessária uma arquitetura com banco externo, limites distribuídos e testes de carga. Faltam ainda instalação real de dependências e build do frontend neste ambiente, supervisão de processos, HTTPS/proxy de produção, backups automatizados, monitoramento externo e auditoria de infraestrutura. Não use dados reais até validar essa infraestrutura.

Os arquivos anteriores foram removidos da **árvore atual**; o Git mantém commits antigos no histórico e backups em outras branches. Isso é intencional, para segurança contra perda acidental, e não coloca código legado no aplicativo.
