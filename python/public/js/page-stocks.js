'use strict';

let stocks = [];
let categories = [];

const recherche = document.getElementById('recherche');
const filtreCategorie = document.getElementById('filtre-categorie');
const filtreStatut = document.getElementById('filtre-statut');

async function charger() {
  [stocks, categories] = await Promise.all([api('/api/stocks'), api('/api/categories')]);
  remplirFiltreCategories();
  rendre();
}

function remplirFiltreCategories() {
  const valeur = filtreCategorie.value;
  filtreCategorie.innerHTML = '<option value="">Toutes les catégories</option>' +
    categories.map((c) => `<option value="${c.id}">${echapperHtml(c.nom)}</option>`).join('');
  if ([...filtreCategorie.options].some((o) => o.value === valeur)) {
    filtreCategorie.value = valeur;
  }
}

function stocksFiltres() {
  const q = recherche.value.trim().toLowerCase();
  const cat = filtreCategorie.value;
  const st = filtreStatut.value;
  return stocks.filter((s) => {
    if (q && !s.nom.toLowerCase().includes(q) && !s.etiquette.toLowerCase().includes(q)) return false;
    if (cat && String(s.categorie_id || '') !== cat) return false;
    if (st) {
      const correspond = st === 'alerte'
        ? (s.statut.code === 'bas' || s.statut.code === 'rupture')
        : s.statut.code === st;
      if (!correspond) return false;
    }
    return true;
  });
}

function rendre() {
  const tbody = document.querySelector('#table-stocks tbody');
  const vide = document.getElementById('vide-stocks');
  const liste = stocksFiltres();

  vide.classList.toggle('masque', stocks.length > 0);
  tbody.innerHTML = liste.map((s) => {
    const jours = s.date_expiration ? joursExpiration(s.date_expiration) : null;
    const classeExp = jours !== null && jours < 0 ? 'expire' : (jours !== null && jours <= 30 ? 'bientot' : '');
    const qteBas = s.quantite <= s.quantite_min ? 'qte-bas' : '';
    return `
      <tr>
        <td class="code-etiquette">${echapperHtml(s.etiquette)}</td>
        <td>${echapperHtml(s.nom)}</td>
        <td>${s.categorie ? `<span class="categorie-tag">${echapperHtml(s.categorie)}</span>` : '<span class="option">—</span>'}</td>
        <td class="cell-qte ${qteBas}">${s.quantite}</td>
        <td>${s.quantite_min}</td>
        <td class="cell-expiration ${classeExp}">${formaterDate(s.date_expiration)}</td>
        <td>${badgeStatut(s.statut)}</td>
        <td class="td-actions">
          <button class="btn btn-secondaire btn-petit btn-reappro" data-id="${s.id}">Réappro</button>
          <a class="btn btn-secondaire btn-petit" href="/nouveau-stock.html?id=${s.id}">Modifier</a>
          <button class="btn btn-supprimer btn-petit btn-suppr" data-id="${s.id}">Supprimer</button>
        </td>
      </tr>`;
  }).join('');

  tbody.querySelectorAll('.btn-reappro').forEach((b) =>
    b.addEventListener('click', () => ouvrirModalReappro(Number(b.dataset.id))));
  tbody.querySelectorAll('.btn-suppr').forEach((b) =>
    b.addEventListener('click', () => supprimerStock(Number(b.dataset.id))));

  rendreStatistiques();
}

function joursExpiration(dateIso) {
  const exp = new Date(`${dateIso}T00:00:00`);
  const auj = new Date();
  auj.setHours(0, 0, 0, 0);
  return Math.round((exp - auj) / 86400000);
}

const STATISTIQUES = [
  { filtre: '', libelle: 'Références', classe: '', calcul: () => stocks.length },
  {
    filtre: 'alerte',
    libelle: 'En alerte de stock',
    classe: 'stat-alerte',
    calcul: () => stocks.filter((s) => s.statut.code === 'bas' || s.statut.code === 'rupture').length,
  },
  {
    filtre: 'expire',
    libelle: 'Expirés',
    classe: 'stat-danger',
    calcul: () => stocks.filter((s) => s.statut.code === 'expire').length,
  },
  {
    filtre: 'bientot',
    libelle: 'Expirent bientôt',
    classe: 'stat-alerte',
    calcul: () => stocks.filter((s) => s.statut.code === 'bientot').length,
  },
];

