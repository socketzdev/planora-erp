export type QuickFoodCompanyInput = {name:string;email:string;segmentName:string;document:string;phone:string};
export type QuickFoodCompanyPayload = {
  name:string;legalName:string;document:string;email:string;phone:string;whatsapp:string;website:string;
  stateRegistration:string;municipalRegistration:string;address:string;city:string;state:string;postalCode:string;
  country:string;timezone:string;currency:string;locale:string;ecosystemId:'food';segmentName:string;
};
export function buildQuickFoodCompany(input:QuickFoodCompanyInput):QuickFoodCompanyPayload;
export function foodSegmentsFromCatalog(catalog: {id:string;segments:{name:string}[]}[] | null): string[];
