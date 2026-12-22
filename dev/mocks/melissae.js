const { http, ago } = require('./lib');

const TOKEN = 'Bearer mls_melissae-token';
const threat = (ip, score, verdict, country_code, as_name, protocols, minutes) => ({
  ip, score, verdict, protocols, last_seen: ago(minutes), geo: country_code ? { country: country_code, country_code, isp: 'FAI', asn: 64500, as_name } : null,
});
const THREATS = [
  threat('192.0.2.14', 3, 'benign', 'FR', 'Example Access', ['http'], 610),
  threat('192.0.2.61', 8, 'benign', 'DE', '', ['telnet'], 170),
  threat('192.0.2.77', 24, 'benign', 'US', 'Example Cloud', ['http', 'mqtt'], 95),
  threat('198.51.100.7', 61, 'suspicious', 'BR', 'Example Telecom', ['http'], 38),
  threat('2001:db8::42', 12, 'benign', '', '', ['ssh'], 200),
  threat('203.0.113.24', 92, 'malicious', 'NL', 'Example Hosting', ['ssh', 'telnet'], 4),
];
const campaign = (id, name, size, status, confidence, minutes) => ({ id, name, size, status, confidence, last_seen: ago(minutes), protocols: ['ssh'], sensors: ['vps-paris'] });
const CAMPAIGNS = [
  campaign(3, 'Mirai · 203.0.113.80', 5, 'quiet', 'medium', 700),
  campaign(7, 'Credential stuffing · root/admin', 14, 'active', 'high', 6),
  campaign(9, 'Web exploitation · <img src=x onerror=alert(1)>', 1, 'new', 'low', 40),
];

const reply = (res, status, body, headers) => { res.writeHead(status, { 'Content-Type': 'application/json', ...headers }); res.end(JSON.stringify(body)); };
const page = (key, list, limit) => {
  const more = list.length > limit;
  return { [key]: list.slice(0, limit), removed: [], total: list.length, next_cursor: more ? 'suite' : null, next_updated_since: more ? null : ago(0) };
};
const ROUTES = {
  '/api/v1/threats': {
    params: ['range', 'verdict', 'min_score', 'limit'],
    send: (q) => page('threats', THREATS.filter((x) => x.score >= Number(q.get('min_score') || 0) && (!q.has('verdict') || x.verdict === q.get('verdict'))), Number(q.get('limit') || 2000)),
  },
  '/api/v1/campaigns': { params: ['range', 'limit'], send: (q) => page('campaigns', CAMPAIGNS, Number(q.get('limit') || 500)) },
};

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (!url.pathname.startsWith('/api/v1/')) { res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Restricted"' }); return res.end('<h1>401 Authorization Required</h1>'); }
  if (req.headers.authorization !== TOKEN) return reply(res, 401, { error: 'Invalid or expired token' }, { 'WWW-Authenticate': 'Bearer realm="Melissae"' });
  const route = req.method === 'GET' && ROUTES[url.pathname];
  if (!route) return reply(res, 404, { error: 'Not found' });
  const unknown = [...url.searchParams.keys()].find((k) => !route.params.includes(k));
  if (unknown) return reply(res, 400, { error: `Unknown parameter: ${unknown}` });
  reply(res, 200, route.send(url.searchParams));
}).listen(18105);
