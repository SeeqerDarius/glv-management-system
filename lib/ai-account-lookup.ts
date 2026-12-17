// Only accept a single explicit account number or internal record ID.
export function supportAccountIdentifier(message: string) {
  // Account totals are lifetime figures. Leave period questions to the normal
  // support flow so a current balance is never presented as a period total.
  if (/\b(today|yesterday|week|month|year|since|between|during|before|after)\b/i.test(message)) return null;
  const matches = message.match(/\bGLV\/ACC\/[A-Z0-9-]+\/\d{2}\/\d+\b|\bc[a-z0-9]{24}\b/gi);
  if (!matches || matches.length !== 1) return null;
  const identifier = matches[0];
  if (identifier.startsWith("GLV/") || /^GLV\//i.test(identifier)) return identifier.toUpperCase();
  if (message.trim() === identifier || /\b(account|staff|customer|profile|who|paid|payments?|balance|product|status|and this|what about)\b/i.test(message)) {
    return identifier.toLowerCase();
  }
  return null;
}
