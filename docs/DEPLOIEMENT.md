# Mettre Dossia en ligne : le guide pas à pas

Ce guide te fait passer de « le code est sur GitHub » à « Dossia est sur mon téléphone et m'envoie mes rappels ».
Compte environ **1 h 30** la première fois. Tu n'as rien à programmer : tu crées des comptes, tu copies des clés et tu cliques.

Tu vas utiliser trois services. Les trois ont une offre gratuite suffisante pour démarrer :

| Service | À quoi il sert | Coût au départ |
|---|---|---|
| **Supabase** | La base de données, les comptes et le stockage des documents | Gratuit |
| **Anthropic** | L'IA qui lit tes documents | Paiement à l'usage, quelques centimes par document. Tu fixes un plafond mensuel |
| **Vercel** | L'hébergement du site | Gratuit |

> **Règle d'or des clés secrètes.** Les clés que tu vas copier donnent accès à tes données. Ne les envoie jamais par WhatsApp ni par e-mail, et ne les colle jamais dans une conversation. Leur seule place est la page « Environment Variables » de Vercel (étape 5). Garde-les le temps du guide dans un bloc-notes sur ton PC, puis supprime ce fichier.

Prépare un bloc-notes avec ces 8 lignes. Tu les rempliras au fil du guide :

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
ANTHROPIC_API_KEY=
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=
CRON_SECRET=
```

---

## Étape 1 : la base de données (Supabase)

### 1.1 Créer le projet

1. Va sur **supabase.com** et clique sur **Start your project**. Inscris-toi avec ton compte GitHub, c'est le plus simple.
2. Clique sur **New project**.
3. Remplis :
   - **Name** : `dossia`
   - **Database Password** : clique sur **Generate a password**, puis copie-le dans ton bloc-notes. Tu n'en auras pas besoin au quotidien, mais garde-le.
   - **Region** : choisis **West EU (Paris)** ou **Central EU (Frankfurt)**. Tes données restent ainsi en Europe (RGPD).
4. Clique sur **Create new project** et attends environ 2 minutes que le projet soit prêt.

### 1.2 Créer les tables

1. Dans le menu de gauche, clique sur **SQL Editor** (l'icône `>_`).
2. Clique sur **New query**.
3. Sur GitHub, ouvre le fichier `dossia/supabase/migrations/0001_schema.sql`. Clique sur **Raw**, sélectionne tout (Ctrl+A), copie (Ctrl+C) et colle dans l'éditeur Supabase.
4. Clique sur **Run** en bas à droite. Le message attendu est **« Success. No rows returned »**.
5. Clique à nouveau sur **New query** et fais la même chose avec `dossia/supabase/migrations/0002_rls.sql`.
   Ce deuxième fichier est le plus important pour ta sécurité : chaque utilisateur ne peut voir que ses propres données.
6. Encore une fois avec `dossia/supabase/migrations/0003_rpc.sql`. Il rend l'enregistrement d'un import « tout ou rien » et gère le passage d'un téléphone d'un compte à l'autre.
7. Vérification : clique sur **Table Editor** dans le menu de gauche. Tu dois voir les tables `appointments`, `tasks`, `dossiers`, `pieces`, etc. Chacune doit porter le petit badge **RLS enabled**, sans avertissement rouge « RLS disabled ».

### 1.3 Fermer les inscriptions publiques

Dossia fonctionne sur invitation : personne ne peut créer de compte sans que tu l'aies invité.

1. Menu de gauche : **Authentication** → **Sign In / Providers**.
2. Désactive l'option **Allow new users to sign up**.
3. Vérifie que le fournisseur **Email** est bien activé.
4. Clique sur **Save**.

### 1.4 Récupérer les clés Supabase

1. Menu de gauche : **Project Settings** (la roue dentée) → **API** (ou **Data API** et **API Keys**, selon la version de l'écran).
2. Copie dans ton bloc-notes :
   - **Project URL** dans `NEXT_PUBLIC_SUPABASE_URL` (elle ressemble à `https://abcdefgh.supabase.co`) ;
   - la clé **anon / public** dans `NEXT_PUBLIC_SUPABASE_ANON_KEY` ;
   - la clé **service_role / secret** dans `SUPABASE_SERVICE_ROLE_KEY`. Clique sur **Reveal** pour l'afficher. ⚠️ C'est la clé la plus sensible : elle passe outre toutes les protections. Elle ne doit aller que dans Vercel.

### 1.5 Sauvegardes

