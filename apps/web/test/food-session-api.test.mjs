import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  FoodSessionError,
  addSessionItem,
  advanceSessionItem,
  closeFoodSession,
  closeFoodSessionSplit,
  closeFoodSessionByItems,
  getFoodSession,
  getKitchen,
  openFoodSession,
  removeSessionItem,
  requestSessionBill,
  sendSessionItems,
  transferFoodSession,
  updateSessionItem,
  validItem,
  validSession,
} from '../src/food-session-api.mjs';

const each = rows => (title, fn) => {
  for (const row of rows) {
    const args = Array.isArray(row) ? row : [row];
    test(title.replace(/%[a-z]/, () => String(args[0])), () => fn(...args));
  }
};

const company = { tenantId: 'tenant-a', id: 'company-a' };
const branch = 'branch-a';
const table = 'table-1';
const sessionId = '12345678-1234-4234-8234-123456789abc';
const base = '/api/tenant-contexts/tenant-a/companies/company-a/branches/branch-a';
const sessionUrl = `${base}/food/tables/table-1/session`;
const itemUrl = `${sessionUrl}/items/item-1`;

const item = (overrides = {}) => ({
  id: 'item-1',
  productId: 'product-1',
  name: 'Pizza Margherita',
  unitPriceCents: 3990,
  quantity: 2,
  notes: '',
  state: 'draft',
  ...overrides,
});

const session = (overrides = {}) => ({
  id: 'session-1',
  state: 'open',
  openedAt: '2026-11-05T18:00:00.000Z',
  partySize: 2,
  notes: '',
  openedBy: 'user-1',
  items: [item()],
  totalCents: 7980,
  itemCount: 1,
  quantity: 2,
  events: [{ at: '2026-11-05T18:00:00.000Z', actor: 'user-1', event: 'opened' }],
  ...overrides,
});

const jsonResponse = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

const brokenJsonResponse = status => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => { throw new SyntaxError('Unexpected token'); },
});

const recorder = response => {
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push({ url, options });
    return typeof response === 'function' ? response(url, options) : response;
  };
  return { fetcher, calls };
};

test('FoodSessionError guarda status, código e mensagem neutra', () => {
  const error = new FoodSessionError(409, 'TABLE_CONFLICT');
  assert.equal(error.status, 409);
  assert.equal(error.code, 'TABLE_CONFLICT');
  assert.equal(error.message, 'Não foi possível consultar o atendimento.');
  assert.ok(error instanceof Error);
});

test('FoodSessionError usa código padrão UNAVAILABLE quando não informado', () => {
  const error = new FoodSessionError(500);
  assert.equal(error.code, 'UNAVAILABLE');
  assert.equal(error.status, 500);
});

describe('validItem', () => {
  test('aceita um item íntegro', () => {
    assert.equal(validItem(item()), true);
  });

  each([null, undefined, 0, '', 'texto'])('rejeita valor não-objeto: %p', value => {
    assert.ok(!validItem(value));
  });

  each([
    ['id vazio', { id: '' }],
    ['id ausente', { id: undefined }],
    ['productId vazio', { productId: '' }],
    ['name vazio', { name: '' }],
    ['preço decimal', { unitPriceCents: 10.5 }],
    ['preço zero', { unitPriceCents: 0 }],
    ['preço acima do teto', { unitPriceCents: 10_000_001 }],
    ['preço como texto', { unitPriceCents: '3990' }],
    ['quantidade zero', { quantity: 0 }],
    ['quantidade acima de 99', { quantity: 100 }],
    ['quantidade decimal', { quantity: 1.5 }],
    ['observação com quebra de linha', { notes: 'linha\nnova' }],
    ['observação com byte nulo', { notes: 'a\u0000b' }],
    ['observação com DEL', { notes: 'a\u007fb' }],
    ['observação acima de 300 caracteres', { notes: 'x'.repeat(301) }],
    ['estado desconhecido', { state: 'paid' }],
  ])('rejeita item com %s', (_label, overrides) => {
    assert.ok(!validItem(item(overrides)));
  });

  each(['draft', 'sent', 'preparing', 'ready', 'delivered', 'cancelled'])('aceita o estado %s', state => {
    assert.equal(validItem(item({ state })), true);
  });

  each([1, 50, 99])('aceita quantidade de limite %i', quantity => {
    assert.equal(validItem(item({ quantity })), true);
  });

  each([1, 10_000_000])('aceita preço nos limites %i', unitPriceCents => {
    assert.equal(validItem(item({ unitPriceCents })), true);
  });
});

