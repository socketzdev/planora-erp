export type PlatformCompany = { id: string; tenantId: string; name: string; tenantStatus: 'active' | 'suspended'; createdAt: string | null };
export type CompanyPage = { companies: PlatformCompany[]; nextCursor: string | null };

export function companyDate(value: string | null): string {
  if (!value) return 'Não informada';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Não informada' : new Intl.DateTimeFormat('pt-BR').format(date);
}

export function tenantStatus(value: PlatformCompany['tenantStatus']): string {
  return value === 'active' ? 'Espaço ativo' : value === 'suspended' ? 'Espaço suspenso' : 'Situação desconhecida';
}
