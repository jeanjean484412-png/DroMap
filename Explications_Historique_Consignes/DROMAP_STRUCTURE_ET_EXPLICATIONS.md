# DroMap — Structure et fonctionnement

Référence de reprise au 7 décembre 2026. Dépôt `C:\Users\asson\dromap`, branche locale `main`, instantané Git `86cd6e7`. Les possibilités de l'application dépendent du mode, du compte et de la configuration des services.

## Le produit et ses parcours

DroMap est un éditeur cartographique en ligne. L'utilisateur choisit une zone et un fond, dessine ou importe des données, organise les objets et calques, compose une légende et produit un rendu. Il peut créer une carte sans compte dans le navigateur, ou utiliser un compte pour la sauvegarde et la synchronisation, la bibliothèque personnelle et les droits associés à son offre.

- **Entrée et compte** : accueil public, inscription, confirmation d'e-mail, connexion et récupération. L'entrée normale d'un utilisateur connecté mène à **Mes projets**, et l'accueil reste accessible via `/accueil`. Sur cet accueil, la navigation s'adapte à la session.
- **Création et réglage** : `/projects/new` démarre un projet. `/projects/[projectId]/setup` guide le choix de la zone de travail, du fond et de ses options. Le démarrage rapide et les réglages de parcours sont gérés par le produit.
- **Édition** : `/projects/[projectId]/editor` est l'éditeur d'un projet et `/editor` est l'entrée autonome. L'ancienne adresse `/editor/test` est une redirection permanente. La carte centrale, la barre d'outils, le panneau de réglages et l'inspecteur partagent l'état du projet. Les calques contrôlent l'organisation et l'affichage, les objets portent géométrie et style.
- **Rendu et export** : `/projects/[projectId]/render` et les composants de rendu pilotent la composition, le titre, la légende, l'échelle, le nord et les crédits. Les droits, formats et qualités dépendent du mode. Le passage au rendu, à l'aperçu et au fichier exporté doit préserver les proportions, positions et styles.
- **Publication et bibliothèque** : `/library` et `/library/[slug]` servent les cartes publiques. Selon les droits de publication, la carte se consulte, s'exporte ou se copie de façon modifiable. L'API filtre la source remise au public. La corbeille, les réglages, l'aide et la facturation ont leurs vues dédiées.

## Organisation du dépôt

- `app/` contient les routes et layouts Next.js App Router, les pages juridiques, les pages de compte et de projet, les pages publiques, les métadonnées et le SEO (`robots`, sitemap, manifest, icônes). `app/api/dromap/` prend en charge les familles `auth`, `account`, `projects`, `library`, `publications`, `billing`, `ai`, `contact`, `place-search`, `buildings`, `routes` et `geojson-library`.
- `components/dromap-product/` relie le produit et l'éditeur : navigation, session, pages publiques, tableau de bord, création, sauvegarde automatique, résolution de conflit, aide, mobile, Contact et tutoriel. `components/dromap-ui/` contient les briques communes telles que boutons, dialogues, états vides, skeletons et progression d'export.
- `editor/` contient le moteur UI cartographique. `editor-surface.tsx` et `editor-map.tsx` composent l'espace de travail. `mode-toolbar.tsx`, le panneau de calques, les contrôleurs d'outils et les menus de sélection pilotent les interactions. Les modules `export-*`, `legend-*`, `geojson-*`, `custom-marker-*` et `dromap-ai-*` couvrent leurs familles respectives.
- `stores/` maintient l'état client avec Zustand : produit, vue carte, zone de travail, fond, objets, calques, sélection, raccourcis, réglages d'outils, marqueurs personnels, étiquettes, export et coordination de l'historique.
- `lib/dromap/` contient le modèle et les fonctions métier, la navigation cartographique, la persistance, le codec de projet et son worker, les quotas, les droits et les appels vers les API DroMap. `lib/dromap/server/` contient les frontières serveur : session Supabase, stockage, limites, sécurité des requêtes, paiements, OpenAI, sources géographiques, publication et Contact.
- `supabase/` contient les migrations PostgreSQL et le modèle d'e-mail de confirmation. `tests/` contient les tests Node, fixtures et recettes, dont `tests/security/` et `tests/ai/`. `docs/` contient les guides techniques pour la bêta et la conservation des données. `public/` contient les ressources, images d'exemple, logo, aperçus et avis de licences. `scripts/` contient les générateurs de ressources de marque et d'aperçus.
- `atelier-local/` est l'Atlas pratique DroMap, un prototype pédagogique séparé du site principal. Il contient son propre serveur HTTP, ses leçons, ses cartes et ses ressources. Le serveur écoute sur `127.0.0.1:4178` par défaut. Depuis la racine, le lancer avec `node .\atelier-local\serve.mjs`.

## Carte, données, outils et IA

