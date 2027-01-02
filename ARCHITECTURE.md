# Architecture de DroMap

Dernière mise à jour · 2 janvier 2027 · Récupération des tailles anciennes au zoom de la carte, proportions des images importées et redimensionnement des groupes par pourcentage.

Pour une correction, repérer le symptôme dans le tableau et ouvrir le premier fichier indiqué. Consulter ensuite les entrées utiles dans [ARCH_Precis.md](ARCH_Precis.md) pour identifier les dépendances et les tests. L’index exhaustif des chemins figure en bas de ce document.

## Points d’entrée par type de correction

| Symptôme ou changement | Fichiers à ouvrir en premier, dans l’ordre |
| --- | --- |
| Langue de l’interface, dates, nombres et prix | `app/layout.tsx` → `components/dromap-product/language-provider.tsx` → `lib/dromap/i18n/locale.ts`. Les préférences sont définies dans `settings-client.tsx`. La langue explicite sous `app/[lang]/` est prioritaire. Les libellés de l’éditeur, les catalogues, les écrans produit et les documents juridiques passent par `ui-en.ts`. |
| Accueil, inscription et formules en français ou en anglais | `app/[lang]/layout.tsx` fixe la langue des pages sous `/fr` et `/en`. `lib/dromap/i18n/request.ts` choisit l’accueil sur `/` et `/accueil`. Les pages `app/[lang]/page.tsx`, `app/[lang]/signup/page.tsx` et `app/[lang]/pricing/page.tsx` utilisent les catalogues `public-fr.ts` et `public-en.ts` et les métadonnées de `lib/dromap/seo.ts`. |
| Connexion, récupération et e-mails localisés | `app/[lang]/login/page.tsx` et les pages de récupération → `lib/dromap/account.ts` → `app/api/dromap/auth/`. La confirmation utilise `dromap_language` et le renvoi ou la récupération utilisent le chemin de retour. Le lien d’aide de la confirmation utilise `/help` pour les comptes sans langue enregistrée, sauf lors d’un renvoi en anglais. Les modèles Supabase sont décrits dans `supabase/templates/README.md`. |
| Aide et éditeur en anglais | `app/[lang]/help/page.tsx` → `components/dromap-product/help-client.tsx` → `lib/dromap/i18n/help-en.ts` et `auth-en.ts`. L’éditeur autonome est disponible sous `app/[lang]/editor/page.tsx`. Le tutoriel utilise les identifiants des outils et des onglets pour repérer les cibles. |
| Accueil, navigation, écran mobile ou styles partagés | `app/[lang]/page.tsx` → `components/dromap-product/home-page.tsx` → `home-map-story.tsx` pour les démonstrations et `home-map-galleries.tsx` pour les quatre cartes en défilement, les fonds de carte et leurs aperçus. `home-step-nav.tsx` suit les 14 repères de la page. Le repère de localisation avance en continu sur le tracé du sommaire de Vengeance UI adapté à DroMap, y compris pendant le défilement de la bibliothèque de marqueurs. La liste fixe à gauche se replie sur les petits écrans. La flèche de `home-map-story.tsx` mène au cadrage. `home-account-actions.tsx` partage la session entre la navigation et la fin de page. `home-scene-playback.ts` déclenche les démonstrations au passage au centre de la fenêtre sans intercepter le défilement. La bibliothèque de marqueurs défile uniquement à la première descente. `home-buildings.tsx` et `home-map-output.tsx` animent les trois dernières étapes avec les boutons partagés dans `editor/editor-action-buttons.tsx`. `home-editor-legend.tsx` reprend `ExportLegendPreview` pour la légende et l’export. La galerie des fonds de carte tourne dès son entrée à l’écran avec défilement libre de la page. La démonstration de marqueurs emploie la grille de `editor/marker-symbol-library.tsx`, également utilisée dans la barre d’outils. |
| Connexion, confirmation, récupération, session ou compte | Écran correspondant dans `components/dromap-product/` → `lib/dromap/account.ts` → `app/api/dromap/auth/` ou `app/api/dromap/account/`. Le composant `password-field.tsx` gère la visibilité de chaque mot de passe à la connexion, à l’inscription, à la réinitialisation et dans le compte. Hydratation dans `product-bootstrap.tsx`, session appareil dans `single-device-guard.tsx`, accès serveur dans `lib/dromap/server/supabase-rest.ts`. |
| Tableau de bord, création, quota ou corbeille | `components/dromap-product/dashboard-client.tsx`, `project-setup-client.tsx` ou `trash-client.tsx` → `stores/dromap-product.ts` → `lib/dromap/project-quota.ts` et `app/api/dromap/projects/`. Mes projets affiche des vignettes animées pendant le chargement initial et la récupération de la liste distante si le cache est vide. Chaque aperçu conserve son squelette pendant le chargement de son image. |
| Montage de l’éditeur, panneau, inspecteur ou tutoriel | `components/dromap-product/project-editor-client.tsx` → `editor/editor-surface.tsx` → `editor/editor-map.tsx`. Selon l’écran, voir `project-editor-topbar.tsx`, `editor-inspector.tsx` ou `editor-tour.tsx` dans `components/dromap-product/`. |
| Zone de travail, cadre, navigation, zoom ou encarts | `editor/workspace-actions.tsx`, `editor/map-view-controller.tsx` ou `editor/inset-editing-workspace.tsx` → `stores/editor-workspace.ts`, `stores/editor-map-view.ts`, `stores/editor-map-scope.ts` → `lib/dromap/workspace-*.ts` ou `lib/dromap/map-insets.ts`. En création, `SetupMapStep` gère les annulations du brouillon. Le défilement au bord est géré par `editor/geoman-controls.tsx` pendant le tracé et par `editor/workspace-bounds-layer.tsx` pour les poignées. |
| Fond, limites, satellite, libellés ou attribution | `editor/basemap-controls.tsx` → `lib/dromap/basemap.ts` → `stores/editor-basemap.ts` et `editor/editor-map.tsx`. Le sélecteur de couleur des zones est visible à côté du bouton de fond pour les fonds blancs vectoriels. Rendu spécifique dans `basemap-boundaries-layer.tsx`, `maplibre-basemap-layer.tsx` ou `cached-satellite-tile-layer.tsx` sous `editor/`. |
| Dessin, barre d’outils, raccourcis ou Geoman | `editor/mode-toolbar.tsx` → `editor/drawing-tool-controller.tsx` → couche `editor/*-tool-layer.tsx` concernée. État dans `stores/editor-tool.ts`, `stores/editor-drawing-options.ts` et `stores/editor-tool-shortcuts.ts`. Un fond blanc ou un calque GeoJSON affiche le raccourci Remplissage en plus des outils récents. Intégration dans `editor/geoman-controls.tsx`. |
| Sélection simple ou multiple, poignées, groupe ou duplication | `stores/editor-selection.ts` → `editor/selected-feature-map-interactions.tsx` → `editor/selected-feature-actions.tsx`. Groupes dans `editor/feature-group-actions.tsx` et `editor/selected-feature-group-frame.tsx` avec redimensionnement par pourcentage ou poignées, duplication dans `editor/feature-duplication.ts`. |
| Géométrie, ordre, style, étiquettes ou calques | `lib/dromap/feature.ts` et `stores/editor-features.ts` → `editor/features-store-renderer.tsx` et `editor/feature-style.ts`. Calques dans `editor/layers-panel.tsx` et `stores/editor-layers.ts`, étiquettes dans `editor/feature-map-labels.ts`. |
| Annuler, rétablir ou grouper des mutations | `stores/editor-history-coordinator.ts` → stores des objets et calques concernés → `editor/editor-keyboard-shortcuts.tsx` ou `editor/render-keyboard-history.tsx`. |
components/dromap-product/password-field.tsx
| GeoJSON, import fichier, geoBoundaries ou bibliothèque personnelle | `editor/geojson-library-browser.tsx` ou `editor/saved-layers-library-modal.tsx` → `editor/geojson-file-import.ts` et `stores/editor-geojson-layers.ts`. La création et l’éditeur utilisent `editor/geojson-import-choices.tsx` pour proposer l’abandon, le calque ou le regroupement. Le worker lit les fichiers volumineux sans plafond de densité. Un clic sur un point ouvre `editor/geojson-feature-settings.tsx` pour régler le diamètre individuel ou celui du calque. Le zoom de l’éditeur sert de référence pour les points dans l’aperçu et les exports. Conversion dans `editor/geojson-layer-conversion.ts`, rendu interactif dans `editor/editor-only/` avec `geojson-detail.worker.ts` pour les lignes au zoom et les frontières préparées par `scripts/prepare-geojson-boundaries.mjs`. Les exports lisent les coordonnées sources, synchronisation dans `components/dromap-product/personal-library-sync.tsx` et `lib/dromap/remote-library.ts`. |
| Recherche de lieu, bâtiments ou import de routes | Lancement dans `editor/place-search-control.tsx`, `editor/building-selection-modal.tsx` ou `editor/road-import-controller.tsx` → route correspondante dans `app/api/dromap/` → adaptateur sous `lib/dromap/server/`. Overture côté navigateur dans `editor/overture-buildings-runtime.ts` et son worker. `editor/road-import-runtime.ts` crée les calques de routes en précision automatique et conserve le réglage lors d’une mise à jour. |
| Regrouper les marqueurs, les objets ou créer une carte de chaleur | `editor/marker-cluster-controls.tsx` → `lib/dromap/marker-clusters.ts` après filtrage par identifiants, calques et zone de travail. Les lignes et les zones utilisent leur point d’étiquette. Les groupes passent après les objets ordinaires dans `lib/dromap/feature-order.ts`. La surface continue est calculée par `lib/dromap/cluster-heat.ts`. Le panneau filtre aussi les calques GeoJSON via `editor/geojson-clusters.ts`. Les points retenus rejoignent les objets DroMap, les autres géométries restent visibles. La vue temporaire alimente Leaflet, la légende et les exports graphiques. Seuls les réglages sont enregistrés avec les options de rendu. |
| Marqueur, symbole OTAN ou créateur vectoriel | La barre d’outils, le panneau des objets, la légende avancée et le créateur vectoriel recherchent les pictogrammes de `editor/marker-symbol-catalog.ts` via `editor/marker-symbol-search.ts`, puis paginent les résultats. Le catalogue principal enrichit ses métadonnées avec `editor/marker-symbol-aliases.ts` et intègre les tracés CC0 de `editor/pinhead-marker-symbols.ts`. Les pictogrammes de `editor/color-marker-symbols.ts` sont classés par usage et utilisent des tracés à couleur fixe en SVG et sur canvas. Les drapeaux ISO et du Kosovo sont assemblés à partir des métadonnées et SVG locaux de flag-icons. La liste de thèmes de `editor/marker-symbol-library.tsx` se replie à la sélection. Les unités courantes arrivent en tête dans la bibliothèque et le catalogue OTAN. Les parachutistes, l’infanterie navale, les lance-roquettes et l’artillerie automotrice utilisent les quatre affiliations et les échelons des unités terrestres. Le catalogue OTAN filtre les SIDC par affiliation dans `editor/nato-catalogue-picker.tsx` et utilise les cadres produits par `scripts/generate-nato-catalogue.mjs`. La création personnelle est gérée par `editor/custom-marker-designer-modal.tsx`, `editor/custom-marker-fabric-canvas.tsx` et `stores/editor-custom-markers.ts`. Le sélecteur de `editor/nato-marker-options.tsx` change l’affiliation du SIDC avant la pose ou depuis le panneau Objets. Styles OTAN dans `lib/dromap/nato-marker-style.ts`, SVG dans `lib/dromap/safe-marker-svg.ts`. Les noms traduits de `lib/dromap/i18n/ui-en.ts` servent à l’affichage et à la recherche. |
| Sauvegarde automatique, restauration, format projet ou conflit cloud | `components/dromap-product/project-autosave.tsx` → `lib/dromap/editor-project-persistence.ts` → `stores/dromap-product.ts` → `lib/dromap/remote-projects.ts` → `app/api/dromap/projects/[projectId]/route.ts`. Voir aussi `project-sync-conflict-dialog.tsx`, `lib/dromap/scoped-project-cache.ts`, le codec/worker et les routes `chunks/`. Pour l’import de fichier projet, voir `editor/project-file-import.ts`. La restauration et les rendus statiques utilisent `restoreLegacyFeatureSizes` dans `lib/dromap/feature-visual-scale.ts` pour les tailles enregistrées au zoom 40. |
| Légende, mise en page, aperçu ou export | `app/projects/[projectId]/render/page.tsx` → `editor/export-setup-panel.tsx` → `editor/export-preview-scene.tsx` ou `editor/export-controls.tsx`. État dans `stores/editor-export.ts`, sortie dans `editor/export-download.ts`, légende dans `editor/legend-entry.ts`, `editor/export-legend-layout.ts` et `editor/advanced-legend-editor.tsx`. Les marqueurs des encarts visibles rejoignent les entrées de légende. La marge de page est calculée dans `editor/export-layout.ts`. Les crédits sont sur la carte par défaut, selon la préférence appliquée dans `editor/export-attribution.ts`. L’aperçu et les exports graphiques utilisent le même traducteur pour les libellés automatiques, avec des clés de groupe stables. |
| Assistant IA, plan, validation, source ou application à la carte | `editor/dromap-ai-panel.tsx` → `app/api/dromap/ai/route.ts` → `editor/dromap-ai-router.ts`, registre `dromap-ai-capabilities.ts`, schéma et validateur. Application dans `editor/dromap-ai-executor.ts`, fournisseur dans `lib/dromap/server/openai-provider.ts`, accès dans `lib/dromap/server/ai-access.ts`. |
| Publication, copie, image de partage ou bibliothèque publique | `components/dromap-product/dashboard-project-publication-dialog.tsx`, `public-library-client.tsx` ou `public-map-client.tsx` → `app/api/dromap/publications/` → `lib/dromap/server/publications.ts` et `publication-content.ts`. Images dans `app/library/[slug]/*-image/route.ts`. |
| Offres, droits, bêta, paiement ou téléchargement acheté | `lib/dromap/product.ts`, `lib/dromap/plans.ts` et `lib/dromap/release-mode.ts` → `components/dromap-product/product-runtime.tsx` ou `pricing-client.tsx` → `app/api/dromap/billing/` et `lib/dromap/server/billing.ts`. Le retour de paiement passe par `app/confirmation/page.tsx`. Pour Stripe, voir `lib/dromap/server/stripe.ts` et la route `webhook/`. |
| Comparer les formules | `app/pricing/page.tsx` affiche l’annonce en bêta ou charge `components/dromap-product/pricing-client.tsx`. Les cartes Gratuit, Plus et Pro et la rangée Export Max utilisent les prix de `lib/dromap/plans.ts`. Le sélecteur de période actualise les prix, les économies et la période transmise à Stripe pour Plus et Pro. |
| Sécurité des requêtes, accès aux données ou schéma PostgreSQL | Route concernée → `lib/dromap/server/request-security.ts`, `supabase-rest.ts` ou `security-rpc.ts` → `supabase/migrations/` → `tests/security/`. Pour conservation et purge, voir [le guide d’exploitation](docs/data-retention-operations.md). |
| Aide, réglages, contact, confidentialité ou suivi d’audience | `components/dromap-product/help-client.tsx` pour la palette et le classement des articles, `settings-client.tsx`, `contact-dialog.tsx` ou `web-analytics.tsx`. Selon le problème, voir `app/api/dromap/contact/route.ts`, `lib/dromap/privacy-settings.ts` et les pages juridiques sous `app/`. |
| SEO, identité, icônes ou ressources statiques | `proxy.ts` transmet la langue de `/fr` et `/en` à `app/layout.tsx` pour l’attribut `lang` du HTML. Les métadonnées viennent de `lib/dromap/seo.ts`. `app/robots.ts` indique `app/sitemap.ts`. Les pages de tarifs, de crédits et de bibliothèque rendent leur contenu avant l’hydratation. `app/library/page.tsx` et `app/api/dromap/publications/route.ts` partagent `readPublicLibrary` et son cache. Ressources dans `public/` et générateurs dans `scripts/`. |
| Atlas pédagogique local | `atelier-local/index.html` → `atelier-local/course.js`, `curriculum.js` ou `atlas.js`. Données dans `atelier-local/maps/`, génération dans `atelier-local/build-atlas.mjs`, serveur dans `atelier-local/serve.mjs`. |

