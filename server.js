'use strict';

const path = require('path');
const express = require('express');
const XLSX = require('xlsx');
const QRCode = require('qrcode');
const {
  db,
  horodatage,
  REGEX_ETIQUETTE,
  nextLabel,
  nomCategorie,
  statut,
} = require('./src/db');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const h = (fn) => (req, res) => {
  try {
    fn(req, res);
  } catch (err) {
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: err.message || 'Erreur interne du serveur.' });
  }
};

function parserEntier(valeur, defaut = 0) {
  const n = Number.parseInt(valeur, 10);
  return Number.isFinite(n) && n >= 0 ? n : defaut;
}

function validerDate(valeur) {
  if (valeur === undefined || valeur === null || valeur === '') return null;
  if (typeof valeur !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valeur)) {
    const err = new Error("Date invalide (format attendu AAAA-MM-JJ).");
    err.status = 400;
    throw err;
  }
  return valeur;
}

function resoudreCategorie(body) {
  if (body.categorie_nom !== undefined) {
    const nom = String(body.categorie_nom || '').trim();
    if (!nom) return null;
    if (nom.length > 100) {
      const err = new Error('Le nom de la catégorie est trop long (100 caractères maximum).');
      err.status = 400;
      throw err;
    }
    const existante = db.prepare('SELECT id FROM categories WHERE nom = ? COLLATE NOCASE').get(nom);
    if (existante) return existante.id;
    return db.prepare('INSERT INTO categories (nom) VALUES (?)').run(nom).lastInsertRowid;
  }
  const id = body.categorie_id;
  if (id === undefined || id === null || id === '') return null;
  const n = Number.parseInt(id, 10);
  return Number.isFinite(n) ? n : null;
}

function mouvement(stock, type, quantite, quantiteApres, note) {
  db.prepare(`
    INSERT INTO mouvements (stock_id, etiquette, designation, categorie, type, quantite, quantite_apres, note, date)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    stock.id ?? null,
    stock.etiquette ?? null,
    stock.nom ?? null,
    nomCategorie(stock.categorie_id),
    type,
    quantite,
    quantiteApres,
    note || null,
    horodatage()
  );
}

function chargerStocks() {
  return db.prepare(`
    SELECT s.id, s.etiquette, s.nom, s.categorie_id, c.nom AS categorie,
           s.quantite, s.quantite_min, s.date_expiration, s.cree_le
    FROM stocks s
    LEFT JOIN categories c ON c.id = s.categorie_id
    WHERE s.supprime = 0
    ORDER BY s.nom COLLATE NOCASE
  `).all();
}

app.get('/api/categories', h((req, res) => {
  const categories = db.prepare(`
    SELECT c.id, c.nom, COUNT(s.id) AS nb_stocks
    FROM categories c
    LEFT JOIN stocks s ON s.categorie_id = c.id AND s.supprime = 0
    GROUP BY c.id
    ORDER BY c.nom COLLATE NOCASE
  `).all();
  res.json(categories);
}));

app.post('/api/categories', h((req, res) => {
  const nom = String(req.body.nom || '').trim();
  if (!nom) {
    const err = new Error('Le nom de la catégorie est obligatoire.');
    err.status = 400;
    throw err;
  }
  try {
    const info = db.prepare('INSERT INTO categories (nom) VALUES (?)').run(nom);
    res.status(201).json({ id: info.lastInsertRowid, nom, nb_stocks: 0 });
  } catch {
    const err = new Error('Cette catégorie existe déjà.');
    err.status = 409;
    throw err;
  }
}));

app.get('/api/stocks', h((req, res) => {
  res.json(chargerStocks().map((s) => ({ ...s, statut: statut(s) })));
}));

app.post('/api/stocks', h((req, res) => {
  const nom = String(req.body.nom || '').trim();
  if (!nom) {
    const err = new Error('La désignation est obligatoire.');
    err.status = 400;
    throw err;
  }
  if (nom.length > 200) {
    const err = new Error('La désignation est trop longue (200 caractères maximum).');
    err.status = 400;
    throw err;
  }
  const categorieId = resoudreCategorie(req.body);
  const quantite = parserEntier(req.body.quantite, 0);
  const quantiteMin = parserEntier(req.body.quantite_min, 0);
  const dateExpiration = validerDate(req.body.date_expiration);
  const etiquette = nextLabel();

  const info = db.prepare(`
    INSERT INTO stocks (etiquette, nom, categorie_id, quantite, quantite_min, date_expiration, cree_le)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(etiquette, nom, categorieId, quantite, quantiteMin, dateExpiration, horodatage());

  const stock = {
    id: info.lastInsertRowid,
    etiquette,
    nom,
    categorie_id: categorieId,
    quantite,
    quantite_min: quantiteMin,
    date_expiration: dateExpiration,
  };
  mouvement(stock, 'Création', quantite, quantite, `Stock initial : ${quantite}`);
  res.status(201).json({
    ...stock,
    categorie: nomCategorie(categorieId),
    statut: statut(stock),
  });
}));

