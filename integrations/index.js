// Intégrations : récupère et normalise les données des services. Un fichier par service (ou par
// famille : arr.js pour Sonarr et Radarr, dns.js pour Pi-hole et AdGuard Home), qui exporte
// { type: définition }. Une définition contient :
//   fields        champs du widget : url, apiKey, username, password, location, repo, entities, feeds, slug, indexerUrl, query,
//                 mappings (valeurs choisies de l'API personnalisée), insecureTls (case « certificat non vérifié »)
//   fetch(w)      récupère les données du widget w (une promesse)
//   withWidgets   fetch reçoit aussi tous les widgets de la config (mises à jour : les agents)
//   refresh(w, widgets) avant un rafraîchissement demandé (bouton ⟳) : oublier ses caches, prévenir l'agent…
//                 ce qu'elle renvoie accompagne les données
//   keep          champs gardés d'un enregistrement à l'autre, jamais envoyés par le formulaire (date de connexion…)
//   oauth         connexion à un compte : { start(w), finish(w, adresse), redirectUri } (routes /api/widgets/:id/oauth)
//   publicData(d) ce qu'un visiteur non connecté voit des données d (par défaut : tout)
//   cacheMs       durée pendant laquelle les données sont partagées entre visiteurs (défaut : CACHE_MS) ;
//                 une fonction du widget permet de l'adapter (GitHub : plus long sans jeton)
//   sections      blocs au choix (ex. Pulse, GitHub)
//   userRequired  nom d'utilisateur obligatoire (vérifié par server.js)
//   thumbnail     images servies par /api/widgets/:id/thumbnail/:clé (voir server.js)
//   generatedKey  jeton créé par le serveur, pour un service qui contacte le dashboard (agent)
//   receive(w, b) reçoit les données envoyées par ce service (POST /api/agent/:id) ; false : refusées (trop
//                 rapprochées), un objet : ajouté à la réponse
//   reset()       vide les sessions et caches propres au service quand la config change
//   history(w, range, query, loadData) : courbes d'une machine du widget (voir history.js).
//   alerts(d, w)  éléments surveillés par les notifications quand « M'alerter » est coché :
//                 [{ id stable, name, url, online, problem?, value? }] tirés des données d (ex. VM
//                 Proxmox arrêtée). problem : 'disk', 'cert', 'backup', 'lastbackup', 'smart', 'attacks', 'security' ou 'triage' pour un message adapté (notify.js)
//   offlineCodes  codes d'erreur qui veulent dire « machine éteinte » : alerte sur `${id}:machine`

const { request, fail } = require('./lib');

// Ordre d'affichage dans le formulaire de l'interface : voir public/widgets/.
const FILES = ['weather', 'github', 'immich', 'goaccess', 'alwaysdata', 'rss', 'ical', 'npm', 'homeassistant', 'frigate', 'dns', 'proxmox', 'pbs', 'scrutiny', 'crowdsec', 'traefik', 'wazuh', 'melissae', 'speedtest', 'pulse',
  'glances', 'agent', 'updates', 'loki', 'authelia', 'watchtower', 'backups', 'spotify', 'uptimekuma', 'jellyfin', 'plex', 'qbittorrent', 'arr', 'customapi'];
const INTEGRATIONS = Object.assign({}, ...FILES.map((f) => require(`./${f}`)));

// Petit cache pour ne pas solliciter les services à chaque visiteur.
const cache = new Map();
const CACHE_MS = 4000;
// Âge maximal d'une réponse précédente servie pendant un rechargement (voir fetchWidget).
const STALE_MS = 5 * 60_000;
const STALE_WAIT_MS = 300;

async function fetchWidget(w, widgets) {
  const integration = INTEGRATIONS[w.type];
  if (!integration) throw new Error(`Type inconnu : ${w.type}`);
  const ttl = (typeof integration.cacheMs === 'function' ? integration.cacheMs(w) : integration.cacheMs) || CACHE_MS;
  let entry = cache.get(w.id);
  if (!entry || Date.now() - entry.t >= ttl) {
    // La dernière réponse réussie reste disponible pendant que la nouvelle se charge.
    const last = entry?.value ? { t: entry.t, value: entry.value } : entry?.last;
    const current = { t: Date.now(), promise: callFetch(integration, w, widgets), last };
    current.promise.then((value) => { current.value = value; current.last = null; },
      () => { if (cache.get(w.id) === current) cache.delete(w.id); });
    cache.set(w.id, current);
    entry = current;
  }
  // Un service lent (sites Alwaysdata testés un par un, Immich…) ne fait pas attendre l'écran :
  // au-delà de STALE_WAIT_MS, la réponse précédente, si elle est récente, est renvoyée.
  if (!entry.value && entry.last && Date.now() - entry.last.t < Math.max(ttl * 5, STALE_MS)) return orStale(entry.promise, entry.last.value);
  return entry.promise;
}

// Réponse d'une forme inattendue (mauvaise URL, autre service, page d'erreur d'un proxy) : l'intégration
// plante sur un .map ou une propriété absente. Au lieu du message brut de Node, en anglais, le code traduit
// unexpected_response ; le détail reste dans le journal du serveur (#173).
async function callFetch(integration, w, widgets) {
  try {
    return await (integration.withWidgets ? integration.fetch(w, widgets) : integration.fetch(w));
  } catch (e) {
    if (e.key || !(e instanceof TypeError || e instanceof RangeError || e instanceof SyntaxError)) throw e;
    console.warn(`[${w.type} ${w.id}] réponse inattendue : ${e.message}`);
    throw fail('unexpected_response', 'Réponse inattendue (vérifie l\'URL)');
  }
}

// Bouton ⟳ : les données à l'instant, jamais une réponse précédente, même récente.
async function refreshWidget(w, widgets) {
  const extra = await INTEGRATIONS[w.type].refresh?.(w, widgets);
  cache.delete(w.id);
  return { ...extra, data: await fetchWidget(w, widgets) };
}

// La promesse si elle aboutit dans STALE_WAIT_MS, sinon `stale` (elle continue en arrière-plan).
function orStale(promise, stale) {
  let timer;
  const wait = new Promise((resolve) => { timer = setTimeout(() => resolve(stale), STALE_WAIT_MS); });
  return Promise.race([promise, wait]).finally(() => clearTimeout(timer));
}

// À appeler quand la config change (URL ou identifiants modifiés).
function resetIntegrations() {
  cache.clear();
  for (const integration of Object.values(INTEGRATIONS)) integration.reset?.();
}

module.exports = { INTEGRATIONS, fetchWidget, refreshWidget, resetIntegrations, request, orStale };
