export const exampleTables = [
  { number: 1, seats: 4, area: 'Salão', status: 'occupied', guests: 2, elapsed: '32 min', server: 'Marina', totalCents: 8640, items: [{ name: 'Burger da casa', quantity: 2, totalCents: 6400 }, { name: 'Limonada da casa', quantity: 2, totalCents: 2240 }] },
  { number: 2, seats: 4, area: 'Salão', status: 'occupied', guests: 4, elapsed: '48 min', server: 'Lucas', totalCents: 15690, items: [] },
  { number: 3, seats: 2, area: 'Salão', status: 'free', guests: 0, elapsed: '', server: '', totalCents: 0, items: [] },
  { number: 4, seats: 6, area: 'Salão', status: 'bill', guests: 5, elapsed: '1h 12 min', server: 'Marina', totalCents: 24800, items: [] },
  { number: 5, seats: 4, area: 'Salão', status: 'occupied', guests: 3, elapsed: '18 min', server: 'Ana', totalCents: 7290, items: [] },
  { number: 6, seats: 2, area: 'Salão', status: 'free', guests: 0, elapsed: '', server: '', totalCents: 0, items: [] },
  { number: 7, seats: 4, area: 'Salão', status: 'occupied', guests: 2, elapsed: '55 min', server: 'Lucas', totalCents: 11250, items: [] },
  { number: 8, seats: 4, area: 'Salão', status: 'free', guests: 0, elapsed: '', server: '', totalCents: 0, items: [] },
  { number: 9, seats: 6, area: 'Varanda', status: 'occupied', guests: 4, elapsed: '26 min', server: 'Ana', totalCents: 13800, items: [] },
  { number: 10, seats: 4, area: 'Varanda', status: 'bill', guests: 2, elapsed: '1h 04 min', server: 'Lucas', totalCents: 9490, items: [] },
  { number: 11, seats: 4, area: 'Varanda', status: 'free', guests: 0, elapsed: '', server: '', totalCents: 0, items: [] },
  { number: 12, seats: 2, area: 'Varanda', status: 'free', guests: 0, elapsed: '', server: '', totalCents: 0, items: [] },
];

export function countTables(tables) {
  return tables.reduce((counts, table) => ({ ...counts, total: counts.total + 1, [table.status]: counts[table.status] + 1 }), { total: 0, free: 0, occupied: 0, bill: 0 });
}

export function filterTables(tables, { query, status, area }) {
  const search = query.trim().toLowerCase();
  return tables.filter(table => (status === 'all' || table.status === status)
    && (area === 'all' || table.area === area)
    && (!search || `mesa ${String(table.number).padStart(2, '0')}`.includes(search) || String(table.number).includes(search)));
}

export function advanceTable(table) {
  if (table.status === 'free') return { ...table, status: 'occupied', guests: 1, elapsed: 'Agora', server: 'Equipe', totalCents: 0, items: [] };
  if (table.status === 'occupied') return { ...table, status: 'bill' };
  return { ...table, status: 'free', guests: 0, elapsed: '', server: '', totalCents: 0, items: [] };
}