describe('validSession', () => {
  test('aceita uma sessão íntegra', () => {
    assert.equal(validSession(session()), true);
  });

  test('aceita partySize nulo', () => {
    assert.equal(validSession(session({ partySize: null })), true);
  });

  each([null, undefined, 'x', 42])('rejeita valor não-objeto: %p', value => {
    assert.ok(!validSession(value));
  });

  each([
    ['id vazio', { id: '' }],
    ['estado desconhecido', { state: 'closed' }],
    ['openedAt vazio', { openedAt: '' }],
    ['partySize zero', { partySize: 0 }],
    ['partySize acima de 30', { partySize: 31 }],
    ['partySize decimal', { partySize: 2.5 }],
    ['observação inválida', { notes: 'a\nb' }],
    ['openedBy vazio', { openedBy: '' }],
    ['items não é lista', { items: 'nada' }],
    ['item inválido na lista', { items: [item({ quantity: 0 })] }],
    ['total negativo', { totalCents: -1 }],
    ['total acima do inteiro seguro', { totalCents: Number.MAX_SAFE_INTEGER + 1 }],
    ['itemCount negativo', { itemCount: -1 }],
    ['quantity não inteiro', { quantity: 1.2 }],
    ['events não é lista', { events: null }],
    ['evento sem ator', { events: [{ at: 'x', actor: '', event: 'opened' }] }],
  ])('rejeita sessão com %s', (_label, overrides) => {
    assert.ok(!validSession(session(overrides)));
  });

  each(['open', 'awaiting_bill'])('aceita o estado de sessão %s', state => {
    assert.equal(validSession(session({ state })), true);
  });
});

describe('getFoodSession', () => {
  test('retorna a sessão aberta da mesa com credenciais e sem cache', async () => {
    const { fetcher, calls } = recorder(jsonResponse({ tableId: table, session: session() }));
    const result = await getFoodSession(fetcher, company, branch, table);
    assert.equal(result.tableId, table);
    assert.equal(result.session.id, 'session-1');
    assert.equal(calls[0].url, sessionUrl);
    assert.equal(calls[0].options.credentials, 'include');
    assert.equal(calls[0].options.cache, 'no-store');
  });

  test('retorna sessão nula quando a mesa está livre', async () => {
    const { fetcher } = recorder(jsonResponse({ tableId: table, session: null }));
    const result = await getFoodSession(fetcher, company, branch, table);
    assert.deepEqual(result, { tableId: table, session: null });
  });

  test('repassa o sinal de cancelamento', async () => {
    const controller = new AbortController();
    const { fetcher, calls } = recorder(jsonResponse({ tableId: table, session: null }));
    await getFoodSession(fetcher, company, branch, table, controller.signal);
    assert.equal(calls[0].options.signal, controller.signal);
  });

  test('codifica identificadores com caracteres especiais no endereço', async () => {
    const { fetcher, calls } = recorder(jsonResponse({ tableId: 'a/b', session: null }));
    await getFoodSession(fetcher, { tenantId: 't/1', id: 'c 2' }, 'b?3', 'a/b');
    assert.ok(calls[0].url.includes('t%2F1'));
    assert.ok(calls[0].url.includes('c%202'));
    assert.ok(calls[0].url.includes('b%3F3'));
    assert.ok(calls[0].url.includes('a%2Fb'));
  });

  test('propaga o código de erro do servidor', async () => {
    const { fetcher } = recorder(jsonResponse({ code: 'FORBIDDEN' }, 403));
    await assert.rejects(getFoodSession(fetcher, company, branch, table), error => error instanceof FoodSessionError && error.status === 403 && error.code === 'FORBIDDEN');
  });

  test('usa código UNAVAILABLE quando o erro não traz código textual', async () => {
    const { fetcher } = recorder(jsonResponse({ code: 42 }, 500));
    await assert.rejects(getFoodSession(fetcher, company, branch, table), error => error.status === 500 && error.code === 'UNAVAILABLE');
  });

  test('trata corpo de erro não-JSON como indisponível', async () => {
    const { fetcher } = recorder(brokenJsonResponse(502));
    await assert.rejects(getFoodSession(fetcher, company, branch, table), error => error.status === 502 && error.code === 'UNAVAILABLE');
  });

  test('trata corpo de sucesso não-JSON como indisponível', async () => {
    const { fetcher } = recorder(brokenJsonResponse(200));
    await assert.rejects(getFoodSession(fetcher, company, branch, table), error => error.status === 200 && error.code === 'UNAVAILABLE');
  });

  each([
    ['resposta nula', null],
    ['resposta com lista', []],
    ['resposta sem sessão', { tableId: table }],
    ['sessão malformada', { tableId: table, session: { id: '' } }],
  ])('rejeita resposta inválida: %s', async (_label, body) => {
    const { fetcher } = recorder(jsonResponse(body));
    await assert.rejects(getFoodSession(fetcher, company, branch, table), error => error.status === 503 && error.code === 'INVALID_RESPONSE');
  });
});