app.get('/api/stocks/:id', h((req, res) => {
  const stock = db.prepare(`
    SELECT s.id, s.etiquette, s.nom, s.categorie_id, c.nom AS categorie,
           s.quantite, s.quantite_min, s.date_expiration, s.cree_le
    FROM stocks s
    LEFT JOIN categories c ON c.id = s.categorie_id
    WHERE s.id = ? AND s.supprime = 0
  `).get(req.params.id);
  if (!stock) {
    const err = new Error('Stock introuvable.');
    err.status = 404;
    throw err;
  }
  res.json({ ...stock, statut: statut(stock) });
}));

app.put('/api/stocks/:id', h((req, res) => {
  const stock = db.prepare('SELECT * FROM stocks WHERE id = ? AND supprime = 0').get(req.params.id);
  if (!stock) {
    const err = new Error('Stock introuvable.');
    err.status = 404;
    throw err;
  }

  const nom = req.body.nom === undefined ? stock.nom : String(req.body.nom).trim();
  if (!nom) {
    const err = new Error('La désignation est obligatoire.');
    err.status = 400;
    throw err;
  }
  const categorieId = (req.body.categorie_id === undefined && req.body.categorie_nom === undefined)
    ? stock.categorie_id
    : resoudreCategorie(req.body);
  const quantiteMin = req.body.quantite_min === undefined
    ? stock.quantite_min
    : parserEntier(req.body.quantite_min, stock.quantite_min);
  const dateExpiration = req.body.date_expiration === undefined
    ? stock.date_expiration
    : validerDate(req.body.date_expiration);

  const changements = [];
  if (nom !== stock.nom) changements.push('désignation');
  if (categorieId !== stock.categorie_id) changements.push('catégorie');
  if (quantiteMin !== stock.quantite_min) changements.push("seuil d'alerte");
  if (dateExpiration !== stock.date_expiration) changements.push("date d'expiration");

  if (changements.length) {
    db.prepare(`
      UPDATE stocks SET nom = ?, categorie_id = ?, quantite_min = ?, date_expiration = ? WHERE id = ?
    `).run(nom, categorieId, quantiteMin, dateExpiration, stock.id);
    const maj = { ...stock, nom, categorie_id: categorieId, quantite_min: quantiteMin, date_expiration: dateExpiration };
    mouvement(maj, 'Modification', null, maj.quantite, changements.join(', '));
    res.json({ ...maj, categorie: nomCategorie(categorieId), statut: statut(maj) });
  } else {
    res.json({ ...stock, categorie: nomCategorie(stock.categorie_id), statut: statut(stock) });
  }
}));

