# Impressão ESC/POS autônoma (sem navegador)

O serviço `scripts/planora-headless-print.mjs` consulta a fila durável usando um **token por filial**. Não usa cookie, senha, navegador, login humano persistido ou acesso direto ao banco.

## Habilitar

1. Entre no Food com gerente autorizado, abra **Configurações → Impressora autônoma**, e cadastre o dispositivo. A credencial aparece UMA vez. Guarde-a em arquivo local protegido com permissões 0600. Novo cadastro revoga o token anterior.
2. Na máquina Linux conectada à impressora ESC/POS TCP na LAN, configure:
   - `PLANORA_PRINT_API_URL=https://servidor-da-api.example/` (HTTP só localhost)
   - `PLANORA_PRINT_DEVICE_TOKEN=<token de 64 caracteres>`
   - `PLANORA_PRINT_TARGET=192.168.1.50` (IP privado, nunca IP público)
   - `PLANORA_PRINT_TARGET_PORT=9100` (opcional)
   - `PLANORA_PRINT_PAPER_SIZE=80` (58 ou 80)
   - `PLANORA_PRINT_STATE_DIR=/caminho/privado/persistente` (opcional, deve persistir reinicializações)
3. Execute `node scripts/planora-headless-print.mjs` e gerencie pelo supervisor local (systemd/Podman). Não coloque segredos na linha de comando nem em arquivos versionados.
4. Teste com impressora real, falha de rede durante despacho, reinicialização, impressora desligada, permissão revogada e conferência da via.

## Segurança e garantias

- O gerente pode **revogar** o dispositivo a qualquer momento; acesso também cessa se a empresa desativar ou se o gerente perder a permissão.
- A primeira reserva é uma transação no PostgreSQL. Dois dispositivos não imprimem automaticamente a mesma via. **Nunca há retry automático** de uma comanda já reclamada, mesmo em caso de timeout.
- Saída `sent_to_socket` significa entrega ao socket, **não** impressão física. Comanda fica pendente até operador conferir e confirmar.
- `claimed` ou `unknown` exige avaliação do papel e eventual reimpressão **manual**, com justificativa. Perda de conexão após a impressão pode deixar estado incerto.
- Token não é incluído nas URLs nem em logs. HTTPS obrigatório para API fora do host local.
- ESC/POS não é documento fiscal. O serviço não gera NFC-e, CF-e ou recibo fiscal.
- O modo anterior, baseado na aba visível, continua opcional; use apenas um sistema automático por filial.

**Não homologado em equipamento real neste PR.** Homologue com firmware e hardware do estabelecimento antes de produção.
