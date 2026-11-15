# Planora

Projeto novo, somente **tela de login** com React, Vite e componentes oficiais shadcn/ui.

O projeto anterior não está presente na árvore atual de arquivos. Nenhum dashboard, ERP, Food, Superadmin, agente, rota extra ou CSS visual antigo foi incluído.

## Instalação

Requer Node.js 22.12+.

```bash
npm install
npm run setup:preset
npm run dev
```

Abra o endereço do Vite, geralmente http://localhost:5173.

**Preset solicitado:** `b2pjIZwOW`. O comando `npm run setup:preset` executa `shadcn apply --preset b2pjIZwOW --yes` para aplicar o preset exato aos componentes e ao tema. Isso deve ser feito antes de iniciar pela primeira vez.

Se preferir gerar um projeto novo e vazio pelo CLI oficial, o comando correspondente é:

```bash
npx shadcn@latest init --preset b2pjIZwOW --template vite
```

## Observação

A tela é visual e não possui autenticação real. O botão explica isso; ele não cria sessão nem faz login fictício.

Não foi possível executar o CLI ou a compilação neste ambiente porque o npm não estava acessível. Os componentes foram obtidos diretamente do código-fonte oficial do shadcn/ui. O preset personalizado só estará aplicado depois de executar `npm run setup:preset` em um ambiente com acesso ao npm.
