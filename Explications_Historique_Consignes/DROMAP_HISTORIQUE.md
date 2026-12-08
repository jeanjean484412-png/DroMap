# DroMap — Historique des travaux

Mis à jour le 7 décembre 2026 à partir des documents d'origine, de Git jusqu'au commit `86cd6e7` et des discussions DroMap disponibles. Les dates de commit attestent de l'intégration au dépôt. Les essais, décisions et actions déclarés dans les discussions sont datés selon leur contexte. La publication sur Vercel et l'état des consoles ne sont pas déduits d'un commit.

## Août à octobre 2026 — construction et stabilisation

- **6–14 août** : cahier UX/UI et premières reprises techniques. Mise en place de l'éditeur, des fonds, de la zone de travail, du dessin, de la sélection, des étiquettes et du rendu. Le travail de persistance, la structure du produit et le tutoriel sont documentés dans les annexes de la reprise du 3 septembre.
- **19–21 août** : versions commerciales V17 et V18.15. Comptes, projets cloud, bibliothèque, plans, licences, Stripe, Export Max et corbeille. Développement de la bibliothèque publique, du contrôle des droits lecture/export/copie et de la présentation des crédits du créateur.
- **31 août–3 septembre** : Fabric.js pour les marqueurs personnalisés, évolutions des imports Bâtiments/Routes, historique et modification groupée. Convergence de la carte, de la légende et du rendu. L'accueil, le centre d'aide, les pages juridiques et le tutoriel contextuel sont consolidés.
- **7–9 septembre** : passe graphique autour de Geist et du logo, accueil accessible aux connectés, page Formules et tutoriel, état IA après application, contrôles de légende, reprise des tuiles satellite en Très haute qualité et attribution lisible. Le référentiel permanent de design est formalisé.
- **10–24 septembre** : l'éditeur passe de l'ancien chemin `/editor/test` à `/editor` avec redirection. Durcissement de l'authentification, des limites, des imports, du cache, des publications et de Stripe. Reprise sur Vercel, Supabase et le domaine. L'assistant migre de Gemini vers OpenAI Responses, avec commandes validées, plans modifiables et confirmation humaine pour les sélections.
- **Octobre** : retours sur le parcours de création, le monde entier et les fonds vectoriels. Reprises des imports, courbes, étiquettes et limites strictement terrestres. Batteries de tests IA du 29 au 31 octobre. La dernière rassemble 40 essais, 22 PNG et 18 essais en erreur, dont 10 liés à Overpass/OpenStreetMap. Les exports n'ont pas tous fait l'objet d'un contrôle visuel. [Bilan d'origine](DROMAP_HISTORIQUE_BETA_ET_TESTS_2026-11-03.md)

## 2–3 novembre — mise en place de la bêta

Une copie du code avant bêta a été créée dans Téléchargements. Le projet retient un dépôt et un déploiement Vercel, avec une base Supabase partagée entre bêta et mode complet local. Une migration additive relie le mode bêta aux quotas et à la corbeille. La bêta ouvre les outils hors IA et les exports aux comptes connectés, laisse les formules à venir et sollicite les retours via Contact. La limite standard est de trois cartes actives et les suppressions bêta concernées expirent après une heure. Le SMTP est configuré et vérifié sans expédier de message lors de la recette citée. [Bilan du 3 novembre](DROMAP_HISTORIQUE_BETA_ET_TESTS_2026-11-03.md)

## Depuis la dernière mise à jour

### 5–8 novembre — comptes, création, sécurité et mobile

- Reprise des e-mails de confirmation et de renvoi après un lien qui pointait sur localhost. Ajout du modèle d'e-mail aux couleurs DroMap, de règles de validation et de gestion du quota de mail. Le nom dans la navigation devient un accès au compte. Ajout des vues d'administration des comptes, avec données de confirmation et d'activité, plans et décompte de projets. Les travaux sur la mesure d'audience préservent le choix de consentement.
- Retouche du titre long des cartes et du tracé manuel de la zone de travail avec poignées. Essai d'une carte d'exemple, retrait puis ajout ultérieur d'un nouvel aperçu. Contrôles sur la mise à l'échelle et les épaisseurs.
- Reprise des avertissements de code et dépendances, de GeoArrow WASM et des cas de sécurité. Le blocage « Nouveau projet » pour un compte connecté est corrigé avec des gardes côté client et serveur. Le plan `tester` bénéficie de son exception au quota bêta. Une vérification quotidienne de sécurité à minuit (heure de Paris) a été programmée, selon la confirmation de la discussion. Son état actuel n'a pas été vérifié ici.
- Refonte mobile : carte visible pendant le choix de zone en portrait et paysage, commandes compactes, barre d'outils en bas en portrait, panneaux qui laissent de la carte et redimensionnement à la rotation. Le pincement de la carte a ensuite été repris. Le geste réel à deux doigts sur téléphone reste un point de recette signalé.

