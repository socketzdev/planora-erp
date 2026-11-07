export type PlatformCompany = { id: string; tenantId: string; name: string; tenantStatus: 'active' | 'suspended' | 'pending'; createdAt: string | null };
export type CompanyPage = { companies: PlatformCompany[]; nextCursor: string | null };
export type CompanyDetails = PlatformCompany & {
  profileAvailable: boolean; version: number; legalName: string | null; document: string | null; email: string | null;
  phone: string | null; whatsapp: string | null; website: string | null; stateRegistration: string | null;
  municipalRegistration: string | null; address: string | null; city: string | null; state: string | null;
  postalCode: string | null; country: string | null; timezone: string | null; currency: string | null;
  locale: string | null; ecosystemId: string | null; segmentName: string | null;
  provisioning: {state:string;blockedReason:string | null;updatedAt:string;steps:{step:string;state:string}[]} | null;
  ownerLink: {state:'pending' | 'accepted' | 'refused' | 'revoked'; email: string; createdAt: string; resolvedAt: string | null} | null;
};

export function companyDate(value: string | null): string {
  if (!value) return 'Não informada';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Não informada' : new Intl.DateTimeFormat('pt-BR').format(date);
}

export function tenantStatus(value: PlatformCompany['tenantStatus']): string {
  return value === 'active' ? 'Espaço ativo' : value === 'suspended' ? 'Espaço suspenso' : value === 'pending' ? 'Cadastro pendente' : 'Situação desconhecida';
}