## Flux et frontières

- **Interface.** Next.js App Router expose les pages et API dans `app/`. Les composants produit relient les parcours aux stores Zustand. `editor/` compose la carte côté navigateur avec React Leaflet, Leaflet, Geoman et, selon le fond, MapLibre. Le créateur de marqueurs utilise Fabric.js.
- **Édition.** Les contrôleurs modifient les stores. Les composants de carte et de rendu lisent leurs états. Le modèle d’objet et les normalisations vivent dans `lib/dromap/`. Les miniatures de Mes projets sont actualisées à l’ouverture via l’autosauvegarde et ne remplacent l’image existante que si le fond est rendu. Les imports GeoJSON et Overture disposent de workers. La page de rendu et l’éditeur de projet passent par le même client projet.
- **Persistance.** L’autosauvegarde prend un snapshot des stores. Le store produit utilise le stockage navigateur pour les données locales et appelle les API de projet pour un compte connecté. Le codec et son worker préparent le contenu, et les API gèrent les révisions, manifestes et fragments Supabase. La bibliothèque personnelle et les sources de publication ont leurs propres flux.
- **Corbeille.** La page anime les lignes retirées du store produit. La restauration met à jour l’état local et programme la synchronisation habituelle. Pour une suppression définitive, la page exige un appui prolongé et le store attend la confirmation du serveur si le projet appartient à un compte.
- **Services.** Supabase fournit l’authentification et les données, Stripe la facturation, OpenAI la planification IA et le serveur SMTP le formulaire Contact. Les routes géographiques relaient les sources utiles telles que Nominatim, Overpass et geoBoundaries selon le parcours. Le déploiement Next.js et la mesure d’audience s’appuient sur Vercel. Les migrations locales décrivent le schéma versionné. Voir [le mode bêta](docs/beta-release.md) pour les différences de droits.
- **Vérification.** Les tests Node couvrent les familles fonctionnelles dans `tests/`, avec suites dédiées dans `tests/ai/` et `tests/security/`. Les documents historiques, les audits et les recettes sont répertoriés ci-dessous. Le fichier `package.json` donne les scripts du dépôt.