### 13–17 novembre — performances, satellite, routes, ergonomie et accès IA

- Reprise du temps d'ouverture, des gros catalogues et des calculs de carte. Chargement différé des outils et fenêtres d'export/publication, catalogue de marqueurs chargé à la demande, réutilisation de la géométrie inchangée dans l'historique, mises à jour Leaflet regroupées, aperçu fermé sans calcul inutile et réutilisation des données déjà sauvegardées pour les miniatures. Mesures annoncées sur le build local : JavaScript initial de 1,58 à 0,91 Mo sur **Mes projets**, et de 2,33 à 1,25 Mo sur l'éditeur autonome. Les chiffres caractérisent cette mesure, avec ses conditions.
- Travail sur les échecs d'import de routes, le cache des tuiles et la netteté satellite dans la zone de travail. Ajout d'une progression d'export et de protections pour les tuiles manquantes en très haute qualité. Ajustement de la carte vitrine. Mise en place d'un voile de chargement bêta, avec traitement des lenteurs pendant que la carte charge.
- Ajout d'une permission IA bêta **par compte**, vérifiée en interface et côté serveur. Les autres comptes voient toujours l'IA à venir. Restriction des droits d'exécution de fonctions automatiques Supabase, contrôlée à l'époque dans la base. Mise à niveau de Next.js et de sa configuration ESLint sur 16.4.6.
- Reprise des boutons, menus, en-têtes et cartes de projet : petites animations fonctionnelles, préférence de réduction des animations, nom de projet toujours visible, fondu discret des métadonnées et accueil connecté avec **Mes projets** et **Mon compte**.

### 18–21 novembre — barre d’outils et GeoJSON

- Nouvelle barre d'édition à deux niveaux : bibliothèques et quatre raccourcis persistants avec réglages propres, en dehors de Ctrl+Z/Ctrl+Y. **Texte** s'active directement. Nouveau tutoriel en cinq étapes. Les fonds Classique, Clair et Plan IGN disposent de captures cohérentes. Menus et panneaux révisés, descriptions allégées, navigation libre suggérée quand le zoom est bloqué et aperçu de la recherche au-dessus des contrôles.
- Données GeoJSON : réglages du calque et de l'élément, aperçu temporaire, légende qui distingue les styles individuels, conversions groupées ou isolées, calque DroMap relié à la source, retour au GeoJSON sans perte des modifications prévues. Ajout de couches de rendu sous les écritures du fond et adaptation des réglages groupés. Les discussions ultérieures affinent le dialogue au double-clic et les commandes de modification.
- Sécurité : vérifications d'accès anonymes et entre comptes, revue Supabase et travail dans une copie séparée avec une base de test locale. Les alertes ZAP ont été regroupées et analysées. Le bilan passif initial a compté 104 occurrences sur neuf types d'alertes et a relevé notamment la CSP des scripts. Ces résultats ne valent que pour les scénarios contrôlés.

### Fin novembre–1er décembre — conservation du travail et atelier pédagogique

- Revue de la sauvegarde et des conflits de révision. Corrections autour des transferts, des nettoyages et des modifications rapprochées. Un conflit observé dans la synchronisation a été diagnostiqué, et la fenêtre de choix entre versions a été rendue accessible. Les règles à conserver sont la protection du brouillon local, la résolution explicite et l'attente de confirmation avant nettoyage.
- Création de l'**Atlas pratique DroMap** dans `atelier-local/`. Le prototype initial de six leçons devient un parcours de 32 leçons dans huit chapitres, avec cartes réelles et gestes guidés, de la lecture de carte à une production autonome. Le serveur est séparé du site et accessible uniquement sur la boucle locale par défaut. Le projet éducatif et la piste PostGIS ont été discutés. Aucune mise en production de l'atelier ni activation PostGIS n'est attestée ici.
- Côté référencement, un correctif rend les cartes dépubliées et leurs images indisponibles, actualise le sitemap et ajoute le signal d'absence d'indexation. La discussion consigne un test local. L'index de recherche et le déploiement ont leur propre cycle de prise en compte.

### 2–7 décembre — ergonomie, marqueurs, données et IA

