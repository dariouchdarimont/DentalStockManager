# 🦷 DentalStockManager — Version Python

Version Python du gestionnaire de stock de la réserve du cabinet dentaire.
**Fonctionnalités et interface identiques** à la version Node.js (dossier parent),
avec une particularité : SQLite est **intégré à Python**, donc aucune compilation
ni dépendance native.

Toute l'interface est en français.

## Installation sur l'ordinateur de la réserve

Prérequis : [Python](https://www.python.org/downloads/) (version 3.9 ou plus).
⚠️ Pendant l'installation de Python, cocher la case **« Add Python to PATH »**.

```bash
python -m pip install -r requirements.txt
python app.py
```

L'application est alors disponible sur cet ordinateur à l'adresse :
**http://localhost:3001** (port 3001 pour pouvoir la faire tourner en parallèle
de la version Node.js, qui utilise le port 3000).

### Lancement en un double-clic (Windows)

Double-cliquer sur `Demarrer_DentalStock_Python.bat` : il vérifie Python,
installe les composants au premier lancement, démarre l'application et ouvre
le navigateur automatiquement.

### Accès depuis un autre appareil du cabinet

Depuis une tablette ou un autre PC du même réseau, ouvrir :
`http://<adresse-ip-de-l-ordinateur-de-la-reserve>:3001`

## Fonctionnalités (identiques à la version Node.js)

- **Page Stocks** : quantités, dates d'expiration, alertes (stock bas, rupture,
  expiré, expire bientôt), statistiques cliquables, recherche et filtres,
  actualisation automatique.
- **Page Nouveau stock** : création/modification, réapprovisionnement,
  étiquette 2D (QR code) **S-000-0000** attribuée automatiquement, catégories.
- **Bouton PRENDRE ARTICLES** : popup avec saisie scanner, 1 scan = 1 article,
  ＋/− par ligne, ouverture automatique au scan hors popup.
- **Page Historique** : tous les mouvements.
- **Page Étiquettes** : impression A4 (24 étiquettes par page, 3 × 8).
- **Export Excel** : classeur avec feuilles Stock et Historique.

## Stockage des données

Les données sont stockées localement dans `data/dentalstock.db` (base SQLite
du dossier `python/`, indépendante de celle de la version Node.js).
Sauvegarde : copier le dossier `data/`.

## Technologies

- Python + Flask (serveur local, aucune donnée ne sort du cabinet)
- SQLite intégré à Python (module `sqlite3`) — sans compilation native
- qrcode (SVG, sans dépendance graphique) pour les étiquettes 2D
- openpyxl pour l'export Excel
- Interface web en HTML/CSS/JS vanilla (dossier `public/`), fonctionne hors ligne
