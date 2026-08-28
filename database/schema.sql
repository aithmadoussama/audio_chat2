-- ============================================================
-- Schema PostgreSQL pour l'application "Discussion Audio de Groupe"
-- A exécuter dans l'éditeur SQL de Supabase (ou via psql)
-- ============================================================

-- Table des utilisateurs
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(100) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Table des salons
CREATE TABLE IF NOT EXISTS rooms (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Table d'association utilisateur <-> salon
CREATE TABLE IF NOT EXISTS room_members (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, room_id)
);

-- Index utiles pour les recherches fréquentes
CREATE INDEX IF NOT EXISTS idx_room_members_room_id ON room_members(room_id);
CREATE INDEX IF NOT EXISTS idx_room_members_user_id ON room_members(user_id);

-- Aucune table n'est utilisée pour stocker de l'audio.
-- La communication audio en temps réel passe uniquement par WebRTC (pair-à-pair)
-- et n'est jamais enregistrée ni stockée côté serveur ou base de données.
