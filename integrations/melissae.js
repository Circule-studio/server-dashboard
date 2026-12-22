const { request, fail, join } = require('./lib');

const SECTIONS = ['attackers', 'campaigns'];
const ROWS = { attackers: 5, campaigns: 3 };
const PAGE = 100;
const CONFIDENCES = ['high', 'medium', 'low'];

const count = (v) => (Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
const text = (v, max = 120) => (typeof v === 'string' ? v.slice(0, max) : '');
const time = (v) => (Number.isNaN(Date.parse(v)) ? null : new Date(v).toISOString());
const rows = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);

const refused = () => fail('melissae_token', 'Jeton Melissae absent, mal copié, expiré ou révoqué');

async function melissaeGet(w, path) {
  const r = await request(join(w.url, `/api/v1${path}`), {
    headers: { Accept: 'application/json', Authorization: `Bearer ${w.apiKey}` },
    verifyTls: w.insecureTls ? false : 'auto',
  }).catch((e) => {
    if (e.key === 'tls_untrusted') throw fail('melissae_tls', 'Certificat de Melissae non vérifié à une adresse publique : rien n\'a été envoyé');
    throw e;
  });
  if (r.status === 403 || (r.status === 401 && /^bearer/i.test(r.headers['www-authenticate'] || ''))) throw refused();
  if (r.status === 429 || r.status >= 500) throw fail('http', `HTTP ${r.status}`, { status: r.status });
  if (r.status !== 200 || r.json === null || typeof r.json !== 'object') {
    throw fail('melissae_api', 'API Melissae introuvable : utilise l\'adresse du dashboard Melissae (https://IP), version 2.12 ou plus');
  }
  return r.json;
}

const attacker = (x) => ({
  ip: text(x.ip, 45), score: count(x.score), verdict: ['malicious', 'suspicious'].includes(x.verdict) ? x.verdict : 'benign',
  country: text(x.geo?.country_code, 2).toUpperCase(), as: text(x.geo?.as_name) || text(x.geo?.isp),
  protocols: (Array.isArray(x.protocols) ? x.protocols : []).map((p) => text(p, 20)).filter(Boolean).slice(0, 4), time: time(x.last_seen),
});

const campaignList = (d) => ({
  total: count(d.total),
  list: rows(d.campaigns).filter((c) => Number.isSafeInteger(c.id))
    .sort((a, b) => (Date.parse(b.last_seen) || 0) - (Date.parse(a.last_seen) || 0) || a.id - b.id)
    .slice(0, ROWS.campaigns).map((c) => ({
      id: c.id, name: text(c.name) || `#${c.id}`, size: count(c.size), isNew: c.status === 'new',
      confidence: CONFIDENCES.includes(c.confidence) ? c.confidence : null, time: time(c.last_seen),
    })),
});

const threatsAbove = (w, score) => melissaeGet(w, `/threats?range=24h&min_score=${score}&limit=${PAGE}`);

async function worstThreats(w, all) {
  let page = all;
  let low = 0;
  let high = 100;
  while (page.total > PAGE && low < high) {
    const middle = Math.ceil((low + high) / 2);
    const next = await threatsAbove(w, middle);
    if (count(next.total) >= ROWS.attackers) [page, low] = [next, middle];
    else high = middle - 1;
  }
  const higher = page.total > PAGE && low < 100 ? await threatsAbove(w, low + 1) : {};
  const threats = new Map([...rows(higher.threats), ...rows(page.threats)].map((x) => [x.ip, x]));
  return [...threats.values()].sort((a, b) => count(b.score) - count(a.score)).slice(0, ROWS.attackers);
}

async function melissae(w) {
  const sections = w.sections?.length ? w.sections : SECTIONS;
  if (!/^[\x21-\x7e]+$/.test(w.apiKey || '')) throw refused();
  const all = await threatsAbove(w, 0);
  if (!Number.isFinite(all.total)) throw fail('unexpected_response', 'Réponse inattendue (vérifie l\'URL)');
  const [malicious, suspicious, campaigns, threats] = await Promise.all([
    melissaeGet(w, '/threats?range=24h&verdict=malicious&limit=1'),
    melissaeGet(w, '/threats?range=24h&verdict=suspicious&limit=1'),
    melissaeGet(w, `/campaigns?range=24h${sections.includes('campaigns') ? '' : '&limit=1'}`),
    sections.includes('attackers') ? worstThreats(w, all) : null,
  ]);
  return {
    sections,
    attackers: count(all.total),
    verdicts: { malicious: count(malicious.total), suspicious: count(suspicious.total) },
    activeCampaigns: count(campaigns.total),
    topAttackers: threats && threats.map(attacker),
    campaigns: sections.includes('campaigns') ? campaignList(campaigns) : null,
  };
}

const alerts = (d, w) => [{ id: `${w.id}:machine`, name: w.name, url: w.url, online: true }];

const publicData = (d) => ({ ...d, topAttackers: null, campaigns: null, hidden: true });

module.exports = {
  melissae: {
    fields: ['url', 'apiKey', 'insecureTls'], sections: SECTIONS, cacheMs: 30_000,
    fetch: melissae, alerts, publicData, offlineCodes: ['unreachable', 'host_unreachable', 'timeout'],
  },
};
