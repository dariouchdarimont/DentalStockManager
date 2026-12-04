# -*- coding: utf-8 -*-
"""Gestion de la base SQLite pour DentalStockManager (version Python).

SQLite est intégré à Python : aucune compilation ni dépendance native.
"""

import os
import re
import sqlite3
import sys
from datetime import date, datetime


def dossier_application():
    """Dossier où lire/écrire : à côté de l'exe si compilé, sinon à côté du code."""
    if getattr(sys, 'frozen', False):
        return os.path.dirname(sys.executable)
    return os.path.dirname(os.path.abspath(__file__))


DOSSIER_DONNEES = os.environ.get('DATA_DIR') or os.path.join(
    dossier_application(), 'data')

CHEMIN_BD = os.path.join(DOSSIER_DONNEES, 'dentalstock.db')

REGEX_ETIQUETTE = re.compile(r'^S-\d{3}-\d{4}$')

SCHEMA = """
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
"""


def connexion():
    """Ouvre une connexion configurée (une par requête)."""
    con = sqlite3.connect(CHEMIN_BD)
    con.row_factory = sqlite3.Row
    con.execute('PRAGMA journal_mode = WAL')
    con.execute('PRAGMA foreign_keys = ON')
    return con


def initialiser():
    os.makedirs(DOSSIER_DONNEES, exist_ok=True)
    with connexion() as con:
        con.executescript(SCHEMA)


def horodatage():
    return datetime.now().strftime('%Y-%m-%d %H:%M:%S')


def prochaine_etiquette(con):
    lignes = con.execute('SELECT etiquette FROM stocks').fetchall()
    maximum = 0
    for ligne in lignes:
        chiffres = re.sub(r'\D', '', ligne['etiquette'])
        if chiffres:
            n = int(chiffres)
            if n > maximum:
                maximum = n
    numeros = str(maximum + 1).zfill(7)
    return f'S-{numeros[:3]}-{numeros[3:]}'


def nom_categorie(con, categorie_id):
    if not categorie_id:
        return None
    ligne = con.execute('SELECT nom FROM categories WHERE id = ?', (categorie_id,)).fetchone()
    return ligne['nom'] if ligne else None


def jours_avant_expiration(date_expiration):
    if not date_expiration:
        return None
    try:
        expiration = date.fromisoformat(date_expiration)
    except ValueError:
        return None
    return (expiration - date.today()).days


def statut(stock):
    jours = jours_avant_expiration(stock['date_expiration'])
    if jours is not None and jours < 0:
        return {'code': 'expire', 'libelle': 'Expiré', 'niveau': 'danger'}
    if stock['quantite'] == 0:
        return {'code': 'rupture', 'libelle': 'Rupture', 'niveau': 'danger'}
    if jours is not None and jours <= 30:
        return {'code': 'bientot', 'libelle': f'Expire dans {jours} j', 'niveau': 'warning'}
    if stock['quantite'] <= stock['quantite_min']:
        return {'code': 'bas', 'libelle': 'Stock bas', 'niveau': 'warning'}
    return {'code': 'ok', 'libelle': 'Disponible', 'niveau': 'ok'}


def enregistrer_mouvement(con, stock, type_mouvement, quantite, quantite_apres, note):
    con.execute("""
        INSERT INTO mouvements (stock_id, etiquette, designation, categorie, type,
                                quantite, quantite_apres, note, date)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        stock['id'] if stock else None,
        stock['etiquette'] if stock else None,
        stock['nom'] if stock else None,
        nom_categorie(con, stock['categorie_id']) if stock else None,
        type_mouvement,
        quantite,
        quantite_apres,
        note or None,
        horodatage(),
    ))


def charger_stocks(con):
    return con.execute("""
        SELECT s.id, s.etiquette, s.nom, s.categorie_id, c.nom AS categorie,
               s.quantite, s.quantite_min, s.date_expiration, s.cree_le
        FROM stocks s
        LEFT JOIN categories c ON c.id = s.categorie_id
        WHERE s.supprime = 0
        ORDER BY s.nom COLLATE NOCASE
    """).fetchall()
