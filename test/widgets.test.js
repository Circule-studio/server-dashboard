// Tests de bout en bout des widgets avec les faux services (dev/mocks.js) : npm test.
// Lance les faux services et un dashboard (données dans un dossier temporaire), enregistre un
// widget de chaque type, puis vérifie les données renvoyées, les erreurs traduites et
// qu'aucun secret n'arrive au navigateur. Uniquement node:test : aucune dépendance.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const PORT = 17999;
const BASE = `http://localhost:${PORT}`;
const PASSWORD = 'test-admin';
// Faux Docker propre aux tests : un « npm run mocks » lancé à côté garde le sien (#169).
const DOCKER_SOCKET = process.platform === 'win32'
  ? `\\\\.\\pipe\\server-dashboard-mock-docker-${process.pid}`
  : path.join(os.tmpdir(), `server-dashboard-mock-docker-${process.pid}.sock`);

const children = [];
let dataDir;
let cookie = '';

// Lance un script et attend qu'il écrive `ready` sur sa sortie (ou échoue s'il s'arrête avant).
function start(script, env, ready) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script], { cwd: ROOT, env: { ...process.env, ...env } });
    children.push(child);
    let out = '';
    const timer = setTimeout(() => reject(new Error(`${script} : pas prêt après 15 s\n${out}`)), 15_000);
    const onData = (d) => {
      out += d;
      if (out.includes(ready)) { clearTimeout(timer); resolve(child); }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('exit', (code) => { clearTimeout(timer); reject(new Error(`${script} s'est arrêté (code ${code})\n${out}`)); });
  });
}

async function api(method, url, body) {
  const res = await fetch(BASE + url, {
    method,
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* pas du JSON */ }
  return { status: res.status, json, text, headers: res.headers };
}

// Un widget de chaque type, branché sur son faux service (identifiants : en tête de dev/mocks.js).
const WIDGETS = [
  { id: 'jellyfin', type: 'jellyfin', url: 'http://localhost:18096', apiKey: 'jf-key' },
  { id: 'plex', type: 'plex', url: 'http://localhost:13240', apiKey: 'plex-token' },
  { id: 'qbittorrent', type: 'qbittorrent', url: 'http://localhost:18080', username: 'admin', password: 'secret' },
  { id: 'sonarr', type: 'sonarr', url: 'http://localhost:18989', apiKey: 'sonarr-key' },
  { id: 'radarr', type: 'radarr', url: 'http://localhost:17878', apiKey: 'radarr-key' },
  { id: 'pbs', type: 'pbs', url: 'http://localhost:18007', username: 'root@pam!dashboard', apiKey: 'pbs-secret' },
  { id: 'pbs-bad', type: 'pbs', url: 'http://localhost:18007', username: 'root@pam!dashboard', apiKey: 'faux' },
  { id: 'speedtest', type: 'speedtest', url: 'http://localhost:18766', apiKey: 'speedtest-token' },
  { id: 'speedtest-v0', type: 'speedtest', url: 'http://localhost:18766' },
  { id: 'speedtest-bad', type: 'speedtest', url: 'http://localhost:18766', apiKey: 'faux' },
  { id: 'scrutiny', type: 'scrutiny', url: 'http://localhost:18580' },
  { id: 'lidarr', type: 'lidarr', url: 'http://localhost:18686', apiKey: 'lidarr-key' },
  { id: 'readarr', type: 'readarr', url: 'http://localhost:18787', apiKey: 'readarr-key' },
  { id: 'prowlarr', type: 'prowlarr', url: 'http://localhost:19696', apiKey: 'prowlarr-key' },
  { id: 'bazarr', type: 'bazarr', url: 'http://localhost:16767', apiKey: 'bazarr-key' },
  { id: 'bazarr-bad', type: 'bazarr', url: 'http://localhost:16767', apiKey: 'faux' },
  { id: 'proxmox', type: 'proxmox', url: 'http://localhost:18006', username: 'root@pam!dashboard', apiKey: 'pve-secret' },
  { id: 'pulse', type: 'pulse', url: 'http://localhost:17655', apiKey: 'pulse-token' },
  { id: 'weather', type: 'weather', url: 'http://localhost:18765', location: 'Nantes' },
  { id: 'immich', type: 'immich', url: 'http://localhost:12283', apiKey: 'immich-key' },
  { id: 'pihole', type: 'pihole', url: 'http://localhost:10080', password: 'pihole-pass' },
  { id: 'adguard', type: 'adguard', url: 'http://localhost:13000', username: 'admin', password: 'adguard-pass' },
  { id: 'agent', type: 'agent', name: 'PC de bureau' },
  { id: 'updates', type: 'updates', name: 'Mises à jour' },
  { id: 'alwaysdata', type: 'alwaysdata', url: 'http://localhost:17443/v1', username: 'thomas', apiKey: 'alwaysdata-token' },
  { id: 'alwaysdata-bad', type: 'alwaysdata', url: 'http://localhost:17443/v1', apiKey: 'mauvais-jeton-ad' },
  { id: 'alwaysdata-ip', type: 'alwaysdata', url: 'http://localhost:17443/v1', apiKey: 'alwaysdata-ip-token' },
  { id: 'ical', type: 'ical', apiKey: 'http://localhost:18091/agenda.ics http://localhost:18091/prive.ics', username: 'agenda', password: 'agenda-pass' },
  { id: 'ical-bad', type: 'ical', apiKey: 'http://localhost:18091/pas-ical' },
  { id: 'ical-auth', type: 'ical', apiKey: 'http://localhost:18091/prive.ics', username: 'agenda', password: 'faux' },
  { id: 'crowdsec', type: 'crowdsec', url: 'http://localhost:18093', username: 'dashboard', password: 'crowdsec-pass' },
  { id: 'crowdsec-key', type: 'crowdsec', url: 'http://localhost:18093', apiKey: 'crowdsec-bouncer' },
  { id: 'crowdsec-bad', type: 'crowdsec', url: 'http://localhost:18093', username: 'dashboard', password: 'faux' },
  { id: 'crowdsec-badkey', type: 'crowdsec', url: 'http://localhost:18093', apiKey: 'fausse-cle' },
  { id: 'traefik', type: 'traefik', url: 'http://localhost:18094' },
  { id: 'traefik-auth', type: 'traefik', url: 'http://localhost:18098', username: 'traefik', password: 'traefik-pass' },
  { id: 'traefik-bad', type: 'traefik', url: 'http://localhost:18098', username: 'traefik', password: 'faux' },
  { id: 'wazuh', type: 'wazuh', url: 'http://localhost:18095', username: 'wazuh-wui', password: 'wazuh-pass', indexerUrl: 'http://localhost:18097', apiKey: 'admin:indexer-pass' },
  { id: 'wazuh-noindex', type: 'wazuh', url: 'http://localhost:18095', username: 'wazuh-wui', password: 'wazuh-pass' },
  { id: 'wazuh-web', type: 'wazuh', url: 'http://localhost:18094', username: 'wazuh-wui', password: 'wazuh-pass' },
  { id: 'wazuh-badindex', type: 'wazuh', url: 'http://localhost:18095', username: 'wazuh-wui', password: 'wazuh-pass', indexerUrl: 'http://localhost:18094', apiKey: 'admin:indexer-pass' },
  { id: 'wazuh-bad', type: 'wazuh', url: 'http://localhost:18095', username: 'wazuh-wui', password: 'faux' },
  { id: 'melissae', type: 'melissae', name: 'Honeypot', url: 'http://localhost:18105', apiKey: 'mls_melissae-token' },
  { id: 'melissae-short', type: 'melissae', url: 'http://localhost:18105/', apiKey: 'mls_melissae-token', username: 'analyste', password: 'melissae-pass', sections: ['campaigns', 'inconnu'] },
  { id: 'melissae-bad', type: 'melissae', url: 'http://localhost:18105', apiKey: 'mls_mauvais-melissae' },
  { id: 'melissae-empty', type: 'melissae', url: 'http://localhost:18105' },
  { id: 'melissae-page', type: 'melissae', url: 'http://localhost:18105/alerts', apiKey: 'mls_melissae-token' },
  { id: 'melissae-404', type: 'melissae', url: 'http://localhost:18101', apiKey: 'mls_melissae-token' },
  { id: 'melissae-off', type: 'melissae', url: 'http://localhost:9', apiKey: 'mls_melissae-token' },
  { id: 'loki', type: 'loki', url: 'http://localhost:18100' },
  { id: 'loki-basic', type: 'loki', url: 'http://localhost:18103', username: 'loki', password: 'loki-pass' },
  { id: 'loki-grafana', type: 'loki', url: 'http://localhost:18103/api/datasources/proxy/uid/abc', apiKey: 'loki-token' },
  { id: 'loki-bad', type: 'loki', url: 'http://localhost:18103', apiKey: 'mauvais-loki' },
  { id: 'loki-query', type: 'loki', url: 'http://localhost:18100', query: 'pas{valide' },
  { id: 'loki-404', type: 'loki', url: 'http://localhost:18101' },
  { id: 'authelia', type: 'authelia', url: 'http://localhost:18101' },
  { id: 'authelia-bad', type: 'authelia', url: 'http://localhost:18094' },
  { id: 'watchtower', type: 'watchtower', url: 'http://localhost:18102', apiKey: 'watchtower-token' },
  { id: 'watchtower-bad', type: 'watchtower', url: 'http://localhost:18102', apiKey: 'mauvais-wt' },
  { id: 'watchtower-404', type: 'watchtower', url: 'http://localhost:18101', apiKey: 'watchtower-token' },
  { id: 'pvebackup', type: 'pvebackup', url: 'http://localhost:18006', username: 'root@pam!dashboard', apiKey: 'pve-secret' },
  { id: 'pvebackup-bad', type: 'pvebackup', url: 'http://localhost:18006', username: 'root@pam!dashboard', apiKey: 'faux' },
  { id: 'backup-usb', type: 'backup', name: 'Disque USB' },
  { id: 'spotify', type: 'spotify', username: 'client-id', password: 'client-secret', apiKey: 'refresh-spotify' },
  { id: 'spotify-new', type: 'spotify', name: 'À connecter', username: 'client-id', password: 'client-secret' },
  { id: 'spotify-expired', type: 'spotify', username: 'client-id', password: 'client-secret', apiKey: 'refresh-expire' },
  { id: 'spotify-bad', type: 'spotify', username: 'client-id', password: 'mauvais-secret', apiKey: 'refresh-spotify' },
  { id: 'rss', type: 'rss', feeds: ['http://localhost:18090/rss.xml', 'http://localhost:18090/atom.xml', 'http://localhost:9/flux'] },
  { id: 'rss-bad', type: 'rss', feeds: ['http://localhost:18090/pas-un-flux'] },
  { id: 'goaccess', type: 'goaccess', url: 'http://localhost:17890/summary.json' },
  { id: 'goaccess-bad', type: 'goaccess', url: 'http://localhost:17890/pas-un-rapport' },
  { id: 'kuma', type: 'uptimekuma', url: 'http://localhost:13001', slug: 'maison' },
  { id: 'kuma-pasted', type: 'uptimekuma', url: 'http://localhost:13001/status/maison' },
  { id: 'glances-pc', type: 'glances', url: 'http://localhost:61208' },
  { id: 'glances-pi', type: 'glances', url: 'http://localhost:61209', password: 'glances-pass' },
  { id: 'frigate', type: 'frigate', url: 'http://localhost:15000' },
  { id: 'frigate-auth', type: 'frigate', url: 'http://localhost:18971', username: 'viewer', password: 'frigate-pass' },
  { id: 'ha', type: 'homeassistant', url: 'http://localhost:18123', apiKey: 'ha-token', entities: 'sensor.salon_temperature, binary_sensor.porte_entree\nbinary_sensor.mouvement_couloir light.salon person.thomas sensor.cave_humidite sensor.supprime sensor.salon_temperature' },
  { id: 'npm', type: 'npm', url: 'http://localhost:10081', username: 'admin@example.com', password: 'npm-pass' },
  { id: 'github', type: 'github', url: 'http://localhost:14000', repo: 'https://github.com/circule-studio/server-dashboard' },
  // Cas d'erreur : chacun doit renvoyer un code que l'interface traduit.
  { id: 'jellyfin-bad', type: 'jellyfin', url: 'http://localhost:18096', apiKey: 'mauvaise-cle' },
  { id: 'plex-bad', type: 'plex', url: 'http://localhost:13240', apiKey: 'mauvais-token' },
  { id: 'qbit-bad', type: 'qbittorrent', url: 'http://localhost:18080', username: 'admin', password: 'faux' },
  { id: 'immich-user', type: 'immich', url: 'http://localhost:12283', apiKey: 'immich-user-key' },
  { id: 'pihole-bad', type: 'pihole', url: 'http://localhost:10080', password: 'faux' },
  { id: 'adguard-bad', type: 'adguard', url: 'http://localhost:13000', username: 'admin', password: 'faux' },
  { id: 'weather-unknown', type: 'weather', url: 'http://localhost:18765', location: 'Ville qui n’existe pas' },
  { id: 'kuma-missing', type: 'uptimekuma', url: 'http://localhost:13001', slug: 'inconnue' },
  { id: 'glances-bad', type: 'glances', url: 'http://localhost:61209', password: 'faux' },
  { id: 'glances-off', type: 'glances', url: 'http://localhost:61299' },
  { id: 'frigate-noauth', type: 'frigate', url: 'http://localhost:18971' },
  { id: 'frigate-bad', type: 'frigate', url: 'http://localhost:18971', username: 'viewer', password: 'faux' },
  { id: 'ha-bad', type: 'homeassistant', url: 'http://localhost:18123', apiKey: 'mauvais-jeton', entities: ['light.salon'] },
  { id: 'npm-bad', type: 'npm', url: 'http://localhost:10081', username: 'admin@example.com', password: 'faux' },
  { id: 'github-private', type: 'github', url: 'http://localhost:14000', repo: 'demo/private' },
  { id: 'github-limit', type: 'github', url: 'http://localhost:14000', repo: 'demo/rate-limited' },
  { id: 'unreachable', type: 'sonarr', url: 'http://localhost:9', apiKey: 'x' },
  // API personnalisée : en-tête, Basic, mauvaise clé, réponse qui n'est pas du JSON.
  {
    id: 'customapi', type: 'customapi', url: 'http://localhost:18092/prive', apiKey: 'X-Api-Key: custom-key',
    mappings: 'data.users.count | Utilisateurs | nombre\ndata.storage.percent | Stockage | pourcentage\n\ndata.items.0.name | Dernière\n'
      + 'data.items.length | Tâches | number\ndata.manquant | Absent\ndata.__proto__ | Piège\ndata.online | En ligne\ndata.updated | Mise à jour | date',
  },
  { id: 'customapi-basic', type: 'customapi', url: 'http://localhost:18092/prive', username: 'api', password: 'api-pass', mappings: [{ path: 'data.speed', label: 'Débit', format: 'rate' }] },
  { id: 'customapi-bad', type: 'customapi', url: 'http://localhost:18092/prive', apiKey: 'mauvaise-cle-api', mappings: 'data.users.count' },
  { id: 'customapi-text', type: 'customapi', url: 'http://localhost:18092/texte', mappings: 'data.users.count' },
];
const SECRETS = ['melissae-pass', 'mls_melissae-token', 'mls_mauvais-melissae', 'client-secret', 'mauvais-secret', 'refresh-spotify', 'refresh-expire', 'loki-pass', 'loki-token', 'mauvais-loki', 'watchtower-token', 'mauvais-wt', 'traefik-pass', 'wazuh-pass', 'indexer-pass', 'crowdsec-pass', 'crowdsec-bouncer', 'speedtest-token', 'pbs-secret', 'lidarr-key', 'readarr-key', 'prowlarr-key', 'bazarr-key', 'custom-key', 'api-pass', 'mauvaise-cle-api', 'agenda-pass', 'localhost:18091/agenda.ics', 'alwaysdata-token', 'mauvais-jeton-ad', 'alwaysdata-ip-token', 'jf-key', 'secret', 'sonarr-key', 'radarr-key', 'pve-secret', 'pulse-token', 'immich-key', 'pihole-pass', 'adguard-pass', 'mauvaise-cle', 'immich-user-key', 'npm-pass', 'ha-token', 'mauvais-jeton', 'frigate-pass', 'glances-pass', 'plex-token', 'mauvais-token'];

before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sd-test-'));
  await start('dev/mocks.js', { MOCK_DOCKER_SOCKET: DOCKER_SOCKET }, 'mocks prêts');
  // Vérification des apps pour les notifications : 200 ms au lieu d'une minute.
  await start('server.js', { PORT: String(PORT), DATA_DIR: dataDir, ADMIN_PASSWORD: PASSWORD, DOCKER_SOCKET, NOTIFY_INTERVAL_MS: '200', UPDATE_API: 'http://localhost:14000', SPOTIFY_ACCOUNTS_URL: 'http://localhost:18104', SPOTIFY_API_URL: 'http://localhost:18104' }, 'Server Dashboard sur');
  const login = await fetch(`${BASE}/api/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: PASSWORD }),
  });
  assert.equal(login.status, 200, 'connexion admin');
  cookie = login.headers.get('set-cookie').split(';')[0];
  const saved = await api('PUT', '/api/config', { title: 'Tests', categories: [], widgets: WIDGETS });
  assert.equal(saved.status, 200, saved.text);
});

after(async () => {
  // Attendre la vraie fin des processus : à l'arrêt, le dashboard écrit encore son historique dans dataDir.
  await Promise.all(children.map((child) => new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve();
    child.once('exit', resolve);
    child.kill();
  })));
  if (dataDir) fs.rmSync(dataDir, { recursive: true, force: true });
  if (process.platform !== 'win32') fs.rmSync(DOCKER_SOCKET, { force: true });
});

const widget = async (id) => {
  const r = await api('GET', `/api/widgets/${id}`);
  assert.equal(r.status, 200, `${id} : ${r.text}`);
  return r.json;
};

// ---------- Données de chaque widget ----------
test('Jellyfin : compteurs et lectures en cours', async () => {
  const d = await widget('jellyfin');
  assert.deepEqual(d.stats.map((s) => s.key), ['movies', 'series', 'episodes']);
  assert.ok(d.sessions.length > 0 && d.sessions.every((s) => s.title && typeof s.progress === 'number'));
});

test('Plex : bibliothèques et lectures en cours', async () => {
  const d = await widget('plex');
  assert.deepEqual(d.stats, [{ key: 'libraries', value: 3 }, { key: 'streams', value: 2 }]);
  assert.deepEqual(d.sessions.map((s) => [s.title, s.paused]), [['Severance — S02E04', false], ['Dune: Part Two', true]]);
  assert.equal(d.sessions[1].subtitle, '2024');
  assert.ok(Math.abs(d.sessions[0].progress - 31 / 47) < 1e-9);
});

test('qBittorrent : débits et torrents', async () => {
  const d = await widget('qbittorrent');
  assert.equal(typeof d.download, 'number');
  assert.ok(d.torrents.length > 0 && d.torrents[0].group === 'downloading', 'téléchargements actifs en premier');
});

test('Sonarr et Radarr : à venir et file d’attente', async () => {
  for (const id of ['sonarr', 'radarr']) {
    const d = await widget(id);
    assert.ok(Array.isArray(d.upcoming) && d.upcoming.length > 0, id);
    assert.equal(typeof d.queue.total, 'number', id);
  }
});

test('Lidarr et Readarr : à venir (artiste, auteur, déjà disponible) et file d’attente', async () => {
  const l = await widget('lidarr');
  assert.deepEqual(l.upcoming.map((e) => [e.title, e.subtitle, e.hasFile]), [
    ['Moon Music', 'Coldplay', true], ['Hit Me Hard and Soft (Deluxe)', 'Billie Eilish', false],
  ], 'triés par date');
  assert.equal(l.queue.total, 2);
  const r = await widget('readarr');
  assert.deepEqual(r.upcoming.map((e) => e.subtitle), ['Giuliano da Empoli']);
});

test('Prowlarr : indexeurs actifs, en pause, statistiques', async () => {
  const d = await widget('prowlarr');
  assert.deepEqual([d.enabled, d.queries, d.grabs], [3, 1925, 99]);
  assert.deepEqual(d.failing.map((f) => f.name), ['1337x'], 'une pause terminée ne compte plus');
});

test('Proxmox Backup Server : datastores, tâches en échec, alertes', async () => {
  const d = await widget('pbs');
  assert.deepEqual(d.datastores.map((s) => s.name), ['sauvegardes', 'externe'], 'datastore en erreur écarté');
  assert.deepEqual(d.backups, { ok: 2, failed: 1 }, 'avertissements comptés comme réussis, tâche en cours ignorée');
  assert.equal(d.tasks, 5);
  assert.deepEqual(d.failed.map((f) => [f.type, f.id, f.error]), [['backup', 'externe:ct/101', 'backup failed: no space left on device']]);
  assert.deepEqual([d.cpu, d.mem.total > 0, d.uptime], [0.12, true, 864000]);
  const { INTEGRATIONS } = require('../integrations');
  const alerts = INTEGRATIONS.pbs.alerts(d, { id: 'pbs', name: 'PBS', url: 'http://pbs' });
  assert.deepEqual(alerts.map((a) => [a.id, a.problem, a.online, a.value]), [
    ['pbs:tasks', 'backup', false, 1], ['pbs:disk:sauvegardes', 'disk', true, 62], ['pbs:disk:externe', 'disk', false, 94],
  ]);
});

test('Scrutiny : disques, échec SMART en premier, alertes', async () => {
  const d = await widget('scrutiny');
  assert.deepEqual(d.disks.map((x) => [x.name, x.failed, x.temp]), [['sdb', true, 57], ['sda', false, 34], ['sdc', false, 38]], 'disque archivé ignoré');
  assert.equal(d.failed, 1);
  const { INTEGRATIONS } = require('../integrations');
  const a = INTEGRATIONS.scrutiny.alerts(d, { id: 's', name: 'NAS', url: 'http://nas' });
  assert.deepEqual(a.map((x) => [x.id, x.problem, x.online]), [['s:smart:0x5000cca2b3c4d5e6', 'smart', false], ['s:smart:0x5000c500a1b2c3d4', 'smart', true], ['s:smart:0x50014ee2c3d4e5f6', 'smart', true]]);
  assert.equal(a[0].name, 'NAS · sdb (WDC WD40EFRX-68N32N0)');
});

test('Speedtest Tracker : dernier test, moyenne sur 7 jours, ancienne API', async () => {
  const d = await widget('speedtest');
  assert.deepEqual([d.latest.down, d.latest.up, d.latest.ping], [850, 210, 12], 'bit/s convertis en Mbit/s');
  // 7 jours = 14 tests toutes les 12 h, moins celui en échec.
  assert.equal(d.average.count, 13);
  assert.ok(d.history.length === 12 && d.history.every((r, i) => i === 0 || r.date >= d.history[i - 1].date), '12 derniers, dans l’ordre');
  const v0 = await widget('speedtest-v0');
  assert.deepEqual([v0.latest.down, v0.latest.up, v0.average], [912.5, 230.1, null]);
});

test('Bazarr : sous-titres manquants', async () => {
  assert.deepEqual(await widget('bazarr'), { episodes: 37, movies: 4, providers: 1 });
});

test('Proxmox VE : nœuds, VM et stockages', async () => {
  const d = await widget('proxmox');
  assert.ok(d.nodes.length > 0 && d.guests.length > 0);
  assert.equal(d.running, d.guests.filter((g) => g.running).length);
});

test('Pulse : les trois blocs par défaut', async () => {
  const d = await widget('pulse');
  assert.deepEqual(d.sections, ['health', 'alerts', 'resources']);
  assert.ok(d.health && Array.isArray(d.alerts) && Array.isArray(d.resources));
});

test('Météo : conditions actuelles et 5 jours', async () => {
  const d = await widget('weather');
  assert.equal(d.place.name, 'Nantes');
  assert.equal(typeof d.current.temp, 'number');
  assert.equal(d.days.length, 5);
});

test('Immich : photos, vidéos et utilisateurs', async () => {
  const d = await widget('immich');
  assert.ok(d.photos > 0 && d.users.length > 1);
  // Module dl-stats : totaux seulement, jamais les noms ou e-mails des visiteurs.
  assert.deepEqual(d.downloads, { total: 37, images: 35, visitors: 2 });
  assert.ok(!JSON.stringify(d).includes('alice'));
});

test('GoAccess : visiteurs uniques et 7 derniers jours, du plus récent au plus ancien', async () => {
  const d = await widget('goaccess');
  assert.deepEqual([d.visitors, d.requests, d.bandwidth], [312, 14350, 1_850_000_000]);
  assert.equal(d.days.length, 7);
  assert.ok(d.days.every((x, i) => i === 0 || d.days[i - 1].date > x.date));
  assert.equal(d.days[0].visitors, 40, 'aujourd’hui en premier');
});

test('Alwaysdata : sites testés un par un, ceux en panne d’abord', async () => {
  const d = await widget('alwaysdata');
  assert.equal(d.total, 3, 'site sans adresse écarté');
  assert.deepEqual(d.sites.map((s) => [s.online, s.code ?? null]), [[false, 502], [false, null], [true, 200]]);
  assert.equal(d.up, 1);
  assert.equal(d.sites[2].note, 'Blog');
  assert.equal(d.sites[2].scheme, 'http', 'HTTP quand HTTPS échoue');
  assert.ok(!d.sites.some((s) => s.address.startsWith('*')), 'adresse joker ignorée');
});

test('Flux RSS / Atom : articles mélangés par date, texte brut, liens sûrs', async () => {
  const d = await widget('rss');
  assert.equal(d.failed, 1, 'flux injoignable compté');
  assert.deepEqual(d.items.map((i) => i.title), [
    'Proxmox 9 : migration & retour d’expérience'.replace('’', '\''), 'v2.0 — nouveautés', 'Sauvegardes 3-2-1 avec restic', 'v1.9', 'Un vieil article',
  ]);
  assert.deepEqual(d.items.map((i) => i.source), ['Blog du homelab', 'Notes de version', 'Blog du homelab', 'Notes de version', 'Blog du homelab']);
  assert.equal(d.items[1].link, 'https://releases.example.com/v2.0', 'lien rel="alternate"');
  assert.equal(d.items[2].link, '', 'lien javascript: écarté');
  assert.ok(d.items.every((i) => !/[<>]/.test(i.title)), 'aucune balise');
});

test('Flux RSS : adresses invalides refusées à l’enregistrement', async () => {
  const cfg = (await api('GET', '/api/config')).json;
  for (const [feeds, code] of [[[], 'feeds_missing'], [['ftp://x/flux'], 'invalid_url']]) {
    const r = await api('PUT', '/api/config', { ...cfg, widgets: [...cfg.widgets, { id: 'rss-x', type: 'rss', feeds }] });
    assert.deepEqual([r.status, r.json.code], [400, code]);
  }
});

test('Réponse d’une forme inattendue : erreur traduite au lieu du message brut de Node (#173)', async () => {
  const http = require('node:http');
  const { fetchWidget } = require('../integrations');
  // Un autre service : du JSON, mais pas la forme attendue.
  const other = http.createServer((req, res) => res.setHeader('Content-Type', 'application/json').end('{"message":"Not here"}'));
  await new Promise((r) => other.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${other.address().port}`;
  try {
    for (const w of [{ id: 'x1', type: 'sonarr', url, apiKey: 'k' }, { id: 'x2', type: 'jellyfin', url, apiKey: 'k' }, { id: 'x3', type: 'proxmox', url, apiKey: 'a!b=c' }]) {
      const e = await fetchWidget(w, []).catch((err) => err);
      assert.equal(e.key, 'unexpected_response', `${w.type} : ${e.message}`);
    }
  } finally {
    other.close();
  }
});

