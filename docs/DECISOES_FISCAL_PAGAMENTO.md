# Decisões fiscal e de pagamento — Planora Food

> Documento de decisão, **não de implementação**. Nada aqui escolhe provedor,
> cria conta, emite documento fiscal ou movimenta dinheiro. Data: 06/12/2026.
> Contexto: homologação 05/12/2026 (§5, itens 11–14) — NFC-e ausente (stub),
> pagamentos só manuais. PDV de balcão foi implementado depois, na integração da homologação (schema v26, sem merge na `main`); a decisão formal D3 continua pendente.

## 1. Emissão fiscal (NFC-e)

Estado atual: `GET /api/tenants/:companyId/food/fiscal/status` retorna fixo
`not_connected, canIssue: false`. O recibo impresso diz
"COMANDA INTERNA - NAO FISCAL". Zero código SEFAZ, CSC ou CFOP no repositório.

### F1 — Integrar emissão de NFC-e

- **O que é:** o Planora passa a emitir NFC-e real (ou NF-e, se o caso) ao fechar
  a conta, via provedor homologado, integração direta com a SEFAZ, ou os dois.
- **O que exige:** certificado digital **A1** do restaurante, **CSC** (Código de
  Segurança do Contribuinte) e **IE** (Inscrição Estadual) válidos; cadastro de
  produtos com CFOP/NCM e tributação por item; contingência offline (a SEFAZ
  exige emissão em contingência quando sem rede, com posterior transmissão);
  armazenamento do XML e da chave de acesso; impressão do DANFE NFC-e ou envio
  do link/QR ao cliente.
- **Custos a levantar (sem valores inventados aqui):** mensalidade do provedor
  fiscal (se houver), custo por documento emitido (se o provedor cobrar por
  volume), certificado A1 (compra/renovação anual), homologação e suporte.
- **Riscos:** rejeições da SEFAZ param o fechamento da conta se não houver
  contingência bem desenhada; certificado vencido bloqueia emissão; cada
  restaurante tem seu próprio certificado/CSC — não é uma credencial do Planora.

### F2 — Declarar "sem emissão fiscal"

- **O que é:** o Planora **não emite** documento fiscal. A comanda impressa
  continua "NÃO FISCAL" e o contrato/interface declaram explicitamente que o
  restaurante deve emitir a NFC-e por outro meio (PDV fiscal próprio, emissor
  da contabilidade, etc.).
- **O que exige:** texto claro no contrato e na UI (caixa e fechamento de conta),
  sem ambiguidade; nada de código fiscal.
- **Riscos:** o restaurante continua com dois sistemas (Planora + emissor);
  o Planora vale menos como "PDV completo"; o operador pode esquecer de emitir
  o documento fiscal no outro sistema.

**Decisão pendente (D1): F1 ou F2.** Não há meio-termo seguro: emitir "às vezes"
sem contingência é pior que declarar que não emite.

## 2. Pagamento (gateway)

Estado atual: métodos `cash/pix/card` existem, mas a verificação é só
`manual_operator_attestation` — o operador informa que recebeu. Sem PSP, TEF,
QR Pix, webhook ou conciliação. Os relatórios avisam que não comprovam crédito
bancário. `paidMrrCents: 0, paymentsConfigured: false`.

### P1 — Gateway (Mercado Pago / Stripe, ou outro)

- **O que é:** cobrança real via gateway, com webhook **assinado** (verificação
  de assinatura obrigatória), idempotência de eventos, conciliação
  (pedido ↔ pagamento ↔ crédito) e estorno pelo painel.
- **O que exige:** conta no gateway em nome de quem recebe o dinheiro (ver §4);
  chaves de API e segredo de webhook guardados fora do código; endpoint público
  HTTPS para o webhook; tratamento de eventos duplicados e fora de ordem;
  QR Pix dinâmico ou link de pagamento (se Pix via gateway); política de
  estorno e de divergência (pagou mas não caiu, caiu mas não registrou).
- **Custos a levantar (sem valores inventados aqui):** taxa por transação do
  gateway (varia por método: Pix, crédito à vista/parcelado, débito), taxa de
  antecipação (se usada), mensalidade (se o plano do gateway tiver), custo de
  estorno/chargeback.