## Index complet des fichiers

L’index couvre les fichiers suivis et les fichiers de travail non ignorés présents lors de la mise à jour. Les dépendances installées, sorties de build, caches et fichiers locaux ignorés restent hors inventaire. Chaque chemin figure également dans [ARCH_Precis.md](ARCH_Precis.md), avec son rôle.

<details>
<summary>Racine · 27 fichiers</summary>

```text
.gitignore
AGENTS.md
ARCH_Precis.md
ARCHITECTURE.md
AUDIT_LICENCES_ET_PROTECTION_2026-08-17.md
CLAUDE.md
dromap_correctif_ia_recherche_sans_chevauchement_2026-08-17.patch
DROMAP_STRUCTURAL_RENAMING_REPORT.md
eslint.config.mjs
LICENSE
next.config.ts
package.json
PERFORMANCE_AUDIT.md
PERFORMANCE_PHASE1_RESULTS.md
PERFORMANCE_PHASE2_BENCHMARK.md
PERFORMANCE_PHASE2B_RESULTS.md
pnpm-lock.yaml
pnpm-workspace.yaml
postcss.config.mjs
proxy.ts
README_PATCH.txt
README.md
s.env
SECURITY_HIGH_FIXES_2026-09-10.md
SECURITY_LOW_FIXES_2026-09-11.md
SECURITY_MEDIUM_FIXES_2026-09-11.md
tsconfig.json
type-errors.txt
```

</details>

<details>
<summary>Pages, layouts et images de route · 37 fichiers</summary>

```text
app/[lang]/conditions-generales/page.tsx
app/[lang]/confidentialite/page.tsx
app/[lang]/credits/page.tsx
app/[lang]/editor/page.tsx
app/[lang]/forgot-password/page.tsx
app/[lang]/help/page.tsx
app/[lang]/layout.tsx
app/[lang]/login/page.tsx
app/[lang]/page.tsx
app/[lang]/pricing/page.tsx
app/[lang]/resend-confirmation/page.tsx
app/[lang]/reset-password/page.tsx
app/[lang]/signup/page.tsx
app/account/page.tsx
app/accueil/page.tsx
app/apple-icon.png
app/conditions-generales/page.tsx
app/confidentialite/page.tsx
app/confirmation/page.tsx
app/credits/page.tsx
app/dashboard/page.tsx
app/dromap-select.css
app/editor/layout.tsx
app/editor/page.tsx
app/forgot-password/page.tsx
app/globals.css
app/help/page.tsx
app/icon.png
app/layout.tsx
app/library/[slug]/page.tsx
app/library/[slug]/preview-image/route.ts
app/library/[slug]/share-image/route.ts
app/library/page.tsx
app/login/page.tsx
app/manifest.ts
app/not-found.tsx
app/page.tsx
app/pricing/page.tsx
app/projects/[projectId]/editor/page.tsx
app/projects/[projectId]/render/page.tsx
app/projects/[projectId]/setup/page.tsx
app/projects/new/layout.tsx
app/projects/new/page.tsx
app/resend-confirmation/page.tsx
app/reset-password/page.tsx
app/robots.ts
app/settings/page.tsx
app/signup/page.tsx
app/sitemap.ts
app/trash/page.tsx
```

</details>

<details>
<summary>API Next.js · 41 fichiers</summary>

```text
app/api/dromap/account/device-session/route.ts
app/api/dromap/account/email/route.ts
app/api/dromap/account/password/route.ts
app/api/dromap/account/profile/route.ts
app/api/dromap/account/route.ts
app/api/dromap/account/usage/route.ts
app/api/dromap/ai/fetch-geojson/route.ts
app/api/dromap/ai/route.ts
app/api/dromap/auth/adopt/route.ts
app/api/dromap/auth/request-reset/route.ts
app/api/dromap/auth/resend-confirmation/route.ts
app/api/dromap/auth/session/route.ts
app/api/dromap/auth/sign-in/route.ts
app/api/dromap/auth/sign-out/route.ts
app/api/dromap/auth/sign-up/route.ts
app/api/dromap/billing/checkout/confirm/route.ts
app/api/dromap/billing/checkout/route.ts
app/api/dromap/billing/portal/route.ts
app/api/dromap/billing/single-map/downloaded/route.ts
app/api/dromap/billing/status/route.ts
app/api/dromap/billing/webhook/route.ts
app/api/dromap/buildings/reverse-names/route.ts
app/api/dromap/buildings/route.ts
app/api/dromap/contact/route.ts
app/api/dromap/geojson-library/geoboundaries/route.ts
app/api/dromap/library/chunks/[chunkIndex]/route.ts
app/api/dromap/library/route.ts
app/api/dromap/place-search/route.ts
app/api/dromap/projects/[projectId]/chunks/[chunkIndex]/route.ts
app/api/dromap/projects/[projectId]/route.ts
app/api/dromap/projects/route.ts
app/api/dromap/publications/[slug]/download/route.ts
app/api/dromap/publications/[slug]/register-copy/route.ts
app/api/dromap/publications/[slug]/route.ts
app/api/dromap/publications/[slug]/source/chunks/[chunkIndex]/route.ts
app/api/dromap/publications/[slug]/source/route.ts
app/api/dromap/publications/mine/route.ts
app/api/dromap/publications/preflight/route.ts
app/api/dromap/publications/project/[projectId]/route.ts
app/api/dromap/publications/route.ts
app/api/dromap/routes/route.ts
```

</details>

<details>
<summary>Composants produit · 52 fichiers</summary>