test('RSS et Calendrier : un contenu piégé ou un gros historique ne fige pas le dashboard (#147, #163)', () => {
  const { INTEGRATIONS } = require('../integrations');
  const timed = (fn) => { const t = Date.now(); try { fn(); } catch { /* rejet possible */ } return Date.now() - t; };
  // Avant : 12,9 s (flux de 640 Ko sans balise fermante) et 4,7 s (ligne de 80 Ko pleine de « : »).
  assert.ok(timed(() => INTEGRATIONS.rss.parse(`<rss><channel>${'<item>'.repeat(100_000)}`, 'http://x/feed')) < 500, 'flux piégé');
  const now = Date.now();
  const evil = `BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:a\nDTSTART:20300101T100000Z\nDESCRIPTION:${':'.repeat(80_000)}"\nEND:VEVENT\nEND:VCALENDAR\n`;
  assert.ok(timed(() => INTEGRATIONS.ical.parse(evil, now, now + 7 * 864e5, 0)) < 500, 'ligne d’agenda piégée');
  // Un paramètre entre guillemets peut contenir « : » : la valeur commence après.
  const quoted = 'BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:q\nDTSTART;X-NOTE="a:b":20300101T100000Z\nSUMMARY:Réunion : bilan\nEND:VEVENT\nEND:VCALENDAR\n';
  const [event] = INTEGRATIONS.ical.parse(quoted, Date.UTC(2029, 11, 31), Date.UTC(2030, 0, 2), 0);
  assert.equal(event.title, 'Réunion : bilan');
  // RSS : articles lus normalement, et au plus 50 par flux.
  const feed = `<rss><channel><title>Blog</title>${Array.from({ length: 80 }, (_, i) => `<item><title>A${i}</title><link>https://x/${i}</link></item>`).join('')}</channel></rss>`;
  const items = INTEGRATIONS.rss.parse(feed, 'http://x/feed');
  assert.deepEqual([items.length, items[0].title, items[0].link, items[0].source], [50, 'A0', 'https://x/0', 'Blog']);
});

test('Calendrier : une adresse d’agenda n’apparaît jamais dans une erreur ; webcal:// accepté (#152, #175)', async () => {
  const { INTEGRATIONS } = require('../integrations');
  const err = await INTEGRATIONS.ical.fetch({ id: 'x', apiKey: 'ftp://agenda-SECRET-abc.ics' }).catch((e) => e);
  assert.equal(err.key, 'ical_url_invalid');
  assert.deepEqual(err.params, { index: 1 });
  assert.ok(!JSON.stringify({ m: err.message, p: err.params }).includes('SECRET'), 'adresse secrète absente de l’erreur');
  // webcal:// devient https:// : le faux service est en http, la connexion échoue, mais l'adresse est acceptée.
  const webcal = await INTEGRATIONS.ical.fetch({ id: 'x', apiKey: 'webcal://localhost:18091/agenda-SECRET.ics' }).catch((e) => e);
  assert.notEqual(webcal.key, 'ical_url_invalid');
  assert.ok(!JSON.stringify({ m: webcal.message, p: webcal.params }).includes('SECRET'));
});

test('Calendrier : deux agendas (dont un protégé), prochains événements', async () => {
  const d = await widget('ical');
  assert.equal(d.calendars, 2);
  assert.equal(d.failed, 0);
  assert.ok(d.events.some((e) => e.title === 'Rendez-vous privé' && e.calendar === 1), 'agenda protégé lu');
  assert.ok(d.events.length <= 10 && d.events.length + d.more >= 9, '10 au plus, le reste compté');
  const when = (e) => (e.allDay ? Date.parse(`${e.start}T00:00:00`) : Date.parse(e.start));
  assert.ok(d.events.every((e, i) => i === 0 || when(d.events[i - 1]) <= when(e)), 'dans l’ordre');
  assert.ok(!d.events.some((e) => e.title === 'Annulé'), 'événement annulé ignoré');
});