- **Riscos:** webhook sem verificação de assinatura aceita pagamento falso;
  dinheiro sem conciliação vira divergência de caixa; Pix sem QR dinâmico
  continua dependendo de conferência manual.

### P2 — Manter caixa manual e declarar

- **O que é:** Pix/cartão/dinheiro continuam sendo **registros do operador**,
  sem comprovação bancária. A UI e os relatórios deixam claro que o registro
  não prova crédito.
- **O que exige:** nada de código novo; manter os avisos atuais; documentar no
  contrato que a conferência do crédito é responsabilidade do restaurante
  (extrato bancário/maquininha).
- **Riscos:** erro ou fraude do operador não é detectado pelo sistema; o
  restaurante não tem conciliação automática; o Planora não pode afirmar que
  "recebeu" um pagamento.

**Decisão pendente (D2): P1 ou P2.** Se P1, ainda falta escolher o gateway —
este documento não escolhe (Mercado Pago e Stripe são os candidatos citados na
homologação; a escolha depende de taxas, Pix e conta de quem recebe).

## 3. PDV de balcão

Estado atual na integração da homologação (schema v26, sem merge na `main`):
existe o canal `counter` (venda rápida sem mesa/comanda, cliente padrão
"Balcão", pagamento no caixa) junto de `table` e `delivery`, com KDS e SSE.

- O catálogo de planos anunciava "PDV e caixa" (`server/plan-catalog.mjs`) —
  exagero corrigido nesta leva para **"Caixa manual e turnos"**. Catálogos já
  semeados no banco (`billing_plan_versions`, v15 imutável) **mantêm o rótulo
  antigo até que uma nova versão de plano seja publicada**; a correção vale
  para novas instalações e novas versões.
- **Decisão pendente (D3):** o balcão básico já foi construído na integração;
  falta a decisão formal de tratá-lo como módulo comercial (e voltar a anunciar
  "PDV" em material comercial/catálogo) ou mantê-lo fora de escopo comercial.
  Sem essa decisão, "PDV" não pode aparecer em material comercial nem no
  catálogo de planos.

## 4. Componentes de custo (a levantar — nenhum preço inventado)

| Componente | Depende de |
|---|---|
| Provedor fiscal (mensalidade e/ou por documento) | F1 |
| Certificado digital A1 (compra/renovação) | F1 |
| Taxas do gateway por transação (Pix, crédito, débito) | P1 |
| Antecipação de recebíveis (se usada) | P1 |
| Estorno/chargeback | P1 |
| Contabilidade do restaurante (emissão fiscal externa, se F2) | F2 |
| Impressora térmica 58/80mm e papel (piloto físico) | Operação, independente de F/P |

## 5. O que o Jonas precisa decidir e fornecer

**Decisões (sem elas, nada anda):**

- **D1 — Fiscal:** F1 (integrar NFC-e) ou F2 (declarar sem emissão fiscal).
- **D2 — Pagamento:** P1 (gateway com webhook assinado) ou P2 (caixa manual declarado).
- **D3 — PDV de balcão:** balcão básico construído na integração (v26); decidir se vira módulo comercial anunciado ou fica fora de escopo comercial.
- **DPO (LGPD):** nome e contato do encarregado — ver [LGPD.md](LGPD.md).
- **Contatos do plano de incidentes:** quem aciona a ANPD e quem comunica os
  titulares — ver [LGPD.md](LGPD.md) §7.

**Se F1, fornecer por restaurante:**

- Certificado digital **A1** (arquivo + senha) válido.
- **CSC** (Código de Segurança do Contribuinte) e ID do CSC.
- **IE** (Inscrição Estadual) e regime tributário.
- Decisão: provedor fiscal ou integração direta com a SEFAZ.

**Se P1, fornecer:**

- Conta no gateway escolhida e **quem recebe o dinheiro** (CNPJ/CPF e conta
  bancária do recebedor — do restaurante, não do Planora, salvo decisão
  expressa em contrário com contrato).
- Chaves de API e segredo de webhook (a guardar fora do código, nunca em doc).
- Regras de estorno: quem pode estornar, em quanto tempo, com qual aprovação.

**Não feito nesta leva:** nenhum provedor foi escolhido, nenhuma conta foi
criada, nenhuma credencial foi solicitada ou guardada, nenhum código fiscal ou
de gateway foi escrito.