app.delete('/api/stocks/:id', h((req, res) => {
  const stock = db.prepare('SELECT * FROM stocks WHERE id = ? AND supprime = 0').get(req.params.id);
  if (!stock) {
    const err = new Error('Stock introuvable.');
    err.status = 404;
    throw err;
  }
  db.prepare('UPDATE stocks SET supprime = 1 WHERE id = ?').run(stock.id);
  mouvement(stock, 'Suppression', -stock.quantite, 0, 'Stock supprimé, étiquette retirée de la rotation');
  res.json({ ok: true });
}));

app.post('/api/stocks/:id/reappro', h((req, res) => {
  const stock = db.prepare('SELECT * FROM stocks WHERE id = ? AND supprime = 0').get(req.params.id);
  if (!stock) {
    const err = new Error('Stock introuvable.');
    err.status = 404;
    throw err;
  }
  const quantite = parserEntier(req.body.quantite, 0);
  if (quantite <= 0) {
    const err = new Error('La quantité ajoutée doit être supérieure à 0.');
    err.status = 400;
    throw err;
  }
  const dateExpiration = (req.body.date_expiration !== undefined &&
                          req.body.date_expiration !== null &&
                          req.body.date_expiration !== '')
    ? validerDate(req.body.date_expiration)
    : stock.date_expiration;
  const note = String(req.body.note || '').trim() || null;

  db.prepare('UPDATE stocks SET quantite = quantite + ?, date_expiration = ? WHERE id = ?')
    .run(quantite, dateExpiration, stock.id);
  const maj = { ...stock, quantite: stock.quantite + quantite, date_expiration: dateExpiration };
  mouvement(maj, 'Réapprovisionnement', quantite, maj.quantite, note);
  res.json({ ...maj, categorie: nomCategorie(maj.categorie_id), statut: statut(maj) });
}));

app.post('/api/stocks/prendre', h((req, res) => {
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (!items.length) {
    const err = new Error('Aucun article fourni.');
    err.status = 400;
    throw err;
  }

  const majStock = db.prepare('UPDATE stocks SET quantite = quantite - ? WHERE id = ?');
  const resultat = { totalRetire: 0, lignes: 0, avertissements: [], erreurs: [] };

  for (const item of items) {
    const etiquette = String(item.etiquette || '').trim().toUpperCase();
    const quantite = parserEntier(item.quantite, 0);
    const stock = db.prepare('SELECT * FROM stocks WHERE etiquette = ? AND supprime = 0').get(etiquette);
    if (!stock) {
      resultat.erreurs.push({ etiquette, motif: 'Étiquette inconnue' });
      continue;
    }
    if (quantite <= 0) continue;

    const pris = Math.min(quantite, stock.quantite);
    if (pris < quantite) {
      resultat.avertissements.push(`${stock.nom} : seulement ${stock.quantite} en stock, ${pris} retiré(s).`);
    }
    if (pris > 0) {
      majStock.run(pris, stock.id);
      mouvement(stock, 'Sortie', -pris, stock.quantite - pris, null);
      resultat.totalRetire += pris;
      resultat.lignes += 1;
    } else {
      resultat.avertissements.push(`${stock.nom} : rupture de stock, rien à retirer.`);
    }
  }

  res.json(resultat);
}));

app.get('/api/scan/:etiquette', h((req, res) => {
  const etiquette = String(req.params.etiquette || '').trim().toUpperCase();
  if (!REGEX_ETIQUETTE.test(etiquette)) {
    const err = new Error("Format d'étiquette invalide (format attendu S-000-0000).");
    err.status = 400;
    throw err;
  }
  const stock = db.prepare(`
    SELECT s.id, s.etiquette, s.nom, s.categorie_id, c.nom AS categorie,
           s.quantite, s.quantite_min, s.date_expiration
    FROM stocks s
    LEFT JOIN categories c ON c.id = s.categorie_id
    WHERE s.etiquette = ? AND s.supprime = 0
  `).get(etiquette);
  if (!stock) {
    const err = new Error('Étiquette inconnue.');
    err.status = 404;
    throw err;
  }
  res.json({ ...stock, statut: statut(stock) });
}));