test('Calendrier : récurrences, exception, occurrence déplacée, journée entière (module seul)', async () => {
  const { INTEGRATIONS } = require('../integrations');
  const text = await (await fetch('http://localhost:18091/agenda.ics')).text();
  const now = Date.now();
  const events = INTEGRATIONS.ical.parse(text, now, now + 7 * 864e5, 0);
  const day = (n) => new Date(now + n * 864e5).toISOString().slice(0, 10);
  const on = (n, title) => events.filter((e) => e.title === title && e.start.slice(0, 10) === day(n));
  for (const n of [1, 2, 5, 6]) assert.equal(on(n, 'Point quotidien').length, 1, `point quotidien J+${n}`);
  assert.equal(on(3, 'Point quotidien').length, 0, 'EXDATE');
  assert.equal(on(4, 'Point quotidien').length, 0, 'occurrence remplacée');
  assert.equal(on(4, 'Point quotidien (décalé)')[0].start, `${day(4)}T08:00:00.000Z`);
  assert.equal(on(7, 'Point quotidien').length, 0, 'COUNT=10 : fini à J+6');
  assert.equal(events.filter((e) => e.title === 'Sport').length, 1, 'hebdomadaire commencé il y a 300 semaines');
  const bday = events.find((e) => e.title === 'Anniversaire de Camille');
  assert.deepEqual([bday.allDay, bday.start, bday.end], [true, day(2), day(3)]);
  const simple = events.find((e) => e.title === 'Réunion, projet dashboard');
  assert.deepEqual([simple.location, simple.start], ['Salle 2', `${day(1)}T14:00:00.000Z`]);
});

test('CrowdSec : attaques des 24 h (sans CAPI ni simulation), pays, bannis', async () => {
  const d = await widget('crowdsec');
  assert.deepEqual([d.mode, d.alerts24h, d.attackers24h, d.bans.total], ['machine', 4, 4, 3]);
  assert.deepEqual(d.recent.map((a) => a.ip), ['185.220.101.4', '45.148.10.81', '218.92.0.31', '103.152.79.12'], 'plus récentes d’abord');
  assert.deepEqual(d.scenarios[0], { name: 'ssh-bf', count: 2 });
  assert.equal(d.recent[0].country, 'DE');
  assert.equal(d.recent[3].banned, false);
  const b = await widget('crowdsec-key');
  assert.deepEqual([b.mode, b.bans.total, b.recent.length], ['bouncer', 2, 2], 'liste communautaire (CAPI) écartée');
});

test('Traefik : routeurs, services, middlewares, erreurs d’abord', async () => {
  for (const id of ['traefik', 'traefik-auth']) {
    const d = await widget(id);
    assert.deepEqual([d.version, d.routers, d.middlewares.errors], ['3.4.1', { total: 5, warnings: 1, errors: 1 }, 1], id);
    assert.deepEqual(d.problems.map((p) => [p.name, p.status]), [['nextcloud@file', 'error'], ['ha@docker', 'warning']]);
    assert.deepEqual(d.entrypoints.map((e) => e.name), ['web', 'websecure']);
  }
  const { INTEGRATIONS } = require('../integrations');
  const items = INTEGRATIONS.traefik.alerts(await widget('traefik'), { id: 't', name: 'Traefik', url: 'u' });
  assert.deepEqual(items.filter((i) => !i.online).map((i) => i.name), ['Traefik · nextcloud@file', 'Traefik · ha@docker']);
});

test('Wazuh : agents, alertes de l’indexer, sans indexer', async () => {
  const d = await widget('wazuh');
  assert.deepEqual([d.version, d.agents.active, d.agents.disconnected, d.agents.never], ['v4.12.0', 3, 1, 1]);
  assert.deepEqual(d.disconnected.map((a) => a.name), ['nas']);
  assert.deepEqual([d.alerts.high, d.alerts.medium, d.alerts.low, d.alerts.recent.length], [2, 30, 380, 3]);
  assert.equal((await widget('wazuh-badindex')).alertsError, 'wazuh_indexer_url', 'mauvaise adresse d’indexer : agents affichés quand même');
  const plain = await widget('wazuh-noindex');
  assert.deepEqual([plain.alerts, plain.agents.active], [null, 3], 'sans indexer : seulement les agents');
  const { INTEGRATIONS } = require('../integrations');
  const items = INTEGRATIONS.wazuh.alerts(d, { id: 'z', name: 'Wazuh', url: 'u' });
  assert.deepEqual(items.filter((i) => !i.online).map((i) => i.name), ['Wazuh · nas', 'Wazuh'], 'agent déconnecté et alerte critique');
  assert.ok(!items.some((i) => /manager|portable/.test(i.name)), 'manager et agent jamais connecté ignorés');

  // Visiteur non connecté : les nombres, sans machines, détail des alertes ni version (#166).
  const saved = cookie;
  cookie = '';
  const visitor = await api('GET', '/api/widgets/wazuh');
  cookie = saved;
  assert.equal(visitor.status, 200);
  assert.deepEqual([visitor.json.agents.disconnected, visitor.json.alerts.high, visitor.json.hidden], [1, 2, true]);
  assert.deepEqual([visitor.json.disconnected, visitor.json.agentStates, visitor.json.alerts.recent, visitor.json.version], [[], [], [], null]);
  assert.ok(!visitor.text.includes('"nas"'), 'pas de nom de machine');
});

test('Melissae : attaquants des 24 h et campagnes, avec un jeton de lecture', async () => {
  const d = await widget('melissae');
  assert.deepEqual([d.attackers, d.verdicts, d.activeCampaigns], [6, { malicious: 1, suspicious: 1 }, 3]);
  assert.deepEqual(d.topAttackers.map((a) => [a.ip, a.score, a.verdict, a.country, a.as]), [
    ['203.0.113.24', 92, 'malicious', 'NL', 'Example Hosting'], ['198.51.100.7', 61, 'suspicious', 'BR', 'Example Telecom'], ['192.0.2.77', 24, 'benign', 'US', 'Example Cloud'],
    ['2001:db8::42', 12, 'benign', '', ''], ['192.0.2.61', 8, 'benign', 'DE', 'FAI'],
  ], 'les plus dangereux, alors que l’API trie par adresse');
  assert.deepEqual(d.topAttackers[0].protocols, ['ssh', 'telnet']);
  assert.deepEqual([d.campaigns.total, d.campaigns.list.map((c) => [c.id, c.size, c.isNew, c.confidence])], [3, [[7, 14, false, 'high'], [9, 1, true, 'low'], [3, 5, false, 'medium']]], 'la plus récente d’abord');

  const short = await widget('melissae-short');
  assert.deepEqual([short.sections, short.attackers, short.topAttackers, short.campaigns.total], [['campaigns'], 6, null, 3], 'bloc non choisi : absent');

  const { json: cfg } = await api('GET', '/api/config');
  const tls = (list) => ['melissae', 'melissae-short', 'jellyfin'].map((id) => list.find((w) => w.id === id).insecureTls);
  assert.deepEqual(tls(cfg.widgets), [false, false, undefined]);
  const saved1 = cfg.widgets.find((w) => w.id === 'melissae-short');
  assert.deepEqual([saved1.hasApiKey, 'username' in saved1, 'hasPassword' in saved1], [true, false, false], 'ni compte ni mot de passe enregistrés');
  const put = await api('PUT', '/api/config', { ...cfg, widgets: cfg.widgets.map((w) => ({ ...w, insecureTls: w.id === 'melissae-short' ? 'oui' : true })) });
  assert.deepEqual(tls(put.json.widgets), [true, false, undefined]);
  await api('PUT', '/api/config', { ...put.json, widgets: put.json.widgets.map((w) => ({ ...w, insecureTls: false })) });

  const saved = cookie;
  cookie = '';
  const visitor = await api('GET', '/api/widgets/melissae');
  const pub = (await api('GET', '/api/config')).json.widgets.find((w) => w.id === 'melissae');
  cookie = saved;
  assert.deepEqual([visitor.json.attackers, visitor.json.activeCampaigns, visitor.json.hidden], [6, 3, true]);
  assert.ok(!('insecureTls' in pub), 'réglage caché aux visiteurs');
  assert.ok(!/203\.0\.113|Credential|Example/.test(visitor.text), 'aucun détail');
});

test('Melissae : les plus dangereux, quel que soit le nombre d’attaquants', async () => {
  const http = require('node:http');
  const { INTEGRATIONS } = require('../integrations');
  const seen = [];
  let threats = [];
  const server = http.createServer((req, res) => {
    seen.push(req.headers.authorization);
    const q = new URL(req.url, 'http://x').searchParams;
    const list = threats.filter((x) => x.score >= Number(q.get('min_score') || 0));
    res.end(JSON.stringify({ total: list.length, threats: list.slice(0, Number(q.get('limit'))), campaigns: [] }));
  });
  const url = `http://localhost:${await listen(server)}`;
  const top = async (scores) => {
    threats = scores.map((score, i) => ({ ip: `198.51.100.${i + 10}`, score }));
    const d = await INTEGRATIONS.melissae.fetch({ id: 'm', url, apiKey: 'mls_x' });
    return d.topAttackers.map((a) => `${a.ip.slice(11)}:${a.score}`);
  };
  try {
    assert.deepEqual(await top([]), []);
    assert.deepEqual(await top([0, 40]), ['11:40', '10:0'], 'moins de cinq attaquants');
    assert.deepEqual(await top([7, 50, 50, 50, 50, 99]), ['15:99', '11:50', '12:50', '13:50', '14:50'], 'ex æquo : par adresse');
    assert.deepEqual(await top([100, 0, 100, 100, 100]), ['10:100', '12:100', '13:100', '14:100', '11:0']);
    assert.deepEqual(await top([1, 2, 3, 4, 5, 6]), ['15:6', '14:5', '13:4', '12:3', '11:2']);
    seen.length = 0;
    assert.deepEqual(await top(Array.from({ length: 90 }, (_, i) => i)), ['99:89', '98:88', '97:87', '96:86', '95:85']);
    assert.equal(seen.length, 4, 'peu d’attaquants : pas de requête de plus');
    const many = (score) => Array.from({ length: 240 }, (_, i) => score(i));
    assert.deepEqual(await top(many((i) => i % 95)), ['104:94', '199:94', '103:93', '198:93', '102:92'], 'plus d’une page');
    assert.deepEqual(await top(many((i) => (i === 230 ? 71 : 70))), ['240:71', '10:70', '11:70', '12:70', '13:70'], 'ex æquo sur plusieurs pages');
    assert.deepEqual(await top(many(() => 100)), ['10:100', '11:100', '12:100', '13:100', '14:100']);
    assert.deepEqual(await top(many(() => 0)), ['10:0', '11:0', '12:0', '13:0', '14:0']);
    await assert.rejects(INTEGRATIONS.melissae.fetch({ id: 'm', url, apiKey: 'mls_…' }), (e) => e.key === 'melissae_token');
    assert.ok(seen.every((x) => x === 'Bearer mls_x'));
  } finally {
    server.close();
  }
});

test('Pi-hole et AdGuard Home : format commun', async () => {
  for (const id of ['pihole', 'adguard']) {
    const d = await widget(id);
    assert.ok(['enabled', 'disabled', 'failed', 'unknown'].includes(d.protection), id);
    assert.ok(d.queries >= d.blocked, id);
  }
});

test('Uptime Kuma : sondes de la page de statut, en panne d’abord', async () => {
  const d = await widget('kuma');
  assert.deepEqual([d.title, d.up, d.down, d.total], ['Maison', 2, 1, 5], 'sonde présente dans deux groupes comptée une fois');
  assert.deepEqual(d.monitors.map((m) => m.status), ['down', 'pending', 'maintenance', 'up', 'up']);
  assert.match(d.monitors[0].message, /ECONNREFUSED/);
  assert.equal(d.monitors.find((m) => m.name === 'Jellyfin').ping, 42);
  // Adresse de la page collée dans l'URL : URL et nom en sont tirés.
  const saved = (await api('GET', '/api/config')).json.widgets.find((w) => w.id === 'kuma-pasted');
  assert.deepEqual([saved.url, saved.slug], ['http://localhost:13001', 'maison']);
  assert.equal((await widget('kuma-pasted')).total, 5);
});

test('Glances : une autre machine, API v4 ou v3', async () => {
  const pc = await widget('glances-pc');
  assert.deepEqual([pc.version, pc.hostname, pc.uptime], ['4', 'pc-bureau', 3 * 86400 + 4 * 3600 + 5 * 60 + 6]);
  assert.deepEqual(pc.disks.map((d) => d.mount), ['C:\\', 'D:\\']);
  assert.deepEqual(pc.temp, { value: 67, label: 'GPU' }, '°F converti, ventilateur ignoré');
  const pi = await widget('glances-pi');
  assert.deepEqual([pi.version, pi.hostname, pi.cpu], ['3', 'raspberrypi', 88.2]);
  assert.deepEqual(pi.disks.map((d) => d.mount), ['/'], 'même disque monté deux fois : point de montage le plus court ; squashfs écarté');
  assert.equal(pi.temp, null, 'plugin sensors absent');
});

test('Glances : version revérifiée, machine éteinte sondée une fois', async () => {
  // Appel direct de l'intégration, sans le cache des widgets du serveur.
  const { fetch: fetchGlances } = require('../integrations').INTEGRATIONS.glances;
  const pi = { id: 'gl-direct', type: 'glances', url: 'http://localhost:61209', password: 'glances-pass' };
  assert.equal((await fetchGlances(pi)).version, '3');
  await fetch('http://localhost:61209/__version', { method: 'POST' }); // Glances mis à jour : API v4
  try {
    const d = await fetchGlances(pi);
    assert.deepEqual([d.version, d.hostname], ['4', 'raspberrypi']);
  } finally {
    await fetch('http://localhost:61209/__version', { method: 'POST' });
  }
  // Machine qui coupe toutes les connexions : un seul essai, l'erreur est retenue 30 s.
  let connections = 0;
  const server = require('node:net').createServer((s) => { connections++; s.destroy(); });
  await new Promise((resolve) => server.listen(0, resolve));
  try {
    const off = { id: 'gl-off', type: 'glances', url: `http://localhost:${server.address().port}` };
    for (let i = 0; i < 3; i++) await assert.rejects(fetchGlances(off), { key: 'glances_offline' });
    assert.equal(connections, 1);
  } finally {
    server.close();
  }
});

test('Frigate : caméras, événements et miniatures via le dashboard', async () => {
  for (const id of ['frigate', 'frigate-auth']) {
    const d = await widget(id);
    assert.deepEqual(d.cameras.map((c) => [c.name, c.online]), [['entree', true], ['garage', false], ['jardin', true]], id);
    assert.equal(d.inference, 8.47);
    assert.deepEqual(d.events.map((e) => e.label), ['Thomas', 'cat', 'package', 'AB-123-CD', 'dog'], 'sub_label (tableau ou texte) prioritaire');
    assert.equal(d.events[0].ongoing, true);
    const img = await fetch(`${BASE}/api/widgets/${id}/thumbnail/${encodeURIComponent(d.events[0].id)}`);
    assert.equal(img.status, 200, id);
    assert.equal(img.headers.get('content-type'), 'image/png');
    assert.match(img.headers.get('cache-control'), /private/);
    assert.equal((await img.arrayBuffer()).byteLength > 100, true);
  }
  // Pas de miniature, identifiant suspect, widget sans miniatures : 404.
  // Chemin envoyé tel quel (fetch remplacerait « /.. » avant l'envoi, comme un navigateur).
  const rawStatus = (url) => new Promise((resolve, reject) => {
    require('node:http').get({ host: 'localhost', port: PORT, path: url }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject);
  });
  for (const url of ['/api/widgets/frigate/thumbnail/sans-miniature', '/api/widgets/frigate/thumbnail/..%2F..%2Fapi%2Fconfig',
    '/api/widgets/frigate/thumbnail/..', '/api/widgets/frigate/thumbnail/.', '/api/widgets/frigate/thumbnail/%2E%2E',
    '/api/widgets/jellyfin/thumbnail/x', '/api/widgets/inconnu/thumbnail/x']) {
    assert.equal(await rawStatus(url), 404, url);
  }
});

test('Home Assistant : entités choisies, introuvable signalée sans erreur', async () => {
  const d = await widget('ha');
  assert.deepEqual(d.entities.map((e) => e.id), ['sensor.salon_temperature', 'binary_sensor.porte_entree', 'binary_sensor.mouvement_couloir', 'light.salon', 'person.thomas', 'sensor.cave_humidite', 'sensor.supprime'], 'ordre gardé, doublon retiré');
  const temp = d.entities[0];
  assert.deepEqual([temp.name, temp.state, temp.unit], ['Salon', '21.456', '°C']);
  assert.equal(d.entities[1].deviceClass, 'door');
  assert.equal(d.entities.at(-1).missing, true);
});

