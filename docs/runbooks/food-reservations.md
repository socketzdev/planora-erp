# Planora Food: reservas internas de mesas

## Escopo

O módulo **Food → Reservas** registra agendamentos manuais por empresa/unidade/mesa. Um gerente pode registrar cliente, telefone opcional, número de pessoas, intervalo e observação; remarcar para outro horário/mesa; cancelar ou marcar como atendida.

O banco recusa uma reserva com horário sobreposto a outra **reserva ativa da mesma mesa**, inclusive quando duas pessoas tentam agendar ao mesmo tempo. Intervalos adjacentes sem sobreposição são aceitos. Capacidade cadastrada da mesa é respeitada quando informada. Remarcação e transição exigem número de revisão para impedir alterações silenciosas concorrentes.

## Privacidade e controles

- Endpoints exigem sessão e gestor/caixa da unidade. Garçons não enxergam o módulo.
- Tabelas com RLS forçada também protegem leitura SQL direta. O runtime não insere nem altera reserva/eventos fora das funções autorizadas.
- A origem da requisição é validada e o cadastro usa chave de idempotência. Retry com a mesma chave e dados retorna o registro existente; alterar dados na repetição gera conflito.
- Histórico append-only de criação, remarcação, cancelamento e atendimento, com identidade do operador e horário.

## Procedimento

1. Abra Reservas, escolha a unidade e um período entre 7 e 31 dias.
2. Selecione uma mesa e informe cliente, pessoas, início e término.
3. Salve. Caso haja conflito, ajuste a mesa/horário antes de tentar novamente.
4. Atualize a agenda antes de tomar decisões quando a conexão estiver instável.
5. Ao receber o cliente, marque a reserva como atendida; em caso de desistência, cancele-a. Não reutilize registros encerrados.

**Fuso:** horários da lista são exibidos no fuso cadastrado da empresa. O formulário usa o fuso do dispositivo, então equipe remota deve conferir diferenças de fuso. Não há busca pública nem API de reservas para clientes.

## Limites e riscos

- Uma reserva **não bloqueia automaticamente o estado operacional da mesa**, não abre sessão, não garante que o cliente chegou, nem impede fisicamente que o garçom abra uma mesa ocupada. A equipe deve conciliar com a operação do salão.
- Não existem confirmação via WhatsApp/SMS/e-mail, sinal, pré-pagamento, lista de espera, atribuição automática de mesas, junção de mesas, sistema de no-show ou integração com provedores externos.
- A agenda não substitui software de reservas com disponibilidade pública em tempo real. Nenhuma cobrança ou emissão fiscal é iniciada.

## Antes de operar em restaurante

Homologar fuso horário, fusos diferentes entre operador e filial, horário de verão em outros países, duração de turnos, concorrência com mesas ocupadas, cancelamentos, decisões simultâneas, retenção de dados pessoais e limpeza conforme LGPD. Validar navegação móvel e acessibilidade.
