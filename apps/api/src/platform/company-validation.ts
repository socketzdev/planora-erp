import { domainToASCII } from 'node:url';

export type CompanyInput = {
  name: string; legalName: string | null; document: string | null; email: string;
  phone: string | null; whatsapp: string | null; website: string | null;
  stateRegistration: string | null; municipalRegistration: string | null; address: string | null;
  city: string | null; state: string | null; postalCode: string | null;
  country: string; timezone: string; currency: string; locale: string; ecosystemId: string; segmentName: string;
};
type Validation = { ok: true; value: CompanyInput } | { ok: false; issues: {field: string; message: string}[] };
const fields = ['name', 'legalName', 'document', 'email', 'phone', 'whatsapp', 'website', 'stateRegistration', 'municipalRegistration', 'address', 'city', 'state', 'postalCode', 'country', 'timezone', 'currency', 'locale', 'ecosystemId', 'segmentName'] as const;
const currencies = new Set(Intl.supportedValuesOf('currency'));
// ISO 3166-1 alpha-2 (iso-codes 4.20.1); kept locally so validation works with small ICU builds.
const countries = new Set('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' '));

function checkDigit(digits: number[], weights: number[]): number {
  const remainder = digits.reduce((sum, digit, index) => sum + digit * weights[index], 0) % 11;
  return remainder < 2 ? 0 : 11 - remainder;
}
function documentValid(value: string): boolean {
  if (!/^(?:\d{11}|[A-Z0-9]{12}\d{2})$/.test(value) || /^(\d)\1+$/.test(value)) return false;
  // The official CNPJ algorithm maps each character to its ASCII value minus 48.
  const digits = [...value].map(character => character.charCodeAt(0) - 48);
  if (value.length === 11) {
    const first = checkDigit(digits.slice(0, 9), [10,9,8,7,6,5,4,3,2]);
    const second = checkDigit([...digits.slice(0, 9), first], [11,10,9,8,7,6,5,4,3,2]);
    return digits[9] === first && digits[10] === second;
  }
  const first = checkDigit(digits.slice(0, 12), [5,4,3,2,9,8,7,6,5,4,3,2]);
  const second = checkDigit([...digits.slice(0, 12), first], [6,5,4,3,2,9,8,7,6,5,4,3,2]);
  return digits[12] === first && digits[13] === second;
}

function emailValid(value: string): boolean {
  const parts = value.split('@');
  if (parts.length !== 2 || !parts[0] || parts[0].length > 64 || !/^[^\s@.]+(?:\.[^\s@.]+)*$/.test(parts[0])) return false;
  const domain = domainToASCII(parts[1]);
  const labels = domain.split('.');
  return domain.length <= 253 && labels.length >= 2 && labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
}

export function validateCompany(input: unknown): Validation {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, issues: [{field:'form', message:'Dados inválidos.'}] };
  const source = input as Record<string, unknown>;
  const issues: {field: string; message: string}[] = [];
  const fail = (field: string, message: string) => { issues.push({ field, message }); };
  for (const key of Object.keys(source)) if (!fields.includes(key as typeof fields[number])) fail('form', 'Há campos não reconhecidos.');
  function text(field: typeof fields[number], max: number, required = false): string {
    const raw = source[field];
    if (raw === undefined || raw === null || raw === '') { if (required) fail(field, 'Campo obrigatório.'); return ''; }
    if (typeof raw !== 'string') { fail(field, 'Informe um texto válido.'); return ''; }
    const value = raw.trim();
    if ((required && !value) || value.length > max || /[\u0000-\u001f\u007f]/.test(value)) fail(field, 'Confira este campo.');
    return value;
  }
  const name = text('name', 200, true);
  const legalName = text('legalName', 200) || null;
  const country = text('country', 2, true).toUpperCase();
  if (!countries.has(country)) fail('country', 'Informe um código de país válido.');
  const originalDocument = text('document', 20);
  const document = originalDocument ? originalDocument.toUpperCase().replace(/[.\-/]/g, '') : null;
  if (originalDocument && (!/^[A-Za-z0-9.\-/]+$/.test(originalDocument) || country !== 'BR' || !document || !documentValid(document))) fail('document', 'Informe um CPF ou CNPJ válido.');
  const email = text('email', 254, true).toLowerCase();
  if (!emailValid(email)) fail('email', 'Informe um e-mail válido.');
  function phone(field: 'phone' | 'whatsapp'): string | null {
    const raw = text(field, 25);
    if (!raw) return null;
    if (!/^\+?[0-9()\s-]+$/.test(raw)) { fail(field, 'Informe um telefone válido.'); return null; }
    const digits = raw.replace(/\D/g, '');
    let normalized = digits;
    if (!raw.startsWith('+') && country === 'BR' && (digits.length === 10 || digits.length === 11)) normalized = '55' + digits;
    if (normalized.length < 10 || normalized.length > 15 || (!raw.startsWith('+') && country !== 'BR')) { fail(field, 'Informe um telefone com código de país.'); return null; }
    return '+' + normalized;
  }
  const phoneNumber = phone('phone'); const whatsapp = phone('whatsapp');
  const website = text('website', 2048);
  if (website) {
    try { const parsed = new URL(website); if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password || !parsed.hostname) throw new Error('invalid'); }
    catch { fail('website', 'Informe um endereço HTTP ou HTTPS válido.'); }
  }
  const postal = text('postalCode', 20);
  let postalCode: string | null = null;
  if (postal) {
    if (country === 'BR') { postalCode = postal.replace(/\D/g, ''); if (!/^\d{5}-?\d{3}$/.test(postal)) fail('postalCode', 'Informe um CEP válido.'); }
    else { postalCode = postal.toUpperCase(); if (!/^[A-Z0-9 -]{2,20}$/.test(postalCode)) fail('postalCode', 'Informe um código postal válido.'); }
  }
  const timezone = text('timezone', 100, true);
  try { new Intl.DateTimeFormat('pt-BR', {timeZone: timezone}); } catch { fail('timezone', 'Informe um fuso horário válido.'); }
  const currency = text('currency', 3, true).toUpperCase();
  if (!currencies.has(currency)) fail('currency', 'Informe uma moeda reconhecida.');
  const locale = text('locale', 35, true);
  try { if (Intl.getCanonicalLocales(locale).length !== 1) throw new Error('invalid'); } catch { fail('locale', 'Informe um idioma válido.'); }
  const ecosystemId = text('ecosystemId', 40, true);
  if (!/^[a-z0-9_-]+$/.test(ecosystemId)) fail('ecosystemId', 'Selecione um produto válido.');
  const segmentName = text('segmentName', 120, true);
  const value: CompanyInput = { name, legalName, document, email, phone:phoneNumber, whatsapp, website:website || null,
    stateRegistration:text('stateRegistration', 40) || null, municipalRegistration:text('municipalRegistration', 40) || null,
    address:text('address', 300) || null, city:text('city', 120) || null, state:text('state', 80) || null, postalCode,
    country, timezone, currency, locale, ecosystemId, segmentName };
  return issues.length ? { ok: false, issues } : { ok: true, value };
}
