# -*- coding: utf-8 -*-
"""DentalStockManager — version Python (Flask + SQLite intégré).

Mêmes fonctionnalités et même API que la version Node.js : le dossier
public/ (interface en français) est repris à l'identique.

Démarrage :  python app.py  →  http://localhost:3001
"""

import io
import os
import re
import socket
import sys
import threading
import time
import webbrowser
from datetime import date

from flask import Flask, Response, jsonify, request, send_from_directory
from openpyxl import Workbook
import qrcode
import qrcode.image.svg

import gestion_bd as bd

bd.initialiser()

def dossier_public():
    """Dossier public/ : décompressé de l'exe si compilé, sinon à côté du code."""
    if getattr(sys, 'frozen', False):
        return os.path.join(getattr(sys, '_MEIPASS', os.path.dirname(sys.executable)), 'public')
    return os.path.join(os.path.dirname(os.path.abspath(__file__)), 'public')


app = Flask(
    __name__,
    static_folder=dossier_public(),
    static_url_path='',
)


def erreur(message, code=400):
    return jsonify({'error': message}), code


def corps():
    return request.get_json(silent=True) or {}


def parser_entier(valeur, defaut=0):
    try:
        n = int(valeur)
    except (TypeError, ValueError):
        return defaut
    return n if n >= 0 else defaut


def valider_date(valeur):
    if valeur in (None, ''):
        return None
    if not isinstance(valeur, str) or not re.match(r'^\d{4}-\d{2}-\d{2}$', valeur):
        raise ValueError('Date invalide (format attendu AAAA-MM-JJ).')
    return valeur


def resoudre_categorie(con, body):
    if 'categorie_nom' in body:
        nom = str(body.get('categorie_nom') or '').strip()
        if not nom:
            return None
        if len(nom) > 100:
            raise ValueError('Le nom de la catégorie est trop long (100 caractères maximum).')
        existante = con.execute(
            'SELECT id FROM categories WHERE nom = ? COLLATE NOCASE', (nom,)).fetchone()
        if existante:
            return existante['id']
        curseur = con.execute('INSERT INTO categories (nom) VALUES (?)', (nom,))
        return curseur.lastrowid
    categorie_id = body.get('categorie_id')
    if categorie_id in (None, ''):
        return None
    try:
        return int(categorie_id)
    except (TypeError, ValueError):
        return None


def stock_dict(con, ligne):
    d = dict(ligne)
    d['statut'] = bd.statut(ligne)
    return d


# ---------- Pages ----------

@app.route('/')
def page_accueil():
    return send_from_directory(app.static_folder, 'index.html')


# ---------- Catégories ----------

@app.get('/api/categories')
def api_categories():
    with bd.connexion() as con:
        lignes = con.execute("""
            SELECT c.id, c.nom, COUNT(s.id) AS nb_stocks
            FROM categories c
            LEFT JOIN stocks s ON s.categorie_id = c.id AND s.supprime = 0
            GROUP BY c.id
            ORDER BY c.nom COLLATE NOCASE
        """).fetchall()
    return jsonify([dict(l) for l in lignes])


@app.post('/api/categories')
def api_creer_categorie():
    nom = str(corps().get('nom') or '').strip()
    if not nom:
        return erreur('Le nom de la catégorie est obligatoire.')
    with bd.connexion() as con:
        try:
            curseur = con.execute('INSERT INTO categories (nom) VALUES (?)', (nom,))
        except Exception:
            return erreur('Cette catégorie existe déjà.', 409)
        return jsonify({'id': curseur.lastrowid, 'nom': nom, 'nb_stocks': 0}), 201


# ---------- Stocks ----------

@app.get('/api/stocks')
def api_stocks():
    with bd.connexion() as con:
        lignes = bd.charger_stocks(con)
    return jsonify([stock_dict(con, l) for l in lignes])


