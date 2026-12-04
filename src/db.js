'use strict';

const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

function ouvrirBase(chemin) {
  try {
    const { DatabaseSync } = require('node:sqlite');
    return new DatabaseSync(chemin);
  } catch {
    const Database = require('better-sqlite3');
    return new Database(chemin);
  }
}

const db = ouvrirBase(path.join(DATA_DIR, 'dentalstock.db'));
db.exec('PRAGMA journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS categories (
    id  INTEGER PRIMARY KEY AUTOINCREMENT,
    nom TEXT NOT NULL UNIQUE COLLATE NOCASE
  );

  CREATE TABLE IF NOT EXISTS stocks (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    etiquette       TEXT NOT NULL UNIQUE,
    nom             TEXT NOT NULL,
    categorie_id    INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    quantite        INTEGER NOT NULL DEFAULT 0,
    quantite_min    INTEGER NOT NULL DEFAULT 0,
    date_expiration TEXT,
    cree_le         TEXT NOT NULL,
    supprime        INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS mouvements (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    stock_id       INTEGER,
    etiquette      TEXT,
    designation    TEXT,
    categorie      TEXT,
    type           TEXT NOT NULL,
    quantite       INTEGER,
    quantite_apres INTEGER,
    note           TEXT,
    date           TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_mouvements_date ON mouvements(date DESC);
  CREATE INDEX IF NOT EXISTS idx_mouvements_stock ON mouvements(stock_id);
`);

const REGEX_ETIQUETTE = /^S-\d{3}-\d{4}$/;

function horodatage() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ` +
         `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function nextLabel() {
  const lignes = db.prepare('SELECT etiquette FROM stocks').all();
  let max = 0;
  for (const ligne of lignes) {
    const n = Number.parseInt(ligne.etiquette.replace(/\D/g, ''), 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  const chiffres = String(max + 1).padStart(7, '0');
  return `S-${chiffres.slice(0, 3)}-${chiffres.slice(3)}`;
}

function nomCategorie(categorieId) {
  if (!categorieId) return null;
  const categorie = db.prepare('SELECT nom FROM categories WHERE id = ?').get(categorieId);
  return categorie ? categorie.nom : null;
}

function joursAvantExpiration(dateExpiration) {
  if (!dateExpiration) return null;
  const expiration = new Date(`${dateExpiration}T00:00:00`);
  if (Number.isNaN(expiration.getTime())) return null;
  const aujourdHui = new Date();
  aujourdHui.setHours(0, 0, 0, 0);
  return Math.round((expiration - aujourdHui) / 86400000);
}

function statut(stock) {
  const jours = joursAvantExpiration(stock.date_expiration);
  if (jours !== null && jours < 0) {
    return { code: 'expire', libelle: 'Expiré', niveau: 'danger' };
  }
  if (stock.quantite === 0) {
    return { code: 'rupture', libelle: 'Rupture', niveau: 'danger' };
  }
  if (jours !== null && jours <= 30) {
    return { code: 'bientot', libelle: `Expire dans ${jours} j`, niveau: 'warning' };
  }
  if (stock.quantite <= stock.quantite_min) {
    return { code: 'bas', libelle: 'Stock bas', niveau: 'warning' };
  }
  return { code: 'ok', libelle: 'Disponible', niveau: 'ok' };
}

module.exports = {
  db,
  horodatage,
  REGEX_ETIQUETTE,
  nextLabel,
  nomCategorie,
  joursAvantExpiration,
  statut,
};
