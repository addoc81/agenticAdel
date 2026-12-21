# Dossia — Design (Phases 1 + 2)

Source : « ADL Assistant — Cahier des charges initial » (PDF fourni par Adel). Nom du produit : **Dossia** (ancien nom de travail ADL Assistant, abandonné à la demande d'Adel ; nom choisi par l'assistant).

## 1. Intention et pourquoi

Dossia est un assistant d'organisation : il transforme les convocations, courriers et photos de
documents en rendez-vous, tâches, checklists de pièces et rappels, et suit l'avancement des démarches
administratives.

- **Usage immédiat** : Adel l'utilise pour organiser son quotidien (vie perso + pro de médecin
  anesthésiste-réanimateur, démarches administratives).
- **À terme** : c'est un **produit** destiné à être vendu (cible naturelle : PADHUE et professionnels
  avec beaucoup de démarches). La v1 n'a qu'un utilisateur réel, mais elle est construite multi-comptes
  dès le départ pour ne pas devoir tout reconstruire.

Objectif utilisateur : ne plus dépendre de sa mémoire pour les dates importantes, retrouver ses
documents, savoir où en est chaque démarche.

## 2. Objectifs, non-objectifs, anti-objectifs

**Objectifs (v1 = phases 1 + 2 du cahier, + dossiers de base)**
- Agenda (rendez-vous perso/pro, récurrence, lieu, contact, notes).
- Tâches (priorité, échéance, catégorie, statut, liées à un RDV ou un dossier, marquage « importante »).
- Import de documents (PDF, photo) → extraction par IA → écran de validation → création.
- Dossiers de démarches (étapes, checklist de pièces avec statuts, historique).
- Tableau de bord : Aujourd'hui / À venir (7 ou 30 j) / À traiter / Dossiers actifs / Recherche.
- Notifications **sur le téléphone Android**, même application fermée, pour les RDV et les tâches importantes.
- Utilisable sur PC (navigateur) et Android (application installée depuis le navigateur).

**Non-objectifs v1**
- Paiement / abonnements, page de vente, multi-utilisateurs partagés (famille, équipe).
- Application Android native (Kotlin/Flutter) et publication sur le Play Store.
- Telegram (prévu plus tard, optionnel, rappels non sensibles uniquement).
- Synchronisation avec Google Agenda (évolution possible).
- Lecture automatique des dossiers du PC/téléphone sans action de l'utilisateur.

**Anti-objectifs (échec même si « ça marche »)**
- L'IA présente une pièce **supposée** comme une **obligation** certaine.
- L'IA crée quoi que ce soit sans validation de l'utilisateur.
- Des rappels inutiles ou de dernière minute (ex. « 1 h avant ») qui ne laissent pas le temps d'agir.
- Des documents sensibles (titre de séjour, médical) conservés hors de l'espace chiffré de l'utilisateur,
  ou un utilisateur qui verrait les données d'un autre.

## 3. Contraintes

