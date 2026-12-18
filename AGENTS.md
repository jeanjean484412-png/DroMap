<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Architecture de DroMap

- Si le point d’entrée d’une correction est incertain, consulte le tableau « Points d’entrée par type de correction » dans [ARCHITECTURE.md](ARCHITECTURE.md). Commence par les fichiers indiqués et élargis la recherche si nécessaire. Pour connaître le rôle d’un fichier, cherche son chemin dans [ARCH_Precis.md](ARCH_Precis.md). Lis uniquement les sections utiles à la tâche.
- Quand tu modifies du code, mets à jour **les deux documents** dans le même changement. Dans `ARCHITECTURE.md`, actualise le parcours, le flux ou les points d’entrée concernés. Dans `ARCH_Precis.md`, actualise les fiches des fichiers touchés. Pour tout ajout, déplacement, renommage ou suppression, synchronise l’index du premier document et les fiches du second.
- Pour une correction locale qui préserve les points d’entrée et les responsabilités, actualise la ligne « Dernière mise à jour » dans les deux documents avec un bref résumé de la correction. Préserve les autres sections.