describe('openFoodSession', () => {
  test('envia o corpo e a chave de repetição e retorna a sessão criada', async () => {
    const body = { session: session({ items: [], totalCents: 0, itemCount: 0, quantity: 0, events: [] }), replayed: false };
    const { fetcher, calls } = recorder(jsonResponse(body, 201));
    const result = await openFoodSession(fetcher, company, branch, table, { partySize: 2, notes: '' }, 'key-1');
    assert.equal(result.replayed, false);
    assert.equal(calls[0].url, sessionUrl);
    assert.equal(calls[0].options.method, 'POST');
    assert.equal(calls[0].options.headers['idempotency-key'], 'key-1');
    assert.deepEqual(JSON.parse(calls[0].options.body), { partySize: 2, notes: '' });
  });

  test('aceita replay idempotente', async () => {
    const body = { session: session({ items: [], totalCents: 0, itemCount: 0, quantity: 0, events: [] }), replayed: true };
    const { fetcher } = recorder(jsonResponse(body));
    assert.equal((await openFoodSession(fetcher, company, branch, table, {}, 'key')).replayed, true);
  });

  each([
    ['sem sessão', { replayed: false }],
    ['sessão inválida', { session: { id: 'x' }, replayed: false }],
    ['replayed ausente', { session: session({ items: [], totalCents: 0, itemCount: 0, quantity: 0, events: [] }) }],
    ['replayed não booleano', { session: session({ items: [], totalCents: 0, itemCount: 0, quantity: 0, events: [] }), replayed: 'sim' }],
  ])('rejeita resposta de abertura inválida: %s', async (_label, body) => {
    const { fetcher } = recorder(jsonResponse(body));
    await assert.rejects(openFoodSession(fetcher, company, branch, table, {}, 'key'), error => error.code === 'INVALID_RESPONSE');
  });

  test('mapeia conflito de mesa ocupada', async () => {
    const { fetcher } = recorder(jsonResponse({ code: 'TABLE_OCCUPIED' }, 409));
    await assert.rejects(openFoodSession(fetcher, company, branch, table, {}, 'key'), error => error.status === 409 && error.code === 'TABLE_OCCUPIED');
  });
});

