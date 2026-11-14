# L'Arène

Plateforme d'organisation de compétitions pour les jeunes de Djibouti qui tiennent leurs
résultats scolaires. Tout se joue par **éditions** : selon l'édition, la compétition est
**sportive ou intellectuelle**. La plateforme pilote chaque édition de bout en bout —
inscriptions, vérification des dossiers, créneaux et convocations, check-in le jour J (y compris
hors ligne), résultats, classements des participants et des écoles, galeries, notifications
par email.

Le candidat s'inscrit lui-même et **garde son compte d'une édition à l'autre** : d'une édition à
la suivante, il ne remet à jour que ses résultats scolaires. Le parcours complet
(pré-inscription, pièces en photo, confirmation à distance puis confirmation en présentiel) est
documenté dans `CLAUDE.md`.

**La première édition est le tournoi de duels de football 1v1**, et c'est elle qui est
implémentée aujourd'hui : la mécanique de compétition — rôles buteur/défenseur, cinq tentatives,
barème des écoles — est encore écrite en dur pour ce format, et le front public assume ce parti
pris football. Rendre la discipline configurable par édition est le prochain chantier
structurant ; il est décrit dans `CLAUDE.md`, section « Écarts à combler ».

Implémentation de la *Documentation technique – Plateforme Tournoi de Duels 1v1* (v1).

## Pile technique

| Élément | Choix |
| --- | --- |
| Front | Nuxt 3 en rendu serveur, un layer par module, Pinia, SCSS modulaire |
| Back | API REST Express, Node LTS, modules métier indépendants |
| Base de données | MongoDB avec Mongoose (9 collections) |
| File d'attente | BullMQ sur Redis, repli en mémoire sans Redis |
| Fichiers | Stockage objet S3 (bulletins en bucket privé) ou disque local en développement |
| Langues | Français par défaut, arabe avec lecture droite-gauche |
| Validation | Schémas Zod partagés entre l'API et les formulaires |

## Structure du dépôt

```
arene/
├── apps/
│   ├── api/                  # API Express
│   │   └── src/
│   │       ├── core/         # config, Mongo, logger, erreurs, file, stockage, middlewares
│   │       └── modules/      # auth, editions, registrations, schools, slots,
│   │                         # results, galleries, notifications, files
│   └── web/                  # Nuxt 3
│       └── layers/           # base, editions, registrations, schools, slots,
│                             # results, galleries, admin
├── packages/shared/          # schémas Zod, constantes, règles métier
├── docker/                   # images API et web, Caddyfile
└── docker-compose.yml
```

Chaque module de l'API expose `model`, `service`, `controller`, `routes` et parfois `events`.
Les règles entre modules sont respectées : un module ne touche jamais le modèle d'un autre
(il passe par son `service`), les effets de bord transversaux passent par le bus d'événements
(`core/events.js`), et les validations sont écrites une seule fois dans `packages/shared`.

## Démarrage en local

Prérequis : Node 22, MongoDB joignable (local ou Atlas). Redis est facultatif : sans
`REDIS_URL`, l'API traite elle-même la file en mémoire. Créez un `.env` à la racine avec au
minimum `MONGO_URI`, `JWT_SECRET` et `JWT_REFRESH_SECRET` (liste complète plus bas).

```bash
npm install --legacy-peer-deps  # npm bute sinon sur la résolution des peers de Nuxt
npm run seed                    # jeu de démonstration (édition ouverte, créneaux, écoles)
npm run dev                     # API sur :4000, front sur :3000
```

Comptes créés par le seed (mot de passe `Merite2026!`, modifiable via `SEED_PASSWORD`) :

| Rôle | Identifiant |
| --- | --- |
| Administrateur | `admin@dj-arene.com` |
| Staff | `staff@dj-arene.com` |
| Candidat | `candidate@example.dj` |

Autres commandes : `npm test` (Vitest), `npm run lint`, `npm run lint:style`,
`npm run dev:worker` (worker séparé), `npm run build` (build Nuxt).

## Déploiement

Le dépôt contient **deux compositions Docker**, à ne pas confondre :

| Fichier | Usage | Particularités |
| --- | --- | --- |
| `docker-compose.yml` (racine) | développement, essais d'une pile complète | images construites sur place (`--build`), `mongo` sans authentification, `proxy` Caddy |
| `docker/docker-compose.ec2.yml` | **production** (dj-arene.com, EC2 partagé avec Totalis) | images Docker Hub `nejishow/arene-*:<sha>`, conteneurs `arene-*`, Mongo `--auth` publié sur `127.0.0.1:27018`, réseau externe `arene-network`, entrée par `hms-nginx` |

La production lit ses variables dans `~/arene/.env.ec2` sur le serveur (jamais commité ; modèle :
`docker/.env.ec2.example`). La procédure complète est dans `docker/DEPLOY.md`.

