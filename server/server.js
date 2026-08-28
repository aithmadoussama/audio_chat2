// ============================================================
// server.js — Serveur Node.js / Express / Socket.IO
//
// Rôle de ce serveur :
//   - servir les fichiers statiques du frontend (public/)
//   - gérer la connexion à PostgreSQL (Supabase) pour stocker
//     users / rooms / room_members
//   - gérer la SIGNALISATION WebRTC via Socket.IO (offer, answer,
//     ice-candidate). Le serveur ne transporte JAMAIS l'audio :
//     l'audio passe uniquement en pair-à-pair via WebRTC.
// ============================================================

require('dotenv').config();

const path = require('path');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const db = require('./db');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
  },
});

const PORT = process.env.PORT || 3000;

// ------------------------------------------------------------
// Fichiers statiques (frontend)
// ------------------------------------------------------------
app.use(express.static(path.join(__dirname, '..', 'public')));

// ------------------------------------------------------------
// Etat en mémoire des salons (uniquement pour la signalisation
// en temps réel — ne remplace pas PostgreSQL, qui reste la
// source de vérité persistante pour users/rooms/room_members).
//
// Structure :
// rooms = {
//   "groupe1": {
//     "<socketId>": { username, userId, roomId }
//   }
// }
// ------------------------------------------------------------
const rooms = {};

// ------------------------------------------------------------
// Validation simple des entrées utilisateur
// ------------------------------------------------------------
const NAME_MAX_LENGTH = 30;
const ROOM_MAX_LENGTH = 50;

function isValidName(value, maxLength) {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.trim().length <= maxLength
  );
}

function sanitize(value) {
  return value.trim().slice(0, 100);
}

// ------------------------------------------------------------
// Socket.IO — Signalisation
// ------------------------------------------------------------
io.on('connection', (socket) => {
  console.log(`[socket.io] Nouvelle connexion : ${socket.id}`);

  // -------------------- join-room --------------------
  socket.on('join-room', async ({ username, roomName }) => {
    try {
      if (!isValidName(username, NAME_MAX_LENGTH)) {
        socket.emit('error-message', 'Nom d\'utilisateur invalide.');
        return;
      }
      if (!isValidName(roomName, ROOM_MAX_LENGTH)) {
        socket.emit('error-message', 'Nom de salon invalide.');
        return;
      }

      const cleanUsername = sanitize(username);
      const cleanRoomName = sanitize(roomName);

      // --- Persistance PostgreSQL (Supabase) ---
      const userId = await db.getOrCreateUser(cleanUsername);
      const roomId = await db.getOrCreateRoom(cleanRoomName);
      await db.addRoomMember(userId, roomId);

      // --- Etat en mémoire pour la signalisation ---
      if (!rooms[cleanRoomName]) {
        rooms[cleanRoomName] = {};
      }

      // Liste des utilisateurs déjà présents (avant l'ajout du nouveau)
      const existingUsers = Object.entries(rooms[cleanRoomName]).map(
        ([socketId, info]) => ({ socketId, username: info.username })
      );

      rooms[cleanRoomName][socket.id] = {
        username: cleanUsername,
        userId,
        roomId,
      };

      socket.join(cleanRoomName);
      socket.data.roomName = cleanRoomName;
      socket.data.username = cleanUsername;
      socket.data.userId = userId;
      socket.data.roomId = roomId;

      // On informe le nouvel arrivant des utilisateurs déjà présents,
      // afin qu'il initie une connexion WebRTC vers chacun d'eux.
      socket.emit('room-joined', {
        roomName: cleanRoomName,
        username: cleanUsername,
        existingUsers,
      });

      // On informe les autres utilisateurs du salon de l'arrivée du nouveau.
      socket.to(cleanRoomName).emit('user-joined', {
        socketId: socket.id,
        username: cleanUsername,
      });

      console.log(
        `[join-room] ${cleanUsername} (${socket.id}) a rejoint "${cleanRoomName}"`
      );
    } catch (err) {
      console.error('[join-room] erreur :', err.message);
      socket.emit('error-message', 'Erreur serveur lors de la connexion au salon.');
    }
  });

  // -------------------- Signalisation WebRTC --------------------
  // Ces événements sont simplement relayés au destinataire (target).
  // Le serveur ne comprend pas leur contenu, il ne fait que les transmettre.

  socket.on('offer', ({ target, sdp }) => {
    if (!target || !sdp) return;
    io.to(target).emit('offer', {
      sdp,
      from: socket.id,
      username: socket.data.username,
    });
  });

  socket.on('answer', ({ target, sdp }) => {
    if (!target || !sdp) return;
    io.to(target).emit('answer', {
      sdp,
      from: socket.id,
      username: socket.data.username,
    });
  });

  socket.on('ice-candidate', ({ target, candidate }) => {
    if (!target || !candidate) return;
    io.to(target).emit('ice-candidate', {
      candidate,
      from: socket.id,
    });
  });

  // -------------------- leave-room --------------------
  socket.on('leave-room', async () => {
    await handleLeave(socket);
  });

  // -------------------- disconnect --------------------
  socket.on('disconnect', async () => {
    console.log(`[socket.io] Déconnexion : ${socket.id}`);
    await handleLeave(socket);
  });
});

/**
 * Nettoie l'état mémoire et PostgreSQL lorsqu'un utilisateur
 * quitte un salon (volontairement ou par déconnexion).
 */
async function handleLeave(socket) {
  const { roomName, userId, roomId, username } = socket.data;

  if (!roomName || !rooms[roomName]) {
    return;
  }

  delete rooms[roomName][socket.id];

  // Supprime le salon de la mémoire s'il est vide
  if (Object.keys(rooms[roomName]).length === 0) {
    delete rooms[roomName];
  }

  socket.leave(roomName);

  // Informe les autres membres du salon
  socket.to(roomName).emit('user-left', {
    socketId: socket.id,
    username,
  });

  // Nettoyage PostgreSQL : on retire l'association room_members
  try {
    if (userId && roomId) {
      await db.removeRoomMember(userId, roomId);
    }
  } catch (err) {
    console.error('[handleLeave] erreur PostgreSQL :', err.message);
  }

  socket.data.roomName = null;
}

// ------------------------------------------------------------
// Démarrage du serveur
// ------------------------------------------------------------
server.listen(PORT, async () => {
  console.log(`[server.js] Serveur démarré sur le port ${PORT}`);
  await db.testConnection();
});