test('Home Assistant : entités invalides refusées', async () => {
  const cfg = (await api('GET', '/api/config')).json;
  for (const [entities, code] of [['pas une entité', 'ha_entity_invalid'], ['', 'ha_entities_missing'],
    [Array.from({ length: 31 }, (_, i) => `sensor.s${i}`), 'ha_too_many']]) {
    const r = await api('PUT', '/api/config', { ...cfg, widgets: [...cfg.widgets, { type: 'homeassistant', url: 'http://localhost:18123', entities }] });
    assert.equal(r.status, 400, r.text);
    assert.equal(r.json.code, code);
  }
});

test('Nginx Proxy Manager : hôtes et certificats', async () => {
  const d = await widget('npm');
  assert.deepEqual(d.hosts, { enabled: 6, disabled: 1 }, 'enabled : true ou 1');
  assert.equal(d.expiring, 2, 'expiré + dans 5 jours');
  assert.deepEqual(d.certificates.map((c) => c.expired), [true, false, false, false], 'triés par expiration');
  assert.equal(d.certificates[1].days, 5, 'jours entamés');
  assert.equal(d.certificates[1].name, 'ha.maison.fr', 'sans nom : premier domaine');
});

test('GitHub : version, issues, PR (dépôt donné par son adresse)', async () => {
  const d = await widget('github');
  assert.equal(d.repo.name, 'circule-studio/server-dashboard');
  assert.equal(d.version.latest.tag, 'v0.8.0', 'la pré-release n’est pas la dernière version');
  assert.equal(d.version.prerelease.tag, 'v0.9.0-beta.1');
  assert.equal(typeof d.version.unreleased, 'number');
  assert.ok(d.issues.total > 0 && d.pulls.items.some((p) => p.draft));
  const cfg = await api('GET', '/api/config');
  const saved = cfg.json.widgets.find((w) => w.id === 'github');
  assert.equal(saved.repo, 'circule-studio/server-dashboard', 'dépôt normalisé');
  assert.equal(saved.name, 'circule-studio/server-dashboard', 'nom par défaut');
});

test('API personnalisée : valeurs choisies, chemins, formats et authentification', async () => {
  const d = await widget('customapi');
  assert.deepEqual(d.values.slice(0, 7).map((v) => [v.label, v.format, v.value]), [
    ['Utilisateurs', 'number', 42], ['Stockage', 'percent', 73.5], ['Dernière', 'text', 'sauvegarde-nuit'],
    ['Tâches', 'number', 2], ['Absent', 'text', null], ['Piège', 'text', null], ['En ligne', 'text', true],
  ]);
  assert.equal(d.values[7].format, 'date');
  assert.ok(Date.now() - Date.parse(d.values[7].value) > 60 * 60_000, 'date telle que renvoyée');
  assert.deepEqual((await widget('customapi-basic')).values, [{ label: 'Débit', format: 'rate', value: 1_250_000 }]);
  // Enregistré sous forme d'objets (ligne vide ignorée, libellé par défaut : vide).
  const saved = (await api('GET', '/api/config')).json.widgets.find((w) => w.id === 'customapi');
  assert.deepEqual(saved.mappings[2], { path: 'data.items.0.name', label: 'Dernière', format: 'text' });
  assert.equal(saved.mappings.length, 8);
});

test('API personnalisée : valeurs invalides refusées à l’enregistrement', async () => {
  const cfg = (await api('GET', '/api/config')).json;
  const many = Array.from({ length: 13 }, (_, i) => `v${i}`).join('\n');
  for (const [mappings, code, params] of [
    ['', 'mappings_missing'], ['a b | x', 'mapping_invalid', { line: 1 }], ['ok\nx | y | inconnu', 'mapping_invalid', { line: 2 }],
    ['a..b', 'mapping_invalid', { line: 1 }], [many, 'mappings_too_many', { max: 12 }],
  ]) {
    const r = await api('PUT', '/api/config', { ...cfg, widgets: [...cfg.widgets, { id: 'api-x', type: 'customapi', url: 'http://localhost:18092/stats', mappings }] });
    assert.deepEqual([r.status, r.json.code, r.json.params], [400, code, params], mappings);
  }
});

// ---------- Erreurs ----------
test('Erreurs : un code traduisible pour chaque cas', async () => {
  const expected = {
    'jellyfin-bad': 'auth_refused',
    'customapi-bad': 'auth_refused',
    'bazarr-bad': 'auth_refused',
    'pbs-bad': 'auth_refused',
    'speedtest-bad': 'auth_refused',
    'customapi-text': 'unexpected_response',
    'plex-bad': 'auth_refused',
    'qbit-bad': 'qbit_credentials',
    'immich-user': 'immich_admin',
    'goaccess-bad': 'unexpected_response',
    'rss-bad': 'rss_invalid',
    'spotify-new': 'spotify_connect',
    'spotify-expired': 'spotify_reauth',
    'spotify-bad': 'spotify_credentials',
    'loki-bad': 'auth_refused',
    'loki-query': 'loki_query',
    'loki-404': 'loki_api',
    'authelia-bad': 'authelia_metrics',
    'watchtower-bad': 'auth_refused',
    'watchtower-404': 'watchtower_api',
    'pvebackup-bad': 'auth_refused',
    'traefik-bad': 'auth_refused',
    'wazuh-bad': 'wazuh_credentials',
    'wazuh-web': 'wazuh_api',
    'melissae-bad': 'melissae_token',
    'melissae-empty': 'melissae_token',
    'melissae-page': 'melissae_api',
    'melissae-404': 'melissae_api',
    'melissae-off': 'unreachable',
    'crowdsec-bad': 'crowdsec_credentials',
    'crowdsec-badkey': 'crowdsec_key',
    'ical-bad': 'ical_invalid',
    'ical-auth': 'auth_refused',
    'alwaysdata-bad': 'auth_refused',
    'alwaysdata-ip': 'alwaysdata_ip',
    'pihole-bad': 'pihole_password',
    'adguard-bad': 'adguard_credentials',
    'weather-unknown': 'location_not_found',
    'npm-bad': 'npm_credentials',
    'ha-bad': 'auth_refused',
    'kuma-missing': 'kuma_not_found',
    'glances-bad': 'glances_credentials',
    'glances-off': 'glances_offline',
    'frigate-noauth': 'frigate_auth_required',
    'frigate-bad': 'frigate_credentials',
    'github-private': 'github_not_found',
    'github-limit': 'github_rate_limit',
    unreachable: 'unreachable',
  };
  const i18n = fs.readFileSync(path.join(ROOT, 'public/i18n.js'), 'utf8');
  for (const [id, code] of Object.entries(expected)) {
    const r = await api('GET', `/api/widgets/${id}`);
    assert.equal(r.status, 502, `${id} : ${r.text}`);
    assert.equal(r.json.code, code, id);
    assert.ok(i18n.includes(`'err.${code}'`), `err.${code} traduit`);
  }
});

test('Favoris : ni statut ni notification, type de catégorie inconnu ignoré', async () => {
  const { json: cfg } = await api('GET', '/api/config');
  const saved = await api('PUT', '/api/config', {
    ...cfg,
    categories: [
      { id: 'fav', name: 'Favoris', style: 'links', apps: [{ id: 'fav-app', name: 'Doc', url: 'http://localhost:9' }] },
      { id: 'tuiles', name: 'Tuiles', style: 'n-importe-quoi', apps: [{ id: 'vraie-app', name: 'App', url: 'http://localhost:9' }] },
    ],
  });
  assert.equal(saved.status, 200, saved.text);
  assert.equal(saved.json.categories[0].style, 'links');
  assert.equal('style' in saved.json.categories[1], false);
  await new Promise((r) => { setTimeout(r, 2100); }); // statuts en cache
  const { json: status } = await api('GET', '/api/status');
  assert.equal('fav-app' in status, false, 'pas de statut pour un favori');
  assert.equal('vraie-app' in status, true);
  const restored = await api('PUT', '/api/config', { ...saved.json, categories: [] });
  assert.equal(restored.status, 200, restored.text);
});

test('Chiffres d’un widget : réglages nettoyés et conservés', async () => {
  const { json: cfg } = await api('GET', '/api/config');
  const widgets = cfg.widgets.map((w) => (w.id === 'immich' ? {
    ...w,
    stats: { 'stat.photos': { hide: true }, 'stat.usage': { warn: '20', bad: 30.5 }, 'stat.vide': { warn: 'abc' }, __proto__: { hide: true }, 'stat.nul': null },
  } : w));
  const saved = await api('PUT', '/api/config', { ...cfg, widgets });
  assert.equal(saved.status, 200, saved.text);
  const { stats } = saved.json.widgets.find((w) => w.id === 'immich');
  assert.deepEqual(stats, { 'stat.photos': { hide: true }, 'stat.usage': { warn: 20, bad: 30.5 } });
  const again = await api('PUT', '/api/config', saved.json);
  assert.deepEqual(again.json.widgets.find((w) => w.id === 'immich').stats, stats);
  const restored = await api('PUT', '/api/config', { ...again.json, widgets: again.json.widgets.map(({ stats: _, ...w }) => w) });
  assert.equal('stats' in restored.json.widgets.find((w) => w.id === 'immich'), false);
});

test('Apparence : couleur et fond validés, image envoyée vérifiée par son contenu', async () => {
  const { json: cfg } = await api('GET', '/api/config');
  const put = (appearance) => api('PUT', '/api/config', { ...cfg, revision: undefined, appearance });
  let r = await put({ accent: 'green', background: 'https://example.com/a.jpg', backgroundOpacity: 999, cardBlur: '4' });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json.appearance, { accent: 'green', background: 'https://example.com/a.jpg', backgroundOpacity: 70, cardBlur: 4 });
  r = await put({ accent: 'rouge-sang', background: '' });
  assert.deepEqual(r.json.appearance, {});
  r = await put({ background: 'javascript:alert(1)' });
  assert.equal(r.status, 400);
  assert.equal(r.json.code, 'invalid_url');

  const upload = (body, type = 'image/png', headers = { Cookie: cookie }) => fetch(`${BASE}/api/background`, { method: 'POST', headers: { 'Content-Type': type, ...headers }, body });
  assert.equal((await upload(Buffer.from('x'), 'image/png', {})).status, 401, 'réservé à l’admin');
  const svg = await upload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'image/png');
  assert.equal(svg.status, 400, 'un SVG déguisé en PNG est refusé');
  assert.equal((await svg.json()).code, 'image_invalid');
  assert.equal((await fetch(`${BASE}/api/background`)).status, 404, 'pas encore d’image');
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);
  assert.equal((await upload(png, 'text/html')).status, 400, 'type qu’un formulaire d’un autre site pourrait envoyer');
  const sent = await upload(png, 'application/octet-stream');
  assert.equal(sent.status, 200);
  const { url } = await sent.json();
  assert.match(url, /^\/api\/background\?v=\d+$/);
  r = await put({ background: url });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.appearance.background, url);
  assert.equal(r.json.appearance.backgroundOpacity, 35);
  const image = await fetch(BASE + url);
  assert.equal(image.headers.get('content-type'), 'image/png', 'le type vient du contenu');
  assert.equal(image.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
  r = await put({});
  assert.equal(r.status, 200, r.text);
});

test('Application installable : manifeste et icônes', async () => {
  const res = await fetch(`${BASE}/manifest.webmanifest`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /application\/manifest\+json/);
  const manifest = await res.json();
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.name);
  for (const icon of manifest.icons) {
    const img = await fetch(`${BASE}/${icon.src}`);
    assert.equal(img.status, 200, icon.src);
    const buf = Buffer.from(await img.arrayBuffer());
    const size = Number(icon.sizes.split('x')[0]);
    assert.equal(buf.readUInt32BE(16), size, `${icon.src} : largeur`);
    assert.equal(buf.readUInt32BE(20), size, `${icon.src} : hauteur`);
  }
});

test('Connexion refusée : pas de nouvelle tentative à chaque rafraîchissement', async () => {
  const before = (await (await fetch('http://localhost:18971/__logins')).json()).count;
  for (let i = 0; i < 3; i++) {
    const r = await api('GET', '/api/widgets/frigate-bad');
    assert.equal(r.json.code, 'frigate_credentials');
  }
  const after = (await (await fetch('http://localhost:18971/__logins')).json()).count;
  assert.ok(after - before <= 1, `${after - before} tentatives au lieu d'une au plus`);
});

test('Widget inconnu : 404', async () => {
  const r = await api('GET', '/api/widgets/nexiste-pas');
  assert.equal(r.status, 404);
});

test('Config invalide refusée avec un code', async () => {
  for (const [w, code] of [[{ type: 'github', repo: '../x' }, 'github_repo_invalid'],
    [{ type: 'npm', url: 'http://localhost:10081', username: '' }, 'username_required'],
    [{ type: 'proxmox', url: 'http://localhost:18006' }, 'username_required'],
    [{ type: 'uptimekuma', url: 'http://localhost:13001' }, 'kuma_slug_invalid'],
    [{ type: 'uptimekuma', url: 'http://localhost:13001', slug: '../x' }, 'kuma_slug_invalid']]) {
    const r = await api('PUT', '/api/config', { title: 'x', categories: [], widgets: [w] });
    assert.equal(r.status, 400, r.text);
    assert.equal(r.json.code, code);
  }
});

test('Taille des tuiles : invalide ou absente = inchangée', async () => {
  const cfg = (await api('GET', '/api/config')).json;
  let r = await api('PUT', '/api/config', { ...cfg, tileSize: 'large' });
  assert.equal(r.json.tileSize, 'large');
  r = await api('PUT', '/api/config', { ...r.json, tileSize: 'énorme' });
  assert.equal(r.json.tileSize, 'large');
  const { tileSize, ...rest } = r.json;
  r = await api('PUT', '/api/config', rest);
  assert.equal(r.json.tileSize, 'large');
});

test('Onglets et catégories repliables (#92)', async () => {
  const cfg = (await api('GET', '/api/config')).json;
  let r = await api('PUT', '/api/config', {
    ...cfg,
    tabs: [{ id: 'maison', name: 'Maison' }, { id: 'maison', name: 'Doublon' }, { name: '' }, 'invalide'],
    categories: [
      { id: 'c1', name: 'Médias', icon: 'jellyfin', collapsed: true, apps: [] },
      { id: 'c2', name: 'Infra', icon: '', collapsed: 'oui', apps: [] },
    ],
    layout: [
      { kind: 'category', id: 'c1', w: 12, tab: 'maison' },
      { kind: 'category', id: 'c2', w: 12, tab: 'onglet-supprime' },
      { kind: 'widget', id: 'jellyfin', w: 3 },
    ],
  });
  assert.equal(r.status, 200, r.text);
  const { tabs, categories, layout } = r.json;
  assert.equal(tabs.length, 3, 'onglet invalide ignoré');
  assert.deepEqual([tabs[0], tabs[2].name], [{ id: 'maison', name: 'Maison' }, 'Onglet']);
  assert.notEqual(tabs[1].id, 'maison', 'identifiant en double remplacé');
  assert.deepEqual(categories.map(({ apps, ...c }) => c), [
    { id: 'c1', name: 'Médias', icon: 'jellyfin', collapsed: true },
    { id: 'c2', name: 'Infra' },
  ]);
  assert.deepEqual(layout.map((it) => it.tab ?? null), ['maison', null, null], 'onglet inconnu : élément affiché partout');
  // Ancienne interface (sans « tabs ») : onglets inchangés.
  const { tabs: _, ...withoutTabs } = r.json;
  r = await api('PUT', '/api/config', withoutTabs);
  assert.equal(r.json.tabs.length, 3);
  r = await api('PUT', '/api/config', { ...r.json, tabs: [] });
  assert.deepEqual([r.json.tabs, r.json.layout.some((it) => it.tab)], [[], false], 'onglets supprimés : éléments affichés partout');
  r = await api('PUT', '/api/config', { ...r.json, categories: cfg.categories, layout: cfg.layout });
  assert.equal(r.status, 200, r.text);
});

