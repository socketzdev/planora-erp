# Planora Food · impressora térmica ESC/POS de rede (piloto)

## Escopo e limites
O Planora agora possui **duas opções**: impressão HTML pelo navegador/driver e um **agente local opcional** que envia uma comanda ESC/POS de 58/80 mm para uma impressora de rede configurada (porta TCP, geralmente 9100). O agente roda no **computador do caixa** e escuta exclusivamente em \`127.0.0.1\`. Os celulares dos garçons apenas enviam itens para a fila durável do PostgreSQL. Para imprimir via agente, abra essa fila no navegador **do computador do caixa**. O agente não consulta o banco, não possui credenciais da empresa nem tem permissão de confirmar tarefas.

**Não suportado ainda:** dispositivo USB sem driver de rede, impressora bluetooth diretamente do celular, descoberta automática, impressão autônoma sem navegador autenticado, roteamento por cozinha, etiquetas e comprovantes fiscais. A confirmação "Conferi o papel" continua manual. Uma resposta de sucesso significa *bytes enviados ao socket*, e **não** corte do papel verificado ou sucesso da impressão.

## Preparar
1. Instale uma impressora ESC/POS compatível na LAN e configure IP **privado fixo**. Confirme porta TCP do equipamento e largura 58/80 mm.
2. No computador do caixa (Linux, Node 24), gere uma chave aleatória longa e mantenha-a **fora do Git**, como variável de ambiente do processo.
3. Configure:
   - \`PLANORA_PRINT_TARGET=192.168.1.50\` (substitua pelo IP privado da sua impressora)
   - \`PLANORA_PRINT_TARGET_PORT=9100\`
   - \`PLANORA_PRINT_ORIGIN=https://seu-planora.example\` (a origem EXATA aberta no navegador, sem barra final)
   - \`PLANORA_PRINT_SECRET\` com 32+ caracteres aleatórios. Não reutilize chave do banco ou do Gemini.
   - \`PLANORA_PRINT_AGENT_PORT=17841\` (padrão)
   - \`PLANORA_PRINT_STATE_DIR\` (opcional: diretório privado persistente, permissão 0700)
4. Inicie com \`node scripts/planora-print-agent.mjs\`. O agente aceita conexões apenas de \`127.0.0.1\`, e o destino é fixado no ambiente; não é possível um navegador escolher IPs arbitrários.
5. No Planora Food, abra **Mesas → Comandas pendentes → Imprimir → Impressão direta ESC/POS** no **mesmo PC**. Selecione papel, digite a chave local e clique em enviar. Confira o papel. Só então clique em "Conferi o papel" para retirar da fila.

## Falhas e recuperação segura
- Rede, queda de energia ou timeout podem deixar o estado físico **desconhecido**. O agente nunca reenvia automaticamente a mesma \`attemptId\`; cada tentativa é reservada em arquivo antes do envio.
- **Primeiro confira a bandeja e o papel.** Se não houver impressão, o operador pode clicar de novo explicitamente: será uma nova tentativa e pode gerar via duplicada se a anterior saiu atrasada.
- A fila no PostgreSQL é independente do agente e **não** é marcada como concluída automaticamente. Uma comanda pendente reaparece após recarregar, sem criar pedido novo.
- Caso a impressão não funcione, use **Imprimir / Reimprimir** pelo diálogo normal do navegador com driver já configurado.
- A versão ESC/POS usa caracteres ASCII normalizados para evitar comandos de controle vindos de nomes/observações. Modelos específicos podem exigir outra tabela de caracteres/código de corte: homologar com o hardware real.
- Permissões: garçom escalado pode ler suas vias da unidade, mas não registrar recebimentos. O agente local não é um serviço de impressão exposto à LAN.
- A chave digitada no painel não é gravada no localStorage nem enviada à API Planora. Ela é enviada somente ao agente no loopback.

## Checklist antes do uso comercial
- [ ] Modelo, IP e porta da impressora testados fisicamente (58/80 mm)
- [ ] Comandos de corte/alimentação compatíveis
- [ ] Acentuação, itens longos, observações e largura testados
- [ ] Cabo/rede fora, tampa aberta, sem papel, papel atolado e reinício testados
- [ ] Reimpressão após timeout verificada sem duplicar preparo
- [ ] Terminal dedicado com segredo protegido e firewall fechado
- [ ] Concordância do operador sobre dados pessoais no papel de Entrega
- [ ] Impressão e recuperação homologadas em uma unidade piloto

Não considerar este agente ou os testes de software como evidência de impressão **física homologada**.