app.get('/api/historique', h((req, res) => {
  const mouvements = db.prepare(`
    SELECT * FROM mouvements ORDER BY date DESC, id DESC LIMIT 2000
  `).all();
  res.json(mouvements);
}));

app.get('/api/etiquettes', h((req, res) => {
  const etiquettes = db.prepare(`
    SELECT s.id, s.etiquette, s.nom, c.nom AS categorie
    FROM stocks s
    LEFT JOIN categories c ON c.id = s.categorie_id
    WHERE s.supprime = 0
    ORDER BY s.etiquette
  `).all();
  res.json(etiquettes);
}));

app.get('/api/qrcode/:etiquette', h(async (req, res) => {
  const etiquette = String(req.params.etiquette || '').trim().toUpperCase();
  if (!REGEX_ETIQUETTE.test(etiquette)) {
    const err = new Error("Format d'étiquette invalide.");
    err.status = 400;
    throw err;
  }
  const svg = await QRCode.toString(etiquette, {
    type: 'svg',
    margin: 1,
    errorCorrectionLevel: 'M',
  });
  res.type('image/svg+xml').send(svg);
}));

function formaterDateFr(dateIso) {
  if (!dateIso) return '';
  const [annee, mois, jour] = dateIso.split('-');
  return `${jour}/${mois}/${annee}`;
}

app.get('/api/export', h((req, res) => {
  const stocks = chargerStocks().map((s) => ({ ...s, statut: statut(s) }));
  const mouvements = db.prepare('SELECT * FROM mouvements ORDER BY date DESC, id DESC').all();
  const aujourdhui = new Date().toISOString().slice(0, 10);

  const lignesStock = [
    ['Étiquette', 'Désignation', 'Catégorie', 'Quantité', "Seuil d'alerte", "Date d'expiration", 'Statut'],
    ...stocks.map((s) => [
      s.etiquette,
      s.nom,
      s.categorie || '',
      s.quantite,
      s.quantite_min,
      s.date_expiration ? formaterDateFr(s.date_expiration) : '',
      s.statut.libelle,
    ]),
  ];

  const lignesHistorique = [
    ['Date', 'Type', 'Étiquette', 'Désignation', 'Catégorie', 'Quantité', 'Quantité après', 'Note'],
    ...mouvements.map((m) => [
      m.date,
      m.type,
      m.etiquette || '',
      m.designation || '',
      m.categorie || '',
      m.quantite ?? '',
      m.quantite_apres ?? '',
      m.note || '',
    ]),
  ];

  const feuilleStock = XLSX.utils.aoa_to_sheet(lignesStock);
  feuilleStock['!cols'] = [
    { wch: 12 }, { wch: 40 }, { wch: 20 }, { wch: 10 }, { wch: 14 }, { wch: 18 }, { wch: 16 },
  ];
  const feuilleHistorique = XLSX.utils.aoa_to_sheet(lignesHistorique);
  feuilleHistorique['!cols'] = [
    { wch: 20 }, { wch: 20 }, { wch: 12 }, { wch: 40 }, { wch: 20 }, { wch: 10 }, { wch: 14 }, { wch: 40 },
  ];

  const classeur = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(classeur, feuilleStock, 'Stock');
  XLSX.utils.book_append_sheet(classeur, feuilleHistorique, 'Historique');

  const buffer = XLSX.write(classeur, { bookType: 'xlsx', type: 'buffer' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="Stock_DentalStockManager_${aujourdhui}.xlsx"`);
  res.send(buffer);
}));

const PORT = Number.parseInt(process.env.PORT, 10) || 3000;
app.listen(PORT, () => {
  console.log(`DentalStockManager démarré : http://localhost:${PORT}`);
});