describe('addSessionItem', () => {
  test('envia o item com chave de repetição ao endpoint de itens', async () => {
    const { fetcher, calls } = recorder(jsonResponse({ item: item(), replayed: false }, 201));
    const result = await addSessionItem(fetcher, company, branch, table, { productId: 'product-1', quantity: 2 }, 'key-2');
    assert.equal(result.item.id, 'item-1');
    assert.equal(calls[0].url, `${sessionUrl}/items`);
    assert.equal(calls[0].options.headers['idempotency-key'], 'key-2');
  });

  each([
    ['item ausente', { replayed: false }],
    ['item inválido', { item: item({ quantity: 0 }), replayed: false }],
    ['replayed ausente', { item: item() }],
  ])('rejeita resposta inválida: %s', async (_label, body) => {
    const { fetcher } = recorder(jsonResponse(body));
    await assert.rejects(addSessionItem(fetcher, company, branch, table, {}, 'key'), error => error.code === 'INVALID_RESPONSE');
  });

  test('propaga erro de produto indisponível', async () => {
    const { fetcher } = recorder(jsonResponse({ code: 'PRODUCT_UNAVAILABLE' }, 422));
    await assert.rejects(addSessionItem(fetcher, company, branch, table, {}, 'key'), error => error.status === 422 && error.code === 'PRODUCT_UNAVAILABLE');
  });
});

describe('updateSessionItem', () => {
  test('envia quantidade válida', async () => {
    const { fetcher, calls } = recorder(jsonResponse({ status: 'updated' }));
    const result = await updateSessionItem(fetcher, company, branch, table, 'item-1', { quantity: 5 });
    assert.equal(result.status, 'updated');
    assert.equal(calls[0].url, itemUrl);
    assert.equal(calls[0].options.method, 'PATCH');
    assert.deepEqual(JSON.parse(calls[0].options.body), { quantity: 5 });
  });

  test('envia observação válida', async () => {
    const { fetcher } = recorder(jsonResponse({ status: 'updated' }));
    await updateSessionItem(fetcher, company, branch, table, 'item-1', { notes: 'sem cebola' });
  });

  each([
    ['patch nulo', null],
    ['patch vazio', {}],
    ['campo não permitido', { price: 1 }],
    ['quantidade zero', { quantity: 0 }],
    ['quantidade acima de 99', { quantity: 100 }],
    ['quantidade decimal', { quantity: 2.5 }],
    ['quantidade como texto', { quantity: '2' }],
    ['observação não textual', { notes: 12 }],
    ['observação acima de 200 caracteres', { notes: 'y'.repeat(201) }],
    ['observação com controle', { notes: 'a\tb' }],
  ])('rejeita patch inválido localmente: %s', async (_label, patch) => {
    const { fetcher, calls } = recorder(jsonResponse({ status: 'updated' }));
    await assert.rejects(updateSessionItem(fetcher, company, branch, table, 'item-1', patch), error => error.status === 400 && error.code === 'INVALID_INPUT');
    assert.equal(calls.length, 0);
  });

  each([
    ['status ausente', {}],
    ['status diferente', { status: 'removed' }],
  ])('rejeita resposta inesperada: %s', async (_label, body) => {
    const { fetcher } = recorder(jsonResponse(body));
    await assert.rejects(updateSessionItem(fetcher, company, branch, table, 'item-1', { quantity: 1 }), error => error.code === 'INVALID_RESPONSE');
  });
});

describe('removeSessionItem', () => {
  test('remove o item pelo endpoint do item', async () => {
    const { fetcher, calls } = recorder(jsonResponse({ status: 'removed' }));
    const result = await removeSessionItem(fetcher, company, branch, table, 'item-1');
    assert.equal(result.status, 'removed');
    assert.equal(calls[0].options.method, 'DELETE');
    assert.equal(calls[0].url, itemUrl);
  });

  each([{}, { status: 'updated' }, null])('rejeita resposta inesperada: %p', async body => {
    const { fetcher } = recorder(jsonResponse(body));
    await assert.rejects(removeSessionItem(fetcher, company, branch, table, 'item-1'), error => error.code === 'INVALID_RESPONSE');
  });

  test('mapeia item não encontrado', async () => {
    const { fetcher } = recorder(jsonResponse({ code: 'ITEM_NOT_FOUND' }, 404));
    await assert.rejects(removeSessionItem(fetcher, company, branch, table, 'x'), error => error.status === 404 && error.code === 'ITEM_NOT_FOUND');
  });
});

