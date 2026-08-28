// ============================================================
// room.js — Logique du salon audio
//
// Flux général :
//   1. Récupération du microphone (getUserMedia)
//   2. Connexion Socket.IO + join-room
//   3. Pour chaque utilisateur déjà présent : création d'une
//      RTCPeerConnection + createOffer() (topologie "mesh")
//   4. Réception d'un offer -> createAnswer()
//   5. Echange des ICE candidates via Socket.IO
//   6. Lecture des flux audio distants via des <audio> dynamiques
//
// IMPORTANT : Socket.IO ne sert QUE à la signalisation.
// L'audio circule uniquement en pair-à-pair via WebRTC.
// ============================================================

// -------------------- Configuration WebRTC --------------------
// Serveur STUN public pour la découverte d'adresse (NAT traversal).
// Un serveur TURN pourra être ajouté ici plus tard si nécessaire :
// { urls: 'turn:...', username: '...', credential: '...' }
const rtcConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

// -------------------- Etat --------------------
const username = sessionStorage.getItem('audioChat.username');
const roomName = sessionStorage.getItem('audioChat.roomName');

if (!username || !roomName) {
  // Aucune information de connexion : retour à l'accueil.
  window.location.href = 'index.html';
}

let socket = null;
let localStream = null;
let micEnabled = true;

/** peers[socketId] = RTCPeerConnection */
const peers = {};
/** users[socketId] = username (inclut les autres utilisateurs, pas soi-même) */
const users = {};

// -------------------- Eléments DOM --------------------
const roomTitle = document.getElementById('room-title');
const micStatus = document.getElementById('mic-status');
const usersList = document.getElementById('users-list');
const eventsList = document.getElementById('events-list');
const toggleMicBtn = document.getElementById('toggle-mic-btn');
const leaveBtn = document.getElementById('leave-btn');
const roomError = document.getElementById('room-error');
const remoteAudiosContainer = document.getElementById('remote-audios');

// -------------------- Utilitaires UI --------------------
function showError(message) {
  roomError.textContent = message;
  roomError.classList.remove('hidden');
}

function logEvent(message) {
  const li = document.createElement('li');
  li.textContent = message;
  eventsList.prepend(li);
}

function renderUsersList() {
  usersList.innerHTML = '';

  const selfLi = document.createElement('li');
  selfLi.classList.add('self');
  selfLi.innerHTML = `<span class="dot"></span> ${username} (vous)`;
  usersList.appendChild(selfLi);

  Object.values(users).forEach((name) => {
    const li = document.createElement('li');
    li.innerHTML = `<span class="dot"></span> ${name}`;
    usersList.appendChild(li);
  });
}

function setMicUI(enabled) {
  if (enabled) {
    micStatus.textContent = '🎤 Microphone ON';
    micStatus.classList.remove('muted');
    toggleMicBtn.textContent = '🔇 Couper le microphone';
  } else {
    micStatus.textContent = '🔇 Microphone OFF';
    micStatus.classList.add('muted');
    toggleMicBtn.textContent = '🎤 Réactiver le microphone';
  }
}

// -------------------- Gestion audio distante --------------------
function attachRemoteAudio(socketId, stream) {
  removeRemoteAudio(socketId);

  const audioEl = document.createElement('audio');
  audioEl.id = `audio-${socketId}`;
  audioEl.autoplay = true;
  audioEl.srcObject = stream;
  remoteAudiosContainer.appendChild(audioEl);
}

function removeRemoteAudio(socketId) {
  const existing = document.getElementById(`audio-${socketId}`);
  if (existing) {
    existing.srcObject = null;
    existing.remove();
  }
}

// -------------------- WebRTC : création d'une connexion --------------------
function createPeerConnection(targetSocketId) {
  const pc = new RTCPeerConnection(rtcConfiguration);

  // Ajout du flux microphone local à la connexion
  localStream.getTracks().forEach((track) => {
    pc.addTrack(track, localStream);
  });

  // Envoi des ICE candidates locaux au pair distant via Socket.IO
  pc.onicecandidate = (event) => {
    if (event.candidate) {
      socket.emit('ice-candidate', {
        target: targetSocketId,
        candidate: event.candidate,
      });
    }
  };

  // Réception du flux audio distant
  pc.ontrack = (event) => {
    attachRemoteAudio(targetSocketId, event.streams[0]);
  };

  pc.onconnectionstatechange = () => {
    if (['failed', 'disconnected'].includes(pc.connectionState)) {
      console.warn(`Connexion WebRTC avec ${targetSocketId} : ${pc.connectionState}`);
    }
  };

  peers[targetSocketId] = pc;
  return pc;
}

