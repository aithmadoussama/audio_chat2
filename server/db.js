// ============================================================
// db.js — Connexion PostgreSQL (Supabase) et requêtes utilisées
// par l'application. Toutes les requêtes sont paramétrées
// pour éviter les injections SQL.
// ============================================================

const { Pool } = require('pg');

if (!process.env.DATABASE_URL) {
  console.warn(
    '[db.js] ATTENTION : DATABASE_URL n\'est pas définie. ' +
    'Vérifiez votre fichier .env (voir .env.example).'
  );
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Supabase exige SSL ; on désactive la vérification stricte du certificat
  // car Supabase utilise un certificat auto-signé côté pool de connexion.
  ssl: process.env.DATABASE_URL
    ? { rejectUnauthorized: false }
    : false,
});

pool.on('error', (err) => {
  console.error('[db.js] Erreur inattendue du pool PostgreSQL :', err.message);
});

/**
 * Vérifie que la connexion à la base fonctionne.
 */
async function testConnection() {
  try {
    await pool.query('SELECT 1');
    console.log('[db.js] Connexion PostgreSQL (Supabase) réussie.');
  } catch (err) {
    console.error('[db.js] Impossible de se connecter à PostgreSQL :', err.message);
  }
}

/**
 * Récupère un utilisateur existant par son nom, ou le crée s'il n'existe pas.
 * Retourne l'id de l'utilisateur.
 */
async function getOrCreateUser(username) {
  const existing = await pool.query(
    'SELECT id FROM users WHERE username = $1 ORDER BY id DESC LIMIT 1',
    [username]
  );

  if (existing.rows.length > 0) {
    return existing.rows[0].id;
  }

  const inserted = await pool.query(
    'INSERT INTO users (username) VALUES ($1) RETURNING id',
    [username]
  );

  return inserted.rows[0].id;
}

/**
 * Récupère un salon existant par son nom, ou le crée s'il n'existe pas.
 * Retourne l'id du salon.
 */
async function getOrCreateRoom(roomName) {
  const existing = await pool.query(
    'SELECT id FROM rooms WHERE name = $1',
    [roomName]
  );

  if (existing.rows.length > 0) {
    return existing.rows[0].id;
  }

  const inserted = await pool.query(
    'INSERT INTO rooms (name) VALUES ($1) RETURNING id',
    [roomName]
  );

  return inserted.rows[0].id;
}

/**
 * Ajoute une association utilisateur/salon dans room_members.
 * Ne fait rien si l'association existe déjà (grâce à la contrainte UNIQUE).
 */
async function addRoomMember(userId, roomId) {
  await pool.query(
    `INSERT INTO room_members (user_id, room_id)
     VALUES ($1, $2)
     ON CONFLICT (user_id, room_id) DO NOTHING`,
    [userId, roomId]
  );
}

/**
 * Supprime l'association utilisateur/salon lorsqu'un utilisateur quitte le salon.
 */
async function removeRoomMember(userId, roomId) {
  await pool.query(
    'DELETE FROM room_members WHERE user_id = $1 AND room_id = $2',
    [userId, roomId]
  );
}

module.exports = {
  pool,
  testConnection,
  getOrCreateUser,
  getOrCreateRoom,
  addRoomMember,
  removeRoomMember,
};