// ---------- Secrets ----------
test('Version : réservée à l’admin, avec la release plus récente', async () => {
  const r = await api('GET', '/api/version');
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json, {
    version: require('../package.json').version,
    latest: '99.0.0', url: 'https://github.com/circule-studio/server-dashboard/releases/tag/v99.0.0',
  });
  const saved = cookie;
  cookie = '';
  const visitor = await api('GET', '/api/version');
  cookie = saved;
  assert.equal(visitor.status, 401, 'version cachée aux visiteurs');
});

test('Aucun secret dans /api/config (connecté ou non)', async () => {
  const authed = await api('GET', '/api/config');
  const saved = cookie;
  cookie = '';
  const visitor = await api('GET', '/api/config');
  cookie = saved;
  for (const r of [authed, visitor]) {
    assert.equal(r.status, 200);
    for (const s of SECRETS) assert.ok(!r.text.includes(`"${s}"`), `secret « ${s} » envoyé au navigateur`);
  }
  assert.equal(authed.json.widgets.find((w) => w.id === 'jellyfin').hasApiKey, true);
  assert.ok(!('username' in visitor.json.widgets.find((w) => w.id === 'qbittorrent')), 'utilisateur caché aux visiteurs');
  // Réglages du formulaire (adresses de flux, requêtes, réseau interne) : admin seulement (#155).
  const adminOnly = ['feeds', 'query', 'indexerUrl', 'entities', 'mappings'];
  const seen = (r) => r.json.widgets.flatMap((w) => adminOnly.filter((f) => f in w));
  assert.deepEqual(seen(visitor), [], 'réglages internes cachés aux visiteurs');
  assert.ok(seen(authed).length >= 3, 'mais envoyés à l’admin pour le formulaire');
});

test('Un champ secret vide garde la valeur enregistrée', async () => {
  const cfg = (await api('GET', '/api/config')).json;
  const r = await api('PUT', '/api/config', { ...cfg, widgets: cfg.widgets.map((w) => ({ ...w, apiKey: '', password: '' })) });
  assert.equal(r.status, 200, r.text);
  await widget('jellyfin'); // la clé jf-key est toujours là
});

// ---------- Sauvegarde ----------
test('Export de la config : admin seulement, sans secrets par défaut, réimportable', async () => {
  const saved = cookie;
  cookie = '';
  assert.equal((await api('GET', '/api/config/export')).status, 401);
  cookie = saved;
  const plain = await api('GET', '/api/config/export');
  assert.equal(plain.status, 200);
  assert.match(plain.headers.get('content-disposition'), /attachment; filename="server-dashboard-\d{4}-\d{2}-\d{2}\.json"/);
  assert.equal(plain.json.format, 'server-dashboard-config');
  assert.equal(plain.json.secrets, false);
  for (const s of SECRETS) assert.ok(!plain.text.includes(`"${s}"`), `secret « ${s} » dans l'export sans secrets`);
  assert.equal(plain.json.config.widgets.find((w) => w.id === 'qbittorrent').username, 'admin', 'utilisateur gardé');
  const full = await api('GET', '/api/config/export?secrets=1');
  assert.equal(full.json.secrets, true);
  assert.equal(full.json.config.widgets.find((w) => w.id === 'jellyfin').apiKey, 'jf-key');
  // Réimport, comme le fait l'interface : la config enregistrée reste identique.
  const before = (await api('GET', '/api/config')).json;
  for (const exported of [plain.json, full.json]) {
    const current = (await api('GET', '/api/config')).json;
    const r = await api('PUT', '/api/config', { ...exported.config, revision: current.revision });
    assert.equal(r.status, 200, r.text);
    const { revision, ...after } = r.json;
    const { revision: _, ...expected } = before;
    assert.deepEqual(after, expected);
  }
  await widget('jellyfin'); // la clé est toujours là après l'import sans secrets
});

