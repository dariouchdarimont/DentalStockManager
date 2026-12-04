# 🦷 DentalStockManager

Application de gestion du stock de la réserve d'un cabinet dentaire, conçue pour
fonctionner sur l'ordinateur de la réserve, relié à un lecteur d'étiquettes 2D (scanner).

**Toute l'interface est en français.**

> **Deux versions sont disponibles :**
> - **Version Node.js** (ce dossier, port 3000) — voir ci-dessous
> - **Version Python** (dossier [`python/`](python/), port 3001) — mêmes
>   fonctionnalités et même interface, voir [`python/README.md`](python/README.md)

## Fonctionnalités

- **Page Stocks (accueil)** : vue de tout le stock avec quantités actuelles et dates
  d'expiration, alertes de stock bas, de rupture, d'expiration proche (30 jours) et de
  produits expirés. Recherche et filtres par catégorie et statut.
- **Page Nouveau stock** : création d'un nouveau type de stock, modification d'une fiche,
  réapprovisionnement. Une étiquette 2D (QR code) au format **S-000-0000** est attribuée
  automatiquement (numéro jamais réutilisé). Gestion des catégories (ex. : « Gants »
  contient « Boîte de gants S », « Boîte de gants M »…).
- **Bouton PRENDRE ARTICLES** (en haut à droite, sur toutes les pages) : popup avec une
  barre de saisie active en permanence pour scanner les étiquettes. 1 scan = 1 article.
  Ajustement des quantités (＋/−) par ligne, puis **Valider** pour retirer tous les
  articles scannés du stock. Le popup s'ouvre aussi automatiquement quand une étiquette
  est scannée hors du popup.
- **Page Historique** : tous les mouvements (créations, modifications, réapprovisionnements,
  sorties, suppressions).
- **Page Étiquettes** : sélection des étiquettes à imprimer et impression au format **A4**
  (24 étiquettes par page, 3 × 8).
- **Export Excel** : bouton « Exporter (Excel) » générant un classeur avec deux feuilles
  (Stock et Historique).

## Installation sur l'ordinateur de la réserve

Prérequis : [Node.js](https://nodejs.org/) (version 22.5 ou plus — la version **LTS** est recommandée).
Aucune compilation ni outil supplémentaire (Python, Visual Studio…) n'est nécessaire.

```bash
npm install
npm start
```

L'application est alors disponible sur cet ordinateur à l'adresse :
**http://localhost:3000**

### Lancement en un double-clic (Windows)

Double-cliquer sur `Demarrer_DentalStock.bat` : il installe les dépendances au premier
lancement, démarre l'application et ouvre le navigateur automatiquement.

### Accès depuis un autre appareil du cabinet

Depuis une tablette ou un autre PC du même réseau, ouvrir :
`http://<adresse-ip-de-l-ordinateur-de-la-reserve>:3000`

## Configuration du scanner

Le lecteur doit être en mode **émulation clavier** (mode par défaut de la plupart des
lecteurs 2D) avec le suffixe **Entrée** (touche CR/LF). Le code scanné est alors « tapé »
dans la barre de saisie et validé automatiquement.

## Stockage des données

Toutes les données sont stockées localement dans le fichier `data/dentalstock.db`
(base SQLite, créée automatiquement). Pour sauvegarder, il suffit de copier le dossier
`data/`. Pour déplacer l'application vers un autre ordinateur : copier le dossier entier,
puis `npm install` et `npm start`.

## Technologies

- Node.js + Express (serveur local, aucune donnée ne sort du cabinet)
- SQLite intégré à Node.js (node:sqlite) pour le stockage — sans compilation native
- QR Code (qrcode) pour les étiquettes 2D
- SheetJS (xlsx) pour l'export Excel
- Interface web en HTML/CSS/JS vanilla, sans dépendance externe (fonctionne hors ligne)
