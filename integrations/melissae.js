const { request, fail, join, basicAuth } = require('./lib');

const SECTIONS = ['alerts', 'attackers', 'campaigns'];
const ROWS = { alerts: 5, attackers: 3, campaigns: 3 };
const SEVERITIES = ['critical', 'high', 'medium', 'low'];

const count = (v) => (Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
const text = (v, max = 120) => (typeof v === 'string' ? v.slice(0, max) : '');
const time = (v) => (Number.isNaN(Date.parse(v)) ? null : new Date(v).toISOString());
const rows = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);

async function melissaeGet(w, path) {
  const r = await request(join(w.url, `/api${path}`), {
    headers: { Accept: 'application/json', ...basicAuth(w.username, w.password) },
    verifyTls: w.insecureTls ? false : 'auto',
  }).catch((e) => {
    if (e.key === 'tls_untrusted') throw fail('melissae_tls', 'Certificat de Melissae non vérifié à une adresse publique : rien n\'a été envoyé');
    throw e;
  });
  if (r.status === 401 || r.status === 403) throw fail('melissae_credentials', 'Identifiants du dashboard Melissae refusés');
  if (r.status === 429 || r.status >= 500) throw fail('http', `HTTP ${r.status}`, { status: r.status });
  if (r.status !== 200 || r.json === null || typeof r.json !== 'object') {
    throw fail('melissae_api', 'API Melissae introuvable : utilise l\'adresse du dashboard Melissae (https://IP), version 2.10 ou plus');
  }
  return r.json;
}

function sensorState(status) {
  if (status === 'healthy') return 'ok';
  if (status === 'degraded') return 'degraded';
  return status === 'unreachable' ? 'down' : 'installing';
}

async function melissae(w) {
  const sections = w.sections?.length ? w.sections : SECTIONS;
  const part = (section, path) => (sections.includes(section) ? melissaeGet(w, path) : null);
  const stats = await melissaeGet(w, '/logs/stats?range=24h');
  if (!Number.isFinite(stats.totalLogs)) throw fail('unexpected_response', 'Réponse inattendue (vérifie l\'URL)');
  const [open, critical, sensorList, groups, threats, campaigns] = await Promise.all([
    melissaeGet(w, '/alerts/count?status=new'),
    melissaeGet(w, '/alerts/count?status=new&severity=critical'),
    melissaeGet(w, '/sensors'),
    part('alerts', `/alerts/groups?status=new&limit=${ROWS.alerts}`),
    part('attackers', `/threats?range=24h&limit=${ROWS.attackers}`),
    part('campaigns', `/campaigns?range=24h&limit=${ROWS.campaigns}`),
  ]);
  const sensors = rows(sensorList).map((s) => ({ name: text(s.sensor_id, 64), state: sensorState(s.status), lastPush: time(s.last_health?.last_push) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return {
    sections,
    events: count(stats.totalLogs),
    attackers: count(stats.uniqueIPs),
    protocols: Object.entries(stats.protocols || {}).map(([name, n]) => ({ name: text(name, 20), count: count(n) }))
      .filter((p) => p.count).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    alerts: { open: count(open.new_groups), critical: count(critical.new_groups) },
    sensors,
    recentAlerts: groups && rows(groups.groups).slice(0, ROWS.alerts).map((g) => ({
      rule: text(g.rule_name), ip: text(g.ip, 45), severity: SEVERITIES.includes(g.severity) ? g.severity : 'medium', count: count(g.count), time: time(g.last_seen),
    })),
    topAttackers: threats && rows(threats).slice(0, ROWS.attackers).map((x) => ({
      ip: text(x.ip, 45), score: count(x['protocol-score']), verdict: ['malicious', 'suspicious'].includes(x.verdict) ? x.verdict : 'benign',
      country: text(x.geo?.country_code, 2).toUpperCase(), as: text(x.geo?.isp), time: time(x.last_seen),
    })),
    campaigns: campaigns && {
      total: count(campaigns.total),
      list: rows(campaigns.campaigns).slice(0, ROWS.campaigns).filter((c) => Number.isSafeInteger(c.id)).map((c) => ({
        id: c.id, name: text(c.name), size: count(c.size), isNew: c.status === 'new', time: time(c.last_seen),
      })),
    },
  };
}

const alerts = (d, w) => [
  { id: `${w.id}:machine`, name: w.name, url: w.url, online: true },
  ...d.sensors.filter((s) => s.state !== 'installing').map((s) => ({ id: `${w.id}:sensor:${s.name}`, name: `${w.name} · ${s.name}`, url: w.url, online: s.state !== 'down' })),
  { id: `${w.id}:critical`, name: w.name, url: w.url, problem: 'triage', online: d.alerts.critical === 0, value: d.alerts.critical },
];

function publicData({ sensors, recentAlerts, topAttackers, campaigns, ...d }) {
  return {
    ...d, sensors: sensors.map((s) => ({ name: '', state: s.state, lastPush: null })),
    recentAlerts: null, topAttackers: null, campaigns: null, hidden: true,
  };
}

module.exports = {
  melissae: {
    fields: ['url', 'username', 'password', 'insecureTls'], userRequired: true, sections: SECTIONS, cacheMs: 30_000,
    fetch: melissae, alerts, publicData, offlineCodes: ['unreachable', 'host_unreachable', 'timeout'],
  },
};
