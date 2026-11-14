# Planora Food: despacho automático de comandas ESC/POS

## O que está implementado

A fila de comandas é persistida na transação que envia novos itens. No painel **Food → Mesas → Comandas pendentes**, o gerente pode ativar **Terminal de impressão automática** em um computador com o agente local `scripts/planora-print-agent.mjs` configurado.

Enquanto o navegador estiver visível, online e com a sessão válida, ele consulta a fila e reserva no PostgreSQL uma via ainda não despachada. O banco garante um único despacho ativo por job entre várias estações. O agente envia ESC/POS via TCP para a impressora de rede (58/80 mm); o navegador registra a conclusão da tentativa como `sent_to_socket`. Nenhum desses estados equivale a `printed`.

A chave local fica apenas em memória no navegador, nunca no banco nem no código. O agente atende só `127.0.0.1`, exige Origin configurada e segredo longo; a API valida gestor da empresa/filial e registra o operador. Duas estações disputando a mesma via recebem apenas um vencedor.

## Estados, recuperação e duplicidade

1. `queued`: comanda no PostgreSQL, sem tentativa registrada.
2. `claimed`: uma estação ganhou a trava; a tentativa pode ter sido interrompida durante o envio.
3. `sent_to_socket`: o agente retornou que escreveu no socket, **não** que o papel saiu.
4. `unknown`: erro de rede, timeout ou resultado incerto; pode haver papel impresso.

Nenhuma tentativa de estado `claimed`, `unknown` ou `sent_to_socket` é repetida automaticamente. Se faltar papel, energia ou rede, o gerente **confere o papel fisicamente**, escolhe a comanda e habilita reimpressão manual com justificativa de pelo menos oito caracteres. A nova tentativa é registrada em trilha auditável com outro UUID. Existe limite de 20 repetições por job. A função de relatório exige que a tentativa corresponda ao UUID vigente, para impedir que um terminal antigo sobrescreva o despacho.

A confirmação final **Conferi o papel** só deve ser acionada pelo operador após conferir a comanda impressa. Esse passo mantém a fila confiável e não assume uma API de status físico que a impressora não fornece.

## Configuração do agente

O agente local continua configurado por `PLANORA_PRINT_TARGET`, `PLANORA_PRINT_TARGET_PORT`, `PLANORA_PRINT_ORIGIN` e `PLANORA_PRINT_SECRET`. Veja [thermal-printer.md](thermal-printer.md) e execute `node scripts/planora-print-agent.mjs` na máquina do caixa. Para impressoras por setor use computadores/terminais dedicados, cada qual com destino LAN fixo; **não há roteamento por categoria de produto no servidor nesta versão**.

A automação depende de uma aba autenticada ativa e não funciona como daemon de impressão headless. Não armazene senha do agente em navegador sincronizado nem exponha porta local à rede.

## Limites da homologação

Não está certificado em hardware. Ainda faltam validar impressoras TCP ESC/POS específicas, USB/Bluetooth, seleção por setor, papel ausente, acentuação, corte, múltiplos terminais, reimpressão no segundo caixa, desligamento súbito, reverse proxy, CORS Private Network Access, HTTPS com localhost e fluxos reais de restaurante.

Testes automatizados cobrem travas, idempotência, autorização, estado de socket, confirmação humana separada e auditoria. Não são prova de papel físico.

**Sem KDS e sem gateway de pagamento.**
