# Changelog

Toutes les évolutions notables du projet. Format inspiré de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/), versions selon [SemVer](https://semver.org/lang/fr/).

## [Non publié]

### Ajouté
- Widget **Melissae** (honeypot, version 2.12 ou plus) : attaquants des dernières 24 h, malveillants et suspects, les plus dangereux avec leur score, les services visés et leur opérateur, et campagnes actives. Blocs au choix. Connexion par jeton de lecture révocable, sans compte ni mot de passe. « M’alerter » : notification quand Melissae ne répond plus. Un visiteur non connecté ne voit que les nombres. Certificat auto-signé à une adresse publique : une case du widget permet de l’accepter, pour lui seul (#105).

## [0.33.0] - 2026-11-18

### Modifié
- Image Docker : le serveur démarre en root le temps de rendre `data/` à l’utilisateur `node` (uid 1000), puis abandonne ses droits. Le dossier existant est repris automatiquement, et l’accès au socket Docker est conservé. `RUN_AS=` (vide) dans `compose.yaml` garde l’ancien fonctionnement en root (#178).
- `TRUST_PROXY` accepte `true`, `false`, un nombre de proxys ou une liste d’adresses. Une valeur invalide arrête le démarrage avec un message clair au lieu d’être ignorée (#168).

### Corrigé
- Recherche : chaque lettre tapée reconstruisait tous les widgets, rechargeait les miniatures et perdait le défilement (#167).
- Cartes de stats (Disque…) : le focus clavier sautait toutes les 5 s, et les cartes n’étaient plus atteignables au clavier après un rendu (#162).
- Lecteurs d’écran : les boutons ✎ ✕ ‹ › des tuiles et catégories ont un nom (#165).
- Interface en anglais : les exemples des notifications et le nom du calendrier restaient en français (#170).
- Agent en vue 3D : ouvrir son formulaire remplaçait la maquette par la vue classique (#159).
- Carte CPU : plusieurs visiteurs à la fois faussaient la mesure (#164).
- Limite de connexion : une adresse IPv6 pouvait la contourner en changeant d’adresse dans son /64, et la table des essais n’avait pas de taille maximale (#160).
- Un service qui répond n’importe quoi affiche « réponse inattendue » au lieu d’une erreur JavaScript brute (#173).

### Interne
- Nouveaux tests des garanties d’accès : `REQUIRE_LOGIN`, connexion et sa limite, déconnexion après redémarrage, conflit d’enregistrement, actions Docker (#172).
- Tests : faux services vraiment prêts avant de commencer, faux Docker propre aux tests, dossiers temporaires supprimés (#169, #171, #174).
- `dev/real-services.sh` : ports sur `127.0.0.1` seulement, conteneurs et configuration supprimés à la fin (#177).
- `agent/README.md` : le jeton du service systemd est dans un fichier lisible par root seul (#176).

## [0.32.2] - 2026-11-17

### Corrigé
- Un flux RSS ou un agenda piégé pouvait figer tout le dashboard pendant de longues secondes (#147). Un agenda avec des années d’historique se lit maintenant dix fois plus vite (#163).
- Mode édition ouvert avec une session expirée : les noms d’utilisateur des widgets étaient effacés à l’enregistrement. La connexion est maintenant demandée avant d’éditer (#145).
- « Nouveau jeton » (Agent, Sauvegardes) était annulé sans prévenir quand on rouvrait le formulaire du widget (#148).
- Importer la configuration d’une autre version (widget d’un type inconnu, catégorie sans tuiles) cassait le mode édition sans message (#150).
- Chiffres des widgets : un chiffre masqué ou un seuil réglé en français n’était pas appliqué en anglais, pour huit libellés partagés entre widgets (#154).

### Sécurité
- `.env.example` ne contient plus de mot de passe d’exemple : sans vrai mot de passe, le conteneur refuse de démarrer. Un `.env` copié avec l’ancien exemple (« change-moi ») est signalé (#158).
- Actions GitHub fixées par l’empreinte de leur commit (#161) ; vérifications de la CI renforcées (#156).

## [0.32.1] - 2026-11-17

### Corrigé
- Configuration : un enregistrement refusé (une tuile à l’adresse invalide…) pouvait effacer la clé API d’un widget dont on venait de changer le type (#144).
- Alertes « M’alerter » : une erreur passagère d’un widget faisait oublier l’alerte en cours, et le retour à la normale n’était jamais notifié (#149).
- Alertes Uptime Kuma et Nginx Proxy Manager : toutes les sondes et tous les certificats sont surveillés, pas seulement les 25 et 8 affichés. Une panne au-delà n’était jamais signalée (#157).
- Calendrier : une adresse d’agenda invalide n’apparaît plus dans le message d’erreur, visible des visiteurs (#152). Les adresses `webcal://` (iCloud, Nextcloud, Outlook) sont acceptées (#175).
- Panneau Docker : arrêter ou redémarrer un conteneur lent affichait « timeout » alors que l’action réussissait. Les actions attendent maintenant la réponse de Docker, et ses erreurs sont traduites (#146).

## [0.32.0] - 2026-11-17

### Corrigé
- Agent : au démarrage, ou après une recherche de mises à jour, deux envois trop rapprochés faisaient refuser l'un d'eux. Le journal affichait alors « Envoi impossible : HTTP 429 » puis « Envoi rétabli ». Les envois partent maintenant un par un, espacés de 2,5 s au moins.
- Agent : deux agents avec le même identifiant (machine clonée, agent lancé deux fois) se renvoyaient sans fin la demande ouverte au dashboard, plusieurs milliers de requêtes par seconde. Ils ralentissent maintenant, et le journal de l’agent explique le problème (#151).
- Connexion HTTPS à un nom qui répond en IPv6 puis en IPv4 (comme `localhost`) : l’IPv4 est de nouveau essayée quand l’IPv6 ne répond pas.
- `data/config.json`, qui contient les clés API, n’est plus lisible que par le service ; un fichier existant est corrigé au démarrage (#153).
- Visiteurs non connectés : les réglages internes des widgets (adresses des flux, requêtes Loki, indexer Wazuh, entités Home Assistant, API personnalisée) ne leur sont plus envoyés (#155), ni les machines et le détail des alertes Wazuh, dont ils voient seulement les nombres (#166).

### Sécurité
- Les requêtes qui modifient le dashboard (enregistrement, actions Docker, image de fond…) ne sont acceptées que depuis la page du dashboard elle-même, d’après ce qu’indique le navigateur. Les scripts (curl, agent) ne sont pas concernés.
- Certificats HTTPS vérifiés pour les services à une adresse publique, qui reçoivent souvent une clé (Alwaysdata, agendas, API personnalisée…). Les services du réseau local, de Tailscale ou de la machine ne sont pas vérifiés : leurs certificats auto-signés marchent toujours. `INSECURE_TLS=true` désactive toute vérification.

### Modifié
- Agent plus léger : environ 10 Mo de mémoire en moins (requêtes sans `fetch`, qui charge à lui seul une bibliothèque entière) et presque trois fois moins de CPU. La liste des paquets et des images à mettre à jour n'est plus renvoyée à chaque envoi, seulement quand elle change. Relancer la commande d'installation de l'agent applique ces changements.

## [0.31.1] - 2026-11-13

### Corrigé
- Widget Mises à jour : « listes de paquets trop vieilles » sur une machine où le rafraîchissement quotidien d’apt était désactivé. La commande d’installation de l’agent ne l’activait pas dès que la config apt mentionnait le réglage, même à « 0 ». Elle l’active maintenant, rafraîchit les listes tout de suite et prévient si les tâches périodiques d’apt ne tournent pas (`apt-daily.timer`). Relancer la commande d’installation de l’agent applique la correction.
- Le message du widget donne la commande à lancer (`sudo apt update`) au lieu de renvoyer à la documentation.

## [0.31.0] - 2026-11-07

### Ajouté
- Vue 3D : grande jauge de température, avec un mot selon la chaleur (au frais, tiède, chaud, brûlant).

### Modifié
- Vue 3D : le CPU, la mémoire, la carte SD et le réseau s'affichent dans des anneaux avec une icône, à la place des barres. Les couleurs restent celles du tableau.

## [0.30.1] - 2026-11-07

### Modifié
- Vue 3D plus détaillée et plus grande : ouvertures des ports, broches GPIO, pistes et composants du circuit, métal et ombre au sol.

### Corrigé
- Courbe réseau : avec une couleur d’accent verte, Reçu et Envoyé avaient la même couleur.

## [0.30.0] - 2026-11-07

### Ajouté
- **Vue 3D pour un Raspberry Pi** : une option du widget Agent affiche une maquette de la carte, à faire tourner à la souris ou au doigt, animée par les vraies valeurs : le SoC chauffe, les voyants suivent le CPU et le réseau, et chaque valeur est reliée à son composant. En CSS 3D, sans nouvelle dépendance.
- Widget Agent : le débit réseau en direct dans ses données.

## [0.29.1] - 2026-11-07

### Corrigé
- Estimation « disque plein » : un saut ponctuel, comme une mise à jour ou une sauvegarde, était prolongé et annonçait à tort un disque plein dans quelques semaines. L’estimation demande maintenant au moins 3 jours d’écarts et une croissance la plupart des jours, et utilise la croissance quotidienne médiane. Trouvé sur un vrai serveur.

## [0.29.0] - 2026-11-07

### Ajouté
- **Courbes d’historique** (#136) : CPU, mémoire, disque et réseau sur 24 h et 7 jours, avec la valeur sous le pointeur. Un clic sur une carte de stats ouvre celles de la machine du dashboard, dont les cartes ont aussi une mini-courbe ; un bouton les ouvre sur les widgets Agent et sur chaque nœud, VM, LXC et stockage de Proxmox VE. Une panne se voit comme un trou.
- **Estimation « disque plein »** : quand un disque se remplit régulièrement depuis au moins 2 jours, le nombre de jours restants à ce rythme.
- L’historique du dashboard et des agents tient dans `data/history.json`, sans base de données ; Proxmox garde le sien, lu à la demande. Pour la courbe du réseau, relance la commande d’installation des agents.

### Modifié
- README et site refaits pour présenter le projet : atouts, 40 widgets par famille, roadmap courte et captures à jour. Le détail passe dans `docs/GUIDE.md` et `docs/WIDGETS.md`, avec les widgets qui manquaient en anglais. L’anglais devient la langue par défaut de la documentation : la version française est dans les fichiers `.fr.md`.

## [0.28.0] - 2026-11-05

### Ajouté
- **Favoris** (#93) : une catégorie peut s’afficher en liens compacts, avec l’icône et le nom, ou les icônes seules. Pas de statut ni de notification ; la recherche les trouve aussi. Réglage : modifier la catégorie > Affichage.
- **Chiffres au choix et seuils de couleur** (#96) : le formulaire d’un widget à blocs de chiffres liste ceux qu’il affiche. On peut en masquer et choisir à partir de quelle valeur ils passent en orange ou en rouge.
- **Couleur d’accent et image de fond** (#95) : six couleurs, et une image par adresse ou par fichier envoyé, avec sa visibilité et le flou des cartes. Mode édition > Affichage.
- **Application installable** (#95) : un manifeste et des icônes, pour ajouter le dashboard à l’écran d’accueil d’un téléphone.

## [0.27.2] - 2026-11-05

### Corrigé
- Mode édition : un widget glissé sur une catégorie n’y était pas rangé, il se plaçait seulement avant ou après elle. Impossible, du coup, de mettre un widget dans une catégorie qui n’en avait encore aucun sans passer par le menu. Déposé sur une catégorie (ses tuiles ou ses widgets), il y est maintenant rangé, à la fin ; déposé sur son titre, il se place toujours avant ou après elle.

### Modifié
- Code du serveur réorganisé : `config.js` (validation de la config) et `system.js` (CPU, mémoire, disques, Docker) sortis de `server.js`, doublons retirés côté serveur et interface. Aucun changement de comportement.

## [0.27.1] - 2026-11-05

### Corrigé
- Bouton ⟳ du widget Mises à jour : sur une machine où la recherche est très rapide, le résultat était refusé et n’arrivait qu’à l’envoi suivant de l’agent, jusqu’à 30 secondes plus tard. Relancer la commande d’installation de l’agent applique la correction. Trouvé sur un vrai serveur.

## [0.27.0] - 2026-11-05

### Corrigé
- La page remontait toute seule toutes les 30 secondes : la mise à jour du statut des tuiles reconstruisait tout le tableau. Seules les tuiles sont maintenant mises à jour : la page reste où elle est, et les widgets gardent leur défilement et ce qui est déplié.

### Ajouté
- **Bouton ⟳ sur chaque widget**, pour l'admin connecté : les données à l'instant, sans cache. Un agent répond tout de suite grâce à une connexion qu'il garde ouverte vers le dashboard (aucun port à ouvrir) ; relancer sa commande d'installation le met à niveau, sinon le widget indique qu'il n'a pas répondu. Le widget Mises à jour relance la recherche sur chaque machine, une fois par minute au plus.

## [0.26.0] - 2026-11-05

### Ajouté
- **Widgets dans les catégories** : en mode édition, le menu de chaque widget le range dans une catégorie, sous ses tuiles. Il se replie avec elle et suit son onglet. Une catégorie peut ne contenir que des widgets. Si elle est supprimée, ses widgets reviennent dans la grille.
- Widget **Spotify** : ce qui joue en ce moment (titre, pochette, progression, appareil) et les dernières écoutes, cachées aux visiteurs non connectés. Il faut une application Spotify, dont le propriétaire a Premium (règle de Spotify depuis 2026). La connexion du compte se fait dans le formulaire du widget, et est à refaire tous les 6 mois : le widget prévient 14 jours avant (#128).

## [0.25.1] - 2026-11-05

### Corrigé
- Widget Sauvegardes Proxmox : avec un jeton en lecture seule, des machines bien sauvegardées pouvaient apparaître comme non sauvegardées. La liste vient maintenant de Proxmox : les machines dans aucune sauvegarde planifiée. Trouvé sur un vrai Proxmox (#125).

## [0.25.0] - 2026-11-04

### Ajouté
- Widget **Loki / Grafana** : volume de logs et nombre d’erreurs des dernières 24 h, sources les plus bavardes et dernières lignes d’erreur (réservées aux admins). Directement sur Loki, ou à travers Grafana avec un jeton de compte de service. Sélecteur LogQL facultatif.
- Widget **Authelia** : connexions réussies, refusées et bloquées, double authentification, accès autorisés et refusés, lus dans ses métriques Prometheus (compteurs depuis son démarrage). Authelia ne publie pas le nombre de sessions actives.
- Widget **Watchtower** : conteneurs vérifiés, à mettre à jour et en échec lors du dernier passage. Ses métriques ne donnent pas les noms : le widget Mises à jour les montre.
- Widget **Sauvegardes Proxmox** : dernière sauvegarde (date, succès ou échec), taille et date par machine, machines sans sauvegarde, stockages, prochaine sauvegarde. « M’alerter » en cas d’échec.
- Widget **Sauvegarde par script** : un script maison (rsync vers un disque USB…) envoie son résultat au dashboard : date, taille, succès ou échec, 10 derniers résultats, gardés sur disque. « M’alerter » en cas d’échec ou de retard.
- CI : ces intégrations sont vérifiées contre les vrais Loki, Authelia et Watchtower (#125).

## [0.24.0] - 2026-11-04

### Ajouté
- **Agent en une commande** : le formulaire du widget Agent donne une commande qui installe tout (Node.js si besoin, script, service systemd sans droits), sur la machine ou dans un conteneur LXC depuis le shell Proxmox. La relancer met à jour l’agent ; `--uninstall` le retire. Le jeton est gardé dans un fichier lisible par root seul (#122).

### Corrigé
- Widget Mises à jour : une machine dont l’agent venait de démarrer affichait « agent à mettre à jour » pendant sa première recherche. Elle affiche maintenant « recherche en cours… », et le résultat part dès qu’il est prêt (#122).

## [0.23.0] - 2026-11-04

### Ajouté
- Widget **Mises à jour** : le nombre de mises à jour en attente, en badge cliquable, avec le détail par machine : paquets apt (ceux de sécurité d’abord) et images Docker dont le tag a changé sur le registre. Il suit le serveur du dashboard et toutes les machines avec un widget Agent, qui recherchent toutes les 6 heures (`AGENT_UPDATES`). Affichage seulement : rien n’est installé. Les visiteurs non connectés ne voient que les nombres. Il faut relancer les agents déjà installés avec la nouvelle version du script (#122).

## [0.22.0] - 2026-10-31

### Ajouté
- **Onglets** : plusieurs pages dans le même dashboard (ex. « Maison », « Serveur », « Médias »), sous la barre du haut. En mode édition, « + Onglet » en crée un ; chaque widget et chaque catégorie choisit son onglet, ou « Tous les onglets ». Renommer, réordonner et supprimer un onglet (son contenu s’affiche alors partout). Lien direct vers un onglet (`#medias`), dernier onglet ouvert mémorisé, flèches du clavier. La recherche parcourt tous les onglets. Sans onglet créé, rien ne change (#92).
- **Catégories repliables** d’un clic sur leur titre, état mémorisé dans le navigateur ; option « Repliée par défaut » et icône facultative à côté du nom, dans la nouvelle fenêtre de réglages de la catégorie (#92).

## [0.21.0] - 2026-10-31

### Ajouté
- **Version du dashboard** en haut de la page, à côté du nom du serveur, pour l’admin connecté. Quand une release plus récente existe, elle est signalée avec un lien vers ses nouveautés. GitHub est interrogé au plus toutes les 12 h ; `UPDATE_CHECK=false` désactive cette vérification (#112).

### Corrigé
- Widget Wazuh : avec l’adresse de l’interface web de Wazuh (port 443) au lieu de celle de l’API (port 55000), le widget affichait « Erreur HTTP 404 ». Il indique maintenant quelle adresse utiliser ; de même pour une mauvaise adresse d’indexer (#103).

## [0.20.0] - 2026-10-31

### Ajouté
- Widget **Wazuh** : agents actifs, déconnectés (avec leur dernier contact) et jamais connectés, version du manager. Facultatif : avec l’indexer (OpenSearch), les alertes de sécurité des 24 h par gravité (critiques, élevées, faibles) et les dernières alertes importantes. « M’alerter » : notification quand un agent se déconnecte, et en cas d’alerte critique (niveau 12 ou plus) dans les 24 h (#103).
- Widget **Traefik** : nombre de routeurs, services et middlewares, ceux en erreur ou en alerte, points d’entrée et version. API protégée par basicAuth acceptée. « M’alerter » : notification quand un routeur HTTP passe en erreur, puis à son retour (#104).

## [0.19.1] - 2026-10-31

### Corrigé
- Ping ICMP des tuiles dans un conteneur LXC non privilégié : la commande `ping` y était refusée au compte du service. Le service systemd reçoit maintenant le seul droit `CAP_NET_RAW` (installation sans Docker et script Proxmox). Relancer l’installation pour l’appliquer (#94).

## [0.19.0] - 2026-10-31

### Ajouté
- **Vérification du statut des tuiles** : pour chaque tuile, la même adresse (par défaut), une autre adresse (ex. l’adresse interne d’un service derrière une authentification), un ping (ICMP, ou connexion TCP avec `hôte:port`) ou aucune (simple lien, sans pastille ni notification). Dans **Affichage**, le statut s’affiche en pastille seule, avec le temps de réponse (« 42 ms ») ou en texte (« En ligne / Hors ligne »). Les notifications suivent la même vérification. Idée reprise de Homepage (#94).

## [0.18.1] - 2026-10-31

### Corrigé
- Widget CrowdSec : la connexion du compte machine était refusée (« Identifiants refusés ») avec le bon mot de passe. CrowdSec refuse une connexion dont le User-Agent n’a pas la forme `nom/version` ; le dashboard n’en envoyait pas. Il s’annonce maintenant `server-dashboard/<version>` auprès de tous les services. Trouvé en installant CrowdSec devant Immich (#105).

## [0.18.0] - 2026-10-31

### Ajouté
- Widget **CrowdSec** : les attaques détectées sur le serveur dans les dernières 24 h (adresse, pays, opérateur, scénario), les pays et scénarios les plus actifs, et les adresses bannies. Compte machine pour le détail, ou clé de bouncer en lecture seule pour les seuls bannissements. La liste communautaire (CAPI) et le mode simulation ne comptent pas. « M’alerter » : notification au-delà de 50 attaques en 24 h, puis au retour à la normale. Première étape de #105.

## [0.17.0] - 2026-10-31

### Ajouté
- Widget **Speedtest Tracker** : dernier test (débit descendant, montant, ping), moyenne des 7 derniers jours et barres des 12 derniers tests. API v1 avec un jeton, ou ancienne API publique sans jeton (#100).
- Widget **Scrutiny** : santé SMART des disques (sains, en échec en premier) avec modèle, capacité, température et heures de fonctionnement. « M’alerter » : notification quand un disque passe en mauvaise santé, puis quand il redevient sain. Scrutiny et Proxmox Backup Server ajoutés au catalogue d’applications (#99).
- Widget **Proxmox Backup Server** : sauvegardes réussies et en échec des dernières 24 h (avec le message d’erreur), occupation des datastores, CPU et RAM. Jeton d’API en lecture seule (rôle Audit). « M’alerter » : notification quand une tâche échoue ou qu’un datastore dépasse 90 %, puis au retour à la normale (#97).
- Widgets **Lidarr** et **Readarr** (albums et livres à venir, file d’attente, comme Sonarr / Radarr), **Prowlarr** (indexeurs actifs, en pause après des échecs, requêtes et téléchargements récupérés) et **Bazarr** (épisodes et films sans sous-titres, fournisseurs en pause). Faux services et tests (#98).
- **Recherche rapide étendue** : commencer à taper n’importe où ouvre la recherche (pas en mode édition, ni Espace qui fait défiler la page). Sous le champ, des suggestions au clavier (flèches, Entrée) ou à la souris : les tuiles trouvées, « Ouvrir … » quand le texte ressemble à une adresse (`nas.maison`, `192.168.1.10:8096`), et une recherche web. Moteur réglable dans Affichage : DuckDuckGo (par défaut), Google, Bing, Brave, Qwant, Ecosia, une adresse personnalisée (`%s`) ou aucun. Idée reprise de Homepage (#91).
- Widget **API personnalisée** : n’importe quelle API JSON. On choisit jusqu’à 12 valeurs par leur chemin dans la réponse (`data.users.count`, `items.0.name`, `liste.length`), avec un libellé et un format (texte, nombre, pourcentage, octets, débit, date) ; 4 valeurs ou moins en blocs de chiffres, au-delà en liste. Authentification facultative par en-tête ou en Basic, gardée sur le serveur. Idée reprise de Homepage (#90).
- **Tuile liée à une VM, un LXC ou un conteneur** : dans le formulaire d’une application, « Lier à » propose les VM et LXC des widgets Proxmox VE enregistrés et les conteneurs du panneau Docker. La tuile affiche alors leur CPU et leur RAM (en orange ou rouge au-delà de 70 % et 90 %), « à l’arrêt » ou « introuvable ». Le lien réutilise la connexion du widget Proxmox ou le socket Docker : aucun nouveau secret. Idée reprise de Homepage (#89).

### Sécurité
- Dépendance `qs` mise à jour (6.16.1 → 6.17.1).

## [0.16.1] - 2026-10-29

### Sécurité
- Script Proxmox (community-scripts) : `~/server-dashboard.creds`, qui contient le mot de passe admin, n’est plus lisible que par root (il était lisible par tous les utilisateurs du conteneur). Trouvé en testant le script sur un vrai Proxmox VE 9.1 : création du conteneur et commande `update` fonctionnent (#69).

## [0.16.0] - 2026-10-29

### Ajouté
- Widget **Calendrier** : les événements des 7 prochains jours (10 au plus) d’un ou plusieurs agendas iCal (Nextcloud, Google Agenda, Proton, Radicale…), groupés par jour, avec une couleur par agenda. Récurrences (quotidiennes, hebdomadaires, mensuelles, annuelles), exceptions et occurrences déplacées gérées, sans dépendance. Les adresses `.ics`, secrètes, restent sur le serveur ; identifiant et mot de passe facultatifs pour un agenda protégé (#72).

### Modifié
- Les clés et mots de passe des widgets peuvent faire jusqu’à 2 000 caractères (plusieurs adresses d’agenda).

## [0.15.0] - 2026-10-29

### Ajouté
- **Alertes des widgets** (case « M’alerter ») étendues : disque à plus de 90 % (Proxmox, Glances, Agent), machine Glances ou Agent hors ligne, certificat Nginx Proxy Manager qui expire dans 7 jours ou moins, sonde Uptime Kuma hors ligne, caméra Frigate coupée. Messages adaptés aux disques et aux certificats, une notification par changement, rien au démarrage (#71).
- Widget **Flux RSS / Atom** : les 10 derniers articles d’un ou plusieurs flux, mélangés par date, lus par le serveur sans dépendance. Titres en texte brut, seuls les liens http(s) sont gardés (#73).

### Modifié
- `docker-compose.yml` devient **`compose.yaml`**, le nom recommandé par Docker. Une installation existante n’a rien à changer ; les nouvelles commandes d’installation téléchargent `compose.yaml` (#78).
- Nouvelles captures d’écran, en anglais pour le README anglais et le site `/en/` (#79).

## [0.14.0] - 2026-10-29

### Ajouté
- **Alertes du widget Proxmox** : case « M’alerter » (décochée par défaut). Les notifications préviennent quand le nœud, une VM ou un conteneur LXC s’arrête, puis quand il redémarre, comme pour les tuiles. Avant, seules les tuiles étaient surveillées : arrêter un conteneur sans interface web (ex. un connecteur Twingate) ne prévenait personne. Première étape de #71.

## [0.13.2] - 2026-10-29

### Corrigé
- Dashboard plus réactif : quand les statuts des tuiles ou les données d’un widget ont expiré, le serveur renvoie les précédentes au bout de 300 ms au lieu d’attendre le service le plus lent (jusqu’à 5 s pour les pastilles, 2 à 3 s pour le widget Alwaysdata). Les nouvelles valeurs arrivent au rafraîchissement suivant. Les notifications attendent toujours des statuts frais.

## [0.13.1] - 2026-10-29

### Corrigé
- Widget Alwaysdata : un jeton limité à certaines adresses IP affiche un message clair (ajouter les adresses IPv4 et IPv6 du serveur du dashboard dans Alwaysdata, ou retirer la restriction) au lieu de « Authentification refusée ». Les adresses des sites s’affichent sans la barre oblique finale.

## [0.13.0] - 2026-10-29

### Ajouté
- Widget **Alwaysdata** : les sites d’un compte d’hébergement Alwaysdata, avec leur état. L’API ne donnant que la liste des sites et leurs adresses, le dashboard teste lui-même la première adresse de chacun (HTTPS, sinon HTTP) : en ligne avec le temps de réponse, ou en panne avec le code HTTP. Jeton d’API, compte facultatif. Faux Alwaysdata dans `npm run mocks` (#80).

## [0.12.0] - 2026-10-29

### Ajouté
- Widget **GoAccess** : visiteurs uniques d’un site (total, aujourd’hui et 7 derniers jours), requêtes et trafic, lus dans un rapport JSON de GoAccess, sans clé. La doc explique comment produire un rapport limité au panneau des visiteurs, qui ne contient aucune adresse IP. Faux GoAccess dans `npm run mocks`.

## [0.11.0] - 2026-10-29

### Ajouté
- Widget **Immich** : si un compteur de téléchargements `dl-stats` répond sur la même adresse (`/dl-stats/api/…`, même clé administrateur), le widget affiche aussi le nombre de téléchargements, de photos téléchargées et de visiteurs. Seuls les totaux sont lus : les noms et e-mails des visiteurs restent dans dl-stats. Sans dl-stats, rien ne change.

## [0.10.0] - 2026-10-29

### Ajouté
- **Redimensionner en hauteur** : la poignée en bas à droite règle maintenant la largeur **et** la hauteur des widgets et des catégories. Le contenu qui dépasse défile à l’intérieur, l’en-tête reste visible. Revenir près de la hauteur du contenu, ou double-cliquer sur la poignée, rétablit la hauteur automatique (#75).

## [0.9.1] - 2026-10-29

### Corrigé
- Site du projet : un visiteur francophone était toujours redirigé vers la version anglaise, à cause d’un caractère de contrôle invisible dans le test de la langue (depuis la 0.6.1). La CI refuse maintenant tout caractère de ce genre dans le dépôt.
- Widgets étroits (largeur par défaut, tablette) : les chiffres et leurs libellés n’étaient plus coupés (« 63 … », « CRITI… ») : deux chiffres par ligne quand la place manque, libellés sur deux lignes. Dans Proxmox et Pulse, la charge d’une VM passe sous son nom au lieu de le masquer.
- Widget Agent : l’attente du premier envoi n’est plus affichée en rouge comme une panne.

## [0.9.0] - 2026-10-29

### Ajouté
- Widget **GitHub** : on connecte un dépôt (`propriétaire/dépôt` ou son adresse) pour suivre sa dernière version, les commits non publiés depuis, la pré-release en cours, le dernier commit, les issues et les pull requests ouvertes (avec leurs labels et les brouillons). Blocs au choix, comme pour Pulse. Jeton facultatif, obligatoire pour un dépôt privé. Pour ménager la limite de GitHub (60 requêtes par heure sans jeton) : rafraîchissement toutes les 15 min sans jeton, requêtes conditionnelles (ETag, gratuites avec un jeton quand rien n’a changé), requêtes partagées entre widgets du même dépôt, et plus aucune requête jusqu’à l’heure de reprise une fois la limite atteinte. Le widget garde alors ses dernières données avec un avertissement, au lieu d’une erreur. GitHub Enterprise pris en charge. Faux GitHub dans `npm run mocks` (#63).
- Widget **Uptime Kuma** : les sondes d’une page de statut (publique, sans clé), celles en panne en premier avec leur message d’erreur, le temps de réponse et la disponibilité sur 24 h. On peut coller directement l’adresse de la page (`http://IP:3001/status/maison`). Faux Uptime Kuma dans `npm run mocks` (#64).
- Widget **Agent** : pour une machine derrière un NAT ou sans port ouvert, un petit script (`agent/server-dashboard-agent.js`, Node.js 18.15+, sans dépendance, Linux, macOS et Windows) envoie lui-même CPU, mémoire, disques, température et uptime toutes les 30 s. Le jeton est créé par le dashboard, qui affiche la commande prête à copier ; les valeurs reçues sont vérifiées et bornées ; sans nouvelles depuis 3 envois, le widget l’indique avec les dernières valeurs (#7).
- Widget **Glances** : superviser d’autres machines (PC, Raspberry Pi, NAS, 2e serveur…) sur le même dashboard, un widget par machine. CPU et charge, mémoire, disques, température la plus haute et uptime, avec les mêmes couleurs de saturation que les stats du serveur ; une machine éteinte ou hors du réseau est clairement signalée. API v4 ou v3 de Glances détectée, mot de passe facultatif. Faux Glances (deux machines) dans `npm run mocks` (#7).
- Widget **Frigate** : caméras en ligne (images par seconde et détection), vitesse du détecteur et derniers événements avec leur miniature et le nom reconnu (visage, plaque). Les miniatures passent par le dashboard (`/api/widgets/:id/thumbnail/:événement`) et respectent `REQUIRE_LOGIN` : Frigate n’est jamais exposé au navigateur. Port 5000 sans authentification, ou 8971 avec un compte Frigate (0.14+). Faux Frigate dans `npm run mocks` (#12).
- Widget **Home Assistant** : les entités choisies (une par ligne, 30 au plus) avec leur valeur et leur unité, ou un état traduit selon le type de capteur (porte ouverte, mouvement détecté, fuite d’eau, lumière allumée, présent / absent…) et depuis quand. Une entité supprimée est signalée sans faire échouer le widget. Une requête par entité, plutôt que toutes les entités de la maison. Faux Home Assistant dans `npm run mocks` (#13).
- Widget **Nginx Proxy Manager** : hôtes actifs et désactivés, certificats SSL triés par date d’expiration ; ceux qui expirent dans les 14 jours (ou déjà expirés) sont mis en évidence. Le jeton de connexion est réutilisé et renouvelé tout seul. Faux NPM dans `npm run mocks` (#11).
- **Notifications** (mode édition > Notifications) vers ntfy, Gotify, Discord ou un webhook (POST JSON) quand une application tombe, puis quand elle revient. Le serveur vérifie les tuiles toutes les minutes, même dashboard fermé ; une application n’est déclarée hors ligne qu’après deux échecs de suite, une seule notification par changement, aucune au démarrage. Bouton « Envoyer un test ». L’URL et le jeton restent sur le serveur (#65).
- **Sauvegarde de la configuration** (mode édition > Sauvegarde) : export en un fichier JSON, sans les secrets par défaut (partageable), ou avec les clés API et mots de passe pour une vraie sauvegarde ; import d’un fichier exporté ou d’un `data/config.json`, qui remplace le brouillon sans rien écrire avant « Enregistrer ». Les widgets déjà présents gardent leurs secrets si le fichier n’en contient pas (#66).
- **Catalogue d’applications connues** dans « Nouvelle application » : taper « jelly » propose Jellyfin, et le choisir remplit le nom, l’icône, la description et l’URL avec le port par défaut. L’adresse est présélectionnée : il ne reste qu’à taper l’IP. 50 applications pour commencer (Jellyfin, *arr, Immich, Home Assistant, Proxmox…), dans `public/catalog.js` (#14).
- **Taille des tuiles** (mode édition > Affichage) : compacte (icône et nom, plus de tuiles par ligne), normale ou grande (grande icône, description sur deux lignes). Le choix est enregistré dans la configuration (#6).
- **Brouillon des scripts Proxmox VE** pour community-scripts (`packaging/proxmox/`) : création du conteneur LXC, installation sans Docker (service systemd, utilisateur dédié, mot de passe généré) et mise à jour qui garde la config. Le script d’installation est testé par la CI ; reste à tester `ct/` sur un vrai Proxmox (#15).

### Modifié
- Faux **Plex** dans `npm run mocks` (il répond en XML sauf si on demande du JSON, comme le vrai) et tests du widget : tous les widgets sont maintenant testés (#67).
- **Un fichier par intégration** : `integrations/<service>.js` côté serveur, `public/widgets/<service>.js` côté interface et `dev/mocks/<service>.js` pour les faux services. Ajouter un widget ne touche plus les fichiers des autres, et les contributions ne se marchent plus dessus (voir « Ajouter un widget » dans CONTRIBUTING.md) (#48).
- `check-i18n` (CI) : une clé de traduction est vérifiée où qu'elle soit écrite dans `app.js`, même dans une condition (`t(cond ? 'clé.a' : 'clé.b')`), et les pluriels `tp()` sont vérifiés dans leurs deux formes (#46).
- Vérification des **noms d’icônes** (catalogue et widgets) sur dashboardicons.com : `node dev/check-icons.js`, lancé par un workflow à part à chaque modification et chaque semaine.
- **Tests automatiques des widgets** (`npm test`, lancé par la CI) : avec les faux services, un widget de chaque type est vérifié, ainsi que les principaux cas d’erreur (code traduit) et l’absence de tout secret dans `/api/config`. Uniquement `node:test`, sans dépendance (#45).
- La configuration est gardée en mémoire au lieu d’être relue et analysée à chaque requête (stats toutes les 5 s, chaque widget…). Une modification à la main de `data/config.json` est toujours prise en compte : le fichier est relu dès que sa date ou sa taille change (#47).

### Corrigé
- Le dashboard ne démarre plus « dans le vide » quand son port est déjà utilisé : il affiche une erreur claire et s’arrête avec le code 1, ce qui permet à systemd de le signaler (avant, il annonçait démarrer puis s’arrêtait avec le code 0).
- La clé API ou le mot de passe d’un widget n’est plus conservé quand on change son type tout en gardant son identifiant (une clé Sonarr ne part plus vers un Radarr).

## [0.8.0] - 2026-10-28

### Ajouté
- **Grille de mise en page** : widgets et catégories partagent une grille de 12 colonnes. En mode édition, on les déplace par glisser-déposer et on règle leur largeur avec la poignée en bas à droite ; la hauteur suit le contenu et les éléments s’emboîtent sans trou. 6 colonnes sur tablette, 1 sur téléphone. Une config existante garde son affichage (widgets en largeur 3, catégories en pleine largeur) (#61).
- **Tout se réorganise par glisser-déposer**, à la souris comme **au doigt** : tuiles, widgets, catégories (par leur titre) et **cartes de stats** du haut, dont l’ordre est enregistré. Les flèches ← → ↑ ↓ du mode édition disparaissent ; au clavier, Tab sélectionne un élément et les flèches le déplacent (#60, #2).
- **Popup d’enregistrement** en bas de l’écran dès qu’une modification n’est pas enregistrée (Annuler / Enregistrer), à la place du bouton en haut à droite. Raccourci Ctrl / Cmd + S, et confirmation avant de fermer l’onglet, de se déconnecter ou de quitter l’édition avec des modifications en cours (#59).

### Modifié
- **Téléphone** : barre du haut plus compacte (horloge masquée), barre d’édition qui ne reste plus collée en haut et dont les boutons tiennent sur une ligne qui défile au doigt (#2).

## [0.7.0] - 2026-10-27

### Ajouté
- **Thème clair** : suit le thème du système par défaut, bouton ☀️ / 🌙 dans la barre du haut pour forcer l’un ou l’autre (choix mémorisé) (#1).
- **Recherche rapide** dans les tuiles : touche `/`, filtre sur le nom, la description et la catégorie (sans accents ni majuscules), Entrée ouvre la première tuile, Échap vide le champ (#5).
- Widget **Météo** : température actuelle, ressenti, vent et prévisions sur 5 jours avec [Open-Meteo](https://open-meteo.com) (gratuit, sans clé API). Le lieu est un nom de ville ou des coordonnées ; une instance Open-Meteo auto-hébergée peut être utilisée. Faux Open-Meteo dans `npm run mocks` (#3).
- Widget **Immich** : nombre de photos et de vidéos, stockage utilisé et détail par utilisateur (avec la jauge du quota s’il y en a un). Message clair si la clé n’est pas celle d’un administrateur. Faux Immich dans `npm run mocks` (#10).
- Widgets **Pi-hole** (v6) et **AdGuard Home** : requêtes DNS, requêtes bloquées et pourcentage, état de la protection et pause en cours ; domaines bloqués et clients actifs (Pi-hole), temps de réponse moyen (AdGuard). La session Pi-hole est réutilisée et fermée quand la config change, pour ne pas épuiser les places limitées de son API. Faux Pi-hole et AdGuard dans `npm run mocks` (#4).
- **Options d’affichage** (mode édition > Affichage) : masquer la barre de recherche (elle s’ouvre quand même avec `/`), le bouton de thème ou le bouton de langue. Sans bouton, le thème suit le système et la langue celle du navigateur.

### Corrigé
- Config : un élément invalide (`null`, texte…) renvoie une erreur « Requête invalide » au lieu de l’erreur JavaScript brute, et un identifiant en double (widget, catégorie, app) est remplacé à l’enregistrement au lieu de mélanger les données (#51, #52). Une installation neuve est aussi protégée contre l’écrasement par un autre onglet dès le premier enregistrement.
- Un widget en erreur réessaie au bout de 30 s, puis 1 min, 2 min… au lieu d’attendre son intervalle normal (jusqu’à 10 min pour la météo) (#54).
- Widget Météo avec une instance Open-Meteo auto-hébergée : un nom de ville fonctionne (la ville est cherchée sur le service public de géocodage quand l’instance ne le propose pas) (#53).
- Un mot de passe ou une clé API enregistré peut être effacé : case « Effacer » sous le champ (utile pour Pi-hole, AdGuard ou qBittorrent sans mot de passe). Avant, un champ vide voulait toujours dire « inchangé » (#42).
- `install.sh` : un mot de passe contenant des guillemets, une apostrophe, un antislash, un dollar ou un accent grave (ou des espaces en début ou fin) est refusé avec un message clair, avant toute installation, au lieu d’être enregistré modifié (#44).
- Widget Météo : les coordonnées avec une virgule décimale (`47,21 ; -1,55`) sont reconnues au lieu d’être cherchées comme un nom de ville (#43).

### Sécurité
- Une session fermée avec « Déconnexion » reste fermée après un redémarrage du dashboard (les sessions fermées sont maintenant enregistrées dans `data/.revoked-sessions.json`). Avant, son cookie redevenait valide jusqu’à son expiration.
- Les réponses des services sont limitées à 10 Mo et à 20 s au total. Une URL de widget pointant vers un gros fichier faisait planter tout le dashboard, et un service très lent pouvait bloquer une requête indéfiniment.

## [0.6.1] - 2026-10-26

### Ajouté
- **Site du projet en anglais** (`/en/`) : bouton FR / EN, redirection automatique selon la langue du navigateur, roadmap dans les deux langues (#35).

### Modifié
- Image Docker basée sur **Node.js 26** (au lieu de 22) (#17).
- CI : `actions/setup-node` v7 (#16).

## [0.6.0] - 2026-10-26

### Ajouté
- **Interface en anglais** (et toujours en français) : langue détectée depuis le navigateur, bouton EN / FR dans la barre du haut, dates, unités et pluriels adaptés (#29).
- README en anglais (`README.en.md`).

### Modifié
- Le serveur renvoie des codes (données des widgets, erreurs) que l'interface traduit, au lieu de textes en français.

## [0.5.0] - 2026-10-26

### Ajouté
- **Image Docker publiée** sur `ghcr.io/circule-studio/server-dashboard` à chaque version, pour amd64 et arm64 (Raspberry Pi) : installation Docker sans cloner le dépôt ni construire l’image (#28).

### Modifié
- `docker-compose.yml` utilise l’image publiée ; README et site mis à jour (téléchargement des deux fichiers, `docker compose pull` pour mettre à jour).
- Première installation : config vide et **écran d’accueil** en trois étapes, au lieu de tuiles d’exemple qui s’affichaient en rouge (#30).

### Sécurité
- Bandeau d’avertissement pour l’admin connecté tant que le mot de passe par défaut `admin` est utilisé (jamais révélé aux visiteurs).

## [0.4.1] - 2026-10-26

### Corrigé
- Un onglet resté ouvert (ou un autre appareil) ne peut plus écraser la config sans prévenir : l’enregistrement est refusé avec un message, et l’interface propose de recharger la version actuelle (#25).

### Sécurité
- body-parser 2.4.0 (dépendance d’Express). Dependabot vérifie chaque jour toutes les dépendances, indirectes comprises, vers `preprod`.

## [0.4.0] - 2026-10-26

### Ajouté
- Widget **Pulse** : santé (OK / attention / critique / éteints), alertes actives et nœuds / VM / LXC, en blocs au choix. Plusieurs widgets Pulse peuvent être placés librement. Faux Pulse dans `npm run mocks`.

### Corrigé
- Les noms d’utilisateur des widgets (Proxmox, qBittorrent) pouvaient être effacés si la page avait été ouverte avant la connexion puis enregistrée.

### Modifié
- Express 5 et actions/checkout v7 (Dependabot).

## [0.3.0] - 2026-10-25

### Ajouté
- **Plusieurs disques** : bouton « Disques » en mode édition, détection automatique des disques (Windows et Linux), une carte par disque avec un nom personnalisable.
- CI : construction et test de l'image Docker.

### Corrigé
- En local (`npm start` / `npm run dev`), le fichier `.env` est maintenant lu : le mot de passe qu'il contient est bien pris en compte (avant, seul Docker le lisait).

## [0.2.0] - 2026-10-25

### Ajouté
- Widget **Proxmox VE** : CPU, RAM et disque de l’hôte, état des VM et conteneurs LXC, stockages (jeton d’API en lecture seule). Faux Proxmox dans `npm run mocks`.

### Modifié
- `install.sh` : sortie plus propre dans un LXC minimal (pas d’avertissements de locale ni de notice npm).

## [0.1.0] - 2026-10-25

Première version publique.

### Ajouté
- Tuiles d'applications par catégories, avec icônes et statut en ligne / hors ligne vérifié côté serveur.
- Stats du serveur : CPU, mémoire, disque, uptime.
- Panneau Docker : liste des conteneurs, démarrage / arrêt / redémarrage. Masqué automatiquement quand Docker n'est pas installé.
- Widgets Jellyfin, Plex, qBittorrent, Sonarr et Radarr. Les clés API restent côté serveur.
- Mode édition protégé par mot de passe : ajout et modification des apps, widgets et catégories, réorganisation par glisser-déposer (tuiles et widgets).
- Installation avec Docker (`docker compose`) ou **sans Docker** via `packaging/install.sh` : service systemd, mise à jour et désinstallation avec le même script.
- Option `REQUIRE_LOGIN` pour exiger une connexion même en lecture.
- Faux services (`npm run mocks`) pour développer sans rien installer.

### Sécurité
- Tentatives de connexion limitées à 10 par IP toutes les 15 minutes (`TRUST_PROXY` derrière un reverse proxy).
- Sessions invalidées à la déconnexion et au changement de mot de passe.
- Mot de passe admin lu depuis `.env` (Docker) ou `/etc/server-dashboard/server-dashboard.env` (systemd), jamais dans le dépôt.

[Non publié]: https://github.com/Circule-studio/server-dashboard/compare/v0.33.0...HEAD
[0.33.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.32.2...v0.33.0
[0.32.2]: https://github.com/Circule-studio/server-dashboard/compare/v0.32.1...v0.32.2
[0.32.1]: https://github.com/Circule-studio/server-dashboard/compare/v0.32.0...v0.32.1
[0.32.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.31.0...v0.32.0
[0.31.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.30.1...v0.31.0
[0.30.1]: https://github.com/Circule-studio/server-dashboard/compare/v0.30.0...v0.30.1
[0.30.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.29.1...v0.30.0
[0.29.1]: https://github.com/Circule-studio/server-dashboard/compare/v0.29.0...v0.29.1
[0.29.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.28.0...v0.29.0
[0.28.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.27.2...v0.28.0
[0.27.2]: https://github.com/Circule-studio/server-dashboard/compare/v0.27.1...v0.27.2
[0.27.1]: https://github.com/Circule-studio/server-dashboard/compare/v0.27.0...v0.27.1
[0.27.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.26.0...v0.27.0
[0.26.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.25.1...v0.26.0
[0.25.1]: https://github.com/Circule-studio/server-dashboard/compare/v0.25.0...v0.25.1
[0.25.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.24.0...v0.25.0
[0.24.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.23.0...v0.24.0
[0.23.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.22.0...v0.23.0
[0.22.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.21.0...v0.22.0
[0.21.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.20.0...v0.21.0
[0.20.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.19.1...v0.20.0
[0.19.1]: https://github.com/Circule-studio/server-dashboard/compare/v0.19.0...v0.19.1
[0.19.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.18.1...v0.19.0
[0.18.1]: https://github.com/Circule-studio/server-dashboard/compare/v0.18.0...v0.18.1
[0.18.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.17.0...v0.18.0
[0.17.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.16.1...v0.17.0
[0.16.1]: https://github.com/Circule-studio/server-dashboard/compare/v0.16.0...v0.16.1
[0.16.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.15.0...v0.16.0
[0.15.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.14.0...v0.15.0
[0.14.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.13.2...v0.14.0
[0.13.2]: https://github.com/Circule-studio/server-dashboard/compare/v0.13.1...v0.13.2
[0.13.1]: https://github.com/Circule-studio/server-dashboard/compare/v0.13.0...v0.13.1
[0.13.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.12.0...v0.13.0
[0.12.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.9.1...v0.10.0
[0.9.1]: https://github.com/Circule-studio/server-dashboard/compare/v0.9.0...v0.9.1
[0.9.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.6.1...v0.7.0
[0.6.1]: https://github.com/Circule-studio/server-dashboard/compare/v0.6.0...v0.6.1
[0.6.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.4.1...v0.5.0
[0.4.1]: https://github.com/Circule-studio/server-dashboard/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/Circule-studio/server-dashboard/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Circule-studio/server-dashboard/releases/tag/v0.1.0