```text
components/dromap-product/account-client.tsx
components/dromap-product/ai-assistant-icon.tsx
components/dromap-product/auth-shell.tsx
components/dromap-product/basemap-live-preview.tsx
components/dromap-product/editor-loading-overlay.tsx
components/dromap-product/beta-banner.tsx
components/dromap-product/beta-notice.tsx
components/dromap-product/checkout-confirmation-client.tsx
components/dromap-product/cloud-status-indicator.tsx
components/dromap-product/contact-dialog.tsx
components/dromap-product/credits-client.tsx
components/dromap-product/dashboard-client.tsx
components/dromap-product/dashboard-project-card.module.css
components/dromap-product/dashboard-project-export-dialog.tsx
components/dromap-product/dashboard-project-publication-dialog.tsx
components/dromap-product/dromap-brand.tsx
components/dromap-product/editor-inspector.module.css
components/dromap-product/editor-inspector.tsx
components/dromap-product/editor-tour.tsx
components/dromap-product/forgot-password-client.tsx
components/dromap-product/help-client.tsx
components/dromap-product/home-account-actions.tsx
components/dromap-product/home-page.module.css La scène de l’encart réserve un espace adaptatif entre le texte et la carte.
components/dromap-product/home-page.tsx
components/dromap-product/home-map-galleries.tsx
components/dromap-product/home-map-demonstrations.tsx
components/dromap-product/home-buildings.tsx
components/dromap-product/home-editor-legend.tsx
components/dromap-product/home-map-output.tsx
components/dromap-product/home-map-story.tsx
components/dromap-product/home-scene-playback.ts
components/dromap-product/home-share-button.tsx
components/dromap-product/home-spotlight-nav.tsx
components/dromap-product/home-step-nav.tsx
components/dromap-product/language-provider.tsx
components/dromap-product/legal-contact-link.tsx
components/dromap-product/legal-page-shell.tsx
components/dromap-product/login-client.tsx
components/dromap-product/mobile-workspace.module.css
components/dromap-product/password-field.tsx
components/dromap-product/personal-library-sync.tsx
components/dromap-product/pricing-client.tsx
components/dromap-product/product-bootstrap.tsx
components/dromap-product/product-navigation.module.css
components/dromap-product/product-navigation.tsx
components/dromap-product/product-runtime.tsx
components/dromap-product/product-shell.tsx
components/dromap-product/project-autosave.tsx
components/dromap-product/project-editor-client.tsx
components/dromap-product/project-editor-topbar.tsx
components/dromap-product/project-info-dialog.tsx
components/dromap-product/project-setup-client.tsx
components/dromap-product/project-sync-conflict-dialog.tsx
components/dromap-product/public-library-client.tsx
components/dromap-product/public-map-client.tsx
components/dromap-product/resend-confirmation-client.tsx
components/dromap-product/reset-password-client.tsx
components/dromap-product/restricted-ai-trigger.tsx
components/dromap-product/settings-client.tsx
components/dromap-product/settings-controls.module.css
components/dromap-product/signup-client.tsx
components/dromap-product/single-device-guard.tsx
components/dromap-product/trash-client.tsx
components/dromap-product/web-analytics.tsx
```

</details>

<details>
<summary>Briques UI · 6 fichiers</summary>

```text
components/dromap-ui/button.tsx
components/dromap-ui/dialog.tsx
components/dromap-ui/empty-state.tsx
components/dromap-ui/export-progress.tsx
components/dromap-ui/page-skeleton.tsx
components/dromap-ui/status-badge.tsx
```

</details>

<details>
<summary>Éditeur cartographique · 170 fichiers</summary>

```text
editor/active-tool-outside-workspace-click-guard.tsx
editor/adaptive-wheel-zoom-controller.tsx
editor/advanced-legend-editor.tsx
editor/ai-building-source.ts
editor/ai-flow-geometry.ts
editor/attached-feature-layers.ts
editor/basemap-attribution-control.tsx
editor/basemap-boundaries-layer.tsx
editor/basemap-bounds-mask-layer.tsx
editor/basemap-controls.tsx
editor/basemap-labels-button.tsx
editor/basemap-symbol-panes.ts
editor/basemap-viewport-bounds.ts
editor/building-selection-modal.tsx
editor/cached-satellite-tile-layer.tsx
editor/color-picker.tsx
editor/color-marker-symbols.ts
editor/credits-panel.tsx
editor/curved-line-tool-layer.tsx
editor/country-flag-artwork.generated.ts
editor/country-flag-data.ts
editor/custom-marker-composition.ts
editor/custom-marker-designer-modal.tsx
editor/custom-marker-designer.module.css
editor/custom-marker-fabric-canvas.tsx
editor/custom-marker-font.ts
editor/custom-marker-hit-area.ts
editor/custom-marker-library.tsx
editor/custom-marker-line-geometry.ts
editor/custom-marker-placement.ts
editor/custom-marker-properties.tsx
editor/custom-marker-rendering.ts
editor/custom-marker-snapping.ts
editor/custom-markers-bootstrap.tsx
editor/debug-panel.tsx
editor/drawing-tool-controller.tsx
editor/drawing-tool-preview-layer.tsx
editor/dromap-ai-capabilities.ts
editor/dromap-ai-command-editor.tsx
editor/dromap-ai-context.ts
editor/dromap-ai-executor.ts
editor/dromap-ai-label-policy.ts
editor/dromap-ai-map-bridge.tsx
editor/dromap-ai-panel.tsx
editor/dromap-ai-repair.ts
editor/dromap-ai-router.ts
editor/dromap-ai-schema.ts
editor/dromap-ai-types.ts
editor/dromap-ai-validator.ts
editor/dromap-ai-vector-source.ts
editor/dromap-layer-to-geojson-conversion.ts
editor/editor-action-buttons.tsx
editor/editor-keyboard-shortcuts.tsx
editor/editor-map.tsx
editor/editor-only/editor-geojson-layers-renderer.tsx
editor/editor-only/geojson-viewport-index.ts
editor/editor-only/geojson-detail.ts
editor/editor-only/geojson-detail.worker.ts
editor/editor-surface.tsx
editor/export-attribution.ts
editor/export-controls.tsx
editor/export-custom-legend.ts
editor/export-download.ts
editor/export-layout.ts
editor/export-leaflet-preview.tsx
editor/export-legend-controls.tsx
editor/export-legend-layout.ts
editor/export-map-element-artwork.ts
editor/export-map-insets.tsx
editor/export-north-arrow.ts
editor/export-preview-disposal.ts
editor/export-preview-scene.tsx
editor/export-scale.ts
editor/export-setup-panel.tsx
editor/export-text-metrics.ts
editor/export-validation.ts
editor/feature-duplication-map-bridge.tsx
editor/feature-duplication.ts
editor/feature-group-actions.tsx
editor/feature-layer-delete-command.tsx
editor/feature-map-labels.ts
editor/feature-style.ts
editor/feature-visual-scale-bridge.tsx
editor/features-store-renderer.tsx
editor/features-style-sync.tsx
editor/floating-panel-portal.tsx
editor/floating-panel-z-index.ts
editor/freehand-line-tool-layer.tsx
editor/freehand-zone-tool-layer.tsx
editor/full-world-screen-frame.ts
editor/geojson-data-catalog.ts
editor/geojson-feature-settings.tsx
editor/geojson-file-import-types.ts
editor/geojson-file-import.ts
editor/geojson-file-import.worker.ts
editor/geojson-import-choices.tsx
editor/geojson-geoboundaries-countries.ts
editor/geojson-clusters.ts
editor/geojson-layer-conversion.ts
editor/geojson-layer-legend.ts
editor/geojson-layer-style.ts
editor/geojson-layers-renderer.tsx
editor/geojson-leaflet-rendering.ts
editor/geojson-library-browser.tsx
editor/geoman-controls.tsx
editor/graphic-zoom-controls.tsx
editor/graphic-zoom-viewport.tsx
editor/import-launcher-events.ts
editor/inset-artwork.tsx
editor/inset-editing-workspace.tsx
editor/layers-panel.tsx
editor/leaflet-feature-zoom.ts
editor/legend-entry.ts
editor/legend-panel.tsx
editor/line-arrow.ts
editor/map-dock-button.tsx
editor/map-view-controller.tsx
editor/maplibre-basemap-layer.tsx
editor/marker-cluster-controls.tsx
editor/marker-symbol-aliases.ts
editor/marker-symbol-catalog.ts
editor/marker-symbol-library.tsx
editor/marker-symbol-data.ts
editor/marker-symbol-search.ts
editor/marker-symbol.ts
editor/military-marker-symbols.ts
editor/mode-toolbar.tsx
editor/nato-catalogue-artwork.generated.ts
editor/nato-catalogue-index.generated.ts
editor/nato-catalogue-picker.tsx
editor/nato-marker-options.tsx
editor/nato-marker-symbols.ts
editor/openfreemap-maplibre.ts
editor/overture-buildings-client.ts
editor/overture-buildings-protocol.ts
editor/overture-buildings-runtime.ts
editor/overture-buildings.worker.ts
editor/pinhead-marker-symbols.ts
editor/place-search-control.tsx
editor/place-search-navigation.ts
editor/project-file-import.ts
editor/quick-shape.ts
editor/render-keyboard-history.tsx
editor/road-import-controller.tsx
editor/road-import-runtime.ts
editor/route-selection-modal.tsx
editor/save-load-controls.tsx
editor/saved-layers-library-modal.tsx
editor/scaled-marker-icon.ts
editor/segmented-radio-group.tsx
editor/selected-feature-actions.tsx
editor/selected-feature-group-frame.tsx
editor/selected-feature-highlight.tsx
editor/selected-feature-map-interactions.tsx
editor/selected-marker-rotation-handle.tsx
editor/selected-text-inline-editor.tsx
editor/selected-text-resize-handle.tsx
editor/selected-text-rotation-handle.tsx
editor/selected-zone-shape-rotation-handle.tsx
editor/settings-controls.module.css
editor/text-rendering.ts
editor/text-tool-layer.tsx
editor/tool-button-motion.module.css
editor/trace-line-tool-layer.tsx
editor/undo-redo-controls.tsx
editor/use-marker-symbol-catalog.ts
editor/use-place-search-map-navigation.ts
editor/use-point-feature-handle-position.ts
editor/use-viewport-popover.ts
editor/workspace-actions.tsx
editor/workspace-bounds-layer.tsx
editor/workspace-feature-intersection.ts
editor/workspace-interaction-guard.tsx
editor/workspace-mask-layer.tsx
editor/world-basemap-snapshot-layer.tsx
editor/world-basemap-snapshot.ts
editor/zone-fill-tool-layer.tsx
editor/zone-fill.ts
editor/zone-hatching.ts
editor/zone-outline.ts
editor/zone-style.ts
```

