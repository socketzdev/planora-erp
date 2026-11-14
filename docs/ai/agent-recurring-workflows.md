# Planora Agent: workflows recorrentes no localhost

## Funcionalidades

Workflows são verificações periódicas **somente leitura**, opcionais e por filial. A aba **Fluxos** permite ativar, pausar ou mudar o intervalo.

- **Estoque abaixo do mínimo:** conta itens onde quantidade é igual ou inferior ao mínimo, sem movimentá-los.
- **Mesas que exigem atenção:** conta mesas bloqueadas, aguardando conta ou em limpeza, sem alterar o atendimento.

Intervalos disponíveis: 15 minutos, 1 hora, 4 horas e 24 horas. Tudo começa desligado. O worker registra contagem e horário, sem enviar dados ao Google/Gemini, WhatsApp, e-mail ou serviços externos. Resultados ficam armazenados por 30 dias e são limitados por filial.

## Instalação local

1. Configurar API, PostgreSQL e credenciais independentes. Aplicar as migrações até 0101_food_ai_workflows.
2. Executar o build do projeto: pnpm build.
3. Iniciar a API da forma usual.
4. Iniciar separadamente o worker: pnpm --filter @planora/api provision:worker, com PROVISION_DATABASE_URL apontando exclusivamente para a credencial planora_worker. Nunca usar credencial de runtime, controle ou migração.
5. Na aba Fluxos, selecionar uma filial e ativar explicitamente os monitores desejados.

O worker consulta a cada minuto e executa até 12 verificações por ciclo. Atrasos, fila e indisponibilidade do worker podem postergar resultados. Nenhuma execução ocorrerá se o worker estiver desligado. Atualizar a aba Fluxos para ver o histórico.

O controle exige sessão autenticada, origem confiável, associação à filial e permissão de gerente. O worker só tem EXECUTE na função de verificação restrita e não possui SELECT/INSERT/UPDATE/DELETE em tabelas de negócio. Perder a permissão desativa o workflow automaticamente na próxima execução.

## Validação do Gemini real

Incluído script somente de rascunho, sem writes no banco. Após build e com GEMINI_API_KEY do servidor definida:

- Ativar PLANORA_AGENT_LIVE_SMOKE=1 no ambiente.
- Executar pnpm --filter @planora/api agent:smoke-live.

O script realiza três chamadas reais de function calling para produto, mesa e insumo. Exibe apenas o caso, modelo e total de tokens. Não registra prompt, segredo ou corpo da resposta. Pode consumir cota/cobrança. **Não é executado na CI**, que usa respostas simuladas.

## Homologações e limitações

Verificar manualmente Chromium/Firefox e Android/iOS em larguras 360, 390, 768, 1024 e 1440 px; acessibilidade, teclado, foco, reduzido movimento, revogação entre filiais e ausência de ativação implícita.

Nenhum workflow executa pagamentos, alterações de saldo, exclusões, envio externo ou ações administrativas. Cadastro de produto, mesa e insumo ainda depende de confirmação humana e autorização renovada no backend.

Faltam homologação real com chave Gemini, validação visual em dispositivos e decisão formal sobre retenção do ledger antigo de auditoria de cadastros. A presente entrega não constitui equivalência funcional ao ClickUp Brain.
