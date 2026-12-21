# Dossia

Assistant personnel pour les rendez-vous, les tâches et les démarches administratives :
agenda avec rappels utiles (résumé du matin, veille au soir, J-7, relances — jamais « 1 h avant »),
lecture de documents par l'IA avec validation obligatoire, suivi de dossiers (étapes, pièces, historique),
notifications sur Android et sur PC.

**Aucune donnée de patient** : Dossia n'est pas un hébergeur de données de santé (HDS).

## Mise en ligne

Suivre le guide pas à pas : [`../docs/DEPLOIEMENT.md`](../docs/DEPLOIEMENT.md).

## Développement

```bash
cp .env.example .env.local   # remplir les 8 variables
npm install
npm run dev                  # http://localhost:3000
```

| Commande | Rôle |
|---|---|
| `npm test` | Tests unitaires (Vitest) : dates, rappels, extraction, notifications |
| `npm run test:db` | Vérifie l'isolation des comptes (RLS) sur un PostgreSQL local |
| `npm run typecheck` | Vérification TypeScript |
| `npm run lint` | ESLint |
| `npm run build` | Build de production |
| `npm run e2e` | Tests navigateur (Playwright) sur le build |

## Organisation

- `src/lib/domain/` : règles métier pures (fuseau horaire, récurrences, rappels, tableau de bord, dossiers)
- `src/lib/extraction/` : lecture des documents par Claude, schéma « trouvé dans le document » / « suggestion »
- `src/lib/push/` : contenu des notifications, envoi Web Push, tâche périodique
- `src/lib/db/` : accès Supabase
- `src/app/` : écrans (Accueil, Agenda, Tâches, Dossiers, Importer, Réglages) et routes API
- `supabase/migrations/` : schéma et règles d'accès (RLS) à exécuter dans Supabase
- `public/` : manifeste d'installation (cible de partage Android), service worker, icônes

## Variables d'environnement

Voir `.env.example`. `SUPABASE_SERVICE_ROLE_KEY` n'est utilisée que par `/api/cron/reminders`,
protégée par `CRON_SECRET`. Aucune clé ne doit être commitée.
