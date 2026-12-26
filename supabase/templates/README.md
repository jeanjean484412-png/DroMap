# Modèles d’e-mails DroMap

Dans Supabase → Authentication → Email Templates → Confirm sign up :

- Objet : `Confirme ton adresse e-mail — DroMap`
- Corps HTML : `confirmation.html`

Dans Supabase → Authentication → Email Templates → Reset password :

- Objet : `Réinitialiser le mot de passe — DroMap`
- Corps HTML : `recovery.html`

Dans les deux modèles, le bouton et le lien de secours utilisent `{{ .ConfirmationURL }}`. Dans Authentication → URL Configuration, définir l’URL du site sur `https://dromap.fr` et autoriser `https://dromap.fr/**` pour les redirections DroMap, y compris leurs paramètres de confirmation. La récupération redirige vers `/reset-password`.
