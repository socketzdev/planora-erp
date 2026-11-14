// One-click onboarding still uses the existing authenticated, idempotent
// /api/platform/companies endpoint. Optional values are intentionally empty:
// never fabricate a company's legal or contact details.
export function buildQuickFoodCompany(input) {
  return {
    name: input.name.trim(),
    legalName: '',
    document: input.document.trim(),
    email: input.email.trim(),
    phone: input.phone.trim(),
    whatsapp: '',
    website: '',
    stateRegistration: '',
    municipalRegistration: '',
    address: '',
    city: '',
    state: '',
    postalCode: '',
    country: 'BR',
    timezone: 'America/Sao_Paulo',
    currency: 'BRL',
    locale: 'pt-BR',
    ecosystemId: 'food',
    segmentName: input.segmentName.trim(),
  };
}

export function foodSegmentsFromCatalog(catalog) {
  const food = catalog?.find(item => item.id === 'food');
  return food ? food.segments.map(segment => segment.name) : [];
}