describe('sendSessionItems', () => {
  test('retorna a via persistida pelo servidor e não presume impressão', async () => {
    const { fetcher, calls } = recorder(jsonResponse({ sent: 3, printJobId: 'job-a' }));
    const result = await sendSessionItems(fetcher, company, branch, table);
    assert.deepEqual(result,{sent:3,printJobId:'job-a'});
    assert.equal(calls[0].url, `${sessionUrl}/send`);
    assert.equal(calls[0].options.body, '{}');
  });
  test('sem itens novos, recupera via pendente da sessão original', async () => {
    const { fetcher } = recorder(jsonResponse({ sent: 0, printJobId: 'job-a' }));
    assert.deepEqual(await sendSessionItems(fetcher,company,branch,table),{sent:0,printJobId:'job-a'});
  });
  test('sem rascunhos e sem pendências retorna via nula', async () => {
    const { fetcher } = recorder(jsonResponse({ sent: 0, printJobId: null }));
    assert.equal((await sendSessionItems(fetcher, company, branch, table)).printJobId, null);
  });
  each([{ sent: -1,printJobId:null }, { sent: 1.5,printJobId:null },
    { sent: '2',printJobId:null }, {sent:1,printJobId:null},
    {sent:2,printJobId:55},{sent:0}, {}, null])
  ('rejeita quantidade ou via inválida: %p', async body => {
    const { fetcher } = recorder(jsonResponse(body));
    await assert.rejects(sendSessionItems(fetcher, company, branch, table), error => error.code === 'INVALID_RESPONSE');
  });
});

describe('advanceSessionItem', () => {
  each(['preparing', 'ready', 'delivered', 'cancelled'])('avança o item com a ação %s', async action => {
    const { fetcher, calls } = recorder(jsonResponse({ status: 'advanced' }));
    const result = await advanceSessionItem(fetcher, company, branch, table, 'item-1', action);
    assert.equal(result.status, 'advanced');
    assert.equal(calls[0].url, `${itemUrl}/advance`);
    assert.deepEqual(JSON.parse(calls[0].options.body), { action });
  });

  each(['draft', 'sent', 'paid', '', undefined])('rejeita ação não permitida localmente: %p', async action => {
    const { fetcher, calls } = recorder(jsonResponse({ status: 'advanced' }));
    await assert.rejects(advanceSessionItem(fetcher, company, branch, table, 'item-1', action), error => error.status === 400 && error.code === 'INVALID_INPUT');
    assert.equal(calls.length, 0);
  });

  test('rejeita resposta sem confirmação de avanço', async () => {
    const { fetcher } = recorder(jsonResponse({ status: 'removed' }));
    await assert.rejects(advanceSessionItem(fetcher, company, branch, table, 'item-1', 'ready'), error => error.code === 'INVALID_RESPONSE');
  });

  test('mapeia transição inválida do servidor', async () => {
    const { fetcher } = recorder(jsonResponse({ code: 'INVALID_TRANSITION' }, 409));
    await assert.rejects(advanceSessionItem(fetcher, company, branch, table, 'item-1', 'delivered'), error => error.status === 409 && error.code === 'INVALID_TRANSITION');
  });
});

