# 🎙️ Discussion Audio de Groupe

Application web académique permettant à plusieurs utilisateurs de rejoindre un
salon et de communiquer **en audio, en temps réel**, directement depuis leur
navigateur — sans installation, sans application native.

Le projet a un objectif **pédagogique** : démontrer, de façon simple et
lisible, comment combiner **WebRTC**, **Socket.IO**, **Node.js**,
**PostgreSQL (Supabase)**, **GitHub** et **Koyeb** pour construire une
application temps réel.

---

## 1. Objectifs du projet

- Comprendre comment établir une connexion audio pair-à-pair avec **WebRTC**.
- Comprendre le rôle de **Socket.IO** comme canal de **signalisation**
  (et non comme transport de média).
- Manipuler une base de données relationnelle **PostgreSQL** via **Supabase**.
- Déployer une application Node.js sur **Koyeb**, avec le code source
  hébergé sur **GitHub**.

Le projet reste volontairement **minimal** : pas de framework frontend,
pas de vidéo, pas de chat textuel, pas d'authentification complexe.

---

## 2. Fonctionnalités

- Page d'accueil : saisie du nom d'utilisateur et du nom du salon.
- Rejoindre un salon audio identifié par son nom.
- Communication audio en temps réel entre tous les membres d'un même salon
  (topologie pair-à-pair "mesh").
- Liste des utilisateurs connectés, mise à jour en temps réel.
- Bouton pour couper / réactiver son microphone.
- Bouton pour quitter le salon.
- Journal des événements du salon (arrivées / départs).
- Aucune vidéo, aucun enregistrement, aucun stockage audio.

---

## 3. Technologies utilisées

| Domaine        | Technologie                          |
|-----------------|--------------------------------------|
| Frontend        | HTML5, CSS3, JavaScript vanilla      |
| Backend         | Node.js, Express.js                  |
| Temps réel      | Socket.IO (signalisation uniquement) |
| Audio           | WebRTC (`RTCPeerConnection`, `getUserMedia`) |
| Base de données | PostgreSQL (via Supabase), `pg`      |
| Hébergement app | Koyeb                                |
| Hébergement BD  | Supabase                             |
| Code source     | GitHub                               |

---

## 4. Architecture générale

```text
                    GitHub
                       │
                       ▼
                    Koyeb
              ┌─────────────────┐
              │    Node.js      │
              │    Express      │
              │    Socket.IO    │
              │  Signalisation  │
              └────────┬────────┘
                       │
                  Socket.IO
                       │
          ┌────────────┴────────────┐
          │                         │
       User A                    User B
          │                         │
          └────────── WebRTC ───────┘
                       │
                Audio en temps réel
                       │
                       ▼
                  Supabase
                       │
                 PostgreSQL
```

### Résumé des rôles

```text
WebRTC      = transport de l'audio (pair-à-pair, temps réel)
Socket.IO   = signalisation (offer / answer / ICE candidates)
PostgreSQL  = stockage des données (users, rooms, room_members)
Koyeb       = hébergement de l'application Node.js
Supabase    = hébergement de la base PostgreSQL
GitHub      = gestion et hébergement du code source
```

**Important** : Socket.IO ne transporte **jamais** l'audio. Il sert
uniquement à échanger les messages nécessaires à l'établissement de la
connexion WebRTC (signalisation). Une fois la connexion établie, l'audio
circule **directement entre les navigateurs** des utilisateurs.

---

## 5. Fonctionnement de WebRTC

Lorsqu'un utilisateur rejoint un salon :

1. Le navigateur demande l'accès au microphone via `getUserMedia()`.
2. Le serveur informe le nouvel arrivant des utilisateurs déjà présents.
3. Pour **chaque** utilisateur déjà présent, le nouvel arrivant crée une
   `RTCPeerConnection` et génère un **offer** (`createOffer()`).
4. L'offer est transmis à l'utilisateur cible via **Socket.IO**.
5. L'utilisateur cible crée sa propre `RTCPeerConnection`, applique l'offer
   reçu (`setRemoteDescription`), puis génère un **answer**
   (`createAnswer()`), renvoyé via Socket.IO.
6. Les deux navigateurs échangent leurs **ICE candidates**
   (`addIceCandidate()`) via Socket.IO, jusqu'à établir une connexion directe.
7. Une fois la connexion établie, l'audio circule **directement** entre les
   navigateurs, sans repasser par le serveur.

```text
Utilisateur A                                   Utilisateur B
     │                                                 │
     │ createOffer() ──────────► Socket.IO ───────────►│
     │                                                 │ createAnswer()
     │◄──────────── Socket.IO ◄───────────────────────│
     │                                                 │
     │◄────────── ICE candidates (Socket.IO) ─────────►│
     │                                                 │
     └──────────────── Audio WebRTC ───────────────────┘
```