function rendreStatistiques() {
  const actif = filtreStatut.value;
  const conteneur = document.getElementById('statistiques');
  conteneur.innerHTML = STATISTIQUES.map((s) => `
    <button type="button" class="puce-stat ${s.classe} ${actif === s.filtre ? 'actif' : ''}"
            data-filtre="${s.filtre}" title="Cliquer pour filtrer">
      <span class="puce-valeur">${s.calcul()}</span>
      <span class="puce-libelle">${s.libelle}</span>
    </button>`).join('');
  conteneur.querySelectorAll('.puce-stat').forEach((bouton) => {
    bouton.addEventListener('click', () => {
      const valeur = bouton.dataset.filtre;
      if (valeur === '') {
        recherche.value = '';
        filtreCategorie.value = '';
        filtreStatut.value = '';
      } else {
        filtreStatut.value = filtreStatut.value === valeur ? '' : valeur;
      }
      rendre();
    });
  });
}

/* ---------- Réapprovisionnement ---------- */

let stockReappro = null;

function ouvrirModalReappro(id) {
  const stock = stocks.find((s) => s.id === id);
  if (!stock) return;
  stockReappro = stock;
  document.getElementById('reappro-designation').textContent =
    `${stock.nom} — quantité actuelle : ${stock.quantite}`;
  document.getElementById('reappro-quantite').value = 1;
  document.getElementById('reappro-expiration').value = stock.date_expiration || '';
  document.getElementById('reappro-note').value = '';
  document.getElementById('modal-reappro').classList.remove('masque');
  document.getElementById('reappro-quantite').focus();
}

function fermerModalReappro() {
  document.getElementById('modal-reappro').classList.add('masque');
  stockReappro = null;
}

async function soumettreReappro(e) {
  e.preventDefault();
  if (!stockReappro) return;
  const quantite = Number.parseInt(document.getElementById('reappro-quantite').value, 10);
  const expiration = document.getElementById('reappro-expiration').value;
  const note = document.getElementById('reappro-note').value.trim();
  try {
    await api(`/api/stocks/${stockReappro.id}/reappro`, {
      method: 'POST',
      body: JSON.stringify({ quantite, date_expiration: expiration, note }),
    });
    fermerModalReappro();
    toast(`+${quantite} « ${stockReappro.nom} » ajouté au stock.`, 'succes');
    await charger();
  } catch (err) {
    toast(err.message, 'erreur');
  }
}

/* ---------- Suppression ---------- */

async function supprimerStock(id) {
  const stock = stocks.find((s) => s.id === id);
  if (!stock) return;
  if (!confirm(`Supprimer « ${stock.nom} » (${stock.etiquette}) ?\nSon étiquette ne pourra plus être réutilisée.`)) return;
  try {
    await api(`/api/stocks/${id}`, { method: 'DELETE' });
    toast(`« ${stock.nom} » supprimé.`, 'info');
    await charger();
  } catch (err) {
    toast(err.message, 'erreur');
  }
}

/* ---------- Initialisation ---------- */

recherche.addEventListener('input', rendre);
filtreCategorie.addEventListener('change', rendre);
filtreStatut.addEventListener('change', rendre);
window.addEventListener('stock-modifie', charger);
setInterval(charger, 30000);
document.getElementById('btn-fermer-reappro').addEventListener('click', fermerModalReappro);
document.getElementById('btn-annuler-reappro').addEventListener('click', fermerModalReappro);
document.getElementById('modal-reappro').addEventListener('mousedown', (e) => {
  if (e.target === e.currentTarget) fermerModalReappro();
});
document.getElementById('form-reappro').addEventListener('submit', soumettreReappro);

charger();