describe('closeFoodSession', () => {
  const closed = { state: 'closed', amountCents: 7980, feeCents: 0, method: 'pix', replayed: false };

  each(['cash', 'pix', 'card_credit', 'card_debit', 'meal_voucher'])('fecha a conta com o método %s', async method => {
    const { fetcher, calls } = recorder(jsonResponse({ ...closed, method }));
    const result = await closeFoodSession(fetcher, company, branch, table, sessionId, method);
    assert.equal(result.method, method);
    assert.equal(calls[0].url, `${sessionUrl}/close`);
    assert.deepEqual(JSON.parse(calls[0].options.body), { sessionId, method });
  });

  each([
    ['estado não fechado', { ...closed, state: 'open' }],
    ['valor negativo', { ...closed, amountCents: -1 }],
    ['valor decimal', { ...closed, amountCents: 10.5 }],
    ['método desconhecido', { ...closed, method: 'boleto' }],
    ['sem indicação de replay', { ...closed, replayed: undefined }],
    ['taxa ausente', { ...closed, feeCents: undefined }],
    ['taxa maior que o recebimento', { ...closed, feeCents: 7981 }],
  ])('rejeita fechamento inválido: %s', async (_label, body) => {
    const { fetcher } = recorder(jsonResponse(body));
    await assert.rejects(closeFoodSession(fetcher, company, branch, table, sessionId, 'pix'), error => error.code === 'INVALID_RESPONSE');
  });

  test('recupera pagamento já registrado sem substituir o método original', async () => {
    const { fetcher, calls } = recorder(jsonResponse({ ...closed, method: 'cash', replayed: true }));
    const result = await closeFoodSession(fetcher, company, branch, table, sessionId, 'pix');
    assert.equal(result.replayed, true);
    assert.equal(result.method, 'cash');
    assert.deepEqual(JSON.parse(calls[0].options.body), { sessionId, method: 'pix' });
  });

  test('recusa operação sem identificador estável de sessão', async () => {
    const { fetcher, calls } = recorder(jsonResponse(closed));
    await assert.rejects(closeFoodSession(fetcher, company, branch, table, '', 'cash'), error => error.code === 'INVALID_SESSION_ID');
    assert.equal(calls.length, 0);
  });

  test('mapeia conta ainda com rascunho pendente', async () => {
    const { fetcher } = recorder(jsonResponse({ code: 'DRAFT_ITEMS_PENDING' }, 409));
    await assert.rejects(closeFoodSession(fetcher, company, branch, table, sessionId, 'cash'), error => error.code === 'DRAFT_ITEMS_PENDING');
  });
});

describe('transferFoodSession', () => {
  test('transfere para a mesa de destino', async () => {
    const { fetcher, calls } = recorder(jsonResponse({ state: 'transferred', tableId: 'table-2' }));
    const result = await transferFoodSession(fetcher, company, branch, table, 'table-2');
    assert.equal(result.tableId, 'table-2');
    assert.equal(calls[0].url, `${sessionUrl}/transfer`);
    assert.deepEqual(JSON.parse(calls[0].options.body), { targetTableId: 'table-2' });
  });

  each([
    ['estado diferente', { state: 'open', tableId: 'table-2' }],
    ['mesa de retorno diferente', { state: 'transferred', tableId: 'table-9' }],
  ])('rejeita confirmação inconsistente: %s', async (_label, body) => {
    const { fetcher } = recorder(jsonResponse(body));
    await assert.rejects(transferFoodSession(fetcher, company, branch, table, 'table-2'), error => error.code === 'INVALID_RESPONSE');
  });

  test('mapeia mesa de destino ocupada', async () => {
    const { fetcher } = recorder(jsonResponse({ code: 'TABLE_OCCUPIED' }, 409));
    await assert.rejects(transferFoodSession(fetcher, company, branch, table, 'table-2'), error => error.code === 'TABLE_OCCUPIED');
  });
});

describe('requestSessionBill', () => {
  test('solicita a conta e retorna o total', async () => {
    const { fetcher, calls } = recorder(jsonResponse({ state: 'awaiting_bill', totalCents: 7980, itemCount: 1 }));
    const result = await requestSessionBill(fetcher, company, branch, table);
    assert.equal(result.totalCents, 7980);
    assert.equal(calls[0].url, `${sessionUrl}/request-bill`);
  });

  each([
    ['estado diferente', { state: 'open', totalCents: 0, itemCount: 0 }],
    ['total negativo', { state: 'awaiting_bill', totalCents: -5, itemCount: 0 }],
    ['quantidade de itens decimal', { state: 'awaiting_bill', totalCents: 0, itemCount: 1.5 }],
  ])('rejeita resposta inválida: %s', async (_label, body) => {
    const { fetcher } = recorder(jsonResponse(body));
    await assert.rejects(requestSessionBill(fetcher, company, branch, table), error => error.code === 'INVALID_RESPONSE');
  });
});