</details>

<details>
<summary>Stores Zustand · 24 fichiers</summary>

```text
stores/dromap-product.ts
stores/editor-basemap.ts
stores/editor-custom-markers.ts
stores/editor-drawing-options.ts
stores/editor-export.ts
stores/editor-feature-settings-preview.ts
stores/editor-features.ts
stores/editor-geojson-layers.ts
stores/editor-graphic-zoom.ts
stores/editor-history-coordinator.ts
stores/editor-layer-commands.ts
stores/editor-layers.ts
stores/editor-map-labels.ts
stores/editor-map-scope.ts
stores/editor-map-view.ts
stores/editor-mode.ts
stores/editor-selection.ts
stores/editor-text-edit.ts
stores/editor-tool-shortcuts.ts
stores/editor-tool.ts
stores/editor-workspace.ts
stores/editor-world-snapshot.ts
stores/features-store-renderer.tsx
stores/selected-feature-actions.tsx
```

</details>

<details>
<summary>Bibliothèque métier et clients API · 55 fichiers</summary>

```text
lib/dromap/account.ts
lib/dromap/basemap-boundaries.ts
lib/dromap/basemap.ts
lib/dromap/billing.ts
lib/dromap/bounded-stream.ts
lib/dromap/credits.ts
lib/dromap/cluster-heat.ts
lib/dromap/curved-line.ts
lib/dromap/drag-preview.ts
lib/dromap/editor-mode.ts
lib/dromap/editor-project-persistence.ts
lib/dromap/feature-order.ts
lib/dromap/feature-visual-scale.ts
lib/dromap/feature.ts
lib/dromap/font-family.ts
lib/dromap/geoman-sync.ts
lib/dromap/geoman-toolbar.ts
lib/dromap/graphic-zoom.ts
lib/dromap/guest-watermark.ts
lib/dromap/i18n/auth-en.ts
lib/dromap/i18n/auth-fr.ts
lib/dromap/i18n/en.ts
lib/dromap/i18n/fr.ts
lib/dromap/i18n/help-en.ts
lib/dromap/i18n/locale.ts
lib/dromap/i18n/public-en.ts
lib/dromap/i18n/public-fr.ts
lib/dromap/i18n/request.ts
lib/dromap/i18n/ui-en.ts
lib/dromap/latest-indexed-writer.ts
lib/dromap/layer-id.ts
lib/dromap/legal-public.ts
lib/dromap/line-attachments.ts
lib/dromap/map-insets.ts
lib/dromap/map-navigation.ts
lib/dromap/marker-clusters.ts
lib/dromap/map-view.ts
lib/dromap/nato-marker-style.ts
lib/dromap/osm-overpass-presets.ts
lib/dromap/osm-overpass.ts
lib/dromap/place-search-coordinates.ts
lib/dromap/plans.ts
lib/dromap/preferences.ts
lib/dromap/privacy-settings.ts
lib/dromap/product.ts
lib/dromap/project-payload-codec.ts
lib/dromap/project-payload-worker-client.ts
lib/dromap/project-payload.worker.ts
lib/dromap/project-quota.ts
lib/dromap/project-thumbnail.ts
lib/dromap/publication-source.ts
lib/dromap/publications.ts
lib/dromap/release-mode.ts
lib/dromap/remote-library.ts
lib/dromap/remote-projects.ts
lib/dromap/road-import.ts
lib/dromap/safe-marker-svg.ts
lib/dromap/safe-return-to.ts
lib/dromap/scoped-project-cache.ts
lib/dromap/seo.ts
lib/dromap/site-url.ts
lib/dromap/workspace-bounds.ts
lib/dromap/workspace-object-loading.ts
lib/dromap/workspace-rectangle.ts
lib/dromap/workspace-validation.ts
lib/dromap/workspace-zoom.ts
lib/leaflet-icon.ts
```

</details>

<details>
<summary>Services et utilitaires serveur · 24 fichiers</summary>

```text
lib/dromap/server/abuse-limit.ts
lib/dromap/server/ai-access.ts
lib/dromap/server/ai-bulk-geodata.ts
lib/dromap/server/beta-projects.ts
lib/dromap/server/billing.ts
lib/dromap/server/contact-attachment.ts
lib/dromap/server/image-data-url.ts
lib/dromap/server/land-boundaries.ts
lib/dromap/server/legal.ts
lib/dromap/server/openai-provider.ts
lib/dromap/server/osm-buildings.ts
lib/dromap/server/overpass.ts
lib/dromap/server/public-url.ts
lib/dromap/server/publication-content.ts
lib/dromap/server/publication-copy-proof.ts
lib/dromap/server/publications.ts
lib/dromap/server/recovery-session.ts
lib/dromap/server/request-security.ts
lib/dromap/server/research-evidence.ts
lib/dromap/server/road-overpass.ts
lib/dromap/server/security-rpc.ts
lib/dromap/server/stored-payload.ts
lib/dromap/server/stripe.ts
lib/dromap/server/supabase-rest.ts
```

</details>

<details>
<summary>Migrations et modèles Supabase · 23 fichiers</summary>

```text
supabase/migrations/20260815_dromap_p0_accounts_projects.sql
supabase/migrations/20260816_dromap_p0_cloud_foundation.sql
supabase/migrations/20260816_dromap_p0_single_device.sql
supabase/migrations/20260816_dromap_p0_trash_lifecycle.sql
supabase/migrations/20260818_dromap_billing_stripe.sql
supabase/migrations/20260818_dromap_single_map_download_lock.sql
supabase/migrations/20260820_dromap_publication_permissions.sql
supabase/migrations/20260820_dromap_publications_repair_v18_12.sql
supabase/migrations/20260820_dromap_publications.sql
supabase/migrations/20260910_dromap_security_hardening.sql
supabase/migrations/20260911_dromap_medium_security.sql
supabase/migrations/20260917_dromap_retention.sql
supabase/migrations/20261102203608_dromap_beta_release.sql
supabase/migrations/20261105122343_dromap_email_exists.sql
supabase/migrations/20261105174937_dromap_admin_users_overview.sql
supabase/migrations/20261105175633_dromap_admin_users_overview_details.sql
supabase/migrations/20261106171831_dromap_tester_project_quota.sql
supabase/migrations/20261116082531_restrict_automatic_function_execution.sql
supabase/migrations/20261116153000_dromap_beta_ai_access.sql
supabase/migrations/20261208192523_dromap_admin_users_overview_inactivity.sql
supabase/migrations/20261216104024_dromap_admin_users_overview_account_age.sql
supabase/templates/confirmation.html
supabase/templates/recovery.html
supabase/templates/README.md
```

