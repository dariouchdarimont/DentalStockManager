'use strict';

const params = new URLSearchParams(window.location.search);
const idEdition = params.get('id');

const titrePage = document.getElementById('titre-page');
const formStock = document.getElementById('form-stock');
const champNom = document.getElementById('champ-nom');
const choixCategorie = document.getElementById('choix-categorie');
const btnNouvelleCategorie = document.getElementById('btn-nouvelle-categorie');
const champNouvelleCategorie = document.getElementById('champ-nouvelle-categorie');
const champQuantite = document.getElementById('champ-quantite');
const champSeuil = document.getElementById('champ-seuil');
const champExpiration = document.getElementById('champ-expiration');
const erreurForm = document.getElementById('erreur-form');

let categories = [];
let stockEnEdition = null;
let categorieManuelle = false;

async function chargerCategories(selectionId = null) {
  categories = await api('/api/categories');
  const valeurActuelle = selectionId !== null ? String(selectionId) : choixCategorie.value;
  choixCategorie.innerHTML = '<option value="">— Aucune —</option>' +
    categories.map((c) => `<option value="${c.id}">${echapperHtml(c.nom)}</option>`).join('');
  if (valeurActuelle && [...choixCategorie.options].some((o) => o.value === valeurActuelle)) {
    choixCategorie.value = valeurActuelle;
  }
}

btnNouvelleCategorie.addEventListener('click', () => {
  categorieManuelle = !categorieManuelle;
  champNouvelleCategorie.classList.toggle('masque', !categorieManuelle);
  btnNouvelleCategorie.textContent = categorieManuelle ? 'Choisir existante' : '＋ Nouvelle';
  if (categorieManuelle) {
    champNouvelleCategorie.focus();
  } else {
    champNouvelleCategorie.value = '';
  }
});

function afficherErreur(message) {
  erreurForm.textContent = message;
  erreurForm.classList.remove('masque');
}

function cacherErreur() {
  erreurForm.classList.add('masque');
}

async function chargerStock() {
  stockEnEdition = await api(`/api/stocks/${idEdition}`);
  titrePage.textContent = 'Modifier le stock';
  document.getElementById('btn-enregistrer').textContent = 'Enregistrer les modifications';
  champNom.value = stockEnEdition.nom;
  champSeuil.value = stockEnEdition.quantite_min;
  champExpiration.value = stockEnEdition.date_expiration || '';
  document.getElementById('label-quantite').classList.add('masque');
  document.getElementById('aide-etiquette').textContent =
    `Étiquette attribuée : ${stockEnEdition.etiquette} (attribuée à la création, non modifiable).`;
  await chargerCategories(stockEnEdition.categorie_id);

  const bloc = document.getElementById('bloc-reappro');
  bloc.classList.remove('masque');
  majTexteReappro();
  document.getElementById('reappro-expiration').value = stockEnEdition.date_expiration || '';
}

function majTexteReappro() {
  if (!stockEnEdition) return;
  document.getElementById('reappro-actuel').textContent =
    `${stockEnEdition.nom} (${stockEnEdition.etiquette}) — quantité actuelle : ${stockEnEdition.quantite}` +
    (stockEnEdition.date_expiration ? ` — expire le ${formaterDate(stockEnEdition.date_expiration)}` : '');
}

async function rafraichirQuantite() {
  if (!idEdition) return;
  try {
    stockEnEdition = await api(`/api/stocks/${idEdition}`);
    majTexteReappro();
  } catch {
    /* stock supprimé entre-temps */
  }
}

formStock.addEventListener('submit', async (e) => {
  e.preventDefault();
  cacherErreur();

  const nom = champNom.value.trim();
  if (!nom) {
    afficherErreur('La désignation est obligatoire.');
    return;
  }

  const utiliserNouvelle = !champNouvelleCategorie.classList.contains('masque') &&
                           champNouvelleCategorie.value.trim();
  const corps = {
    nom,
    quantite_min: Number.parseInt(champSeuil.value, 10) || 0,
    date_expiration: champExpiration.value || null,
  };
  if (utiliserNouvelle) {
    corps.categorie_nom = champNouvelleCategorie.value.trim();
  } else {
    corps.categorie_id = choixCategorie.value ? Number.parseInt(choixCategorie.value, 10) : null;
  }

  const bouton = document.getElementById('btn-enregistrer');
  bouton.disabled = true;
  try {
    if (idEdition) {
      await api(`/api/stocks/${idEdition}`, { method: 'PUT', body: JSON.stringify(corps) });
      toast('Stock modifié avec succès.', 'succes');
      setTimeout(() => { window.location.href = '/'; }, 800);
    } else {
      corps.quantite = Number.parseInt(champQuantite.value, 10) || 0;
      const stock = await api('/api/stocks', { method: 'POST', body: JSON.stringify(corps) });
      afficherConfirmation(stock);
    }
  } catch (err) {
    afficherErreur(err.message);
  } finally {
    bouton.disabled = false;
  }
});

function afficherConfirmation(stock) {
  formStock.classList.add('masque');
  const confirmation = document.getElementById('confirmation');
  confirmation.classList.remove('masque');
  document.getElementById('conf-etiquette').textContent = stock.etiquette;
  document.getElementById('conf-nom').textContent = stock.nom;
  document.getElementById('img-qrcode').src = `/api/qrcode/${stock.etiquette}`;
  document.getElementById('lien-imprimer').href = `/etiquettes.html?sel=${stock.etiquette}`;
  confirmation.scrollIntoView({ behavior: 'smooth' });
}

document.getElementById('btn-autre').addEventListener('click', () => {
  document.getElementById('confirmation').classList.add('masque');
  formStock.classList.remove('masque');
  formStock.reset();
  champNouvelleCategorie.value = '';
  if (categorieManuelle) btnNouvelleCategorie.click();
  champNom.focus();
});

document.getElementById('form-reappro').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!stockEnEdition) return;
  const quantite = Number.parseInt(document.getElementById('reappro-quantite').value, 10);
  const expiration = document.getElementById('reappro-expiration').value;
  const note = document.getElementById('reappro-note').value.trim();
  try {
    await api(`/api/stocks/${stockEnEdition.id}/reappro`, {
      method: 'POST',
      body: JSON.stringify({ quantite, date_expiration: expiration, note }),
    });
    toast(`+${quantite} « ${stockEnEdition.nom} » ajouté au stock.`, 'succes');
    await rafraichirQuantite();
  } catch (err) {
    afficherErreur(err.message);
  }
});

window.addEventListener('stock-modifie', rafraichirQuantite);

(async () => {
  await chargerCategories();
  if (idEdition) {
    try {
      await chargerStock();
    } catch (err) {
      afficherErreur(`Impossible de charger le stock : ${err.message}`);
    }
  } else {
    champNom.focus();
  }
})();