describe('getKitchen', () => {
  const kitchenItem = (overrides = {}) => ({
    id: 'item-1',
    name: 'Pizza',
    quantity: 1,
    notes: '',
    state: 'sent',
    tableId: 'table-1',
    tableName: 'Mesa 01',
    tableArea: 'Salão',
    sessionId: 'session-1',
    sentAt: '2026-11-05T18:05:00.000Z',
    ...overrides,
  });

  test('retorna os itens da cozinha', async () => {
    const { fetcher, calls } = recorder(jsonResponse({ items: [kitchenItem(), kitchenItem({ id: 'item-2', state: 'ready', sentAt: null })] }));
    const result = await getKitchen(fetcher, company, branch);
    assert.equal(result.items.length, 2);
    assert.equal(calls[0].url, `${base}/food/kitchen`);
  });

  test('retorna lista vazia quando não há pedidos', async () => {
    const { fetcher } = recorder(jsonResponse({ items: [] }));
    assert.deepEqual(await getKitchen(fetcher, company, branch), { items: [] });
  });

  each([
    ['estado de cozinha inválido', { state: 'delivered' }],
    ['quantidade zero', { quantity: 0 }],
    ['sentAt numérico', { sentAt: 123 }],
    ['tableArea ausente', { tableArea: undefined }],
  ])('rejeita item de cozinha inválido: %s', async (_label, overrides) => {
    const { fetcher } = recorder(jsonResponse({ items: [kitchenItem(overrides)] }));
    await assert.rejects(getKitchen(fetcher, company, branch), error => error.code === 'INVALID_RESPONSE');
  });

  test('rejeita resposta sem lista', async () => {
    const { fetcher } = recorder(jsonResponse({}));
    await assert.rejects(getKitchen(fetcher, company, branch), error => error.code === 'INVALID_RESPONSE');
  });
});

test('vínculo de cliente com comanda envia identidade e permite desvincular', async () => {
  const { linkFoodSessionCustomer } = await import('../src/food-session-api.mjs');
  const company={tenantId:'tenant-a',id:'company-a'};
  let url,options;
  const fetcher=async (u,o)=>{url=u;options=o;return {ok:true,status:200,json:async()=>({customerId:'client-a',customerName:'Maria',changed:true})};};
  const linked=await linkFoodSessionCustomer(fetcher,company,'branch-a','table-a','client-a');
  assert.deepEqual(linked,{customerId:'client-a',customerName:'Maria',changed:true});
  assert.equal(url,'/api/tenant-contexts/tenant-a/companies/company-a/branches/branch-a/food/tables/table-a/session/customer');
  assert.deepEqual(JSON.parse(options.body),{customerId:'client-a'});
  await assert.rejects(linkFoodSessionCustomer(fetcher,company,'branch-a','table-a',123),e=>e.code==='INVALID_CUSTOMER');
  const unlinked=await linkFoodSessionCustomer(async()=>({ok:true,status:200,json:async()=>({customerId:null,customerName:null,changed:true})}),company,'branch-a','table-a',null);
  assert.equal(unlinked.customerId,null);
});

