const DOMAIN_CORRECTIONS = new Map([
  ["gmial.com", "gmail.com"], ["gamil.com", "gmail.com"], ["gmal.com", "gmail.com"],
  ["gmail.con", "gmail.com"], ["hotmal.com", "hotmail.com"], ["hotmail.con", "hotmail.com"],
  ["outlok.com", "outlook.com"], ["outlook.con", "outlook.com"], ["yaho.com", "yahoo.com"],
  ["yahoo.con", "yahoo.com"],
]);

const normalizeEmail = value => String(value || "").trim().toLowerCase();
const suggestedEmail = value => {
  const email = normalizeEmail(value);
  const [local, domain, ...rest] = email.split("@");
  if (!local || !domain || rest.length) return null;
  const corrected = DOMAIN_CORRECTIONS.get(domain);
  return corrected ? `${local}@${corrected}` : null;
};

module.exports = { normalizeEmail, suggestedEmail };