- Affinage des réglages des raccourcis inactifs et du panneau **Imports** pour les fenêtres basses. Reprises des menus GeoJSON et de la conversion au double-clic. Harmonisation des épaisseurs de tracé, de la taille et de la position des étiquettes, des poignées de zone, du titre de légende et des couches sous les écritures. L'état d'un tracé de zone non validé, le comportement de la recherche de lieu et la cohérence aperçu/export ont aussi été repris dans la discussion **Fonctions**.
- Marqueurs personnalisés : édition depuis un raccourci, dialogue de suppression intégré, protection contre la réapparition d'un exemplaire supprimé de la bibliothèque, poignées et zones de sélection améliorées. Les images importées se redimensionnent avec des poignées et n'affichent que les réglages pertinents. Le créateur gagne des aides d'ancrage et d'espacement, des traits et flèches attachés aux formes et des corrections de conservation de forme, notamment pour l'ellipse.
- Bibliothèque : ajout d'une catégorie de symboles OTAN à la chaîne cartographique existante, réglages d'échelon et de champs latéraux, couleurs du catalogue indépendantes de la personnalisation des raccourcis. Les marqueurs usuels restent noirs dans le catalogue et les symboles OTAN gardent leurs couleurs par défaut.
- geoBoundaries : correction de la détection des niveaux disponibles et mise à jour de la résolution de l'adresse des fichiers. Le téléchargement France ADM1 a été vérifié localement dans la discussion.
- IA : reproduction d'un retour fournisseur 500 sur la génération de plans avec Sol. Adaptation du fournisseur pour utiliser Terra sur les plans complexes concernés et replier les autres appels Sol retournant l'erreur prévue. La source officielle ONU WUP 2025 F21 a été examinée pour un futur parcours de données tabulaires. La discussion établit une piste d'intégration et n'atteste pas d'un import natif de ce classeur.
- Les échanges sur les régions Vercel/Supabase et sur l'indexation PostGIS restent des pistes d'exploitation ou d'évolution à confirmer avec la configuration réelle.

## Référence Git des changements postérieurs au 3 novembre

- 2026-11-05 — `c3c4096` — Supabase
- 2026-11-05 — `eaef5bd` — quota mail et Nom d'utilisateur cliquable
- 2026-11-05 — `c891fd2` — Titre de la carte ajusté
- 2026-11-05 — `0bbbc00` — Carte exemple et poignées d'étirement zone de travail
- 2026-11-05 — `dc5350a` — zone de travail et example
- 2026-11-05 — `547c663` — Supprimer example
- 2026-11-06 — `106cbf0` — Cohérence épaisseur trait, Corrigée Securité et Avertissements
- 2026-11-06 — `9950e70` — Problème de création de projet
- 2026-11-08 — `f92bb4b` — Interface mobile
- 2026-11-13 — `a17e38e` — Bugs divers et performances
- 2026-11-16 — `a5819e5` — ergonomie et animations boutons
- 2026-11-16 — `4f26ab4` — animations boutons
- 2026-11-16 — `53b8366` — animations boutons correction
- 2026-11-16 — `9ab7211` — Grant beta AI access per account
- 2026-11-16 — `59bbfa2` — Qualité satellite
- 2026-11-16 — `7fdabab` — Correction import routes
- 2026-11-16 — `7e0e5e4` — Qualité export satellite et Chargement
- 2026-11-16 — `10a09bb` — export satellite
- 2026-11-17 — `88ee706` — ergonomie Projets
- 2026-11-17 — `95b6173` — ergonomie Projets 2
- 2026-11-17 — `e774b26` — chore(security): upgrade Next.js 16.4.1 to 16.4.6
- 2026-11-17 — `69982b1` — ergonomie 3
- 2026-11-17 — `dec18fe` — page d'accueil compte connecté
- 2026-11-18 — `1816cb3` — Ergonomie Barre d'edition
- 2026-11-18 — `2950edc` — Ergonomie générale
- 2026-11-19 — `7c00933` — données geojson
- 2026-11-21 — `fd1a3dd` — Ergonomie et technique calques geojson
- 2026-12-01 — `d26ff78` — Données
- 2026-12-05 — `2e135aa` — Fonctions et marqueurs OTAN
- 2026-12-06 — `86cd6e7` — OTAN

Les sources de reprise anciennes sont le mémo du 24 septembre, la note du 14 septembre, les Word des 3 et 9 septembre et la charte de design. Pour la suite : discussions DroMap « Fonctions », « Ergonomie », « Données », « API IA », « Interface Mobile », « Marketing », « Performances », « Sécurité », « Gestion comptes » et « Clarifier le projet éducatif Dromap ».

[Structure](DROMAP_STRUCTURE_ET_EXPLICATIONS.md) · [Design](DROMAP_DESIGN.md) · [Sécurité](DROMAP_SECURITE.md)
