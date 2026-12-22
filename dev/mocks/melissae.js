const { http, json, ago } = require('./lib');

const AUTH = `Basic ${Buffer.from('analyste:melissae-pass').toString('base64')}`;
const sensor = (sensor_id, status, minutes) => ({
  sensor_id, status, host: `${sensor_id}.lan`, health_port: 8444, last_check: ago(1), error: null,
  ...(minutes == null ? {} : { last_health: { sensor_id, version: '2.11', last_push: ago(minutes), modules: [{ name: 'ssh', status: 'running' }] } }),
});
const SENSORS = [sensor('vps-paris', 'healthy', 0), sensor('nas-leurre', 'degraded', 1), sensor('dmz', 'unreachable', 95), sensor('atelier', 'pending')];
let critical = 1;

const GROUPS = [
  { rule_id: 'ssh-success', ip: '203.0.113.24', rule_name: 'SSH login after brute force', severity: 'critical', count: 3, last_seen: ago(4) },
  { rule_id: 'cve-2021-41773', ip: '198.51.100.7', rule_name: 'Apache path traversal (CVE-2021-41773)', severity: 'high', count: 1, last_seen: ago(38) },
  { rule_id: 'telnet-bf', ip: '192.0.2.61', rule_name: 'Telnet brute force', severity: 'medium', count: 12, last_seen: ago(170) },
];
const threat = (ip, score, verdict, country_code, isp, minutes) => ({
  ip, type: 'ip', 'protocol-score': score, 'base-score': score, verdict, last_seen: ago(minutes), ...(country_code ? { geo: { country: country_code, country_code, isp } } : {}),
});
const THREATS = [
  threat('203.0.113.24', 92, 'malicious', 'NL', 'Example Hosting', 4),
  threat('198.51.100.7', 61, 'suspicious', 'BR', 'Example Telecom', 38),
  threat('2001:db8::42', 12, 'benign', '', '', 200),
];
const campaign = (id, name, size, status, minutes) => ({ id, name, size, status, last_seen: ago(minutes), protocols: ['ssh'], sensors: ['vps-paris'] });
const CAMPAIGNS = [campaign(7, 'Credential stuffing · root/admin', 14, 'active', 6), campaign(9, 'Web exploitation · <img src=x onerror=alert(1)>', 1, 'new', 40)];

const ROUTES = {
  '/api/logs/stats': () => ({ totalLogs: 18432, uniqueIPs: 317, protocols: { ssh: 12040, ftp: 210, http: 4100, modbus: 0, mqtt: 82, telnet: 2000 }, cveLogs: 9 }),
  '/api/alerts/count': (q) => {
    const groups = q.get('severity') === 'critical' ? critical : 2 + critical;
    return { new: groups * 5, acknowledged: 0, resolved: 0, total: groups * 5, groups, new_groups: groups, severity: { low: 0, medium: 12, high: 1, critical: critical * 3 } };
  },
  '/api/alerts/groups': (q) => ({ total: 2 + critical, groups: GROUPS.slice(critical ? 0 : 1, Number(q.get('limit'))) }),
  '/api/sensors': () => SENSORS,
  '/api/threats': (q) => THREATS.slice(0, Number(q.get('limit'))),
  '/api/campaigns': (q) => ({ campaigns: CAMPAIGNS.slice(0, Number(q.get('limit'))), total: CAMPAIGNS.length, meta: {} }),
};

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const mock = req.method === 'POST' && url.pathname.match(/^\/__mock\/([\w-]+)\/(\w+)$/);
  if (mock) {
    if (mock[1] === 'critical') critical = Number(mock[2]);
    else SENSORS.find((s) => s.sensor_id === mock[1]).status = mock[2];
    return json(res, { ok: true });
  }
  if (req.headers.authorization !== AUTH) { res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Restricted"' }); return res.end('<h1>401 Authorization Required</h1>'); }
  if (!url.pathname.startsWith('/api/')) { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<!doctype html><title>Melissae</title>'); }
  const route = req.method === 'GET' && ROUTES[url.pathname];
  if (!route) { res.writeHead(404, { 'Content-Type': 'application/json' }); return res.end('{"error":"Not found"}'); }
  json(res, route(url.searchParams));
}).listen(18105);