L'offre gratuite de Supabase fait une sauvegarde quotidienne, mais tu ne peux pas la restaurer toi-même. Pour un usage personnel au début, ça suffit. Quand tu vendras Dossia à d'autres personnes, passe au plan **Pro** (25 $/mois) : il donne 7 jours de sauvegardes restaurables en un clic.

> **Note :** un projet gratuit est mis en pause après **7 jours sans aucune activité**. Le rappel automatique de l'étape 6 le sollicite toutes les 5 minutes, donc ça ne t'arrivera pas une fois Dossia en place.

---

## Étape 2 : l'IA (Anthropic)

1. Va sur **console.anthropic.com** et crée un compte.
2. **Billing** (Facturation) : ajoute une carte bancaire et achète un petit crédit, par exemple **10 $**. Lire un document coûte en général entre 1 et 5 centimes.
3. **Limits** (Limites) : fixe une **limite de dépense mensuelle**, par exemple **15 $**. Même en cas de problème, tu ne pourras jamais être débité au-delà.
4. **API Keys** → **Create Key** → nom `dossia` → **Create**.
5. Copie la clé, qui commence par `sk-ant-…`, dans `ANTHROPIC_API_KEY`. ⚠️ Elle ne s'affiche qu'**une seule fois**. Si tu la perds, supprime-la et crée-en une nouvelle.

> **Confidentialité.** Les documents envoyés à l'IA par l'API ne servent pas à entraîner les modèles d'Anthropic. Dossia ne les envoie qu'au moment où tu cliques sur « Analyser ». Rappel : **aucune donnée de patient** dans Dossia. L'application l'affiche à chaque import.

---

## Étape 3 : les clés de notification (VAPID)

Ces clés permettent à ton serveur d'envoyer des notifications à ton téléphone, et à personne d'autre de le faire à sa place.

Le plus sûr est de les générer sur ton propre PC : la clé privée ne passe alors par aucun site.

1. Installe **Node.js** depuis **nodejs.org** (bouton « LTS », puis Suivant → Suivant → Terminer).
2. Ouvre un terminal : touche Windows, tape `cmd`, puis Entrée.
3. Tape la commande suivante, puis Entrée (réponds `y` si on te le demande) :
   ```
   npx web-push generate-vapid-keys
   ```
4. Deux clés s'affichent :
   - **Public Key** → `VAPID_PUBLIC_KEY` ;
   - **Private Key** → `VAPID_PRIVATE_KEY`.

Ensuite :
- `VAPID_SUBJECT` = `mailto:` suivi de ton adresse e-mail, par exemple `mailto:moi@exemple.fr`. Les services de notification l'utilisent seulement pour te contacter en cas de problème.

---

## Étape 4 : le secret du rappel automatique

`CRON_SECRET` est un mot de passe que seul le « réveil » de Dossia connaît (étape 6). Il empêche un inconnu de déclencher l'envoi des rappels.

Crée-le comme ceci : va sur **1password.com/password-generator**, choisis 40 caractères, **lettres et chiffres uniquement**, sans symboles, puis copie le résultat dans `CRON_SECRET`.

Ton bloc-notes doit maintenant être entièrement rempli.

---

## Étape 5 : mettre le site en ligne (Vercel)

1. Va sur **vercel.com** → **Sign Up** → **Continue with GitHub**.
2. **Add New…** → **Project**.
3. Dans la liste, à côté du dépôt **agenticAdel**, clique sur **Import**. Si le dépôt n'apparaît pas, clique sur **Adjust GitHub App Permissions** et autorise ce dépôt.
4. **Très important :** à la ligne **Root Directory**, clique sur **Edit** et choisis le dossier **`dossia`**. Le dépôt contient aussi tes vidéos EVC, et Vercel doit savoir où se trouve l'application.
5. **Framework Preset** doit afficher **Next.js**. Ne touche pas aux autres réglages de build.
6. Ouvre **Environment Variables**. Pour chacune des 8 lignes de ton bloc-notes, saisis le nom (par exemple `ANTHROPIC_API_KEY`) dans **Key** et la valeur dans **Value**, puis clique sur **Add**.
   Astuce : tu peux coller **tout ton bloc-notes d'un coup** dans le premier champ **Key** ; Vercel découpe les lignes automatiquement.
7. Clique sur **Deploy** et attends 2 à 3 minutes. Des confettis s'affichent quand c'est terminé.
8. Note l'adresse de ton site, par exemple `https://dossia-xxxx.vercel.app`. Tu peux la renommer dans **Settings → Domains**, par exemple en `dossia-adel.vercel.app`.

