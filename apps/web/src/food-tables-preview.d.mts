export type ExampleTable = { number: number; seats: number; area: 'Salão' | 'Varanda'; status: 'free' | 'occupied' | 'bill'; guests: number; elapsed: string; server: string; totalCents: number; items: { name: string; quantity: number; totalCents: number }[] };
export type TableStatus = ExampleTable['status'];
export const exampleTables: ExampleTable[];
export function countTables(tables: ExampleTable[]): { total: number; free: number; occupied: number; bill: number };
export function filterTables(tables: ExampleTable[], options: { query: string; status: TableStatus | 'all'; area: ExampleTable['area'] | 'all' }): ExampleTable[];
export function advanceTable(table: ExampleTable): ExampleTable;