// ---------- Agent ----------
test('Agent : jeton généré, envoi du vrai script, valeurs bornées, hors ligne', async () => {
  const cfg = (await api('GET', '/api/config')).json;
  assert.equal(cfg.widgets.find((w) => w.id === 'agent').hasApiKey, true, 'jeton généré par le serveur');
  assert.equal((await api('GET', '/api/widgets/agent')).json.code, 'agent_waiting');
  // Commande : admin seulement.
  const saved = cookie;
  cookie = '';
  assert.equal((await api('GET', '/api/agent/agent/setup')).status, 401);
  cookie = saved;
  const setup = (await api('GET', '/api/agent/agent/setup')).json;
  assert.deepEqual(Object.keys(setup).sort(), ['id', 'token']);
  assert.ok(setup.token.length >= 32);
  // Le dernier envoi arrive moins de 2 s après le précédent : ignoré (429).
  for (const [token, status] of [['', 401], ['faux', 401], [setup.token, 200], [setup.token, 429]]) {
    const r = await fetch(`${BASE}/api/agent/agent`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: '{}' });
    assert.equal(r.status, status);
  }
  const gap = () => new Promise((r) => setTimeout(r, 2100));
  await gap();
  assert.equal((await fetch(`${BASE}/api/agent/jellyfin`, { method: 'POST', headers: { Authorization: `Bearer ${setup.token}` } })).status, 404, 'pas un agent');
  // Le vrai script, téléchargé depuis le dashboard comme le fait la commande d'installation.
  const script = path.join(dataDir, 'agent.js');
  fs.writeFileSync(script, await (await fetch(`${BASE}/agent/server-dashboard-agent.js`)).text());
  // AGENT_UPDATES=0 : ni apt, ni Docker de la machine, ni registres publics pendant les tests (#171).
  const run = spawn(process.execPath, [script, '--once'], { env: { ...process.env, DASHBOARD_URL: BASE, AGENT_ID: 'agent', AGENT_TOKEN: setup.token, AGENT_UPDATES: '0' } });
  let out = '';
  run.stderr.on('data', (d) => (out += d));
  assert.equal(await new Promise((r) => run.on('exit', r)), 0, out);
  const d = await widget('agent');
  assert.equal(d.hostname, os.hostname());
  assert.ok(d.mem.total > 0 && d.disks.length === 1 && d.cpu >= 0 && d.cpu <= 100);
  assert.equal(d.offline, false);
  // Valeurs absurdes ou hostiles : bornées, texte tronqué, champs inconnus ignorés.
  await gap();
  const push = (body) => fetch(`${BASE}/api/agent/agent`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${setup.token}` }, body: JSON.stringify(body) });
  await push({ hostname: 'x'.repeat(500), cpu: 999, mem: { total: 100, used: 500 }, disks: Array(20).fill({ mount: '/', size: 10, used: -5 }), evil: '<script>', interval: 5 });
  await new Promise((r) => setTimeout(r, 1100)); // cache du widget : 1 s
  const bad = await widget('agent');
  assert.deepEqual([bad.hostname.length, bad.cpu, bad.mem.used, bad.disks.length, bad.disks[0].used, 'evil' in bad], [100, 100, 100, 8, 0, false]);
  // Hors ligne : plus de 3 envois manqués (intervalle de 5 s annoncé : 15 s). Horloge du serveur
  // inaccessible ici : l'intégration est appelée directement avec une date avancée.
  const { INTEGRATIONS } = require('../integrations');
  const now = Date.now;
  INTEGRATIONS.agent.receive({ id: 'direct' }, { hostname: 'pi', interval: 5 });
  try {
    Date.now = () => now() + 16_000;
    const late = await INTEGRATIONS.agent.fetch({ id: 'direct' });
    assert.deepEqual([late.hostname, late.offline], ['pi', true]);
  } finally {
    Date.now = now;
  }
  // Nouveau jeton : l'ancien cesse de marcher.
  const cfg2 = (await api('GET', '/api/config')).json;
  const widgets = cfg2.widgets.map((w) => (w.id === 'agent' ? { ...w, regenerateKey: true } : w));
  assert.equal((await api('PUT', '/api/config', { ...cfg2, widgets })).status, 200);
  const fresh = (await api('GET', '/api/agent/agent/setup')).json.token;
  assert.notEqual(fresh, setup.token);
  await gap();
  for (const [token, status] of [[setup.token, 401], [fresh, 200]]) {
    assert.equal((await fetch(`${BASE}/api/agent/agent`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: '{}' })).status, status);
  }
});

// ---------- Notifications ----------
const listen = (server, port = 0) => new Promise((resolve) => server.listen(port, () => resolve(server.address().port)));
async function until(check, ms = 5000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) return false;
    await new Promise((r) => setTimeout(r, 50));
  }
  return true;
}

test('Loki : volume, erreurs récentes, lignes réservées à l’admin', async () => {
  for (const id of ['loki', 'loki-basic', 'loki-grafana']) {
    const d = await widget(id);
    assert.deepEqual([d.lines, d.bytes, d.errors], [12456, 52428800, 42], id);
    assert.deepEqual(d.sources.map((s) => s.name), ['caddy', 'immich']);
    assert.deepEqual(d.recent.map((r) => r.source), ['caddy', 'immich', 'caddy'], 'les plus récentes d’abord');
    assert.equal(d.recent[0].line, 'ERROR upstream timed out', 'sans les couleurs de terminal');
    assert.equal(d.recent[1].line.length, 300, 'ligne bornée');
  }
  const saved = cookie;
  cookie = '';
  const visitor = await api('GET', '/api/widgets/loki');
  cookie = saved;
  assert.deepEqual([visitor.json.lines, visitor.json.recent, visitor.json.hidden], [12456, [], true]);
  assert.ok(!visitor.text.includes('upstream'), 'pas de ligne de log pour un visiteur');
});

test('Authelia : connexions, double authentification, accès', async () => {
  const d = await widget('authelia');
  assert.deepEqual(d.logins, { ok: 41, failed: 6, banned: 2 });
  assert.deepEqual(d.secondFactor, { ok: 39, failed: 3, banned: 0 });
  assert.deepEqual([d.allowed, d.denied], [1240, 19]);
  assert.ok(Date.now() - new Date(d.since) > 2 * 86400_000);
});

test('Watchtower : dernier passage, détection d’un nouveau passage', async () => {
  const first = await widget('watchtower');
  assert.deepEqual([first.scanned, first.updated, first.failed, first.skipped], [9, 3, 1, 2]);
  assert.equal(first.seenAt, null, 'date inconnue au premier relevé');
  await fetch('http://localhost:18102/__mock/scan', { method: 'POST' });
  await new Promise((r) => setTimeout(r, 15_100)); // cache du widget
  const next = await widget('watchtower');
  assert.equal(next.scans, first.scans + 1);
  assert.ok(Date.now() - new Date(next.seenAt) < 60_000, 'passage vu par le dashboard');
});

test('Sauvegardes Proxmox : dernière tâche, machines, stockage, alerte', async () => {
  const d = await widget('pvebackup');
  assert.deepEqual([d.last.ok, d.last.id, d.failed, d.tasks], [false, 110, 1, 2], 'la plus récente, tâche en cours ignorée');
  assert.match(d.last.status, /no space left/);
  assert.deepEqual(d.guests.map((g) => [g.id, g.name, g.size]), [[100, 'photo-server', 12 * 1024 ** 3], [110, 'home-assistant', 30 * 1024 ** 3]], 'dernière de chaque machine');
  assert.deepEqual(d.missing.map((g) => [g.id, g.name]), [[101, 'obsidian-livesync'], [102, 'pulse'], [120, 'windows-11']], 'hors de toute tâche planifiée, sans les modèles');
  assert.deepEqual(d.storages, [{ name: 'usb', used: 400 * 1024 ** 3, total: 1000 * 1024 ** 3 }]);
  assert.ok(d.next > Date.now() / 1000 + 86400, 'tâche planifiée activée');
  const { INTEGRATIONS } = require('../integrations');
  assert.deepEqual(INTEGRATIONS.pvebackup.alerts(d, { id: 'p', name: 'PVE', url: 'u' }), [{ id: 'p:last', name: 'PVE', url: 'u', problem: 'lastbackup', online: false }]);
});

test('Sauvegarde par script : résultat reçu, gardé sur disque, retard, valeurs bornées', async () => {
  assert.equal((await api('GET', '/api/widgets/backup-usb')).json.code, 'backup_waiting');
  const { token } = (await api('GET', '/api/agent/backup-usb/setup')).json;
  const send = (body, key = token) => fetch(`${BASE}/api/agent/backup-usb`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify(body) });
  assert.equal((await send({ ok: true }, 'faux')).status, 401);
  assert.equal((await send({ ok: true, size: 1000, everyHours: 24, target: '/mnt/usb', message: 'x'.repeat(500) })).status, 200);
  assert.equal((await send({ ok: true })).status, 429, 'pas deux envois de suite');
  await new Promise((r) => setTimeout(r, 2100));
  let d = await widget('backup-usb');
  assert.deepEqual([d.ok, d.size, d.late, d.target, d.message.length, d.history.length], [true, 1000, false, '/mnt/usb', 200, 1]);
  assert.equal((await send({ ok: 'oui', size: -5, everyHours: 0.0000001 })).status, 200);
  await new Promise((r) => setTimeout(r, 1100)); // cache du widget
  d = await widget('backup-usb');
  assert.deepEqual([d.ok, d.size, d.history.length], [false, null, 2], 'seul ok: true est un succès');
  assert.ok(fs.existsSync(path.join(dataDir, 'backup-reports.json')), 'gardé sur disque');
  assert.ok(!fs.readFileSync(path.join(dataDir, 'backup-reports.json'), 'utf8').includes(token));
  const saved = cookie;
  cookie = '';
  const visitor = await api('GET', '/api/widgets/backup-usb');
  cookie = saved;
  assert.equal(visitor.json.ok, false);
  assert.ok(!('target' in visitor.json), 'chemin caché aux visiteurs');
  // Retard et alerte, sur le module seul.
  const { INTEGRATIONS } = require('../integrations');
  assert.ok(INTEGRATIONS.backup.receive({ id: 'seul' }, { ok: true, everyHours: 1 }));
  const fresh = await INTEGRATIONS.backup.fetch({ id: 'seul' });
  assert.deepEqual(INTEGRATIONS.backup.alerts(fresh, { id: 's', name: 'USB' })[0].online, true);
  assert.equal(INTEGRATIONS.backup.alerts({ ...fresh, late: true }, { id: 's', name: 'USB' })[0].online, false);
});

test('Spotify : lecture en cours, écoutes récentes, rien en lecture, visiteur', async () => {
  let d = await widget('spotify');
  assert.deepEqual([d.now.title, d.now.artists, d.now.playing, d.now.progress, d.now.device], ['Paranoid Android', 'Radiohead', true, 95000, 'Salon']);
  assert.equal(d.now.image, 'https://i.scdn.co/image/64', 'la plus petite image d’au moins 64 px');
  assert.deepEqual(d.recent.map((x) => x.title), ['Karma Police', 'Airbag']);
  const saved = cookie;
  cookie = '';
  const visitor = await api('GET', '/api/widgets/spotify');
  cookie = saved;
  assert.deepEqual([visitor.json.now.title, visitor.json.now.device, visitor.json.recent], ['Paranoid Android', '', []], 'ni appareil ni historique');
  await fetch('http://localhost:18104/__mock/player/idle', { method: 'POST' });
  await new Promise((r) => setTimeout(r, 10_100)); // cache du widget
  d = await widget('spotify');
  assert.equal(d.now, null, 'rien en lecture : pas une erreur');
  assert.equal(d.recent.length, 2);
  await fetch('http://localhost:18104/__mock/player/playing', { method: 'POST' });
});

test('Spotify : connexion du compte', async () => {
  const saved = cookie;
  cookie = '';
  assert.equal((await api('GET', '/api/widgets/spotify-new/oauth')).status, 401, 'réservée à l’admin');
  assert.equal((await api('POST', '/api/widgets/spotify-new/oauth', { url: 'x' })).status, 401);
  cookie = saved;
  assert.equal((await api('GET', '/api/widgets/jellyfin/oauth')).status, 404, 'seulement pour un type qui en a besoin');
  const start = (await api('GET', '/api/widgets/spotify-new/oauth')).json;
  const auth = new URL(start.url);
  assert.equal(start.redirectUri, 'http://127.0.0.1:8888/callback');
  assert.deepEqual([auth.searchParams.get('client_id'), auth.searchParams.get('redirect_uri')], ['client-id', start.redirectUri]);
  assert.match(auth.searchParams.get('scope'), /user-read-playback-state/);
  assert.ok(!start.url.includes('client-secret'), 'le secret reste sur le serveur');
  const state = auth.searchParams.get('state');
  const paste = (url) => api('POST', '/api/widgets/spotify-new/oauth', { url });
  for (const [url, code] of [
    ['pas une adresse', 'spotify_paste'],
    [`${start.redirectUri}?code=code-ok&state=autre`, 'spotify_paste'],
    [`${start.redirectUri}?code=faux&state=${state}`, 'spotify_paste'],
    [`${start.redirectUri}?error=access_denied&state=${state}`, 'spotify_denied'],
  ]) {
    const r = await paste(url);
    assert.deepEqual([r.status, r.json.code], [400, code], url);
  }
  const before = (await api('GET', '/api/config')).json;
  assert.equal((await paste(`${start.redirectUri}?code=code-ok&state=${state}`)).status, 200, 'adresse recopiée acceptée');
  const after = (await api('GET', '/api/config')).json;
  assert.equal(after.revision, before.revision, 'un formulaire ouvert reste enregistrable');
  const w = after.widgets.find((x) => x.id === 'spotify-new');
  assert.ok(w.hasApiKey && w.authorizedAt);
  assert.ok(!JSON.stringify(after).includes('refresh-spotify'), 'jeton jamais renvoyé au navigateur');
  assert.equal((await paste(`${start.redirectUri}?code=code-ok&state=${state}`)).status, 400, 'adresse à usage unique');
  const d = await widget('spotify-new');
  assert.equal(d.now.title, 'Paranoid Android');
  assert.ok(new Date(d.expiresAt) - Date.now() > 170 * 86400_000, 'expire dans 6 mois');
  // Enregistrer le formulaire garde le jeton et sa date.
  const resaved = await api('PUT', '/api/config', after);
  assert.equal(resaved.status, 200, resaved.text);
  assert.equal(resaved.json.widgets.find((x) => x.id === 'spotify-new').authorizedAt, w.authorizedAt);
});

test('Widgets dans une catégorie : gardés, catégorie supprimée, type vérifié', async () => {
  const cfg = (await api('GET', '/api/config')).json;
  const categories = [{ id: 'cat-a', name: 'A', apps: [] }, { id: 'cat-b', name: 'B', apps: [] }];
  let r = await api('PUT', '/api/config', {
    ...cfg, categories,
    layout: [
      { kind: 'widget', id: 'jellyfin', w: 4, category: 'cat-a' },
      { kind: 'widget', id: 'plex', w: 3, category: 'inconnue' },
      { kind: 'category', id: 'cat-b', w: 12, category: 'cat-a' },
      { kind: 'category', id: 'cat-a', w: 12 },
    ],
  });
  assert.equal(r.status, 200, r.text);
  const of = (json, id) => json.layout.find((it) => it.id === id).category;
  assert.deepEqual([of(r.json, 'jellyfin'), of(r.json, 'plex'), of(r.json, 'cat-b')], ['cat-a', undefined, undefined], 'catégorie inconnue, ou catégorie dans une catégorie : refusées');
  r = await api('PUT', '/api/config', { ...r.json, categories: [categories[1]] });
  assert.equal(of(r.json, 'jellyfin'), undefined, 'catégorie supprimée : le widget revient dans la grille');
  assert.ok(r.json.widgets.some((w) => w.id === 'jellyfin'), 'le widget n’est pas supprimé');
  r = await api('PUT', '/api/config', { ...r.json, categories: cfg.categories, layout: cfg.layout });
  assert.equal(r.status, 200, r.text);
});

test('Bouton ⟳ : sans cache, admin seulement, limité, 404', async () => {
  const before = await widget('watchtower');
  await fetch('http://localhost:18102/__mock/scan', { method: 'POST' });
  const cached = await widget('watchtower');
  assert.equal(cached.scans, before.scans, 'la lecture normale passe par le cache');
  let r = await api('POST', '/api/widgets/watchtower/refresh');
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.data.scans, before.scans + 1, 'valeur à l’instant');
  r = await api('POST', '/api/widgets/watchtower/refresh');
  assert.deepEqual([r.status, r.json.code], [429, 'refresh_too_soon']);
  assert.equal((await api('POST', '/api/widgets/inconnu/refresh')).status, 404);
  r = await api('POST', '/api/widgets/jellyfin-bad/refresh');
  assert.equal(r.status, 502, 'erreur du service transmise');
  assert.ok(r.json.code);
  const saved = cookie;
  cookie = '';
  assert.equal((await api('POST', '/api/widgets/plex/refresh')).status, 401, 'pas pour un visiteur');
  cookie = saved;
});

test('Bouton ⟳ : le vrai agent répond tout de suite, sans attendre son prochain envoi', async () => {
  const { token } = (await api('GET', '/api/agent/agent/setup')).json;
  const wait = (key = token) => fetch(`${BASE}/api/agent/agent/wait`, { headers: { Authorization: `Bearer ${key}` } });
  assert.equal((await wait('faux')).status, 401);
  assert.equal((await fetch(`${BASE}/api/agent/jellyfin/wait`, { headers: { Authorization: `Bearer ${token}` } })).status, 404);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(2100); // limite du bouton
  let r = await api('POST', '/api/widgets/agent/refresh');
  assert.deepEqual([r.status, r.json.agentAnswered], [200, false], 'sans agent à l’écoute : on le dit');

  // Une seconde demande remplace la première, qui apprend qu'elle a été remplacée : un agent qui partage
  // son identifiant avec un autre ralentit au lieu de reprendre la main aussitôt (#151).
  const first = wait();
  await sleep(100);
  const second = wait();
  assert.deepEqual(await (await first).json(), { replaced: true });
  await sleep(2100);
  const refreshing = api('POST', '/api/widgets/agent/refresh');
  const command = await (await second).json();
  assert.deepEqual(command, { refresh: true }, 'réponse immédiate à l’agent');
  await fetch(`${BASE}/api/agent/agent`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ hostname: 'a-l-instant', interval: 30 }) });
  r = await refreshing;
  assert.deepEqual([r.json.agentAnswered, r.json.data.hostname], [true, 'a-l-instant'], 'la limite entre deux envois ne bloque pas ce relevé');

  await sleep(2100); // sinon le premier envoi du script serait refusé (limite entre deux envois)
  // Le vrai script, avec un envoi par heure : seul le bouton peut le faire répondre si vite.
  const script = path.join(dataDir, 'agent-live.js');
  fs.writeFileSync(script, await (await fetch(`${BASE}/agent/server-dashboard-agent.js`)).text());
  const child = spawn(process.execPath, [script], { env: { ...process.env, DASHBOARD_URL: BASE, AGENT_ID: 'agent', AGENT_TOKEN: token, AGENT_INTERVAL: '3600', AGENT_UPDATES: '0' } });
  children.push(child);
  try {
    let d;
    for (let i = 0; i < 50; i++) {
      d = (await api('GET', '/api/widgets/agent')).json;
      if (d.hostname === os.hostname() && d.interval === 3600) break;
      await sleep(100);
    }
    assert.equal(d.interval, 3600, 'premier envoi du script');
    await sleep(2100);
    await fetch(`${BASE}/api/agent/agent`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ hostname: 'pas-le-script', interval: 3600 }) });
    await sleep(2100);
    const start = Date.now();
    r = await api('POST', '/api/widgets/agent/refresh');
    assert.deepEqual([r.json.agentAnswered, r.json.data.hostname], [true, os.hostname()], 'le script a envoyé ses valeurs');
    assert.ok(Date.now() - start < 3000, `réponse en ${Date.now() - start} ms`);
  } finally {
    child.kill();
  }
});

test('Mises à jour : décompte par machine, détail réservé à l’admin (#122)', async () => {
  const { parseApt, parseImage } = require('../agent/server-dashboard-agent');
  const apt = parseApt([
    'NOTE: This is only a simulation!',
    'Inst curl [7.1] (7.2 Debian:12.5/stable [amd64]) []',
    'Inst libssl3 [3.0.11-1] (3.0.13-1 Debian-Security:12/stable-security [amd64])',
    'Inst nouveau-paquet (1.0 Debian:12/stable [amd64])',
    'Conf curl (7.2 Debian:12.5/stable [amd64])',
  ].join('\n'));
  assert.deepEqual([apt.count, apt.security, apt.names[0].name], [2, 1, 'libssl3'], 'sécurité d’abord, nouvelle dépendance non comptée');
  assert.deepEqual(parseImage('nginx'), { registry: 'registry-1.docker.io', path: 'library/nginx', tag: 'latest' });
  assert.deepEqual(parseImage('localhost:18099/demo/web:1'), { registry: 'localhost:18099', path: 'demo/web', tag: '1' });
  assert.deepEqual(parseImage('lscr.io/linuxserver/sonarr'), { registry: 'lscr.io', path: 'linuxserver/sonarr', tag: 'latest' });

  // Le décompte du serveur lui-même se fait en arrière-plan.
  let d;
  let here;
  for (let i = 0; i < 100; i++) {
    d = await widget('updates');
    here = d.machines.find((m) => m.id === 'local');
    if (!here?.checking) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.equal(here.docker.count, 2, JSON.stringify(here.docker));
  // Sur une machine avec apt (la CI) : le vrai apt-get, sans être root.
  if (process.platform === 'linux' && fs.existsSync('/usr/bin/apt-get')) {
    assert.equal(typeof here.packages?.count, 'number', JSON.stringify(here.packages));
    assert.ok(here.packages.listsAt > 0);
  }
  assert.deepEqual(here.docker.images.map((x) => x.image).sort(), ['localhost:18099/demo/ancien', 'localhost:18099/demo/web:latest']);
  assert.equal(here.docker.unknown, 7, 'image privée et images sans empreinte');

  // Une machine avec agent : valeurs vérifiées et bornées.
  const installer = await (await fetch(`${BASE}/agent/install.sh`)).text();
  assert.ok(installer.startsWith('#!/usr/bin/env bash') && !installer.includes('\r'), 'script d’installation servi tel quel');
  const { token } = (await api('GET', '/api/agent/agent/setup')).json;
  const push = () => fetch(`${BASE}/api/agent/agent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      hostname: 'pi', interval: 30,
      updates: {
        checkedAt: Date.now(),
        packages: { count: 3, security: 1, listsAt: Date.now(), names: [{ name: 'x'.repeat(500), version: '1', security: true }, 'invalide'] },
        docker: { count: -5, images: 'invalide' },
      },
    }),
  });
  for (let r = await push(); r.status === 429; r = await push()) await new Promise((res) => setTimeout(res, 500));
  await new Promise((r) => setTimeout(r, 5100)); // cache du widget
  d = await widget('updates');
  const pi = d.machines.find((m) => m.id === 'agent');
  assert.deepEqual([pi.name, pi.packages.count, pi.packages.names.length, pi.packages.names[0].name.length, pi.docker.count, pi.docker.images], ['PC de bureau', 3, 1, 100, 0, []]);

  // Recherche déjà reçue : l'agent n'envoie plus que sa date, et le dashboard garde la liste.
  const pushed = async (body) => {
    for (;;) {
      const r = await fetch(`${BASE}/api/agent/agent`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
      if (r.status !== 429) return r.json();
      await new Promise((res) => setTimeout(res, 500));
    }
  };
  const { updatesAt } = await pushed({ hostname: 'pi', interval: 30, updates: { checkedAt: 1_700_000_000_000, packages: { count: 2, security: 0, names: [] } } });
  assert.equal(updatesAt, 1_700_000_000_000, 'le dashboard dit quelle recherche il a');
  assert.equal((await pushed({ hostname: 'pi', interval: 30, updatesAt })).updatesAt, updatesAt, 'liste gardée');
  assert.equal((await pushed({ hostname: 'pi', interval: 30, updatesAt: 123 })).updatesAt, null, 'autre date : pas de liste inventée');
  await pushed({ hostname: 'pi', interval: 30, updates: { checkedAt: Date.now(), packages: { count: 3, security: 1, listsAt: Date.now(), names: [{ name: 'x'.repeat(500), version: '1', security: true }] } } });
  assert.equal(d.total, 3 + here.docker.count + (here.packages?.count || 0));
  assert.ok(d.security >= 1);
  assert.ok(!('updates' in await widget('agent')), 'pas de détail dans le widget Agent, visible des visiteurs');

  const saved = cookie;
  cookie = '';
  const visitor = await api('GET', '/api/widgets/updates');
  cookie = saved;
  assert.equal(visitor.status, 200);
  assert.equal(visitor.json.total, d.total, 'le nombre reste visible');
  assert.deepEqual([visitor.json.hidden, visitor.json.security], [true, undefined]);
  const seen = visitor.json.machines.find((m) => m.id === 'agent');
  assert.deepEqual(seen.packages, { count: 3 });
  assert.ok(!visitor.text.includes('xxxx') && !visitor.text.includes('demo/web'), 'ni paquets ni images');
});

test('Notifications : une app qui tombe puis revient, deux notifications', async () => {
  const http = require('node:http');
  const received = [];
  const hook = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => { received.push({ path: req.url, headers: req.headers, body: JSON.parse(body) }); res.end('ok'); });
  });
  const hookPort = await listen(hook);
  const app = () => http.createServer((req, res) => res.end('ok'));
  let target = app();
  const targetPort = await listen(target);
  const cfg = (await api('GET', '/api/config')).json;
  const notify = { type: 'webhook', url: `http://localhost:${hookPort}/hook`, token: 'hook-token', lang: 'fr' };
  try {
    let r = await api('PUT', '/api/config', {
      ...cfg, notify,
      categories: [...cfg.categories, { id: 'cat-notif', name: 'Surveillées', apps: [{ id: 'app-cible', name: 'Cible', url: `http://localhost:${targetPort}` }] }],
    });
    assert.equal(r.status, 200, r.text);
    // Réglage visible de l'admin, sans l'URL ni le jeton ; rien dans l'export sans secrets.
    assert.deepEqual(r.json.notify, { type: 'webhook', lang: 'fr', hasUrl: true, hasToken: true });
    for (const res of [r, await api('GET', '/api/config/export')]) {
      assert.ok(!res.text.includes('hook-token') && !res.text.includes(`:${hookPort}`), 'secret de notification envoyé au navigateur');
    }
    await new Promise((res) => setTimeout(res, 700)); // plusieurs vérifications : l'app est en ligne
    assert.equal(received.length, 0, 'pas de notification au démarrage');

    target.close();
    target.closeAllConnections();
    assert.ok(await until(() => received.length === 1), 'notification « hors ligne »');
    assert.deepEqual([received[0].body.event, received[0].body.title, received[0].body.app.name], ['down', '🔴 Cible est hors ligne', 'Cible']);
    assert.equal(received[0].headers.authorization, 'Bearer hook-token');

    target = app();
    await listen(target, targetPort);
    assert.ok(await until(() => received.length === 2), 'notification « de nouveau en ligne »');
    assert.equal(received[1].body.event, 'up');
    await new Promise((res) => setTimeout(res, 700));
    assert.equal(received.length, 2, 'une seule notification par changement');

    // Bouton de test : réglages enregistrés, puis chaque format, sans les enregistrer.
    r = await api('POST', '/api/notify/test', { type: 'webhook', lang: 'en' });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual([received[2].body.event, received[2].body.title], ['test', '✅ Test notification']);
    await api('POST', '/api/notify/test', { type: 'ntfy', url: `http://localhost:${hookPort}/mon-sujet?x=1#y`, token: 'tk_x' });
    assert.deepEqual([received[3].path, received[3].body.topic, received[3].headers.authorization], ['/', 'mon-sujet', 'Bearer tk_x']);
    await api('POST', '/api/notify/test', { type: 'gotify', url: `http://localhost:${hookPort}/`, token: 'gotify-app' });
    assert.deepEqual([received[4].path, received[4].headers['x-gotify-key']], ['/message', 'gotify-app']);
    await api('POST', '/api/notify/test', { type: 'discord', url: `http://localhost:${hookPort}/api/webhooks/1/abc` });
    assert.match(received[5].body.content, /^\*\*✅ Notification de test\*\*/);
    // Erreurs traduites
    for (const [body, code] of [[{ type: 'ntfy', url: 'https://ntfy.sh' }, 'notify_topic_missing'],
      [{ type: 'gotify', url: `http://localhost:${hookPort}` }, 'notify_token_missing'], [{}, 'notify_missing'],
      [{ type: 'discord', url: 'http://' }, 'invalid_url']]) {
      const res = await api('POST', '/api/notify/test', body);
      assert.deepEqual([res.status, res.json.code], [400, code]);
    }
  } finally {
    const now = (await api('GET', '/api/config')).json;
    await api('PUT', '/api/config', { ...now, notify: { type: '' }, categories: now.categories.filter((c) => c.id !== 'cat-notif') });
    target.close();
    target.closeAllConnections();
    hook.close();
  }
});

