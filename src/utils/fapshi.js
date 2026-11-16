// Client Fapshi (paiement mobile Orange Money / MTN MoMo).
// Variables : FAPSHI_API_USER, FAPSHI_API_KEY ; FAPSHI_BASE_URL (facultatif, déduit de la clé sinon).
const BASE_LIVE = 'https://live.fapshi.com';
const BASE_SANDBOX = 'https://sandbox.fapshi.com';

const configure = () => Boolean(process.env.FAPSHI_API_USER && process.env.FAPSHI_API_KEY);
const base = () => process.env.FAPSHI_BASE_URL
  || (String(process.env.FAPSHI_API_KEY || '').startsWith('FAK_TEST_') ? BASE_SANDBOX : BASE_LIVE);

class FapshiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

const appeler = async (chemin, options = {}) => {
  if (!configure()) throw new FapshiError('Paiement en ligne non configuré.', 503);
  let res;
  try {
    res = await fetch(`${base()}${chemin}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', apiuser: process.env.FAPSHI_API_USER, apikey: process.env.FAPSHI_API_KEY },
      signal: AbortSignal.timeout(10000),
    });
  } catch (err) {
    throw new FapshiError('Fapshi est injoignable.', 502);
  }
  const corps = await res.json().catch(() => ({}));
  if (!res.ok) throw new FapshiError(corps.message || 'Fapshi a refusé la requête.', res.status >= 500 ? 502 : 400);
  return corps;
};

// → { link, transId }
const initierPaiement = ({ amount, email, userId, externalId, redirectUrl, message }) =>
  appeler('/initiate-pay', { method: 'POST', body: JSON.stringify({ amount, email, userId: String(userId), externalId, redirectUrl, message }) });

// → { status: 'CREATED' | 'PENDING' | 'SUCCESSFUL' | 'FAILED' | 'EXPIRED', amount, ... }
const statutPaiement = (transId) => appeler(`/payment-status/${encodeURIComponent(transId)}`);

module.exports = { configure, initierPaiement, statutPaiement, FapshiError };