describe('closeFoodSessionSplit',()=>{
  const parts=[{method:'cash',amountCents:501},{method:'pix',amountCents:499}];
  const ok={state:'closed',method:'mixed',amountCents:1000,feeCents:0,replayed:false};
  test('envia fechamento manual dividido a uma única transação HTTP',async()=>{
    const {fetcher,calls}=recorder(jsonResponse(ok));
    assert.deepEqual(await closeFoodSessionSplit(fetcher,company,branch,table,sessionId,parts),ok);
    assert.equal(calls.length,1);
    assert.equal(calls[0].url,`${sessionUrl}/close-split`);
    assert.deepEqual(JSON.parse(calls[0].options.body),{sessionId,parts});
    assert.equal(calls[0].options.credentials,'include');
  });
  test('recupera replay idempotente de exatamente os mesmos recebimentos',async()=>{
    const {fetcher}=recorder(jsonResponse({...ok,replayed:true}));
    assert.equal((await closeFoodSessionSplit(fetcher,company,branch,table,sessionId,parts)).replayed,true);
  });
  test('rejeita partes inválidas antes do POST',async()=>{
    for(const invalid of [[],[parts[0]],[parts[0],{method:'cash',amountCents:0}],
      [parts[0],{method:'card',amountCents:499}],[parts[0],{method:'pix',amountCents:1.2}],
      [parts[0],{method:'pix',amountCents:499,extra:1}],Array(31).fill(parts[0])]){
      const {fetcher,calls}=recorder(jsonResponse(ok));
      await assert.rejects(closeFoodSessionSplit(fetcher,company,branch,table,sessionId,invalid),
        e=>e.status===400&&e.code==='INVALID_SPLIT');
      assert.equal(calls.length,0);
    }
  });
  test('não aceita servidor afirmando valor total diferente do enviado',async()=>{
    const {fetcher}=recorder(jsonResponse({...ok,amountCents:999}));
    await assert.rejects(closeFoodSessionSplit(fetcher,company,branch,table,sessionId,parts),
      e=>e.status===503&&e.code==='INVALID_RESPONSE');
  });
  test('propaga conflito de valor alterado sem duplicar pagamento',async()=>{
    const {fetcher}=recorder(jsonResponse({code:'AMOUNT_CHANGED',totalCents:1100},409));
    await assert.rejects(closeFoodSessionSplit(fetcher,company,branch,table,sessionId,parts),
      e=>e.status===409&&e.code==='AMOUNT_CHANGED');
  });
});

describe('closeFoodSessionByItems',()=>{
  const allocations=[
    {itemId:'11111111-1111-4111-8111-111111111111',payer:1,quantity:1},
    {itemId:'22222222-2222-4222-8222-222222222222',payer:2,quantity:2}
  ];
  const parts=[{method:'cash',amountCents:6990},{method:'pix',amountCents:2400}];
  const ok={state:'closed',method:'mixed',amountCents:9390,feeCents:0,replayed:false};
  test('envia atribuição auditável por pessoa numa única operação',async()=>{
    const {fetcher,calls}=recorder(jsonResponse(ok));
    assert.deepEqual(await closeFoodSessionByItems(fetcher,company,branch,table,sessionId,parts,allocations),ok);
    assert.equal(calls[0].url,sessionUrl+'/close-items');
    assert.deepEqual(JSON.parse(calls[0].options.body),{sessionId,parts,allocations});
    assert.equal(calls[0].options.credentials,'include');
  });
  test('nega duplicação local antes da rede',async()=>{
    const {fetcher,calls}=recorder(jsonResponse(ok));
    await assert.rejects(closeFoodSessionByItems(fetcher,company,branch,table,sessionId,parts,
      [allocations[0],allocations[0]]),e=>e.code==='INVALID_SPLIT');
    assert.equal(calls.length,0);
  });
  test('nega valor declarado diferente da resposta',async()=>{
    const {fetcher}=recorder(jsonResponse({...ok,amountCents:9389}));
    await assert.rejects(closeFoodSessionByItems(fetcher,company,branch,table,sessionId,parts,allocations),
      e=>e.code==='INVALID_RESPONSE');
  });
  test('não mascara erro de concorrência e conta já recebida',async()=>{
    const {fetcher}=recorder(jsonResponse({code:'SPLIT_CONFLICT'},409));
    await assert.rejects(closeFoodSessionByItems(fetcher,company,branch,table,sessionId,parts,allocations),
      e=>e.status===409&&e.code==='SPLIT_CONFLICT');
  });
});