> **Branche :** si le code n'est pas encore sur la branche principale (`main`) de ton dépôt, va dans **Settings → Git → Production Branch** de ton projet Vercel et indique la branche qui contient Dossia. Le plus propre reste de fusionner la branche dans `main` sur GitHub.

### 5.1 Dire à Supabase où se trouve le site

1. Supabase → **Authentication** → **URL Configuration**.
2. **Site URL** : colle l'adresse de ton site Vercel, par exemple `https://dossia-adel.vercel.app`.
3. **Redirect URLs** → **Add URL** : la même adresse suivie de `/**` (par exemple `https://dossia-adel.vercel.app/**`) → **Save**.

### 5.2 Les e-mails d'invitation et de mot de passe oublié

Dossia ouvre les liens reçus par e-mail sur une page à lui. Il faut donc modifier deux modèles d'e-mail.

1. Supabase → **Authentication** → **Emails** (ou **Email Templates**).
2. Ouvre le modèle **Invite user**. Dans le contenu, remplace le lien `{{ .ConfirmationURL }}` par :
   ```
   {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite
   ```
   Par exemple, le modèle complet peut être :
   ```html
   <h2>Bienvenue sur Dossia</h2>
   <p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite">Créer mon mot de passe</a></p>
   ```
   Change aussi l'objet en « Votre invitation à Dossia », puis clique sur **Save**.
3. Ouvre le modèle **Reset Password** et fais pareil avec `type=recovery` :
   ```html
   <h2>Dossia — nouveau mot de passe</h2>
   <p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery">Choisir un nouveau mot de passe</a></p>
   ```
   Clique sur **Save**.

> L'envoi d'e-mails intégré à Supabase est limité à quelques messages par heure. C'est suffisant pour toi et quelques invités. Pour vendre Dossia à grande échelle, il faudra brancher un service d'e-mail (Resend, Brevo…) dans **Authentication → Emails → SMTP Settings**.

### 5.3 T'inviter toi-même

1. Supabase → **Authentication** → **Users** → **Add user** → **Send invitation**.
2. Saisis ton adresse e-mail → **Send invite**.
3. Ouvre l'e-mail reçu et clique sur **Créer mon mot de passe**. Tu arrives sur Dossia : choisis ton mot de passe (10 caractères minimum).
4. Tu es connecté, l'accueil de Dossia s'affiche. 🎉

Fais pareil pour Nadjat ou toute autre personne à qui tu veux donner accès. Chaque compte est totalement séparé des autres.

---

## Étape 6 : le réveil qui envoie les rappels

Toutes les 5 minutes, quelque chose doit « frapper à la porte » de Dossia pour qu'il vérifie s'il y a un rappel à envoyer : résumé de 7 h, veille à 19 h, J-7, relances. On confie ce rôle à Supabase, gratuitement.

> Pourquoi pas Vercel ? Son offre gratuite ne permet qu'un seul réveil **par jour**, ce qui ne suffit pas pour envoyer le résumé à 7 h et le rappel à 19 h.

1. Supabase → **Database** → **Extensions**. Cherche **pg_cron** et active-le (**Enable extension**). Fais pareil pour **pg_net**.
2. Supabase → **SQL Editor** → **New query**. Colle ceci en remplaçant **les deux valeurs entre chevrons** : l'adresse de ton site, et ton `CRON_SECRET`.

   ```sql
   select cron.schedule(
     'dossia-rappels',
     '*/5 * * * *',
     $$
     select net.http_get(
       url := '<https://dossia-adel.vercel.app>/api/cron/reminders',
       headers := jsonb_build_object('Authorization', 'Bearer <TON_CRON_SECRET>'),
       timeout_milliseconds := 60000
     );
     $$
   );
   ```
   Exemple, une fois rempli : `url := 'https://dossia-adel.vercel.app/api/cron/reminders'`. Il ne doit plus rester de `<` ni de `>`.
3. Clique sur **Run**. Le résultat affiche un numéro : c'est l'identifiant de la tâche.
4. Vérification, environ 10 minutes plus tard, dans une nouvelle requête :
   ```sql
   select status_code, content::text, created
   from net._http_response order by created desc limit 3;
   ```
   Tu dois voir `200` et un texte du type `{"users":1,"sent":0}`. Si tu vois `401`, le `CRON_SECRET` collé dans le SQL ne correspond pas à celui de Vercel.

Pour arrêter le réveil un jour : `select cron.unschedule('dossia-rappels');`