test('Notifications : conteneur Proxmox arrêté puis redémarré (« M’alerter » du widget)', async () => {
  const http = require('node:http');
  const received = [];
  const hook = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => { received.push(JSON.parse(body)); res.end('ok'); });
  });
  const hookPort = await listen(hook);
  const mock = (state) => fetch(`http://localhost:18006/__mock/status/102/${state}`, { method: 'POST' });
  const cfg = (await api('GET', '/api/config')).json;
  const withAlert = (alert) => cfg.widgets.map((w) => (w.id === 'proxmox' ? { ...w, alert } : w));
  try {
    const r = await api('PUT', '/api/config', { ...cfg, widgets: withAlert(true), notify: { type: 'webhook', url: `http://localhost:${hookPort}/`, lang: 'fr' } });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.widgets.find((w) => w.id === 'proxmox').alert, true, 'case enregistrée');
    await new Promise((res) => setTimeout(res, 700));
    assert.equal(received.length, 0, 'rien au démarrage (la VM windows-11 était déjà arrêtée)');

    await mock('stopped');
    assert.ok(await until(() => received.length === 1, 12_000), 'notification « arrêté »');
    assert.deepEqual([received[0].event, received[0].title], ['down', '🔴 LXC 102 · pulse est hors ligne']);
    await mock('running');
    assert.ok(await until(() => received.length === 2, 12_000), 'notification « redémarré »');
    assert.equal(received[1].event, 'up');
  } finally {
    await mock('running');
    const now = (await api('GET', '/api/config')).json;
    await api('PUT', '/api/config', { ...now, notify: { type: '' }, widgets: now.widgets.map((w) => (w.id === 'proxmox' ? { ...w, alert: false } : w)) });
    hook.close();
  }
});

test('Notifications : Melissae ne répond plus', async () => {
  const { INTEGRATIONS } = require('../integrations');
  const { createMonitor, message } = require('../notify');
  const { alerts, offlineCodes } = INTEGRATIONS.melissae;
  const w = { id: 'm', name: 'Honeypot', url: 'http://localhost:18105' };
  const monitor = createMonitor();
  const step = (online) => {
    const items = alerts({}, w).map((i) => ({ ...i, online }));
    return monitor.update(items, Object.fromEntries(items.map((i) => [i.id, i]))).map((e) => message({ lang: 'fr' }, e).title);
  };
  assert.deepEqual([step(true), step(false), step(false), step(true)], [[], [], ['🔴 Honeypot est hors ligne'], ['🟢 Honeypot est de nouveau en ligne']]);
  assert.ok(offlineCodes.includes('unreachable') && !offlineCodes.includes('melissae_token'), 'jeton expiré : pas « hors ligne »');
});

test('Alertes des widgets : éléments surveillés et messages', async () => {
  const { INTEGRATIONS } = require('../integrations');
  const { message } = require('../notify');
  const of = async (id, type, name = type) => INTEGRATIONS[type].alerts(await widget(id), { id, name, url: 'http://x' });
  const find = (items, id) => items.find((i) => i.id === id);

  const pve = await of('proxmox', 'proxmox', 'Proxmox VE');
  assert.equal(find(pve, 'proxmox:pve:102').online, true);
  assert.equal(find(pve, 'proxmox:pve:120').online, false, 'VM arrêtée');
  assert.deepEqual([find(pve, 'proxmox:disk:pve/local-lvm').online, find(pve, 'proxmox:disk:pve/local-lvm').problem], [true, 'disk'], 'stockage à 74 %');

  const certs = await of('npm', 'npm');
  assert.deepEqual(certs.filter((c) => !c.online).map((c) => [c.name, c.value]).sort(), [['ha.maison.fr', 5], ['vieux.maison.fr', 0]]);

  const kuma = await of('kuma', 'uptimekuma');
  assert.deepEqual(kuma.filter((m) => !m.online).map((m) => m.name), ['Nextcloud'], '« en attente » et maintenance ne sont pas des pannes');

  const cams = await of('frigate', 'frigate', 'Frigate');
  assert.ok(cams.length && cams.every((c) => c.name.startsWith('Frigate · ')));

  const glances = await of('glances-pc', 'glances', 'PC');
  assert.deepEqual(find(glances, 'glances-pc:machine'), { id: 'glances-pc:machine', name: 'PC', url: 'http://x', online: true });
  assert.ok(glances.some((d) => d.problem === 'disk'));
  assert.deepEqual(INTEGRATIONS.glances.offlineCodes, ['glances_offline'], 'machine éteinte = alerte');

  const t = (event, lang = 'fr') => message({ lang }, event).title;
  assert.equal(t({ kind: 'down', problem: 'disk', name: 'NAS · /', value: 93 }), '🟠 Disque presque plein : NAS · / (93 %)');
  assert.equal(t({ kind: 'up', problem: 'cert', name: 'ha.maison.fr' }, 'en'), '🟢 Certificate renewed: ha.maison.fr');
  assert.equal(t({ kind: 'down', name: 'LXC 103 · twingate' }), '🔴 LXC 103 · twingate est hors ligne');
});

test('Widget lent : la réponse précédente est servie pendant le rechargement (module seul)', async () => {
  const { INTEGRATIONS, fetchWidget } = require('../integrations');
  let calls = 0;
  // 1er appel immédiat, les suivants mettent 1 s.
  INTEGRATIONS.lent = { fields: [], cacheMs: 50, fetch: () => new Promise((r) => setTimeout(() => r(++calls), calls ? 1000 : 0)) };
  try {
    const w = { id: 'lent', type: 'lent' };
    assert.equal(await fetchWidget(w), 1);
    await new Promise((r) => setTimeout(r, 60));
    const start = Date.now();
    assert.equal(await fetchWidget(w), 1, 'ancienne réponse');
    assert.ok(Date.now() - start < 800, 'sans attendre le service');
    await new Promise((r) => setTimeout(r, 1100));
    assert.equal(await fetchWidget(w), 2, 'nouvelle réponse une fois arrivée');
  } finally {
    delete INTEGRATIONS.lent;
  }
});

test('Statut des tuiles : autre adresse, port TCP, aucune vérification (module seul)', async () => {
  const http = require('node:http');
  const { sanitizeCheck, checkApp } = require('../checks');
  assert.equal(sanitizeCheck(undefined), undefined, 'par défaut : l’adresse de la tuile');
  assert.deepEqual(sanitizeCheck({ mode: 'none', target: 'x' }), { mode: 'none' });
  for (const target of ['192.168.1.10', 'nas.lan:22', '[fe80::1]:8006', 'fe80::1']) {
    assert.deepEqual(sanitizeCheck({ mode: 'ping', target }), { mode: 'ping', target }, target);
  }
  for (const [check, code] of [[{ mode: 'ping', target: 'a b' }, 'check_host_invalid'], [{ mode: 'ping', target: 'nas:99999' }, 'check_host_invalid'],
    [{ mode: 'ping', target: '-c 1000 hote' }, 'check_host_invalid'], [{ mode: 'url', target: 'ftp://x' }, 'invalid_url']]) {
    assert.throws(() => sanitizeCheck(check), (e) => e.key === code, JSON.stringify(check));
  }
  const srv = http.createServer((req, res) => res.end('ok'));
  const port = await listen(srv);
  try {
    assert.equal(await checkApp({ url: 'http://localhost:9/', check: { mode: 'none' } }), null, 'simple lien : pas de statut');
    const viaUrl = await checkApp({ url: 'http://localhost:9/', check: { mode: 'url', target: `http://localhost:${port}/` } });
    assert.deepEqual([viaUrl.online, viaUrl.code], [true, 200], 'l’autre adresse est vérifiée, pas celle de la tuile');
    const tcp = await checkApp({ url: 'http://x/', check: { mode: 'ping', target: `127.0.0.1:${port}` } });
    assert.deepEqual([tcp.online, tcp.port], [true, port]);
    const closed = await checkApp({ url: 'http://x/', check: { mode: 'ping', target: '127.0.0.1:9' } });
    assert.equal(closed.online, false);
  } finally {
    srv.close();
  }
});

test('Notifications : suivi des changements d’état (module seul)', () => {
  const { createMonitor } = require('../notify');
  const apps = [{ id: 'a', name: 'A', url: 'http://a' }];
  const step = (m, online) => m.update(apps, { a: { online } }).map((e) => e.kind);
  // Hors ligne dès la première vérification : ni alerte, ni « retour » quand elle revient.
  let m = createMonitor();
  assert.deepEqual([step(m, false), step(m, false), step(m, true)], [[], [], []]);
  // En ligne, puis deux échecs : une alerte ; un seul échec : rien.
  m = createMonitor();
  assert.deepEqual([step(m, true), step(m, false), step(m, true), step(m, false), step(m, false), step(m, false), step(m, true)],
    [[], [], [], [], ['down'], [], ['up']]);
  // Envoi impossible : l'alerte repart à la vérification suivante.
  m = createMonitor();
  step(m, true); step(m, false);
  const [event] = m.update(apps, { a: { online: false } });
  m.failed(event);
  assert.deepEqual(step(m, false), ['down']);
  // Widget en erreur à un tour (keep) : l'alerte en cours est gardée, le retour est bien signalé (#149).
  m = createMonitor();
  step(m, true); step(m, false);
  assert.deepEqual(step(m, false), ['down']);
  assert.deepEqual(m.update([], {}, (id) => id === 'a'), []);
  assert.deepEqual(step(m, true), ['up']);
  // Vraiment retiré (pas de keep) : oublié, comme avant.
  m.update([], {});
  assert.deepEqual([step(m, false), step(m, true)], [[], []]);
});

test('Alertes Uptime Kuma : toutes les sondes surveillées, pas seulement les 25 affichées (#157)', async () => {
  const http = require('node:http');
  const { INTEGRATIONS } = require('../integrations');
  const { createMonitor } = require('../notify');
  let down = '';
  const ids = Array.from({ length: 30 }, (_, i) => i + 1);
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url.includes('/heartbeat/')) {
      res.end(JSON.stringify({ heartbeatList: Object.fromEntries(ids.map((id) => [id, [{ status: `M${id}` === down ? 0 : 1, ping: 5 }]])), uptimeList: {} }));
    } else {
      res.end(JSON.stringify({ config: { title: 'Test' }, publicGroupList: [{ monitorList: ids.map((id) => ({ id, name: `M${String(id).padStart(2, '0')}` })) }] }));
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const w = { id: 'k', name: 'Kuma', url: `http://127.0.0.1:${server.address().port}`, slug: 'test' };
  const m = createMonitor();
  const turn = async () => {
    INTEGRATIONS.uptimekuma.reset?.();
    const items = INTEGRATIONS.uptimekuma.alerts(await INTEGRATIONS.uptimekuma.fetch(w), w);
    return m.update(items, Object.fromEntries(items.map((i) => [i.id, i]))).map((e) => `${e.kind} ${e.name}`);
  };
  try {
    const d = await INTEGRATIONS.uptimekuma.fetch(w);
    assert.equal(d.monitors.length, 25, 'affichage toujours limité');
    assert.equal(INTEGRATIONS.uptimekuma.alerts(d, w).length, 30, 'alertes sur toutes les sondes');
    await turn();
    down = 'M28'; // au-delà des 25 premières par ordre alphabétique
    assert.deepEqual([await turn(), await turn()], [[], ['down M28']]);
    down = '';
    assert.deepEqual(await turn(), ['up M28']);
  } finally {
    server.close();
  }
});

test('Un secret ne passe pas d’un type de widget à un autre', async () => {
  const cfg = (await api('GET', '/api/config')).json;
  const r = await api('PUT', '/api/config', { ...cfg, widgets: cfg.widgets.map((w) => (w.id === 'sonarr' ? { ...w, type: 'radarr', apiKey: '' } : w)) });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.widgets.find((w) => w.id === 'sonarr').hasApiKey, false, 'clé Sonarr gardée pour un Radarr');
  await api('PUT', '/api/config', { ...r.json, widgets: r.json.widgets.map((w) => (w.id === 'sonarr' ? { ...w, type: 'sonarr', apiKey: 'sonarr-key' } : w)) });

  // Enregistrement refusé avec un changement de type : la clé enregistrée n'est pas touchée (#144).
  const now = (await api('GET', '/api/config')).json;
  const refused = await api('PUT', '/api/config', {
    ...now,
    widgets: now.widgets.map((w) => (w.id === 'sonarr' ? { ...w, type: 'radarr', apiKey: '' } : w)),
    categories: [...now.categories, { name: 'x', apps: [{ name: 'a', url: 'ftp://invalide' }] }],
  });
  assert.equal(refused.status, 400);
  const kept = (await api('GET', '/api/config/export?secrets=1')).json.config.widgets.find((w) => w.id === 'sonarr');
  assert.equal(kept.apiKey, 'sonarr-key', 'clé gardée en mémoire après un refus');
});

// ---------- Démarrage ----------
test('Port déjà utilisé : erreur claire et code de sortie 1', async () => {
  // Le port des tests est occupé par le dashboard lancé dans before().
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, ADMIN_PASSWORD: PASSWORD } });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  const code = await new Promise((resolve) => child.on('exit', resolve));
  assert.equal(code, 1, out);
  assert.match(out, /déjà utilisé/);
  assert.doesNotMatch(out, /Server Dashboard sur/);
});

test('TRUST_PROXY : true et des réseaux acceptés, valeur invalide signalée clairement (#168)', async () => {
  // Port occupé (dashboard des tests) : arriver jusqu'à « déjà utilisé » prouve que TRUST_PROXY a été accepté.
  const run = (value) => new Promise((resolve) => {
    const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, ADMIN_PASSWORD: PASSWORD, TRUST_PROXY: value } });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('exit', () => resolve(out));
  });
  for (const value of ['true', '1', 'loopback, 10.0.0.0/8']) assert.match(await run(value), /déjà utilisé/, value);
  assert.match(await run('nimporte'), /TRUST_PROXY invalide/);
});

test('Carte CPU : deux lectures rapprochées donnent la même mesure (#164)', () => {
  const { cpuMeter } = require('../system');
  const meter = cpuMeter(60_000);
  const first = meter();
  for (let i = 0; i < 1e6; i++); // un peu de travail entre les deux appels
  assert.equal(meter(), first, 'intervalle trop court : dernière valeur redonnée');
});

// ---------- Docker ----------
test('Docker : conteneurs du faux socket', { skip: process.platform === 'win32' && 'socket unix' }, async () => {
  const r = await api('GET', '/api/docker/containers');
  assert.equal(r.json.available, true, r.text);
  assert.ok(r.json.containers.some((c) => c.name === 'jellyfin'));
});