- **Fonds et navigation** : Leaflet / React Leaflet et Geoman servent la carte et les opérations géométriques. Le projet comprend les fonds et couches vectoriels, la recherche de lieux, les masques de zone, le fond satellite et les contrôles d'attribution. Au sein de l'éditeur, la navigation contrainte garde le cadre de travail et la navigation libre rend le déplacement ou le zoom plus souple. Le mobile dispose d'une disposition adaptée et d'un zoom tactile de la carte.
- **Objets et calques** : marqueurs, traits, zones et textes sont modifiables individuellement et peuvent avoir un style ou une étiquette propre. Les GeoJSON gardent un mode calque performant, avec surcharges individuelles et possibilité de conversion en objets DroMap. Les conversions individuelles issues du même calque rejoignent le calque DroMap associé à leur source et peuvent retourner à cette source avec leurs modifications. L'historique et la sélection coordonnent des actions de carte. Les raccourcis d'outils sont sauvegardés par projet et restent indépendants de Ctrl+Z/Ctrl+Y.
- **Données** : la bibliothèque, l'import de fichiers/URL, geoBoundaries, la recherche de lieux et les flux Bâtiments/Routes sont intégrés aux outils. Le code comporte des intégrations Nominatim, OpenStreetMap/Overpass, IGN, Overture et GeoArrow selon le scénario. Les gros imports utilisent des workers ou des chemins spécialisés. Contrôler les sources, les limites et les attributions avant leur utilisation dans une carte.
- **Marqueurs** : catalogue avec recherche par thème et catégorie OTAN, bibliothèque personnelle, import et créateur vectoriel Fabric.js. Adapter le rendu au contexte carte, raccourci, légende et export. Les SVG passent par la validation et la sanitation prévues.
- **Assistant** : l'API utilise OpenAI Responses. Le registre de capacités et les schémas bornent les commandes. Le routeur choisit le traitement, le validateur et la réparation bornée contrôlent les plans et l'exécuteur applique les étapes à l'éditeur. Le plan est lisible et modifiable avant application. Pour les routes et bâtiments, la sélection confirmée par l'utilisateur fait autorité. Le fond de carte reste sous contrôle humain. Le correctif fournisseur de décembre dirige les plans complexes concernés vers Terra et prévoit un repli vers Terra lorsque Sol rencontre l'erreur fournisseur prévue.

## Persistance et services

Le projet sauvegardé regroupe la configuration de la carte, les données, les états cartographiques et les réglages de rendu. La bibliothèque personnelle dispose aussi de sa propre synchronisation. Le client encode le contenu et conserve l'état local. Pour un compte connecté, le serveur gère les révisions, manifestes et fragments Supabase, vérifie le propriétaire, le volume et les droits. Le cache navigateur est cloisonné par compte. Une divergence avec la révision serveur doit ouvrir le choix de résolution, avec conservation du travail local jusqu'à une décision explicite. Les cartes invitées dépendent du stockage local, sauf si elles ont été enregistrées dans un compte ou exportées.

- **Supabase** : Auth, profils et comptes, projets et révisions, bibliothèque, publications, rôles, quotas et corbeille. Les migrations versionnent le schéma et ses protections.
- **Vercel** : compilation et hébergement Next.js, environnement de déploiement, domaine et mesure d'audience selon le consentement DroMap.
- **Stripe** : abonnements et achats ponctuels, droits produits, checkout et webhooks signés. Les événements réconciliés côté serveur déterminent les droits.
- **OpenAI et données externes** : planification de l'assistant et, selon la demande, sources cartographiques ou recherche. Garder les clés serveur et la provenance des résultats.
- **Infomaniak/SMTP** : formulaire Contact côté serveur. Les paramètres Auth et modèles d'e-mails Supabase sont à vérifier séparément du SMTP de Contact.

## Bêta publique et mode complet

`NEXT_PUBLIC_DROMAP_RELEASE_MODE=beta` est interprétée à la compilation. En mode complet local, laisser cette variable absente au lancement de `pnpm dev`. Par conception, ces modes peuvent utiliser la même base. Le mode complet local n'est alors pas un environnement isolé.

La bêta donne aux comptes connectés l'accès aux outils hors IA et aux formats et qualités d'export prévus pendant les essais, sans achat. Le plafond standard est de trois projets actifs, avec exception pour un compte au plan `tester`. L'IA est réservée en bêta aux comptes explicitement autorisés et l'API contrôle ce droit. Le mode complet applique ses droits habituels (IA pour Plus, Pro et tester). Les échéances de la corbeille sont attachées aux suppressions : une heure pour les suppressions bêta concernées et dix jours dans le régime standard décrit.

## Reprendre le développement

La base du dépôt est Next.js 16.4.6, React 19.2.4, TypeScript, pnpm et Tailwind 4. Lire `AGENTS.md` et les guides Next locaux de `node_modules/next/dist/docs/` avant une modification Next.js. Pour une recette, utiliser `pnpm test:security`, les tests pertinents, `pnpm exec tsc -p tsconfig.json --noEmit` et `pnpm build`, puis contrôler le parcours affecté. Vérifier séparément le commit effectivement déployé, les variables et migrations réellement appliquées.

- [Historique](DROMAP_HISTORIQUE.md)
- [Design](DROMAP_DESIGN.md)
- [Sécurité](DROMAP_SECURITE.md)
