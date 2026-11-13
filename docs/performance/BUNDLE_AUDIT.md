# Auditoria de performance: divisão de código por tela

Referência: build Vite 8 do commit `dc8e77d`; comparação com o build da branch do [PR #51](https://github.com/socketzdev/planora-erp/pull/51), ambos em CI. Valores gzip são tamanhos de artefatos, **não** tempos de navegação.

| Arquivo | Antes (gzip) | Depois (gzip) | Redução do próprio arquivo |
|---|---:|---:|---:|
| JS principal `index-*.js` | 126,02 KB | 75,93 KB | 39,7% |
| Entrada Food `FoodDashboard-*.js` | 57,42 KB | 18,93 KB | 67,0% |
| CSS principal `index-*.css` | 20,89 KB | 6,06 KB | 71,0% |

Agora o login, o painel administrativo e os módulos Food são carregados por demanda. A página de Food Mesa e a página Planora AI possuem chunks próprios. Módulos de dados e permissões continuam validados pela API em cada requisição, como antes.

O total transferido e a latência variam com a rota, chunks compartilhados, cache, rede e cliente. **Não extrapolar esses números para LCP, TTI, ganho de FPS ou queda no uso de RAM sem telemetria real.** A página Food ainda depende do bundle comum do React.

## Evitar regressão

Depois de `pnpm build`, rode `node apps/web/scripts/check-bundle-budgets.mjs`. A CI impõe teto gzip de 100 KiB para JS principal, 40 KiB para entrada Food e 14 KiB para CSS principal, além de exigir chunks independentes para Food Mesas, Food AI, Platform AI, shell e entradas administrativas. Há um teste da verificação.

## Próximos trabalhos mensuráveis

- A imagem `apps/web/public/images/planora-verificacao.png` tem cerca de 1,49 MB, sendo candidata a conversão visualmente verificada para WebP/AVIF. Não alterada nesta entrega.
- A fonte `InterVariable.woff2` tem cerca de 352 KB. Avaliar subsets com licença, caracteres brasileiros e fallback.
- Medir Core Web Vitals em aparelhos reais com cache frio/quente, rede móvel, SSR inexistente e perdas de conexão.
- Capturar EXPLAIN ANALYZE BUFFERS de consultas PostgreSQL com dados anonimizados representativos, antes de introduzir novos índices de alto custo.
