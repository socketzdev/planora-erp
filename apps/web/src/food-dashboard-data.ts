export type FoodSection = 'overview' | 'tables' | 'orders' | 'pos' | 'menu' | 'kitchen' | 'delivery' | 'customers' | 'stock' | 'finance' | 'reports' | 'settings';
export type FoodTableStatus = 'free' | 'occupied' | 'reserved';
export type FoodOrderStatus = 'waiting' | 'preparing' | 'ready' | 'delivery' | 'finished';
export type Product = { id: string; name: string; description: string; priceCents: number; category: string; image: string; popular?: boolean };
export type Order = { id: number; source: string; detail: string; status: FoodOrderStatus; minutes: number; totalCents: number; items: { product: string; quantity: number }[] };
export type Customer = { initials: string; name: string; phone: string; orders: number; spentCents: number; loyal?: boolean; color: string };

export const products: Product[] = [
  { id: 'calabresa', name: 'Pizza Calabresa', description: 'Grande · 8 fatias', priceCents: 6990, category: 'Pizzas', image: '/images/food/pizza-calabresa.webp', popular: true },
  { id: 'margherita', name: 'Pizza Margherita', description: 'Grande · 8 fatias', priceCents: 6490, category: 'Pizzas', image: '/images/food/pizza-margherita.webp' },
  { id: 'portuguesa', name: 'Pizza Portuguesa', description: 'Grande · 8 fatias', priceCents: 7290, category: 'Pizzas', image: '/images/food/pizza-calabresa.webp' },
  { id: 'queijos', name: 'Pizza 4 Queijos', description: 'Grande · 8 fatias', priceCents: 7490, category: 'Pizzas', image: '/images/food/pizza-queijos.webp', popular: true },
  { id: 'hamburguer', name: 'Hambúrguer Artesanal', description: 'Pão brioche · 180 g', priceCents: 3290, category: 'Lanches', image: '/images/food/hamburguer.webp' },
  { id: 'xbacon', name: 'X-Bacon', description: 'Pão brioche · 180 g', priceCents: 3690, category: 'Lanches', image: '/images/food/hamburguer.webp' },
  { id: 'batata', name: 'Porção de Batata', description: 'Grande · 500 g', priceCents: 2990, category: 'Porções', image: '/images/food/batatas.webp', popular: true },
  { id: 'refri', name: 'Refrigerante 2L', description: 'Garrafa · 2 litros', priceCents: 1200, category: 'Bebidas', image: '/images/food/refrigerante.webp' },
];
export const initialOrders: Order[] = [
  { id: 4586, source: 'Mesa 02', detail: '2 itens', status: 'preparing', minutes: 2, totalCents: 10978, items: [{ product: 'calabresa', quantity: 1 }, { product: 'batata', quantity: 1 }] },
  { id: 4585, source: 'Entrega', detail: 'João Silva', status: 'delivery', minutes: 5, totalCents: 8459, items: [{ product: 'margherita', quantity: 1 }, { product: 'refri', quantity: 1 }] },
  { id: 4584, source: 'Balcão', detail: 'Consumidor', status: 'waiting', minutes: 8, totalCents: 6908, items: [{ product: 'hamburguer', quantity: 1 }, { product: 'batata', quantity: 1 }] },
  { id: 4583, source: 'Mesa 06', detail: '1 item', status: 'ready', minutes: 12, totalCents: 7139, items: [{ product: 'margherita', quantity: 1 }] },
  { id: 4582, source: 'Entrega', detail: 'Maria Souza', status: 'delivery', minutes: 18, totalCents: 5379, items: [{ product: 'xbacon', quantity: 1 }, { product: 'refri', quantity: 1 }] },
  { id: 4581, source: 'Mesa 03', detail: '2 itens', status: 'finished', minutes: 22, totalCents: 16478, items: [{ product: 'queijos', quantity: 2 }] },
  { id: 4580, source: 'Balcão', detail: 'Consumidor', status: 'finished', minutes: 27, totalCents: 3619, items: [{ product: 'hamburguer', quantity: 1 }] },
  { id: 4588, source: 'Mesa 04', detail: '2 itens', status: 'waiting', minutes: 2, totalCents: 10978, items: [{ product: 'calabresa', quantity: 1 }, { product: 'batata', quantity: 1 }] },
  { id: 4587, source: 'Entrega', detail: 'Ana', status: 'preparing', minutes: 9, totalCents: 11198, items: [{ product: 'margherita', quantity: 1 }, { product: 'xbacon', quantity: 1 }] },
  { id: 4579, source: 'Retirada', detail: '1 item', status: 'ready', minutes: 4, totalCents: 8239, items: [{ product: 'queijos', quantity: 1 }] },
];
export const initialTables: { id: number; status: FoodTableStatus; minutes?: number; guests?: number; area: string }[] = [
  { id: 1, status: 'free', area: 'Salão' }, { id: 2, status: 'occupied', minutes: 42, guests: 2, area: 'Salão' },
  { id: 3, status: 'occupied', minutes: 18, guests: 3, area: 'Salão' }, { id: 4, status: 'free', area: 'Salão' },
  { id: 5, status: 'reserved', area: 'Salão' }, { id: 6, status: 'occupied', minutes: 55, guests: 4, area: 'Salão' },
  { id: 7, status: 'free', area: 'Salão' }, { id: 8, status: 'occupied', minutes: 31, guests: 2, area: 'Salão' },
  { id: 9, status: 'free', area: 'Salão' }, { id: 10, status: 'occupied', minutes: 27, guests: 3, area: 'Salão' },
  { id: 11, status: 'free', area: 'Salão' }, { id: 12, status: 'occupied', minutes: 19, guests: 2, area: 'Salão' },
  { id: 13, status: 'free', area: 'Salão' }, { id: 14, status: 'occupied', minutes: 36, guests: 2, area: 'Salão' },
  { id: 15, status: 'free', area: 'Salão' },
  { id: 16, status: 'free', area: 'Área Externa' }, { id: 17, status: 'occupied', minutes: 15, guests: 2, area: 'Área Externa' },
  { id: 18, status: 'free', area: 'Varanda' },
  { id: 19, status: 'occupied', minutes: 21, guests: 2, area: 'Área Externa' }, { id: 20, status: 'occupied', minutes: 32, guests: 4, area: 'Área Externa' },
  { id: 21, status: 'occupied', minutes: 12, guests: 2, area: 'Área Externa' }, { id: 22, status: 'occupied', minutes: 34, guests: 3, area: 'Varanda' },
  { id: 23, status: 'occupied', minutes: 26, guests: 2, area: 'Varanda' }, { id: 24, status: 'occupied', minutes: 17, guests: 4, area: 'Varanda' },
  { id: 25, status: 'free', area: 'Área Externa' }, { id: 26, status: 'free', area: 'Varanda' },
];
export const customers: Customer[] = [
  { initials: 'AO', name: 'Ana Oliveira', phone: '(11) 90000-0001', orders: 28, spentCents: 214690, loyal: true, color: 'green' },
  { initials: 'CS', name: 'Carlos Silva', phone: '(11) 90000-0002', orders: 14, spentCents: 108740, color: 'lilac' },
  { initials: 'MP', name: 'Marcos Pereira', phone: '(11) 90000-0003', orders: 9, spentCents: 64390, color: 'lilac' },
  { initials: 'JS', name: 'Juliana Santos', phone: '(11) 90000-0004', orders: 37, spentCents: 296020, loyal: true, color: 'mint' },
  { initials: 'RF', name: 'Rafael Ferreira', phone: '(11) 90000-0005', orders: 6, spentCents: 41890, color: 'mint' },
  { initials: 'LS', name: 'Larissa Souza', phone: '(11) 90000-0006', orders: 12, spentCents: 89430, color: 'lilac' },
  { initials: 'GV', name: 'Gustavo Vieira', phone: '(11) 90000-0007', orders: 21, spentCents: 156340, color: 'lilac' },
  { initials: 'BM', name: 'Beatriz Mendes', phone: '(11) 90000-0008', orders: 33, spentCents: 270180, loyal: true, color: 'lilac' },
];
export const salesData = [
  { label: '10:00', value: 25 }, { label: '11:00', value: 78 }, { label: '12:00', value: 102 }, { label: '13:00', value: 94 },
  { label: '14:00', value: 183 }, { label: '15:00', value: 238 }, { label: '16:00', value: 192 }, { label: '17:00', value: 278 },
  { label: '18:00', value: 294 }, { label: '19:00', value: 389 }, { label: '20:00', value: 327 }, { label: '21:00', value: 283 }, { label: '22:00', value: 399 },
];
export const channels = [ { name: 'Salão', value: 46, color: '#31b326' }, { name: 'Entrega', value: 32, color: '#8edc80' }, { name: 'Balcão', value: 15, color: '#cfedc5' }, { name: 'Outros', value: 7, color: '#c2c9c0' } ];
export const money = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
