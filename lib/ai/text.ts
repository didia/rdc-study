// Text written by visitors reaches an assistant: hide contact details and say where it comes from.

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
// International numbers, local numbers starting with 0, or nine digits and more in a row. Not dates nor references.
const PHONE = /(?<![\w-])(?:(?:\+|00)\d[\d\s().-]{6,}\d|0\d(?:[\s.-]?\d){7,9}|\d{9,})(?![\w-])/g;

export const maskContacts = (text: string) => text.replace(EMAIL, '[e-mail masqué]').replace(PHONE, '[téléphone masqué]');

export const extractEmails = (text: string) => [...new Set((text.match(EMAIL) ?? []).map((e) => e.toLowerCase()))];
export const extractPhones = (text: string) =>
  [...new Set((text.match(PHONE) ?? []).map((p) => p.replace(/\D/g, '').replace(/^00/, '')))];

/** Free text from a visitor or a note, cut, masked and labelled. */
export const untrusted = (text: string | null | undefined, max = 1500) => (text ? {untrusted_text: maskContacts(text).slice(0, max)} : null);

/**
 * Short fields a visitor fills in (name, country) are shown as they are only when they look like one. A sentence, a
 * contact or a web address typed there does not reach the assistant.
 */
export const visitorLabel = (text: string | null | undefined) => {
  const value = text?.trim();
  if (!value) return null;
  const plain = /^[\p{L}\p{M}][\p{L}\p{M} .'’()-]*$/u.test(value) && value.length <= 45 && value.split(/\s+/).length <= 5;
  return plain ? value : '[saisie inhabituelle, à voir dans la console]';
};