Chaîne de livraison : un push sur `main` lance `ci.yml` (lint → tests → build), puis, si le CI
est vert, `build-and-push.yml` publie `nejishow/arene-api` et `nejishow/arene-web` taguées au
SHA court. Le job Jenkins **`areneCI`** (déclenché par webhook GitHub, `Jenkinsfile`) attend ces
images, synchronise `~/arene/repo` sur le commit et lance `docker/scripts/deploy.sh`, qui revient
au tag précédent en cas d'échec. Il n'y a pas de préproduction.

Variables principales : `MONGO_URI`, `REDIS_URL`, `JWT_SECRET`, `JWT_REFRESH_SECRET`,
`S3_BUCKET_PUBLIC`, `S3_BUCKET_PRIVATE`, `SES_REGION`, `SES_FROM`, `SNS_TOPIC_ARN`,
`ORG_EMAIL`, `PUBLIC_SITE_URL`, `DEFAULT_LOCALE`.

`ORG_EMAIL` (par défaut `contact@dj-arene.com`) est la boîte de l'organisation : elle reçoit une
alerte à chaque dossier déposé, avec le récapitulatif du candidat et le lien vers la file de
vérification. La vider coupe ces envois. C'est le seul message qui ne s'adresse pas à un
candidat ; il part en français.

## API

Toutes les routes sont préfixées par `/api/v1`. Extrait :

| Module | Routes |
| --- | --- |
| Auth | `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/password/forgot`, `/auth/password/reset`, `GET /auth/me`, `GET /auth/users`, `GET /auth/users/:id/deletion-impact`, `DELETE /auth/users/:id` |
| Éditions | `GET /editions`, `/editions/current`, `/editions/:slug` · `POST /editions`, `PATCH /editions/:id`, `POST /editions/:id/transition`, `GET /editions/:id/stats` |
| Inscriptions | `POST /registrations`, `PATCH /registrations/:id`, `POST /registrations/:id/submit`, `GET /registrations/mine`, `GET /registrations`, `POST /registrations/:id/review`, `GET /registrations/:id/badge`, `GET /registrations/export`, `GET /registrations/:id/deletion-impact`, `DELETE /registrations/:id` |
| Écoles | `GET /schools`, `GET /schools/:slug`, `POST /schools`, `PATCH /schools/:id`, `POST /schools/:id/merge`, `POST /schools/import` |
| Créneaux et check-in | `GET /editions/:id/slots`, `POST /slots`, `PATCH /slots/:id`, `POST /slots/:id/assign`, `GET /slots/:id/roster`, `POST /checkin/scan`, `POST /checkin/:registrationId`, `POST /checkin/sync`, `GET /slots/:id/cash-report` |
| Résultats | `POST /slots/:id/matches/generate`, `GET /slots/:id/matches`, `PUT /matches/:id/result`, `GET /editions/:id/rankings/players`, `GET /editions/:id/rankings/schools`, `POST /editions/:id/finals/select` |
| Galeries | `GET /editions/:id/galleries`, `GET /galleries/:slug`, `POST /galleries`, `PATCH /galleries/:id`, `POST /galleries/:id/items`, `PATCH /galleries/:id/items/order`, `DELETE /galleries/:id/items/:itemId`, `POST /galleries/:id/publish` |
| Notifications | `GET /notifications`, `POST /notifications/broadcast`, `POST /notifications/:id/retry`, `GET|PUT /notification-templates`, `POST /notifications/webhooks/:provider` |

## Règles métier implémentées

### Communes à toutes les éditions

- **Compte permanent** : le candidat s'inscrit lui-même ; son `User` survit aux éditions, une
  `Registration` est créée par édition (`editionId` + `candidateId`).
- **Public** : les étudiants du supérieur, de 17 à 25 ans révolus. Une seule catégorie reste
  ouverte (`AGE_CATEGORIES`, `AGE_RANGES`) : la catégorie Lycée est fermée, un lycée du
  référentiel n'ouvre plus de candidature. L'axe `ageCategory` subsiste dans le modèle — quotas,
  créneaux et classements s'y déclinent — pour qu'un second public se rouvre sans toucher aux
  services.
- **Seuil scolaire** : moyenne minimale optionnelle, par édition (`rules.gradeThreshold`). À `0`,
  aucun signalement n'est levé sur la moyenne — c'est le cas de la première édition, où la
  moyenne reste demandée à titre informatif mais n'est plus un critère d'éligibilité ni une
  condition annoncée.
- **Pièces en photo ou en scan** : bulletin et photo d'identité sont déposés en ligne, jamais
  attendus en version papier au dépôt du dossier.
- **Aucun refus automatique** : un dossier hors critères part au staff avec ses signalements
  (âge, catégorie fermée, moyenne, rôle complet, doublon).