function closePeerConnection(socketId) {
  const pc = peers[socketId];
  if (pc) {
    pc.close();
    delete peers[socketId];
  }
  removeRemoteAudio(socketId);
}

function closeAllPeerConnections() {
  Object.keys(peers).forEach(closePeerConnection);
}

// -------------------- Initiation d'une connexion (newcomer -> offer) --------------------
async function initiateConnection(targetSocketId) {
  try {
    const pc = createPeerConnection(targetSocketId);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);

    socket.emit('offer', {
      target: targetSocketId,
      sdp: offer,
    });
  } catch (err) {
    console.error('Erreur lors de la création de l\'offer :', err);
    showError('Echec de la connexion WebRTC avec un utilisateur.');
  }
}

// -------------------- Démarrage --------------------
async function init() {
  roomTitle.textContent = `SALON : ${roomName}`;
  setMicUI(true);

  // 1. Récupération du microphone
  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: false,
    });
  } catch (err) {
    console.error('Erreur getUserMedia :', err);
    if (err.name === 'NotFoundError') {
      showError('Aucun microphone n\'a été détecté sur cet appareil.');
    } else {
      showError(
        'Impossible d\'accéder au microphone. Veuillez autoriser l\'utilisation du microphone.'
      );
    }
    return;
  }

  // 2. Connexion Socket.IO
  socket = io();

  socket.on('connect_error', () => {
    showError('Impossible de contacter le serveur. Vérifiez votre connexion.');
  });

  socket.on('connect', () => {
    socket.emit('join-room', { username, roomName });
  });

  socket.on('error-message', (message) => {
    showError(message);
  });

  // 3. Réception de la confirmation de connexion au salon
  socket.on('room-joined', ({ existingUsers }) => {
    logEvent(`Vous avez rejoint le salon "${roomName}".`);

    existingUsers.forEach((user) => {
      users[user.socketId] = user.username;
      initiateConnection(user.socketId);
    });

    renderUsersList();
  });

  // 4. Un nouvel utilisateur rejoint le salon (il initiera la connexion vers nous)
  socket.on('user-joined', ({ socketId, username: newUsername }) => {
    users[socketId] = newUsername;
    renderUsersList();
    logEvent(`${newUsername} a rejoint le salon.`);
  });

  // 5. Réception d'un offer -> on répond par un answer
  socket.on('offer', async ({ sdp, from, username: fromUsername }) => {
    try {
      const pc = createPeerConnection(from);
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      socket.emit('answer', { target: from, sdp: answer });

      if (fromUsername && !users[from]) {
        users[from] = fromUsername;
        renderUsersList();
      }
    } catch (err) {
      console.error('Erreur lors du traitement de l\'offer :', err);
    }
  });

  // 6. Réception d'un answer -> on finalise la connexion
  socket.on('answer', async ({ sdp, from }) => {
    const pc = peers[from];
    if (pc) {
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      } catch (err) {
        console.error('Erreur setRemoteDescription (answer) :', err);
      }
    }
  });

  // 7. Réception d'un ICE candidate
  socket.on('ice-candidate', async ({ candidate, from }) => {
    const pc = peers[from];
    if (pc) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.error('Erreur addIceCandidate :', err);
      }
    }
  });

  // 8. Un utilisateur quitte le salon
  socket.on('user-left', ({ socketId, username: leftUsername }) => {
    closePeerConnection(socketId);
    delete users[socketId];
    renderUsersList();
    logEvent(`${leftUsername || 'Un utilisateur'} a quitté le salon.`);
  });
}

// -------------------- Contrôles utilisateur --------------------
toggleMicBtn.addEventListener('click', () => {
  if (!localStream) return;

  micEnabled = !micEnabled;
  localStream.getAudioTracks().forEach((track) => {
    track.enabled = micEnabled;
  });

  setMicUI(micEnabled);
});

leaveBtn.addEventListener('click', () => {
  leaveRoom();
});

window.addEventListener('beforeunload', () => {
  if (socket) socket.emit('leave-room');
});

function leaveRoom() {
  if (socket) {
    socket.emit('leave-room');
    socket.disconnect();
  }

  closeAllPeerConnections();

  if (localStream) {
    localStream.getTracks().forEach((track) => track.stop());
  }

  sessionStorage.removeItem('audioChat.username');
  sessionStorage.removeItem('audioChat.roomName');

  window.location.href = 'index.html';
}

init();