</details>

<details>
<summary>Tests, fixtures et recettes · 40 fichiers</summary>

```text
tests/ai-bulk-geodata.test.mjs
tests/ai-label-policy.test.mjs
tests/ai/assistant-contract.test.mjs
tests/ai/assistant-controls.test.mjs
tests/ai/battery-regressions.test.mjs
tests/ai/reported-regressions.test.mjs
tests/basemap-labels.test.mjs
tests/basemap-zone-fill.test.mjs
tests/curved-line.test.mjs
tests/custom-marker-composition-recette.md
tests/custom-marker-composition.test.mjs
tests/editable-marker-placement.test.mjs
tests/editor-history-performance.test.mjs
tests/editor-multi-selection.test.mjs
tests/export-legend-interactions.test.mjs
tests/geojson-detail.test.mjs
tests/export-page-title.test.mjs
tests/export-preview-disposal.test.mjs
tests/feature-map-labels.test.mjs
tests/fixtures/overture-buildings.parquet
tests/geoarrow-wasm.test.mjs
tests/map-insets.test.mjs
tests/marker-clusters.test.mjs
tests/marker-symbol-search.test.mjs
tests/nato-marker-presets.test.mjs
tests/project-persistence-performance.test.mjs
tests/project-quota.test.mjs
tests/project-save-safety.test.mjs
tests/react-effects.test.mjs
tests/road-overpass.test.mjs
tests/security/automatic-function-permissions.test.mjs
tests/security/beta-release.test.mjs
tests/security/high-risk.test.mjs
tests/security/load-source.mjs
tests/security/low-risk.test.mjs
tests/security/medium-migration.test.mjs
tests/security/medium-risk.test.mjs
tests/security/publication-images.test.mjs
tests/security/retention.test.mjs
tests/security/security-migration.test.mjs
tests/security/signup-privacy.test.mjs
tests/workspace-draft.test.mjs
```

</details>

<details>
<summary>Scripts de génération · 5 fichiers</summary>

```text
scripts/generate-brand-assets.mjs
scripts/generate-france-basemap-preview.mjs
scripts/generate-nato-catalogue.mjs
scripts/generate-white-basemap-thumbnails.mjs
scripts/prepare-geojson-boundaries.mjs
```

</details>

<details>
<summary>Atelier pédagogique local · 15 fichiers</summary>

```text
atelier-local/atlas.js
atelier-local/build-atlas.mjs
atelier-local/course.js
atelier-local/curriculum.js
atelier-local/index.html
atelier-local/maps/atlas.json
atelier-local/maps/city.jpg
atelier-local/maps/density.json
atelier-local/maps/paris.jpg
atelier-local/maps/photo.jpg
atelier-local/maps/relief.jpg
atelier-local/maps/world.json
atelier-local/quartier.svg
atelier-local/serve.mjs
atelier-local/style.css
```

</details>

<details>
<summary>Documents techniques et historiques · 6 fichiers</summary>

```text
docs/beta-release.md
docs/data-retention-operations.md
Explications_Historique_Consignes/DROMAP_DESIGN.md
Explications_Historique_Consignes/DROMAP_HISTORIQUE.md
Explications_Historique_Consignes/DROMAP_SECURITE.md
Explications_Historique_Consignes/DROMAP_STRUCTURE_ET_EXPLICATIONS.md
```

</details>

<details>
<summary>Ressources publiques · 25 fichiers</summary>

```text
public/basemap-france-regions-preview.svg
public/basemap-nantes-classic.webp
public/basemap-nantes-ign.webp
public/basemap-nantes-light.webp
public/basemap-nantes-satellite.webp
public/dromap_dependency_licenses.csv
public/dromap-icon-192.png
public/dromap-icon-512.png
public/dromap-logo-mark-crop.png
public/dromap-logo.png
public/dromap-logo.svg
public/dromap-share.png
public/examples/exemple-1.webp
public/examples/accueil/batiments-neutres.webp
public/examples/accueil/batiments-styles.webp
public/examples/accueil/densite-regions.webp
public/examples/accueil/encart-limoges.webp
public/examples/accueil/marqueur-perso-france.webp
public/geojson-detail/france-departments-detailed.json
public/geojson-detail/france-regions-detailed.json
public/geojson-detail/natural-earth-countries-10m.json
public/geojson-detail/natural-earth-countries-50m.json
public/geojson-detail/natural-earth-countries-110m.json
public/examples/accueil/TraitsAjout.webp
public/examples/accueil/ZonesAjout.webp
public/examples/accueil/trait-fleche-courbe.webp
public/examples/accueil/trait-fleche-style.webp
public/examples/accueil/zones-styles.webp
public/examples/accueil/zones.webp
public/examples/accueil/fond-blanc-monde-detail.webp
public/examples/accueil/fond-blanc-monde.webp
public/examples/accueil/fond-blanc-sans-voisins.webp
public/examples/accueil/fond-blanc.webp
public/examples/accueil/fond-clair-sans-ecritures.webp
public/examples/accueil/fond-clair.webp
public/examples/accueil/fond-classique-sans-ecritures.webp
public/examples/accueil/fond-classique.webp
public/examples/accueil/france-cadrage.webp
public/examples/accueil/fond-ign-sans-ecritures.webp
public/examples/accueil/fond-ign-zoom.webp
public/examples/accueil/fond-ign.webp
public/examples/accueil/fond-satellite.webp
public/examples/accueil/france-marqueur-1.webp
public/examples/accueil/france-marqueur-2.webp
public/examples/accueil/france-marqueur-3.webp
public/examples/accueil/marqueur-fleches.png
public/examples/accueil/marqueur-pose.webp
public/examples/accueil/marqueur-proprietes.png
public/examples/accueil/quartier-paris.webp
public/examples/accueil/selection-zone.png
public/examples/accueil/trail-hiver.webp
public/examples/accueil/trait-courbe.png
public/favicon.ico
public/file.svg
public/globe.svg
public/next.svg
public/THIRD_PARTY_LICENSES.txt
public/vercel.svg
public/window.svg
```

</details>

<details>
<summary>Vignettes des fonds cartographiques · 352 fichiers</summary>

