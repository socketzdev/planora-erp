# Testes e validação

## API e banco

Execute npm ci, npm test, npm run typecheck e npm run build. Os testes novos cobrem replay por idempotência, mudança de status, migração de banco legado e identificação de IP sob proxy.

Testes reais de HTTP e SQLite em memória cobrem sessões, auth, papel Superadmin, listagem e filtro de 105 empresas, status, auditoria, bloqueios de senha e MFA, backup criptografado e restauração. Testes de interface que inspecionam apenas texto fonte são complementares e não substituem navegação real.

## Browser E2E

~~~bash
npx playwright install chromium
npm run test:e2e
~~~

Playwright sobe API e Vite usando DB temporário com conta de teste, nunca o banco real. Exercita login, cancelar cadastro, criar empresa, pesquisar, alterar status, sair, navegar no celular, rotas diretas e exibição de QR TOTP local. O fluxo completo TOTP com consumo de recuperação deve receber teste adicional. Para rodar, libere as portas 8787 e 5173.

O GitHub Actions executa npm ci, npm test, npm run build, npm audit e Playwright quando os runners estão disponíveis. Execuções anteriores tinham jobs com steps vazios e falharam. O pipeline deve registrar steps executados e resultados verdes no SHA final; alterações de configuração não resolvem limitações de runners/cota da conta.

## Benchmark

~~~bash
npm run benchmark:admin
~~~

Gera 1 mil, 10 mil e 100 mil empresas fictícias em SQLite em memória e mede tempos de agregação/listagem. Repita no servidor real para estabelecer metas.

## Pendências para produção

TLS e CSP em domínio verdadeiro, cookie Secure/__Host- em proxy real, testes de concorrência/brute-force distribuído, backup offsite, restauração operacional, monitoração/alertas e revisão de segurança independente.

Node 22.16 pode emitir aviso experimental de node:sqlite; não suprima avisos como substituto de homologação.
