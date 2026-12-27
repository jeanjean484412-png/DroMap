# Modèles d’e-mails DroMap

Dans Supabase → Authentication → Email Templates → Confirm sign up :

- Objet : `DroMap · Confirme ton adresse e-mail / Confirm your email address`
- Corps HTML : `confirmation.html`

Dans Supabase → Authentication → Email Templates → Reset password :

- Objet : `DroMap · Réinitialiser le mot de passe / Reset your password`
- Corps HTML : `recovery.html`

Dans les deux modèles, le bouton et le lien de secours utilisent `{{ .ConfirmationURL }}`. Dans Authentication → URL Configuration, définir l’URL du site sur `https://dromap.fr` et autoriser `https://dromap.fr/**` pour les redirections DroMap, y compris leurs paramètres de confirmation. L’inscription et le renvoi redirigent vers `/fr/login` ou `/en/login`. La récupération redirige vers `/fr/reset-password` ou `/en/reset-password`.

La confirmation initiale utilise `dromap_language` dans les métadonnées du compte. Le renvoi et la récupération utilisent l’URL de retour. Pour un autre domaine, adapter les comparaisons de `.RedirectTo` dans les modèles. Les objets proposés sont bilingues. Le modèle de confirmation utilise `/help` pour les comptes sans langue enregistrée, sauf en cas de renvoi en anglais. La version anglaise nécessite le déploiement des routes localisées et de l’API d’inscription.
