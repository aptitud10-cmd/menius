/**
 * Lo que Stripe le pide al dueño, en sus palabras (#12, #14, #15 de las
 * pruebas de pagos). Stripe devuelve nombres de campo como
 * "individual.verification.document" o "external_account"; el dueño necesita
 * leer "Foto de tu identificación" o "Cuenta bancaria para tus depósitos".
 * Lo usan el cuadro de Stripe en Ajustes, el email al dueño y el chat asesor.
 */

type LabelKey =
  | 'bank' | 'tos' | 'business_type' | 'mcc' | 'website' | 'descriptor' | 'owners'
  | 'company_tax_id' | 'company_address' | 'company_document' | 'company_name' | 'company_phone' | 'company_other'
  | 'id_document' | 'ssn_last_4' | 'id_number' | 'dob' | 'address' | 'name' | 'email' | 'phone' | 'title' | 'person_other'
  | 'other_person' | 'other';

const LABELS: Record<LabelKey, { es: string; en: string }> = {
  bank: { es: 'Cuenta bancaria para tus depósitos', en: 'Bank account for your payouts' },
  tos: { es: 'Aceptar los términos de Stripe', en: "Accept Stripe's terms" },
  business_type: { es: 'Tipo de negocio (persona o empresa)', en: 'Business type (individual or company)' },
  mcc: { es: 'Categoría del negocio', en: 'Business category' },
  website: { es: 'Página web o descripción de lo que vendes', en: 'Website or a description of what you sell' },
  descriptor: { es: 'Nombre que verán tus clientes en su estado de cuenta', en: 'Name customers see on their card statement' },
  owners: { es: 'Confirmar quiénes son los dueños', en: 'Confirm who owns the business' },
  company_tax_id: { es: 'Número fiscal del negocio', en: 'Business tax ID (EIN)' },
  company_address: { es: 'Dirección del negocio', en: 'Business address' },
  company_document: { es: 'Documento del negocio', en: 'Business document' },
  company_name: { es: 'Nombre legal del negocio', en: 'Legal business name' },
  company_phone: { es: 'Teléfono del negocio', en: 'Business phone' },
  company_other: { es: 'Datos del negocio', en: 'Business details' },
  id_document: { es: 'Foto de tu identificación', en: 'Photo of your ID' },
  ssn_last_4: { es: 'Últimos 4 dígitos de tu SSN', en: 'Last 4 digits of your SSN' },
  id_number: { es: 'Tu número de identificación completo', en: 'Your full ID number (SSN)' },
  dob: { es: 'Tu fecha de nacimiento', en: 'Your date of birth' },
  address: { es: 'Tu dirección personal', en: 'Your home address' },
  name: { es: 'Tu nombre completo', en: 'Your full name' },
  email: { es: 'Tu email', en: 'Your email' },
  phone: { es: 'Tu teléfono', en: 'Your phone number' },
  title: { es: 'Tu cargo en el negocio', en: 'Your role in the business' },
  person_other: { es: 'Tus datos personales', en: 'Your personal details' },
  other_person: { es: 'Datos de otro dueño o directivo', en: 'Details of another owner or executive' },
  other: { es: 'Otro dato que pide Stripe', en: 'Other information Stripe needs' },
};

function personKey(rest: string): LabelKey {
  if (rest.startsWith('verification.')) return 'id_document';
  if (rest === 'ssn_last_4') return 'ssn_last_4';
  if (rest.startsWith('id_number')) return 'id_number';
  if (rest.startsWith('dob')) return 'dob';
  if (rest.startsWith('address')) return 'address';
  if (rest === 'first_name' || rest === 'last_name') return 'name';
  if (rest === 'email') return 'email';
  if (rest === 'phone') return 'phone';
  if (rest.startsWith('relationship')) return 'title';
  return 'person_other';
}

function labelKey(field: string): LabelKey {
  if (field.startsWith('external_account')) return 'bank';
  if (field.startsWith('tos_acceptance')) return 'tos';
  if (field === 'business_type') return 'business_type';
  if (field === 'business_profile.mcc') return 'mcc';
  if (field.startsWith('business_profile.')) return 'website';
  if (field.includes('statement_descriptor')) return 'descriptor';
  if (/^company\.(owners|directors|executives)_provided$/.test(field) || field.startsWith('company.ownership_declaration')) return 'owners';
  if (field.startsWith('company.')) {
    const rest = field.slice('company.'.length);
    if (rest.startsWith('tax_id')) return 'company_tax_id';
    if (rest.startsWith('address')) return 'company_address';
    if (rest.startsWith('verification')) return 'company_document';
    if (rest === 'name') return 'company_name';
    if (rest === 'phone') return 'company_phone';
    return 'company_other';
  }
  const m = field.match(/^(individual|representative)\.(.+)$/);
  if (m) return personKey(m[2]);
  // Otras personas del negocio: person_XXXX.campo, owners.campo, directors.…
  if (/^(person_[A-Za-z0-9]+|owners|directors|executives)\./.test(field)) return 'other_person';
  return 'other';
}

/** Campos pendientes (currently_due + past_due), sin repetir y en orden fijo. */
export function dueFields(req: { currently_due?: string[] | null; past_due?: string[] | null } | null | undefined): string[] {
  return [...new Set([...(req?.currently_due ?? []), ...(req?.past_due ?? [])])].sort();
}

/** Nombres de campo de Stripe → frases para el dueño, sin repetir. */
export function requirementLabels(fields: readonly string[], en: boolean): string[] {
  const keys = [...new Set(fields.map(labelKey))];
  // "Otro dato" va al final: lo concreto primero.
  keys.sort((a, b) => Number(a === 'other') - Number(b === 'other'));
  return keys.map((k) => (en ? LABELS[k].en : LABELS[k].es));
}
