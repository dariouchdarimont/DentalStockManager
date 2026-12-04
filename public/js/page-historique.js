'use strict';

let mouvements = [];

const rechercheHist = document.getElementById('recherche-hist');
const filtreType = document.getElementById('filtre-type');

async function charger() {
  mouvements = await api('/api/historique');
  rendre();
}

function mouvementsFiltres() {
  const q = rechercheHist.value.trim().toLowerCase();
  const type = filtreType.value;
  return mouvements.filter((m) => {
    if (type && m.type !== type) return false;
    if (q) {
      const cible = [m.designation, m.etiquette, m.note, m.categorie]
        .filter(Boolean).join(' ').toLowerCase();
      if (!cible.includes(q)) return false;
    }
    return true;
  });
}

function classeType(type) {
  switch (type) {
    case 'Création': return 'badge-ok';
    case 'Réapprovisionnement': return 'badge-ok';
    case 'Sortie': return 'badge-warning';
    case 'Suppression': return 'badge-danger';
    default: return '';
  }
}

function rendre() {
  const tbody = document.querySelector('#table-historique tbody');
  const vide = document.getElementById('vide-historique');
  const liste = mouvementsFiltres();

  vide.classList.toggle('masque', mouvements.length > 0);
  tbody.innerHTML = liste.map((m) => {
    const qte = m.quantite === null || m.quantite === undefined ? '—'
      : (m.quantite > 0 ? `+${m.quantite}` : String(m.quantite));
    const couleurQte = m.quantite > 0 ? 'style="color:var(--couleur-ok)"'
      : m.quantite < 0 ? 'style="color:var(--couleur-danger)"' : '';
    return `
      <tr>
        <td style="white-space:nowrap;">${formaterDateHeure(m.date)}</td>
        <td><span class="badge ${classeType(m.type)}">${echapperHtml(m.type)}</span></td>
        <td class="code-etiquette">${echapperHtml(m.etiquette || '—')}</td>
        <td>${echapperHtml(m.designation || '—')}</td>
        <td>${m.categorie ? `<span class="categorie-tag">${echapperHtml(m.categorie)}</span>` : '<span class="option">—</span>'}</td>
        <td class="cell-qte" ${couleurQte}>${qte}</td>
        <td>${m.quantite_apres ?? '—'}</td>
        <td>${m.note ? echapperHtml(m.note) : '<span class="option">—</span>'}</td>
      </tr>`;
  }).join('');
}

rechercheHist.addEventListener('input', rendre);
filtreType.addEventListener('change', rendre);
window.addEventListener('stock-modifie', charger);

charger();