---

## Étape 7 : installer Dossia sur ton téléphone Android

1. Sur ton téléphone, ouvre **Chrome** et va à l'adresse de ton site.
2. Connecte-toi.
3. Menu **⋮** (en haut à droite) → **Ajouter à l'écran d'accueil** → **Installer**.
   L'icône bleue Dossia apparaît sur ton écran d'accueil. Ouvre-la à partir de maintenant : elle s'affiche en plein écran, comme une vraie application.
4. Dans Dossia : **Réglages** → **Activer les notifications sur cet appareil** → Android demande l'autorisation → **Autoriser**.
5. Clique sur **Envoyer une notification de test**. Tu dois la recevoir en quelques secondes.
6. Dans **Réglages**, vérifie ou ajuste :
   - **Résumé du matin** : 7 h 00 par défaut (change-le si tu es de garde) ;
   - **Rappel de la veille** : 19 h 00 ;
   - **Fuseau horaire** : America/Martinique ;
   - **Afficher le détail dans les notifications** : désactivé par défaut, par discrétion. L'écran verrouillé n'affiche alors que l'heure et le lieu.
   Clique sur **Enregistrer**.

Fais pareil sur ton **PC** avec Chrome ou Edge : l'icône d'installation se trouve dans la barre d'adresse.

> **Tu ne reçois rien ?** Vérifie trois choses :
> 1. Paramètres Android → Applications → **Chrome** → Notifications : autorisées.
> 2. Paramètres Android → Batterie → **Chrome** → **Sans restriction**. Certains téléphones (Xiaomi, Huawei, Samsung) bloquent les notifications pour économiser la batterie.
> 3. Le réveil de l'étape 6 renvoie bien des `200`.

---

## Étape 8 : envoyer un document à Dossia

**Depuis WhatsApp, Gmail ou tes fichiers (Android) :**
1. Ouvre le PDF ou la photo de la convocation.
2. Appuie sur **Partager** (l'icône `<` à trois points) → choisis **Dossia** dans la liste.
   (Dossia n'apparaît dans cette liste qu'après l'installation de l'étape 7.)
3. Dossia s'ouvre et l'IA lit le document.
4. Vérifie l'écran de validation :
   - 🟢 **Trouvé dans le document** : avec l'extrait exact du texte ;
   - 🟡 **Suggestion** : décoché par défaut, à toi de décider.
5. Corrige ce qui doit l'être, puis clique sur **Confirmer et créer**. Le rendez-vous, la checklist des pièces et les rappels sont créés.

**Depuis l'application :** **Importer** → **📷 Photographier un document**, ou touche le cadre pour choisir un fichier.

**Sur PC :** **Importer** → glisse le fichier dans le cadre.

Formats acceptés : PDF, JPEG, PNG et WebP. Les **photos** trop lourdes sont réduites automatiquement sur ton téléphone. Les **PDF** doivent faire 4 Mo au maximum : pour un gros PDF scanné, photographie plutôt la page utile. Les PDF protégés par mot de passe ne peuvent pas être lus : enlève d'abord le mot de passe ou prends une photo.

---

## Mettre à jour Dossia plus tard

À chaque nouvelle version du code poussée sur la branche de production, Vercel remet le site à jour automatiquement en 2 à 3 minutes. Tu n'as rien à faire.

Si une nouvelle version ajoute un fichier dans `dossia/supabase/migrations/` (par exemple `0004_…sql`), exécute-le une fois dans le **SQL Editor** de Supabase, comme à l'étape 1.2.

## En cas de problème

| Symptôme | Cause probable | Solution |
|---|---|---|
| Page de connexion en boucle | Clés Supabase absentes ou fausses dans Vercel | Vercel → Settings → Environment Variables, vérifie, puis **Deployments → ⋮ → Redeploy** |
| « Le lien a expiré » en cliquant sur l'invitation | Modèle d'e-mail non modifié (étape 5.2) ou lien de plus de 24 h | Corrige le modèle et renvoie l'invitation |
| « Analyse impossible » à l'import | Clé Anthropic invalide ou crédit épuisé | console.anthropic.com → Billing |
| Pas de notification | Voir l'encadré de l'étape 7 | |
| Rappels en retard d'une heure | Mauvais fuseau horaire | Dossia → Réglages → Fuseau horaire |

Après **toute** modification d'une variable dans Vercel, il faut **redéployer** (Deployments → ⋮ → **Redeploy**) pour que la modification soit prise en compte.