test('Docker : une action lente attend la réponse ; erreurs traduisibles (#146)', { skip: process.platform === 'win32' && 'socket unix' }, async () => {
  const http = require('node:http');
  const sock = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sd-docker-')), 'docker.sock');
  // Faux Docker : « stop » répond au bout de 1,5 s (Docker attend que le conteneur s'arrête), 404 sinon.
  const fake = http.createServer((req, res) => {
    if (req.url.endsWith('/stop')) setTimeout(() => res.writeHead(204).end(), 1500);
    else res.writeHead(404).end('{"message":"No such container"}');
  });
  await new Promise((r) => fake.listen(sock, r));
  const saved = process.env.DOCKER_SOCKET;
  process.env.DOCKER_SOCKET = sock;
  delete require.cache[require.resolve('../system')];
  const { docker } = require('../system');
  try {
    await assert.rejects(docker('POST', '/containers/abc/stop', { timeout: 500, deadline: 5000 }), (e) => e.key === 'docker_timeout');
    assert.equal(await docker('POST', '/containers/abc/stop', { timeout: 3000, deadline: 5000 }), null, 'réponse attendue');
    await assert.rejects(docker('POST', '/containers/abc/start'), (e) => e.key === 'docker_error' && e.params.status === 404);
  } finally {
    process.env.DOCKER_SOCKET = saved;
    delete require.cache[require.resolve('../system')];
    fake.close();
    fs.rmSync(path.dirname(sock), { recursive: true, force: true });
  }
});

test('Modifications acceptées seulement depuis la page du dashboard (autre port, sous-domaine voisin)', async () => {
  const send = (path, headers, contentType = 'text/plain') => fetch(BASE + path, { method: 'POST', headers: { Cookie: cookie, 'Content-Type': contentType, ...headers }, body: 'x' });
  const docker = (await api('GET', '/api/docker/containers')).json.containers?.[0];
  // Page d'un autre service du même hôte ou d'un sous-domaine voisin : le cookie part quand même.
  for (const headers of [{ Origin: 'http://localhost:8080' }, { 'Sec-Fetch-Site': 'same-site' }, { 'Sec-Fetch-Site': 'cross-site', Origin: 'https://evil.example' }, { Origin: 'null' }]) {
    const r = await send(`/api/widgets/jellyfin/refresh`, headers);
    assert.equal(r.status, 403, JSON.stringify(headers));
    assert.equal((await r.json()).code, 'cross_site');
    if (docker) assert.equal((await send(`/api/docker/containers/${docker.id}/restart`, headers)).status, 403);
    assert.equal((await send('/api/background', headers, 'image/gif')).status, 403);
  }
  // La page du dashboard elle-même, et un script sans en-tête de navigateur (curl) : acceptés.
  for (const headers of [{ 'Sec-Fetch-Site': 'same-origin', Origin: BASE }, { Origin: BASE }, {}]) {
    assert.notEqual((await send('/api/widgets/jellyfin/refresh', headers, 'application/json')).status, 403, JSON.stringify(headers));
  }
  // Derrière un reverse proxy qui transmet le nom public dans X-Forwarded-Host.
  assert.notEqual((await send('/api/widgets/jellyfin/refresh', { Origin: 'https://dash.example.com', 'X-Forwarded-Host': 'dash.example.com' }, 'application/json')).status, 403);
  // Image de fond : un corps texte n'est pas lu comme une image.
  assert.equal((await send('/api/background', {}, 'text/plain')).status, 400);
});

test('Certificats HTTPS : vérifiés pour une adresse publique, pas pour le réseau local', async () => {
  const { isPrivateAddress, tlsTarget, request } = require('../integrations/lib');
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.5', '192.168.1.10', '169.254.1.1', '100.100.10.10', '::1', 'fd12::1', 'fe80::1', '::ffff:192.168.1.2']) {
    assert.ok(isPrivateAddress(ip), ip);
  }
  for (const ip of ['8.8.8.8', '172.32.0.1', '100.128.0.1', '2001:4860::8888', '::ffff:1.1.1.1']) assert.ok(!isPrivateAddress(ip), ip);
  assert.equal((await tlsTarget('1.1.1.1')).verify, true);
  assert.equal((await tlsTarget('192.168.1.10')).verify, false);
  assert.equal((await tlsTarget('[::1]')).verify, false);

  // Service local en HTTPS auto-signé : accepté par défaut, refusé quand la vérification est demandée.
  const { execFileSync } = require('node:child_process');
  const https = require('node:https');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sd-tls-'));
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost',
      '-keyout', path.join(dir, 'key.pem'), '-out', path.join(dir, 'cert.pem')], { stdio: 'ignore' });
  } catch {
    fs.rmSync(dir, { recursive: true, force: true });
    return; // pas d'openssl sur cette machine
  }
  const server = https.createServer({ key: fs.readFileSync(path.join(dir, 'key.pem')), cert: fs.readFileSync(path.join(dir, 'cert.pem')) }, (req, res) => res.end('{"ok":true}'));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `https://localhost:${server.address().port}/`;
  try {
    assert.equal((await request(url)).json.ok, true, 'auto-signé sur le réseau local');
    await assert.rejects(request(url, { verifyTls: true }), (e) => e.key === 'tls_untrusted');

    const dns = require('node:dns');
    const { INTEGRATIONS } = require('../integrations');
    const { lookup } = dns.promises;
    const seen = [];
    server.removeAllListeners('request');
    server.on('request', (req, res) => { seen.push(req.headers.authorization); res.end('{"total":1,"threats":[],"campaigns":[]}'); });
    dns.promises.lookup = async () => [{ address: '127.0.0.1', family: 4 }, { address: '203.0.113.1', family: 4 }];
    try {
      const w = { id: 'tls', url, apiKey: 'mls_x' };
      await assert.rejects(INTEGRATIONS.melissae.fetch(w), (e) => e.key === 'melissae_tls');
      assert.deepEqual(seen, [], 'jeton jamais envoyé');
      const d = await INTEGRATIONS.melissae.fetch({ ...w, insecureTls: true });
      assert.equal(d.attackers, 1);
      assert.ok(seen.length && seen.every((x) => x === 'Bearer mls_x'));
    } finally {
      dns.promises.lookup = lookup;
    }
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Tuiles liées à une VM / un LXC Proxmox ou à un conteneur Docker (#89)', { skip: process.platform === 'win32' && 'socket unix' }, async () => {
  const cfg = (await api('GET', '/api/config')).json;
  const app = (id, link) => ({ id, name: id, url: 'http://localhost:9', link });
  const apps = [
    app('l-lxc', { type: 'proxmox', widget: 'proxmox', vmid: 100 }),
    app('l-vm-off', { type: 'proxmox', widget: 'proxmox', vmid: 120 }),
    app('l-gone', { type: 'proxmox', widget: 'proxmox', vmid: 4242 }),
    app('l-docker', { type: 'docker', container: 'jellyfin' }),
    app('l-docker-off', { type: 'docker', container: 'immich-server' }),
    app('l-docker-gone', { type: 'docker', container: 'supprime' }),
    // Refusés : widget qui n'est pas un Proxmox VE, nom de conteneur invalide, type inconnu.
    app('l-not-pve', { type: 'proxmox', widget: 'jellyfin', vmid: 100 }),
    app('l-bad-name', { type: 'docker', container: '../../etc' }),
    app('l-bad-type', { type: 'ssh', host: 'pve' }),
  ];
  try {
    const r = await api('PUT', '/api/config', { ...cfg, categories: [...cfg.categories, { id: 'cat-links', name: 'Liées', apps }] });
    assert.equal(r.status, 200, r.text);
    const saved = Object.fromEntries(r.json.categories.find((c) => c.id === 'cat-links').apps.map((a) => [a.id, a.link]));
    assert.deepEqual(saved['l-lxc'], { type: 'proxmox', widget: 'proxmox', vmid: 100 });
    assert.deepEqual([saved['l-not-pve'], saved['l-bad-name'], saved['l-bad-type']], [undefined, undefined, undefined]);

    const links = (await api('GET', '/api/links')).json;
    assert.equal(links['l-lxc'].name, 'LXC 100 · photo-server');
    assert.ok(links['l-lxc'].running && Math.abs(links['l-lxc'].mem - 0.3) < 1e-9 && links['l-lxc'].cpu === 0.04);
    assert.deepEqual([links['l-vm-off'].name, links['l-vm-off'].running], ['VM 120 · windows-11', false]);
    assert.deepEqual(links['l-gone'], { missing: true });
    // Docker : part de la machine entière (3 % de CPU), mémoire sans le cache (300 Mo / 16 Go).
    assert.equal(links['l-docker'].name, 'Docker · jellyfin');
    assert.ok(links['l-docker'].running && Math.abs(links['l-docker'].cpu - 0.03) < 1e-9 && Math.abs(links['l-docker'].mem - 300e6 / 16e9) < 1e-9);
    assert.deepEqual(links['l-docker-off'], { name: 'Docker · immich-server', running: false });
    assert.deepEqual(links['l-docker-gone'], { missing: true });
    assert.ok(!('l-not-pve' in links), 'pas de lien, pas de mesure');

    // Widget Proxmox supprimé : le lien disparaît avec lui.
    const now = (await api('GET', '/api/config')).json;
    const r2 = await api('PUT', '/api/config', { ...now, widgets: now.widgets.filter((w) => w.id !== 'proxmox') });
    assert.equal(r2.json.categories.find((c) => c.id === 'cat-links').apps.find((a) => a.id === 'l-lxc').link, undefined);
  } finally {
    const now = (await api('GET', '/api/config')).json;
    // Le widget Proxmox revient avec sa clé (supprimé, il l'a perdue).
    const widgets = now.widgets.some((w) => w.id === 'proxmox') ? now.widgets : [...now.widgets, WIDGETS.find((w) => w.id === 'proxmox')];
    await api('PUT', '/api/config', { ...now, widgets, categories: now.categories.filter((c) => c.id !== 'cat-links') });
  }
});

test('Recherche rapide : moteur de recherche web enregistré et vérifié (#91)', async () => {
  const cfg = (await api('GET', '/api/config')).json;
  assert.equal(cfg.searchEngine, 'duckduckgo', 'DuckDuckGo par défaut');
  try {
    for (const engine of ['qwant', 'none', 'https://search.example.com/?q=%s']) {
      const r = await api('PUT', '/api/config', { ...(await api('GET', '/api/config')).json, searchEngine: engine });
      assert.equal(r.json.searchEngine, engine);
    }
    // Absent de la requête (ancienne interface) : inchangé.
    const { searchEngine, ...rest } = (await api('GET', '/api/config')).json;
    assert.equal((await api('PUT', '/api/config', rest)).json.searchEngine, searchEngine);
    const bad = await api('PUT', '/api/config', { ...(await api('GET', '/api/config')).json, searchEngine: 'javascript:alert(1)' });
    assert.deepEqual([bad.status, bad.json.code], [400, 'invalid_url']);
  } finally {
    await api('PUT', '/api/config', { ...(await api('GET', '/api/config')).json, searchEngine: 'duckduckgo' });
  }
});

test('Historique : la machine du dashboard, et une période inconnue refusée', async () => {
  const day = await api('GET', '/api/history?range=day');
  assert.equal(day.status, 200);
  assert.equal(day.json.range, 'day');
  assert.equal(day.json.step, 120);
  assert.ok(Array.isArray(day.json.cpu));
  for (const bad of ['', '?range=year', '?range=constructor']) {
    const res = await api('GET', `/api/history${bad}`);
    assert.equal(res.status, 400, bad);
    assert.equal(res.json.code, 'history_range');
  }
});

test('Historique : un agent, avec le débit tiré de ses compteurs réseau', async () => {
  const { json } = await api('GET', '/api/agent/agent/setup');
  const send = (body) => fetch(`${BASE}/api/agent/agent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${json.token}` }, body: JSON.stringify(body),
  });
  const report = (rx) => ({
    hostname: 'pc', cpu: 42, mem: { total: 1000, used: 500 }, disks: [{ mount: '/', size: 2000, used: 1000 }], net: { rx, tx: 10 }, interval: 30,
  });
  assert.equal((await send(report(1000))).status, 200);
  await new Promise((r) => { setTimeout(r, 2100); }); // délai minimal entre deux envois
  assert.equal((await send(report(5000))).status, 200);

  const { status, json: h } = await api('GET', '/api/widgets/agent/history?range=day');
  assert.equal(status, 200);
  // Valeurs moyennées avec les envois des autres tests, tombés dans le même point.
  assert.ok(h.cpu.at(-1) > 0);
  assert.ok(h.mem.at(-1) > 0);
  assert.equal(h.disks[0].path, '/');
  assert.equal(h.disks[0].size, 2000);
  assert.ok(h.rx.at(-1) > 0, 'débit reçu calculé');

  // Les compteurs ne sont pas repris dans les données du widget.
  const data = await api('GET', '/api/widgets/agent');
  assert.equal(data.json.net, undefined);
});

test('Historique Proxmox : nœud, conteneur, VM et stockage, avec l\'estimation « plein dans N jours »', async () => {
  const node = await api('GET', '/api/widgets/proxmox/history?range=day&node=pve');
  assert.equal(node.status, 200);
  assert.ok(node.json.t.length > 100);
  assert.ok(node.json.cpu.every((v) => v >= 0 && v <= 100));
  assert.ok(node.json.rx[0] > 0);
  assert.equal(node.json.disks[0].path, '/');
  assert.equal(node.json.disks[0].fillDays, null); // occupation stable

  const lxc = await api('GET', '/api/widgets/proxmox/history?range=week&node=pve&vmid=100');
  assert.equal(lxc.status, 200);
  assert.equal(lxc.json.step, 1800);
  assert.ok(lxc.json.disks[0].used[0] > 0);

  // VM sans agent invité : pas de disque ; lignes vides d'une machine arrêtée : des trous.
  const vm = await api('GET', '/api/widgets/proxmox/history?range=week&node=pve&vmid=110');
  assert.equal(vm.status, 200);
  assert.deepEqual(vm.json.disks, []);
  assert.ok(vm.json.cpu.includes(null));

  const storage = await api('GET', '/api/widgets/proxmox/history?range=day&node=pve&storage=local-lvm');
  assert.equal(storage.status, 200);
  assert.equal(storage.json.disks[0].name, 'local-lvm');
  assert.equal(storage.json.cpu.every((v) => v === null), true);
  assert.ok(storage.json.disks[0].fillDays > 0, 'le faux stockage se remplit');
});

test('Historique Proxmox : seules les machines du widget sont demandées, et aucun secret n\'en sort', async () => {
  for (const q of ['node=inconnu', 'node=pve&vmid=999', 'node=pve&storage=inconnu', 'node=../../access/users', 'node=pve&vmid=100/../../x']) {
    const res = await api('GET', `/api/widgets/proxmox/history?range=day&${q}`);
    assert.equal(res.status, 404, q);
    assert.equal(res.json.code, 'history_target');
  }
  // Sans la machine visée, ou pour un widget sans historique.
  assert.equal((await api('GET', '/api/widgets/proxmox/history?range=day')).status, 404);
  assert.equal((await api('GET', '/api/widgets/jellyfin/history?range=day')).status, 404);
  const ok = await api('GET', '/api/widgets/proxmox/history?range=day&node=pve');
  assert.ok(!ok.text.includes('pve-secret'));
});

test('Vue 3D d\'un agent : option enregistrée, et débit en direct dans les données', async () => {
  const cfg = (await api('GET', '/api/config')).json;
  const toggle = (on) => api('PUT', '/api/config', { ...cfg, widgets: cfg.widgets.map((w) => (w.id === 'agent' ? { ...w, view3d: on } : w)) });
  assert.equal((await toggle(true)).status, 200);
  assert.equal((await api('GET', '/api/config')).json.widgets.find((w) => w.id === 'agent').view3d, true);

  // Une valeur qui n'est pas vrai ou faux ne passe pas, et l'option reste propre aux agents.
  const fresh = (await api('GET', '/api/config')).json;
  await api('PUT', '/api/config', { ...fresh, widgets: fresh.widgets.map((w) => (w.id === 'agent' ? { ...w, view3d: 'oui' } : w.id === 'jellyfin' ? { ...w, view3d: true } : w)) });
  const after = (await api('GET', '/api/config')).json.widgets;
  assert.equal(after.find((w) => w.id === 'agent').view3d, false);
  assert.equal(after.find((w) => w.id === 'jellyfin').view3d, undefined);

  const data = await api('GET', '/api/widgets/agent');
  assert.equal(data.status, 200);
  assert.ok(data.json.rate === null || data.json.rate.rx >= 0, 'débit calculé ou pas encore connu');
});