- **Double confirmation** : une première vérification des pièces à distance, puis une
  confirmation en présentiel qui atteste que le candidat existe réellement — contrôle
  d'identité, contrat papier signé, frais encaissés, dossard remis.
- **Plafond de places** par catégorie, avec fermeture automatique quand le quota est atteint.
- **Créneau automatique** à l'acceptation du dossier, convocation + rappel la veille.
- **Check-in hors ligne** : la liste du créneau est chargée en IndexedDB, les opérations portent
  une clé d'idempotence et sont rejouées au retour du réseau sans double encaissement.
- **Droit à l'image** : un participant n'est identifiable dans une galerie que si son dossier
  porte le consentement ; le service refuse l'identification sinon.
- **Suppression définitive** d'un dossier ou d'un compte, réservée à l'administrateur : aperçu
  chiffré de ce qui disparaît, motif obligatoire, référence à retaper vérifiée par le serveur,
  cascade complète (pièces, rencontres, messages, galeries, cache de classement) et double
  trace d'audit. Un compte qui a agi sur les dossiers d'autrui n'est pas supprimable — on le
  désactive. Détail dans `CLAUDE.md`, « Supprimer définitivement ».

### Propres à la première édition (duels 1v1)

Ces règles sont aujourd'hui écrites en dur dans `packages/shared/src/constants.js` et
`results.service`, pas rattachées à une discipline d'édition.

- **Rôles** : buteur et défenseur (`PLAYER_ROLES`), le plafond de places se décline par rôle en
  plus de la catégorie.
- **Rencontres** : 5 tentatives, 3 adversaires par buteur en qualification, 2 finalistes par rôle,
  finale croisée (4 rencontres, 2 champions).
- **Classement des écoles** : présence 1, victoire 2, finaliste 5, podium 15/10/6, champion +25 ;
  deux vues, points totaux et points par joueur inscrit.

## Sécurité et données des mineurs

Bulletins et photos d'identité vivent dans un stockage privé, servis uniquement par des liens
signés de courte durée ; les métadonnées EXIF (dont la position GPS) sont supprimées à l'envoi.
Les accès staff aux dossiers sont tracés (`AuditLog`). Les pages publiques n'affichent que le
prénom, l'initiale du nom et l'école. Le candidat **télécharge** ses propres données depuis son
espace (`GET /registrations/:id/data`) ; leur **effacement** se demande à l'organisation et
s'exécute côté administrateur (voir `CLAUDE.md`, « Supprimer définitivement »), ce qui retire
aussi l'identification dans les galeries. À la clôture d'une édition,
`registrations.anonymizeEdition` et `files.purgeEdition` effacent l'identité et les documents, en
gardant les résultats.

Côté applicatif : validation Zod de chaque entrée, `helmet` avec CSP stricte, CORS limité au
domaine du site, limitation de débit sur l'auth, l'inscription et l'envoi de fichiers, contrôle du
type réel des fichiers (signature, pas l'extension), mots de passe hachés en argon2, protection
contre l'injection d'opérateurs Mongo (`sanitizeFilter`).

## SEO

Rendu serveur de toutes les pages publiques, `useSeoPage()` pour les métadonnées et les données
structurées (`SportsEvent`, `Organization`, `ImageGallery`, `VideoObject`, `FAQPage`,
`BreadcrumbList`), `sitemap.xml` alimenté par l'API avec une entrée par langue et ses
alternatives `hreflang`, `robots.txt` excluant `/compte`, `/staff`, `/admin` et `/api`, pages
publiques mises en cache (`routeRules` en `swr`), images en WebP/AVIF avec dimensions fixées.

## Écarts assumés par rapport à la documentation

- `sitemap.xml` et `robots.txt` sont des routes Nitro écrites à la main plutôt que le module
  `@nuxtjs/seo`, pour éviter une dépendance supplémentaire ; le module peut les remplacer tel quel.
- Les polices sont chargées depuis Google Fonts avec `display=swap` ; passer à `@nuxt/fonts` les
  auto-hébergerait sans autre changement.
- `sharp` et le SDK AWS sont des dépendances optionnelles chargées à la demande : sans elles, les
  images sont stockées telles quelles et le stockage retombe sur le disque local.
- L'export des inscriptions est produit en CSV (séparateur `;`, BOM pour Excel), pas en `.xlsx`.
- Le scan du QR utilise l'API `BarcodeDetector` du navigateur quand elle est disponible, avec
  recherche par nom ou dossard en secours.

Les écarts qui portent sur le **produit** plutôt que sur la technique — discipline configurable
par édition, numéro de téléphone du parent dans le formulaire, réinscription allégée d'un
candidat déjà vérifié — sont listés dans `CLAUDE.md`, section « Écarts à combler ».
