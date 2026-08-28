// ============================================================
// index.js — Page d'accueil
// Valide le formulaire puis redirige vers room.html en
// transmettant le nom d'utilisateur et le nom du salon.
// ============================================================

const form = document.getElementById('join-form');
const errorBox = document.getElementById('error-box');

function showError(message) {
  errorBox.textContent = message;
  errorBox.classList.remove('hidden');
}

function hideError() {
  errorBox.classList.add('hidden');
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  hideError();

  const username = document.getElementById('username').value.trim();
  const roomName = document.getElementById('roomName').value.trim();

  if (!username) {
    showError('Veuillez saisir votre nom.');
    return;
  }

  if (!roomName) {
    showError('Veuillez saisir le nom du salon.');
    return;
  }

  if (username.length > 30) {
    showError('Le nom est trop long (30 caractères maximum).');
    return;
  }

  if (roomName.length > 50) {
    showError('Le nom du salon est trop long (50 caractères maximum).');
    return;
  }

  // On transmet les informations à la page du salon via sessionStorage.
  sessionStorage.setItem('audioChat.username', username);
  sessionStorage.setItem('audioChat.roomName', roomName);

  window.location.href = 'room.html';
});