Chaque utilisateur établit une connexion WebRTC distincte avec **chacun**
des autres membres du salon (topologie "mesh"), ce qui convient bien pour
un petit nombre d'utilisateurs (usage pédagogique).

Un serveur **STUN public** (`stun:stun.l.google.com:19302`) est utilisé pour
permettre aux utilisateurs de se connecter depuis des réseaux différents.
Aucun serveur **TURN** n'est configuré dans cette première version, mais le
code est organisé pour permettre d'en ajouter un facilement
(voir `rtcConfiguration` dans `public/js/room.js`).

---

## 6. Rôle de Socket.IO

Le serveur Socket.IO gère les événements suivants :

| Événement        | Rôle                                                       |
|-------------------|-------------------------------------------------------------|
| `connection`       | Un client se connecte au serveur                            |
| `join-room`         | Un utilisateur rejoint un salon                              |
| `room-joined`       | Confirmation + liste des utilisateurs déjà présents         |
| `user-joined`       | Un nouvel utilisateur a rejoint le salon                     |
| `offer`             | Transmission d'un offer WebRTC                               |
| `answer`            | Transmission d'un answer WebRTC                              |
| `ice-candidate`     | Transmission d'un ICE candidate                              |
| `user-left`         | Un utilisateur a quitté le salon                              |
| `leave-room`        | Un utilisateur quitte volontairement le salon                |
| `disconnect`        | Un utilisateur se déconnecte (fermeture d'onglet, etc.)      |

Le serveur ne fait que **relayer** les messages de signalisation entre les
navigateurs concernés ; il ne les interprète pas et ne stocke jamais l'audio.

---

## 7. Rôle de PostgreSQL / Supabase

La base de données sert uniquement à conserver des informations
structurelles, **jamais** l'audio :

- `users` : liste des utilisateurs ayant utilisé l'application.
- `rooms` : liste des salons créés.
- `room_members` : association entre un utilisateur et un salon (qui est
  membre de quel salon).

Lorsqu'un utilisateur rejoint un salon :
1. son utilisateur est créé ou récupéré (`getOrCreateUser`) ;
2. le salon est créé ou récupéré (`getOrCreateRoom`) ;
3. une association est ajoutée dans `room_members`.

Lorsqu'il quitte le salon, l'association correspondante est supprimée de
`room_members`.

**Aucun flux audio n'est jamais enregistré ni stocké.**

---

## 8. Structure du projet

```text
audio-chat/
│
├── server/
│   ├── server.js        # Serveur Express + Socket.IO (signalisation)
│   └── db.js             # Connexion PostgreSQL + requêtes paramétrées
│
├── public/
│   ├── index.html         # Page d'accueil
│   ├── room.html           # Page du salon audio
│   ├── css/
│   │   └── style.css       # Styles (responsive)
│   └── js/
│       ├── index.js         # Logique de la page d'accueil
│       └── room.js           # Logique WebRTC + Socket.IO du salon
│
├── database/
│   └── schema.sql           # Schéma SQL (users, rooms, room_members)
│
├── .env.example
├── .gitignore
├── package.json
└── README.md
```

---

## 9. Installation et lancement en local

### Prérequis

- [Node.js](https://nodejs.org/) version 18 ou supérieure.
- Un compte [Supabase](https://supabase.com/) (gratuit).

### Étapes

1. **Cloner ou télécharger le projet**, puis se placer dans le dossier :

   ```bash
   cd audio-chat
   ```

2. **Installer les dépendances** :

   ```bash
   npm install
   ```

3. **Configurer les variables d'environnement** :

   ```bash
   cp .env.example .env
   ```

   Puis éditer `.env` et renseigner `DATABASE_URL` (voir section Supabase
   ci-dessous).

4. **Lancer le serveur** :

   ```bash
   npm start
   ```

   Ou en mode développement (redémarrage automatique) :

   ```bash
   npm run dev
   ```

5. **Ouvrir l'application** dans le navigateur :

   ```text
   http://localhost:3000
   ```

---

## 10. Configuration de Supabase (PostgreSQL)

1. Créer un compte sur [supabase.com](https://supabase.com/) et créer un
   nouveau projet.
2. Dans le tableau de bord Supabase, aller dans **Project Settings ➜
   Database** et copier la **chaîne de connexion PostgreSQL** (Connection
   string, mode "URI").
3. Aller dans l'onglet **SQL Editor** de Supabase, copier le contenu du
   fichier `database/schema.sql` de ce projet, puis l'exécuter afin de créer
   les tables `users`, `rooms` et `room_members`.
4. Coller la chaîne de connexion récupérée dans la variable `DATABASE_URL`
   du fichier `.env` (en local) ou dans les variables d'environnement de
   Koyeb (en production).

⚠️ Ce projet utilise **uniquement Supabase PostgreSQL**. Il n'utilise pas :
- Supabase Auth (authentification par mot de passe) ;
- Supabase Storage ;
- Supabase Realtime.

---

## 11. Test avec plusieurs utilisateurs

Pour tester la communication audio en local :

1. Lancer le serveur (`npm start`).
2. Ouvrir plusieurs onglets ou navigateurs différents (ex : Chrome, Firefox,
   navigation privée) sur `http://localhost:3000`.
3. Dans chaque onglet, saisir un nom différent (ex : Ahmed, Sara, Yassine)
   et rejoindre le **même** salon (ex : "Groupe Général").
4. Autoriser l'accès au microphone dans chaque onglet.
5. Les utilisateurs doivent pouvoir s'entendre parler en temps réel.
6. Tester le bouton "Couper le microphone" et "Quitter le salon".

---

## 12. Déploiement sur Koyeb

1. Créer un dépôt GitHub et y publier le projet (voir section suivante).
2. Créer un compte sur [koyeb.com](https://www.koyeb.com/).
3. Créer un nouveau service, en choisissant **GitHub** comme source, puis
   sélectionner le dépôt du projet.
4. Configurer le service :
   - **Commande d'installation (build)** : `npm install`
   - **Commande de démarrage (run)** : `npm start`
   - **Port exposé** : le service doit utiliser la variable
     `process.env.PORT` (déjà géré dans `server.js`).
5. Ajouter la variable d'environnement `DATABASE_URL` (récupérée depuis
   Supabase) dans la section **Environment Variables** de Koyeb.
6. Déployer le service.
7. Une fois le déploiement terminé, ouvrir l'URL fournie par Koyeb et tester
   l'application avec plusieurs navigateurs, comme en local.

---

## 13. Publication sur GitHub

1. Initialiser un dépôt Git dans le dossier du projet :

   ```bash
   git init
   git add .
   git commit -m "Premier commit : discussion audio de groupe"
   ```

2. Créer un nouveau dépôt sur [github.com](https://github.com/).
3. Lier le dépôt local au dépôt distant et pousser le code :

   ```bash
   git remote add origin https://github.com/<votre-utilisateur>/<votre-depot>.git
   git branch -M main
   git push -u origin main
   ```

⚠️ Le fichier `.env` est exclu via `.gitignore` : il ne doit **jamais** être
poussé sur GitHub, car il contient des informations sensibles
(`DATABASE_URL`).

---

## 14. Sécurité et validation

- Les noms d'utilisateur et de salon sont validés côté client et côté
  serveur (non vides, longueur limitée).
- Toutes les requêtes SQL utilisent des **requêtes paramétrées** (via `pg`)
  pour éviter les injections SQL.
- Les identifiants de connexion à la base de données ne sont jamais exposés
  dans le code : ils sont chargés depuis les variables d'environnement.
- Aucun flux audio n'est jamais enregistré, stocké ou transmis au serveur.

---

## 15. Limites du projet

Ce projet est un projet **académique et pédagogique**. Il présente des
limites assumées, à connaître avant tout usage en production :

- **Topologie "mesh"** : chaque utilisateur se connecte directement à tous
  les autres. Cette approche fonctionne bien pour un petit nombre
  d'utilisateurs (quelques personnes), mais devient coûteuse en bande
  passante et en CPU au-delà (une architecture SFU serait nécessaire pour
  passer à l'échelle).
- **Pas de serveur TURN** : dans certains réseaux restrictifs (pare-feu
  d'entreprise, certains réseaux mobiles), la connexion WebRTC peut échouer
  sans serveur TURN. Le code est structuré pour en ajouter un facilement.
- **Pas d'authentification** : les utilisateurs ne sont identifiés que par
  le nom qu'ils saisissent, sans mot de passe ni vérification d'identité.
- **Salons non protégés** : n'importe qui connaissant le nom d'un salon peut
  le rejoindre.
- **Etat des salons en mémoire** : la liste des utilisateurs connectés à un
  salon est conservée en mémoire côté serveur ; elle est perdue si le
  serveur redémarre (les données historiques dans PostgreSQL restent
  intactes).

Ces limites sont acceptables dans le cadre d'un projet académique visant à
illustrer le fonctionnement de WebRTC et de Socket.IO.

---

## 16. Licence

Projet académique fourni à des fins pédagogiques.