- **Aucune donnée de patient** (décision d'Adel) : Dossia sert aux démarches et à l'organisation de
  l'utilisateur lui-même (ses propres documents de santé sont acceptés). Un avertissement l'indique à
  l'import et dans les conditions d'utilisation. Pas d'hébergement HDS requis.

- Adel n'est pas développeur : installation, comptes et mise en ligne doivent être guidés pas à pas.
- Un seul code pour PC et Android.
- Données sensibles : chiffrement en transit et au repos, séparation stricte entre comptes.
- Langue de l'interface : français. Fuseau horaire par défaut : Amérique/Martinique (configurable).

## 4. Approches envisagées

| Approche | Avantages | Inconvénients |
|---|---|---|
| **A. Application web installable (PWA) + backend hébergé** ✅ choisie | Un seul code ; s'installe sur Android avec icône ; notifications push même fermée ; reçoit les fichiers via « Partager » d'Android ; rapide à construire | Pas sur le Play Store (possible plus tard en l'emballant) |
| B. App native Android (Flutter/Kotlin) + interface web séparée | Intégration Android maximale | Deux applications à construire et maintenir ; beaucoup plus long |
| C. App PC locale (Tauri) + app mobile | Données 100 % locales | Synchronisation et notifications téléphone complexes ; inadaptée à un produit vendu |

Choix : **A**, validé par Adel. L'IA est **en ligne** (Claude via API) car elle lit nativement PDF et
photos, sans OCR séparé.

## 5. Décisions prises

### 5.1 Accès aux documents
Une application ne peut pas fouiller seule dans les fichiers du PC ou du téléphone (sécurité des
systèmes). L'utilisateur choisit le document, mais en un geste :
- **Android** : depuis WhatsApp, Gmail, Fichiers ou la Galerie → **« Partager » → Dossia**.
  Ou bouton « 📷 Photographier un document » dans l'app.
- **PC** : glisser-déposer le fichier dans la fenêtre, ou bouton « Importer ».
Le document est ensuite stocké dans l'espace chiffré de l'utilisateur et rattaché au dossier/RDV.

### 5.2 Extraction et validation
- L'IA renvoie des champs structurés (type de document, date, heure, lieu, service, motif,
  référence, échéances, pièces demandées, contacts).
- Chaque élément est marqué **soit** « 🟢 Trouvé dans le document » avec la **citation exacte** du
  passage, **soit** « 🟡 Suggestion » (ex. pièces habituellement demandées), jamais mélangés.
- Écran de validation : l'utilisateur corrige, coche/décoche, puis confirme. Rien n'est créé avant.
- Les documents ne sont envoyés à l'IA qu'au moment de l'analyse, pour cette analyse.

### 5.3 Notifications (point important pour Adel)
Pas de rappel « 1 h avant » par défaut. Rappels par défaut, modifiables par élément et dans les réglages :
- **Résumé du matin** (7 h 00 par défaut, heure réglable) : RDV et tâches importantes du jour.
- **La veille au soir** (19 h 00 par défaut) : RDV du lendemain + pièces à préparer.
- **J-7** pour les RDV marqués importants / administratifs et les échéances de dossier
  (le temps de réunir les pièces).
- Tâches importantes en retard : rappel dans le résumé du matin jusqu'à traitement.
- Rappels personnalisés possibles (J-x, date/heure précise).
- Notifications envoyées par le serveur (Web Push) → reçues même app fermée, téléphone verrouillé.

### 5.4 Dossiers de démarches
- Dossier = titre, type (titre de séjour, passeport, inscription, assurance, formation, autre), statut
  d'étape (préparation → dépôt → attente → demande de complément → décision → clôture), prochaine
  étape, date de relance.
- Pièces avec statut : à obtenir / reçu / à vérifier / envoyé / accepté, + origine (document vs suggestion).
- Historique automatique (création, changement de statut, document ajouté, relance).

### 5.5 Comptes et sécurité
- Connexion par e-mail + mot de passe (lien magique en option). Chaque donnée appartient à un compte ;
  le serveur interdit l'accès aux données d'un autre compte (règles au niveau de la base).
- Espaces **Perso** et **Pro** = une étiquette sur chaque élément, avec filtre.
- Stockage des fichiers privé et chiffré au repos, sauvegardes quotidiennes de l'hébergeur.

- *Choix de l'assistant* : « chiffré » = chiffrement au repos par l'hébergeur + HTTPS + règles d'accès
  par compte. Pas de chiffrement de bout en bout en v1 : il empêcherait l'analyse IA, les résumés
  de notification et la recherche.
- *Choix de l'assistant* : inscription **sur invitation uniquement** en v1 (Adel + personnes qu'il
  invite), pour ne pas faire payer à Adel l'IA d'inconnus ni gérer le RGPD de tiers avant la version
  commerciale.
- *Choix de l'assistant* : notifications **discrètes sur écran verrouillé** par défaut (« RDV demain
  9 h 30 — Préfecture », sans type de pièce ni détail médical) ; le détail s'affiche en ouvrant l'app.
  Option « afficher le détail » dans les réglages.

### 5.6 Choix techniques (décision de l'assistant, Adel a délégué le « comment »)
- Interface : Next.js (React) + TypeScript, en PWA installable, design mobile d'abord.
- Base de données, comptes, stockage de fichiers, tâches planifiées : **Supabase** (Postgres, hébergement
  UE possible). SQLite du cahier remplacé par Postgres dès le départ pour éviter une migration.
- IA : API Claude (`claude-opus-5-5`, effort bas) pour la lecture des documents, sortie JSON structurée.
- Notifications : Web Push (clés VAPID), envoyées par une tâche planifiée toutes les 5 min.
- Hébergement de l'interface : Vercel (offre gratuite suffisante au début) ou Hostinger.
- Coût estimé au démarrage : ~0 € d'hébergement + quelques centimes par document analysé.

## 6. Ce qui est laissé au constructeur
- Structure exacte du code, schéma de tables détaillé, bibliothèque UI, gestion de la récurrence
  (règles type RRULE), format du prompt d'extraction et ses tests sur des exemples de convocations.
- Mise en page précise des écrans, dans le respect du tableau de bord décrit au §2.

## 7. Comptes nécessaires (à créer par Adel, guidé pas à pas)
- Supabase (gratuit), clé API Anthropic (payante à l'usage), Vercel (gratuit), GitHub (déjà en place).
