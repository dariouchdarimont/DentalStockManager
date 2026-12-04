'use strict';

const REGEX_ETIQUETTE = /^S-\d{3}-\d{4}$/;

async function api(url, options = {}) {
  const reponse = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  let donnees = null;
  try {
    donnees = await reponse.json();
  } catch {
    /* pas de corps JSON */
  }
  if (!reponse.ok) {
    throw new Error((donnees && donnees.error) || `Erreur ${reponse.status}`);
  }
  return donnees;
}

function echapperHtml(texte) {
  return String(texte ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formaterDate(valeur) {
  if (!valeur) return '—';
  const d = new Date(valeur.length === 10 ? `${valeur}T00:00:00` : valeur.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return valeur;
  return d.toLocaleDateString('fr-FR');
}

function formaterDateHeure(valeur) {
  if (!valeur) return '—';
  const d = new Date(valeur.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return valeur;
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function badgeStatut(statut) {
  return `<span class="badge badge-${statut.niveau}">${echapperHtml(statut.libelle)}</span>`;
}

function toast(message, type = 'succes', duree = 4500) {
  let conteneur = document.querySelector('.toast-conteneur');
  if (!conteneur) {
    conteneur = document.createElement('div');
    conteneur.className = 'toast-conteneur';
    document.body.appendChild(conteneur);
  }
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = message;
  conteneur.appendChild(el);
  setTimeout(() => {
    el.classList.add('sortie');
    setTimeout(() => el.remove(), 350);
  }, duree);
}

/* =========================================================
   Popup « PRENDRE ARTICLES »
   ========================================================= */

const etatPopup = { ouvert: false, lignes: new Map() };

function injecterPopup() {
  if (document.getElementById('overlay-prendre')) return;
  const overlay = document.createElement('div');
  overlay.id = 'overlay-prendre';
  overlay.className = 'overlay masque';
  overlay.innerHTML = `
    <div class="popup" role="dialog" aria-modal="true" aria-label="Prendre des articles">
      <div class="popup-entete">
        <h2>Prendre des articles</h2>
        <button type="button" class="btn-fermer" title="Fermer (Échap)">✕</button>
      </div>
      <p class="popup-aide">Scannez les étiquettes des articles à prendre (1 scan = 1 article), ajustez les quantités si besoin, puis validez.</p>
      <input id="champ-scan" type="text" autocomplete="off" spellcheck="false"
             placeholder="Scannez ou saisissez une étiquette (S-000-0000)…">
      <div id="msg-prendre" class="msg masque"></div>
      <div id="liste-prendre" class="liste-prendre"></div>
      <div id="vide-prendre" class="vide-prendre">Aucun article scanné pour le moment.</div>
      <div class="popup-actions">
        <button type="button" id="btn-annuler-prendre" class="btn btn-secondaire">Annuler</button>
        <button type="button" id="btn-valider-prendre" class="btn btn-valider">Valider</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);

  const champ = overlay.querySelector('#champ-scan');
  const msg = overlay.querySelector('#msg-prendre');

  champ.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const code = champ.value.trim().toUpperCase();
      champ.value = '';
      ajouterCode(code);
    }
  });

  champ.addEventListener('blur', () => {
    setTimeout(() => {
      if (etatPopup.ouvert && document.activeElement === document.body) champ.focus();
    }, 40);
  });

  overlay.querySelector('.btn-fermer').addEventListener('click', fermerPopup);
  overlay.querySelector('#btn-annuler-prendre').addEventListener('click', fermerPopup);
  overlay.querySelector('#btn-valider-prendre').addEventListener('click', validerPrendre);

  overlay.addEventListener('mousedown', (e) => {
    if (e.target === overlay) fermerPopup();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && etatPopup.ouvert) fermerPopup();
  });
}

function afficherMsgPrendre(texte, type = 'erreur') {
  const msg = document.getElementById('msg-prendre');
  msg.textContent = texte;
  msg.className = `msg msg-${type === 'erreur' ? 'erreur' : 'info'}`;
}

function cacherMsgPrendre() {
  const msg = document.getElementById('msg-prendre');
  msg.className = 'msg masque';
}

async function ajouterCode(codeBrut) {
  const code = String(codeBrut || '').trim().toUpperCase();
  if (!code) return;
  if (!REGEX_ETIQUETTE.test(code)) {
    afficherMsgPrendre(`Code invalide : « ${code} » — format attendu S-000-0000.`);
    return;
  }
  try {
    const stock = await api(`/api/scan/${encodeURIComponent(code)}`);
    const existante = etatPopup.lignes.get(code);
    if (existante) {
      existante.quantite += 1;
    } else {
      etatPopup.lignes.set(code, { stock, quantite: 1 });
    }
    cacherMsgPrendre();
    rendreListePrendre();
  } catch (err) {
    afficherMsgPrendre(err.message);
  }
}

function rendreListePrendre() {
  const liste = document.getElementById('liste-prendre');
  const vide = document.getElementById('vide-prendre');
  liste.innerHTML = '';
  vide.classList.toggle('masque', etatPopup.lignes.size > 0);

  for (const [code, ligne] of etatPopup.lignes) {
    const el = document.createElement('div');
    el.className = 'ligne-prendre';
    el.innerHTML = `
      <div class="ligne-info">
        <span class="ligne-nom"></span>
        <span class="ligne-code"></span>
      </div>
      <div class="ligne-controles">
        <button type="button" class="btn-rond btn-moins" title="Retirer un article de la liste">−</button>
        <span class="ligne-qte"></span>
        <button type="button" class="btn-rond btn-plus" title="Ajouter un article">+</button>
      </div>`;
    el.querySelector('.ligne-nom').textContent = ligne.stock.nom;
    el.querySelector('.ligne-code').textContent = code;
    el.querySelector('.ligne-qte').textContent = ligne.quantite;
    el.querySelector('.btn-plus').addEventListener('click', () => {
      ligne.quantite += 1;
      rendreListePrendre();
      refocaliserChampScan();
    });
    el.querySelector('.btn-moins').addEventListener('click', () => {
      ligne.quantite -= 1;
      if (ligne.quantite <= 0) etatPopup.lignes.delete(code);
      rendreListePrendre();
      refocaliserChampScan();
    });
    liste.appendChild(el);
  }
}

function refocaliserChampScan() {
  const champ = document.getElementById('champ-scan');
  if (champ && etatPopup.ouvert) champ.focus();
}

function ouvrirPopup() {
  injecterPopup();
  etatPopup.ouvert = true;
  etatPopup.lignes.clear();
  const overlay = document.getElementById('overlay-prendre');
  const champ = document.getElementById('champ-scan');
  overlay.classList.remove('masque');
  champ.value = '';
  cacherMsgPrendre();
  rendreListePrendre();
  requestAnimationFrame(() => champ.focus());
}

function fermerPopup() {
  etatPopup.ouvert = false;
  etatPopup.lignes.clear();
  const overlay = document.getElementById('overlay-prendre');
  if (overlay) overlay.classList.add('masque');
}

async function validerPrendre() {
  const bouton = document.getElementById('btn-valider-prendre');
  if (etatPopup.lignes.size === 0) {
    afficherMsgPrendre('Aucun article à retirer. Scannez au moins une étiquette.');
    return;
  }
  const items = [...etatPopup.lignes.values()].map((l) => ({
    etiquette: l.stock.etiquette,
    quantite: l.quantite,
  }));
  bouton.disabled = true;
  try {
    const resultat = await api('/api/stocks/prendre', {
      method: 'POST',
      body: JSON.stringify({ items }),
    });
    fermerPopup();

    const messages = [`${resultat.totalRetire} article(s) retiré(s) du stock.`];
    if (resultat.avertissements.length) {
      messages.push(`Attention : ${resultat.avertissements.join(' ')}`);
    }
    if (resultat.erreurs.length) {
      messages.push(`Erreurs : ${resultat.erreurs.map((e) => `${e.etiquette} (${e.motif})`).join(' — ')}`);
    }
    const type = resultat.erreurs.length ? 'erreur'
      : resultat.avertissements.length ? 'attention' : 'succes';
    toast(messages.join(' '), type, 7000);

    window.dispatchEvent(new CustomEvent('stock-modifie', { detail: resultat }));
    if (typeof window.onStockModifie === 'function') window.onStockModifie();
  } catch (err) {
    afficherMsgPrendre(err.message);
  } finally {
    bouton.disabled = false;
    refocaliserChampScan();
  }
}

/* =========================================================
   Détection globale du scanner (popup fermé)
   Le scanner « tape » le code puis Entrée comme un clavier.
   ========================================================= */

function initScannerGlobal() {
  let tampon = '';
  let minuteur = null;

  document.addEventListener('keydown', (e) => {
    if (etatPopup.ouvert) return;
    const cible = e.target;
    if (cible && (cible.tagName === 'INPUT' || cible.tagName === 'TEXTAREA' ||
                  cible.tagName === 'SELECT' || cible.isContentEditable)) {
      return;
    }

    if (e.key === 'Enter') {
      if (REGEX_ETIQUETTE.test(tampon)) {
        const code = tampon;
        tampon = '';
        ouvrirPopup();
        ajouterCode(code);
      } else {
        tampon = '';
      }
      return;
    }

    if (e.key.length === 1) {
      tampon += e.key.toUpperCase();
      clearTimeout(minuteur);
      minuteur = setTimeout(() => { tampon = ''; }, 1200);

      if (REGEX_ETIQUETTE.test(tampon)) {
        const code = tampon;
        tampon = '';
        clearTimeout(minuteur);
        ouvrirPopup();
        ajouterCode(code);
        return;
      }
      if (!/^S(-\d{0,3}(-\d{0,4})?)?$/.test(tampon)) {
        tampon = e.key.toUpperCase();
      }
    }
  });
}

function initApplication() {
  injecterPopup();
  const bouton = document.getElementById('btn-prendre');
  if (bouton) bouton.addEventListener('click', ouvrirPopup);
  initScannerGlobal();
}

document.addEventListener('DOMContentLoaded', initApplication);