@app.post('/api/stocks')
def api_creer_stock():
    body = corps()
    nom = str(body.get('nom') or '').strip()
    if not nom:
        return erreur('La désignation est obligatoire.')
    if len(nom) > 200:
        return erreur('La désignation est trop longue (200 caractères maximum).')
    try:
        date_expiration = valider_date(body.get('date_expiration'))
    except ValueError as e:
        return erreur(str(e))

    with bd.connexion() as con:
        try:
            categorie_id = resoudre_categorie(con, body)
        except ValueError as e:
            return erreur(str(e))
        quantite = parser_entier(body.get('quantite'))
        quantite_min = parser_entier(body.get('quantite_min'))
        etiquette = bd.prochaine_etiquette(con)

        curseur = con.execute("""
            INSERT INTO stocks (etiquette, nom, categorie_id, quantite, quantite_min,
                                date_expiration, cree_le)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (etiquette, nom, categorie_id, quantite, quantite_min,
              date_expiration, bd.horodatage()))
        stock = {
            'id': curseur.lastrowid,
            'etiquette': etiquette,
            'nom': nom,
            'categorie_id': categorie_id,
            'quantite': quantite,
            'quantite_min': quantite_min,
            'date_expiration': date_expiration,
        }
        bd.enregistrer_mouvement(con, stock, 'Création', quantite, quantite,
                                 f'Stock initial : {quantite}')
        resultat = dict(stock)
        resultat['categorie'] = bd.nom_categorie(con, categorie_id)
        resultat['statut'] = bd.statut(stock)
    return jsonify(resultat), 201


@app.get('/api/stocks/<int:stock_id>')
def api_stock(stock_id):
    with bd.connexion() as con:
        ligne = con.execute("""
            SELECT s.id, s.etiquette, s.nom, s.categorie_id, c.nom AS categorie,
                   s.quantite, s.quantite_min, s.date_expiration, s.cree_le
            FROM stocks s
            LEFT JOIN categories c ON c.id = s.categorie_id
            WHERE s.id = ? AND s.supprime = 0
        """, (stock_id,)).fetchone()
        if not ligne:
            return erreur('Stock introuvable.', 404)
        return jsonify(stock_dict(con, ligne))


@app.put('/api/stocks/<int:stock_id>')
def api_modifier_stock(stock_id):
    body = corps()
    with bd.connexion() as con:
        stock = con.execute(
            'SELECT * FROM stocks WHERE id = ? AND supprime = 0', (stock_id,)).fetchone()
        if not stock:
            return erreur('Stock introuvable.', 404)

        nom = stock['nom'] if 'nom' not in body else str(body['nom']).strip()
        if not nom:
            return erreur('La désignation est obligatoire.')
        if 'categorie_id' not in body and 'categorie_nom' not in body:
            categorie_id = stock['categorie_id']
        else:
            try:
                categorie_id = resoudre_categorie(con, body)
            except ValueError as e:
                return erreur(str(e))
        quantite_min = stock['quantite_min'] if 'quantite_min' not in body \
            else parser_entier(body['quantite_min'], stock['quantite_min'])
        try:
            date_expiration = stock['date_expiration'] if 'date_expiration' not in body \
                else valider_date(body['date_expiration'])
        except ValueError as e:
            return erreur(str(e))

        changements = []
        if nom != stock['nom']:
            changements.append('désignation')
        if categorie_id != stock['categorie_id']:
            changements.append('catégorie')
        if quantite_min != stock['quantite_min']:
            changements.append("seuil d'alerte")
        if date_expiration != stock['date_expiration']:
            changements.append("date d'expiration")

        if changements:
            con.execute("""
                UPDATE stocks SET nom = ?, categorie_id = ?, quantite_min = ?,
                                  date_expiration = ?
                WHERE id = ?
            """, (nom, categorie_id, quantite_min, date_expiration, stock_id))
            maj = dict(stock)
            maj.update({'nom': nom, 'categorie_id': categorie_id,
                        'quantite_min': quantite_min, 'date_expiration': date_expiration})
            bd.enregistrer_mouvement(con, maj, 'Modification', None,
                                     maj['quantite'], ', '.join(changements))
            resultat = maj
        else:
            resultat = dict(stock)
        resultat['categorie'] = bd.nom_categorie(con, resultat['categorie_id'])
        resultat['statut'] = bd.statut(resultat)
        return jsonify(resultat)


@app.delete('/api/stocks/<int:stock_id>')
def api_supprimer_stock(stock_id):
    with bd.connexion() as con:
        stock = con.execute(
            'SELECT * FROM stocks WHERE id = ? AND supprime = 0', (stock_id,)).fetchone()
        if not stock:
            return erreur('Stock introuvable.', 404)
        con.execute('UPDATE stocks SET supprime = 1 WHERE id = ?', (stock_id,))
        bd.enregistrer_mouvement(con, stock, 'Suppression', -stock['quantite'], 0,
                                 'Stock supprimé, étiquette retirée de la rotation')
    return jsonify({'ok': True})


@app.post('/api/stocks/<int:stock_id>/reappro')
def api_reappro(stock_id):
    body = corps()
    quantite = parser_entier(body.get('quantite'))
    if quantite <= 0:
        return erreur('La quantité ajoutée doit être supérieure à 0.')
    with bd.connexion() as con:
        stock = con.execute(
            'SELECT * FROM stocks WHERE id = ? AND supprime = 0', (stock_id,)).fetchone()
        if not stock:
            return erreur('Stock introuvable.', 404)
        try:
            date_expiration = valider_date(body.get('date_expiration')) \
                if body.get('date_expiration') not in (None, '') else stock['date_expiration']
        except ValueError as e:
            return erreur(str(e))
        note = str(body.get('note') or '').strip() or None

        con.execute('UPDATE stocks SET quantite = quantite + ?, date_expiration = ? WHERE id = ?',
                    (quantite, date_expiration, stock_id))
        maj = dict(stock)
        maj['quantite'] = stock['quantite'] + quantite
        maj['date_expiration'] = date_expiration
        bd.enregistrer_mouvement(con, maj, 'Réapprovisionnement', quantite,
                                 maj['quantite'], note)
        resultat = maj
        resultat['categorie'] = bd.nom_categorie(con, maj['categorie_id'])
        resultat['statut'] = bd.statut(maj)
    return jsonify(resultat)


@app.post('/api/stocks/prendre')
def api_prendre():
    items = corps().get('items')
    if not isinstance(items, list) or not items:
        return erreur('Aucun article fourni.')

    resultat = {'totalRetire': 0, 'lignes': 0, 'avertissements': [], 'erreurs': []}
    with bd.connexion() as con:
        for item in items:
            etiquette = str(item.get('etiquette') or '').strip().upper()
            quantite = parser_entier(item.get('quantite'))
            stock = con.execute(
                'SELECT * FROM stocks WHERE etiquette = ? AND supprime = 0',
                (etiquette,)).fetchone()
            if not stock:
                resultat['erreurs'].append({'etiquette': etiquette, 'motif': 'Étiquette inconnue'})
                continue
            if quantite <= 0:
                continue

            pris = min(quantite, stock['quantite'])
            if pris < quantite:
                resultat['avertissements'].append(
                    f"{stock['nom']} : seulement {stock['quantite']} en stock, {pris} retiré(s).")
            if pris > 0:
                con.execute('UPDATE stocks SET quantite = quantite - ? WHERE id = ?',
                            (pris, stock['id']))
                bd.enregistrer_mouvement(con, stock, 'Sortie', -pris,
                                         stock['quantite'] - pris, None)
                resultat['totalRetire'] += pris
                resultat['lignes'] += 1
            else:
                resultat['avertissements'].append(
                    f"{stock['nom']} : rupture de stock, rien à retirer.")
    return jsonify(resultat)


@app.get('/api/scan/<etiquette>')
def api_scan(etiquette):
    code = str(etiquette or '').strip().upper()
    if not bd.REGEX_ETIQUETTE.match(code):
        return erreur("Format d'étiquette invalide (format attendu S-000-0000).")
    with bd.connexion() as con:
        ligne = con.execute("""
            SELECT s.id, s.etiquette, s.nom, s.categorie_id, c.nom AS categorie,
                   s.quantite, s.quantite_min, s.date_expiration
            FROM stocks s
            LEFT JOIN categories c ON c.id = s.categorie_id
            WHERE s.etiquette = ? AND s.supprime = 0
        """, (code,)).fetchone()
        if not ligne:
            return erreur('Étiquette inconnue.', 404)
        return jsonify(stock_dict(con, ligne))


@app.get('/api/historique')
def api_historique():
    with bd.connexion() as con:
        lignes = con.execute(
            'SELECT * FROM mouvements ORDER BY date DESC, id DESC LIMIT 2000').fetchall()
    return jsonify([dict(l) for l in lignes])


@app.get('/api/etiquettes')
def api_etiquettes():
    with bd.connexion() as con:
        lignes = con.execute("""
            SELECT s.id, s.etiquette, s.nom, c.nom AS categorie
            FROM stocks s
            LEFT JOIN categories c ON c.id = s.categorie_id
            WHERE s.supprime = 0
            ORDER BY s.etiquette
        """).fetchall()
    return jsonify([dict(l) for l in lignes])


@app.get('/api/qrcode/<etiquette>')
def api_qrcode(etiquette):
    code = str(etiquette or '').strip().upper()
    if not bd.REGEX_ETIQUETTE.match(code):
        return erreur("Format d'étiquette invalide.")
    image = qrcode.make(code, image_factory=qrcode.image.svg.SvgPathImage,
                        box_size=20, border=1)
    tampon = io.BytesIO()
    image.save(tampon)
    return Response(tampon.getvalue(), mimetype='image/svg+xml')


def formater_date_fr(date_iso):
    if not date_iso:
        return ''
    annee, mois, jour = date_iso.split('-')
    return f'{jour}/{mois}/{annee}'


@app.get('/api/export')
def api_export():
    from openpyxl.utils import get_column_letter

    with bd.connexion() as con:
        stocks = [stock_dict(con, l) for l in bd.charger_stocks(con)]
        mouvements = con.execute(
            'SELECT * FROM mouvements ORDER BY date DESC, id DESC').fetchall()

    classeur = Workbook()

    feuille_stock = classeur.active
    feuille_stock.title = 'Stock'
    feuille_stock.append(['Étiquette', 'Désignation', 'Catégorie', 'Quantité',
                          "Seuil d'alerte", "Date d'expiration", 'Statut'])
    for s in stocks:
        feuille_stock.append([
            s['etiquette'], s['nom'], s['categorie'] or '', s['quantite'],
            s['quantite_min'],
            formater_date_fr(s['date_expiration']) if s['date_expiration'] else '',
            s['statut']['libelle'],
        ])
    for i, largeur in enumerate((12, 40, 20, 10, 14, 18, 16), start=1):
        feuille_stock.column_dimensions[get_column_letter(i)].width = largeur

    feuille_historique = classeur.create_sheet('Historique')
    feuille_historique.append(['Date', 'Type', 'Étiquette', 'Désignation', 'Catégorie',
                               'Quantité', 'Quantité après', 'Note'])
    for m in mouvements:
        feuille_historique.append([
            m['date'], m['type'], m['etiquette'] or '', m['designation'] or '',
            m['categorie'] or '',
            m['quantite'] if m['quantite'] is not None else '',
            m['quantite_apres'] if m['quantite_apres'] is not None else '',
            m['note'] or '',
        ])
    for i, largeur in enumerate((20, 20, 12, 40, 20, 10, 14, 40), start=1):
        feuille_historique.column_dimensions[get_column_letter(i)].width = largeur

    tampon = io.BytesIO()
    classeur.save(tampon)
    aujourdhui = date.today().isoformat()
    return Response(
        tampon.getvalue(),
        mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        headers={'Content-Disposition': f'attachment; filename="Stock_DentalStockManager_{aujourdhui}.xlsx"'},
    )


def ouvrir_navigateur_quand_pret(port, url):
    """Ouvre le navigateur dès que le serveur répond (mode exe compilé)."""
    limite = time.time() + 30
    while time.time() < limite:
        try:
            with socket.create_connection(('127.0.0.1', port), timeout=1):
                try:
                    webbrowser.open(url)
                except Exception:
                    pass
                return
        except OSError:
            time.sleep(0.5)


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 3001))
    url = f'http://localhost:{port}'
    print(f'DentalStockManager (Python) démarré : {url}')
    print("Laissez cette fenêtre OUVERTE pendant l'utilisation de l'application.")
    print('Pour arrêter : fermez cette fenêtre ou appuyez sur Ctrl+C.')
    if getattr(sys, 'frozen', False):
        minuteur = threading.Timer(0.5, ouvrir_navigateur_quand_pret,
                                   args=(port, url))
        minuteur.daemon = True
        minuteur.start()
    try:
        app.run(host='0.0.0.0', port=port)
    except OSError as e:
        print()
        print(f'[ERREUR] Impossible de démarrer : {e}')
        print(f'Le port {port} est peut-être déjà utilisé (autre instance de')
        print("l'application ?). Fermez l'autre instance ou redémarrez le PC.")
        input('Appuyez sur Entrée pour fermer cette fenêtre...')
    except Exception as e:
        print()
        print(f'[ERREUR] {e}')
        input('Appuyez sur Entrée pour fermer cette fenêtre...')
