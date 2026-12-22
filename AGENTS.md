<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Délégation locale avec LocalAgentBridge

- Traite les sous-tâches directement par défaut. Utilise LocalAgentBridge seulement si tu peux identifier un gain de temps probable, en comptant l’attente et la vérification, ou un apport concret qui te manque déjà, comme un cas limite ou un second regard sur une question précise. La simplicité d’une sous-tâche ne suffit pas à justifier une délégation.
- Garde Codex comme superviseur. Codex décide de l’architecture, modifie les fichiers et valide les résultats. Traite directement les tâches sensibles, complexes ou irréversibles.
- Regroupe les demandes liées et transmets uniquement les extraits nécessaires et assainis. Exclue les fichiers `.env`, les secrets, les identifiants et les données personnelles. Vérifie le brouillon, ses hypothèses et ses cas limites avant toute intégration.
- Une fois la délégation lancée, attends son retour. Si elle échoue, expire ou fournit un résultat inutilisable, signale le blocage et attends les instructions de l’utilisateur avant de reprendre toi-même la sous-tâche. Si l’outil est indisponible avant l’appel, signale-le.

## Architecture de DroMap

- Si la demande indique le fichier ou le symbole à corriger, commence par cet emplacement. Sinon, cherche le symptôme avec `rg -n` dans le tableau de [ARCHITECTURE.md](ARCHITECTURE.md). Cherche le chemin exact dans [ARCH_Precis.md](ARCH_Precis.md) si tu as besoin de connaître le rôle du fichier. Ouvre les plages de lignes utiles et élargis la recherche si elles ne suffisent pas.
- Limite le volume des sorties dès l’appel d’outil. Pour une recherche large, commence par les noms de fichiers ou quelques lignes correspondantes. Pour les tests et le build, conserve les journaux complets en local si nécessaire et remonte le bilan, le code de sortie et les erreurs pertinentes. Pour Git, commence par le résumé ou le diff des seuls fichiers concernés.
- Quand tu modifies du code, mets à jour **les deux documents** dans le même changement. Dans `ARCHITECTURE.md`, actualise le parcours, le flux ou les points d’entrée concernés. Dans `ARCH_Precis.md`, actualise les fiches des fichiers touchés. Pour tout ajout, déplacement, renommage ou suppression, synchronise l’index du premier document et les fiches du second.
- Pour une correction locale qui préserve les points d’entrée et les responsabilités, actualise la ligne « Dernière mise à jour » dans les deux documents avec un bref résumé de la correction. Préserve les autres sections.

## Licences tierces

- Quand tu intègres un composant externe, y compris si tu copies ou adaptes son code (par exemple Vengeance UI), ou que tu ajoutes une dépendance (par exemple Motion), mets à jour [public/THIRD_PARTY_LICENSES.txt](public/THIRD_PARTY_LICENSES.txt) dans le même changement. Ajoute le nom du composant ou du paquet, la version ou la référence source utilisée, la notice de copyright d’origine et le texte intégral de la licence applicable, vérifiés dans la source officielle de cette version.