```text
public/basemap-thumbnails/continent-africa.svg
public/basemap-thumbnails/continent-antarctica.svg
public/basemap-thumbnails/continent-asia.svg
public/basemap-thumbnails/continent-europe-basic.svg
public/basemap-thumbnails/continent-europe.svg
public/basemap-thumbnails/continent-north-america.svg
public/basemap-thumbnails/continent-oceania.svg
public/basemap-thumbnails/continent-south-america.svg
public/basemap-thumbnails/country-afg.svg
public/basemap-thumbnails/country-ago-regions.svg
public/basemap-thumbnails/country-ago.svg
public/basemap-thumbnails/country-alb-regions.svg
public/basemap-thumbnails/country-alb.svg
public/basemap-thumbnails/country-and.svg
public/basemap-thumbnails/country-are.svg
public/basemap-thumbnails/country-arg-regions.svg
public/basemap-thumbnails/country-arg.svg
public/basemap-thumbnails/country-arm-regions.svg
public/basemap-thumbnails/country-arm.svg
public/basemap-thumbnails/country-atg.svg
public/basemap-thumbnails/country-aus-regions.svg
public/basemap-thumbnails/country-aus.svg
public/basemap-thumbnails/country-aut-regions.svg
public/basemap-thumbnails/country-aut.svg
public/basemap-thumbnails/country-aze-regions.svg
public/basemap-thumbnails/country-aze.svg
public/basemap-thumbnails/country-bdi-regions.svg
public/basemap-thumbnails/country-bdi.svg
public/basemap-thumbnails/country-bel-regions.svg
public/basemap-thumbnails/country-bel.svg
public/basemap-thumbnails/country-ben-regions.svg
public/basemap-thumbnails/country-ben.svg
public/basemap-thumbnails/country-bfa-regions.svg
public/basemap-thumbnails/country-bfa.svg
public/basemap-thumbnails/country-bgd-regions.svg
public/basemap-thumbnails/country-bgd.svg
public/basemap-thumbnails/country-bgr-regions.svg
public/basemap-thumbnails/country-bgr.svg
public/basemap-thumbnails/country-bhr.svg
public/basemap-thumbnails/country-bhs.svg
public/basemap-thumbnails/country-bih-regions.svg
public/basemap-thumbnails/country-bih.svg
public/basemap-thumbnails/country-blr-regions.svg
public/basemap-thumbnails/country-blr.svg
public/basemap-thumbnails/country-blz.svg
public/basemap-thumbnails/country-bol-regions.svg
public/basemap-thumbnails/country-bol.svg
public/basemap-thumbnails/country-bra-regions.svg
public/basemap-thumbnails/country-bra.svg
public/basemap-thumbnails/country-brb.svg
public/basemap-thumbnails/country-brn.svg
public/basemap-thumbnails/country-btn-regions.svg
public/basemap-thumbnails/country-btn.svg
public/basemap-thumbnails/country-bwa-regions.svg
public/basemap-thumbnails/country-bwa.svg
public/basemap-thumbnails/country-caf-regions.svg
public/basemap-thumbnails/country-caf.svg
public/basemap-thumbnails/country-can-regions.svg
public/basemap-thumbnails/country-can.svg
public/basemap-thumbnails/country-che-regions.svg
public/basemap-thumbnails/country-che.svg
public/basemap-thumbnails/country-chl-regions.svg
public/basemap-thumbnails/country-chl.svg
public/basemap-thumbnails/country-chn-regions.svg
public/basemap-thumbnails/country-chn.svg
public/basemap-thumbnails/country-civ-regions.svg
public/basemap-thumbnails/country-civ.svg
public/basemap-thumbnails/country-cmr-regions.svg
public/basemap-thumbnails/country-cmr.svg
public/basemap-thumbnails/country-cod-regions.svg
public/basemap-thumbnails/country-cod.svg
public/basemap-thumbnails/country-cog-regions.svg
public/basemap-thumbnails/country-cog.svg
public/basemap-thumbnails/country-col-regions.svg
public/basemap-thumbnails/country-col.svg
public/basemap-thumbnails/country-com.svg
public/basemap-thumbnails/country-cpv.svg
public/basemap-thumbnails/country-cri-regions.svg
public/basemap-thumbnails/country-cri.svg
public/basemap-thumbnails/country-cub-regions.svg
public/basemap-thumbnails/country-cub.svg
public/basemap-thumbnails/country-cyp.svg
public/basemap-thumbnails/country-cze-regions.svg
public/basemap-thumbnails/country-cze.svg
public/basemap-thumbnails/country-deu-regions.svg
public/basemap-thumbnails/country-deu.svg
public/basemap-thumbnails/country-dji.svg
public/basemap-thumbnails/country-dma.svg
public/basemap-thumbnails/country-dnk-regions.svg
public/basemap-thumbnails/country-dnk.svg
public/basemap-thumbnails/country-dom-regions.svg
public/basemap-thumbnails/country-dom.svg
public/basemap-thumbnails/country-dza-regions.svg
public/basemap-thumbnails/country-dza.svg
public/basemap-thumbnails/country-ecu-regions.svg
public/basemap-thumbnails/country-ecu.svg
public/basemap-thumbnails/country-egy-regions.svg
public/basemap-thumbnails/country-egy.svg
public/basemap-thumbnails/country-eri-regions.svg
public/basemap-thumbnails/country-eri.svg
public/basemap-thumbnails/country-esh.svg
public/basemap-thumbnails/country-esp-regions.svg
public/basemap-thumbnails/country-esp.svg
public/basemap-thumbnails/country-est-regions.svg
public/basemap-thumbnails/country-est.svg
public/basemap-thumbnails/country-eth-regions.svg
public/basemap-thumbnails/country-eth.svg
public/basemap-thumbnails/country-fin-regions.svg
public/basemap-thumbnails/country-fin.svg
public/basemap-thumbnails/country-fji.svg
public/basemap-thumbnails/country-fsm.svg
public/basemap-thumbnails/country-gab-regions.svg
public/basemap-thumbnails/country-gab.svg
public/basemap-thumbnails/country-gbr-regions.svg
public/basemap-thumbnails/country-gbr.svg
public/basemap-thumbnails/country-geo-regions.svg
public/basemap-thumbnails/country-geo.svg
public/basemap-thumbnails/country-gha-regions.svg
public/basemap-thumbnails/country-gha.svg
public/basemap-thumbnails/country-gin-regions.svg
public/basemap-thumbnails/country-gin.svg
public/basemap-thumbnails/country-gmb.svg
public/basemap-thumbnails/country-gnb.svg
public/basemap-thumbnails/country-gnq.svg
public/basemap-thumbnails/country-grc-regions.svg
public/basemap-thumbnails/country-grc.svg
public/basemap-thumbnails/country-grd.svg
public/basemap-thumbnails/country-grl.svg
public/basemap-thumbnails/country-gtm-regions.svg
public/basemap-thumbnails/country-gtm.svg
public/basemap-thumbnails/country-guy.svg
public/basemap-thumbnails/country-hnd-regions.svg
public/basemap-thumbnails/country-hnd.svg
public/basemap-thumbnails/country-hrv-regions.svg
public/basemap-thumbnails/country-hrv.svg
public/basemap-thumbnails/country-hti-regions.svg
public/basemap-thumbnails/country-hti.svg
public/basemap-thumbnails/country-hun-regions.svg
public/basemap-thumbnails/country-hun.svg
public/basemap-thumbnails/country-idn-regions.svg
public/basemap-thumbnails/country-idn.svg
public/basemap-thumbnails/country-ind-regions.svg
public/basemap-thumbnails/country-ind.svg
public/basemap-thumbnails/country-irl-regions.svg
public/basemap-thumbnails/country-irl.svg
public/basemap-thumbnails/country-irn-regions.svg
public/basemap-thumbnails/country-irn.svg
public/basemap-thumbnails/country-irq-regions.svg
public/basemap-thumbnails/country-irq.svg
public/basemap-thumbnails/country-isl.svg
public/basemap-thumbnails/country-isr.svg
public/basemap-thumbnails/country-ita-regions.svg
public/basemap-thumbnails/country-ita.svg
public/basemap-thumbnails/country-jam-regions.svg
public/basemap-thumbnails/country-jam.svg
public/basemap-thumbnails/country-jor-regions.svg
public/basemap-thumbnails/country-jor.svg
public/basemap-thumbnails/country-jpn-regions.svg
public/basemap-thumbnails/country-jpn.svg
public/basemap-thumbnails/country-kaz-regions.svg
public/basemap-thumbnails/country-kaz.svg
public/basemap-thumbnails/country-ken-regions.svg
public/basemap-thumbnails/country-ken.svg
public/basemap-thumbnails/country-kgz-regions.svg
public/basemap-thumbnails/country-kgz.svg
public/basemap-thumbnails/country-khm-regions.svg
public/basemap-thumbnails/country-khm.svg
public/basemap-thumbnails/country-kir.svg
public/basemap-thumbnails/country-kna.svg
public/basemap-thumbnails/country-kor-regions.svg
public/basemap-thumbnails/country-kor.svg
public/basemap-thumbnails/country-kos.svg
public/basemap-thumbnails/country-kwt.svg
public/basemap-thumbnails/country-lao-regions.svg
public/basemap-thumbnails/country-lao.svg
public/basemap-thumbnails/country-lbn-regions.svg
public/basemap-thumbnails/country-lbn.svg
public/basemap-thumbnails/country-lbr-regions.svg
public/basemap-thumbnails/country-lbr.svg
public/basemap-thumbnails/country-lby-regions.svg
public/basemap-thumbnails/country-lby.svg
public/basemap-thumbnails/country-lca.svg
public/basemap-thumbnails/country-lie.svg
public/basemap-thumbnails/country-lka-regions.svg
public/basemap-thumbnails/country-lka.svg
public/basemap-thumbnails/country-lso-regions.svg
public/basemap-thumbnails/country-lso.svg
public/basemap-thumbnails/country-ltu-regions.svg
public/basemap-thumbnails/country-ltu.svg
public/basemap-thumbnails/country-lux.svg
public/basemap-thumbnails/country-lva-regions.svg
public/basemap-thumbnails/country-lva.svg
public/basemap-thumbnails/country-mar-regions.svg
public/basemap-thumbnails/country-mar.svg
public/basemap-thumbnails/country-mco.svg
public/basemap-thumbnails/country-mda-regions.svg
public/basemap-thumbnails/country-mda.svg
public/basemap-thumbnails/country-mdg-regions.svg
public/basemap-thumbnails/country-mdg.svg
public/basemap-thumbnails/country-mdv.svg
public/basemap-thumbnails/country-mex-regions.svg
public/basemap-thumbnails/country-mex.svg
public/basemap-thumbnails/country-mhl.svg
public/basemap-thumbnails/country-mkd-regions.svg
public/basemap-thumbnails/country-mkd.svg
public/basemap-thumbnails/country-mli-regions.svg
public/basemap-thumbnails/country-mli.svg
public/basemap-thumbnails/country-mlt.svg
public/basemap-thumbnails/country-mmr-regions.svg
public/basemap-thumbnails/country-mmr.svg
public/basemap-thumbnails/country-mne-regions.svg
public/basemap-thumbnails/country-mne.svg
public/basemap-thumbnails/country-mng-regions.svg
public/basemap-thumbnails/country-mng.svg
public/basemap-thumbnails/country-moz-regions.svg
public/basemap-thumbnails/country-moz.svg
public/basemap-thumbnails/country-mrt-regions.svg
public/basemap-thumbnails/country-mrt.svg
public/basemap-thumbnails/country-mus.svg
public/basemap-thumbnails/country-mwi-regions.svg
public/basemap-thumbnails/country-mwi.svg
public/basemap-thumbnails/country-mys-regions.svg
public/basemap-thumbnails/country-mys.svg
public/basemap-thumbnails/country-nam-regions.svg
public/basemap-thumbnails/country-nam.svg
public/basemap-thumbnails/country-ner-regions.svg
public/basemap-thumbnails/country-ner.svg
public/basemap-thumbnails/country-nga-regions.svg
public/basemap-thumbnails/country-nga.svg
public/basemap-thumbnails/country-nic-regions.svg
public/basemap-thumbnails/country-nic.svg
public/basemap-thumbnails/country-nld-regions.svg
public/basemap-thumbnails/country-nld.svg
public/basemap-thumbnails/country-nor-regions.svg
public/basemap-thumbnails/country-nor.svg
public/basemap-thumbnails/country-npl-regions.svg
public/basemap-thumbnails/country-npl.svg
public/basemap-thumbnails/country-nru.svg
public/basemap-thumbnails/country-nzl-regions.svg
public/basemap-thumbnails/country-nzl.svg
public/basemap-thumbnails/country-omn-regions.svg
public/basemap-thumbnails/country-omn.svg
public/basemap-thumbnails/country-pak-regions.svg
public/basemap-thumbnails/country-pak.svg
public/basemap-thumbnails/country-pan-regions.svg
public/basemap-thumbnails/country-pan.svg
public/basemap-thumbnails/country-per-regions.svg
public/basemap-thumbnails/country-per.svg
public/basemap-thumbnails/country-phl-regions.svg
public/basemap-thumbnails/country-phl.svg
public/basemap-thumbnails/country-plw.svg
public/basemap-thumbnails/country-png-regions.svg
public/basemap-thumbnails/country-png.svg
public/basemap-thumbnails/country-pol-regions.svg
public/basemap-thumbnails/country-pol.svg
public/basemap-thumbnails/country-prk-regions.svg
public/basemap-thumbnails/country-prk.svg
public/basemap-thumbnails/country-prt-regions.svg
public/basemap-thumbnails/country-prt.svg
public/basemap-thumbnails/country-pry-regions.svg
public/basemap-thumbnails/country-pry.svg
public/basemap-thumbnails/country-pse.svg
public/basemap-thumbnails/country-qat.svg
public/basemap-thumbnails/country-rou-regions.svg
public/basemap-thumbnails/country-rou.svg
public/basemap-thumbnails/country-rus-regions.svg
public/basemap-thumbnails/country-rus.svg
public/basemap-thumbnails/country-rwa-regions.svg
public/basemap-thumbnails/country-rwa.svg
public/basemap-thumbnails/country-sau-regions.svg
public/basemap-thumbnails/country-sau.svg
public/basemap-thumbnails/country-sdn-regions.svg
public/basemap-thumbnails/country-sdn.svg
public/basemap-thumbnails/country-sen-regions.svg
public/basemap-thumbnails/country-sen.svg
public/basemap-thumbnails/country-sgp.svg
public/basemap-thumbnails/country-slb.svg
public/basemap-thumbnails/country-sle.svg
public/basemap-thumbnails/country-slv-regions.svg
public/basemap-thumbnails/country-slv.svg
public/basemap-thumbnails/country-smr.svg
public/basemap-thumbnails/country-som-regions.svg
public/basemap-thumbnails/country-som.svg
public/basemap-thumbnails/country-srb-regions.svg
public/basemap-thumbnails/country-srb.svg
public/basemap-thumbnails/country-ssd-regions.svg
public/basemap-thumbnails/country-ssd.svg
public/basemap-thumbnails/country-stp.svg
public/basemap-thumbnails/country-sur.svg
public/basemap-thumbnails/country-svk-regions.svg
public/basemap-thumbnails/country-svk.svg
public/basemap-thumbnails/country-svn-regions.svg
public/basemap-thumbnails/country-svn.svg
public/basemap-thumbnails/country-swe-regions.svg
public/basemap-thumbnails/country-swe.svg
public/basemap-thumbnails/country-swz-regions.svg
public/basemap-thumbnails/country-swz.svg
public/basemap-thumbnails/country-syc.svg
public/basemap-thumbnails/country-syr-regions.svg
public/basemap-thumbnails/country-syr.svg
public/basemap-thumbnails/country-tcd-regions.svg
public/basemap-thumbnails/country-tcd.svg
public/basemap-thumbnails/country-tgo-regions.svg
public/basemap-thumbnails/country-tgo.svg
public/basemap-thumbnails/country-tha-regions.svg
public/basemap-thumbnails/country-tha.svg
public/basemap-thumbnails/country-tjk-regions.svg
public/basemap-thumbnails/country-tjk.svg
public/basemap-thumbnails/country-tkm-regions.svg
public/basemap-thumbnails/country-tkm.svg
public/basemap-thumbnails/country-tls.svg
public/basemap-thumbnails/country-ton.svg
public/basemap-thumbnails/country-tto.svg
public/basemap-thumbnails/country-tun-regions.svg
public/basemap-thumbnails/country-tun.svg
public/basemap-thumbnails/country-tur-regions.svg
public/basemap-thumbnails/country-tur.svg
public/basemap-thumbnails/country-tuv.svg
public/basemap-thumbnails/country-twn.svg
public/basemap-thumbnails/country-tza-regions.svg
public/basemap-thumbnails/country-tza.svg
public/basemap-thumbnails/country-uga-regions.svg
public/basemap-thumbnails/country-uga.svg
public/basemap-thumbnails/country-ukr-regions.svg
public/basemap-thumbnails/country-ukr.svg
public/basemap-thumbnails/country-ury-regions.svg
public/basemap-thumbnails/country-ury.svg
public/basemap-thumbnails/country-usa-regions.svg
public/basemap-thumbnails/country-usa.svg
public/basemap-thumbnails/country-uzb-regions.svg
public/basemap-thumbnails/country-uzb.svg
public/basemap-thumbnails/country-vat.svg
public/basemap-thumbnails/country-vct.svg
public/basemap-thumbnails/country-ven-regions.svg
public/basemap-thumbnails/country-ven.svg
public/basemap-thumbnails/country-vnm-regions.svg
public/basemap-thumbnails/country-vnm.svg
public/basemap-thumbnails/country-vut.svg
public/basemap-thumbnails/country-wsm.svg
public/basemap-thumbnails/country-yem-regions.svg
public/basemap-thumbnails/country-yem.svg
public/basemap-thumbnails/country-zaf-regions.svg
public/basemap-thumbnails/country-zaf.svg
public/basemap-thumbnails/country-zmb-regions.svg
public/basemap-thumbnails/country-zmb.svg
public/basemap-thumbnails/country-zwe-regions.svg
public/basemap-thumbnails/country-zwe.svg
public/basemap-thumbnails/france-departments.svg
public/basemap-thumbnails/france-outline.svg
public/basemap-thumbnails/france-regions.svg
public/basemap-thumbnails/white-borders-basic.svg
public/basemap-thumbnails/white-borders.svg
```

</details>
