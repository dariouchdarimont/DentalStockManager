'use strict';

let etiquettes = [];

const liste = document.getElementById('liste-etiquettes');
const vide = document.getElementById('vide-etiquettes');
const compteur = document.getElementById('compteur-selection');

async function charger() {
  etiquettes = await api('/api/etiquettes');
  rendre();
}

function preselection() {
  const sel = new URLSearchParams(window.location.search).get('sel');
  if (!sel) return;
  const codes = sel.split(',').map((c) => c.trim().toUpperCase()).filter(Boolean);
  for (const caseCoche of liste.querySelectorAll('input[type="checkbox"]')) {
    if (codes.includes(caseCoche.value)) caseCoche.checked = true;
  }
}

function rendre() {
  vide.classList.toggle('masque', etiquettes.length > 0);
  liste.innerHTML = etiquettes.map((e) => `
    <label class="ligne-etiquette">
      <input type="checkbox" value="${echapperHtml(e.etiquette)}">
      <span class="code-etiquette">${echapperHtml(e.etiquette)}</span>
      <span style="flex:1;">${echapperHtml(e.nom)}</span>
      ${e.categorie ? `<span class="categorie-tag">${echapperHtml(e.categorie)}</span>` : ''}
    </label>`).join('');
  preselection();
  liste.querySelectorAll('input[type="checkbox"]').forEach((c) =>
    c.addEventListener('change', majCompteur));
  majCompteur();
}

function codesSelectionnes() {
  return [...liste.querySelectorAll('input[type="checkbox"]:checked')].map((c) => c.value);
}

function majCompteur() {
  const n = codesSelectionnes().length;
  compteur.textContent = n === 0 ? 'Aucune étiquette sélectionnée'
    : `${n} étiquette${n > 1 ? 's' : ''} sélectionnée${n > 1 ? 's' : ''}`;
}

document.getElementById('btn-tout').addEventListener('click', () => {
  liste.querySelectorAll('input[type="checkbox"]').forEach((c) => { c.checked = true; });
  majCompteur();
});

document.getElementById('btn-aucun').addEventListener('click', () => {
  liste.querySelectorAll('input[type="checkbox"]').forEach((c) => { c.checked = false; });
  majCompteur();
});

document.getElementById('btn-imprimer').addEventListener('click', async () => {
  const codes = codesSelectionnes();
  if (!codes.length) {
    toast('Sélectionnez au moins une étiquette à imprimer.', 'attention');
    return;
  }
  const zone = document.getElementById('zone-impression');
  zone.innerHTML = codes.map((code) => {
    const e = etiquettes.find((x) => x.etiquette === code) || {};
    return `
      <div class="etiquette-carte">
        <img class="etiquette-qr" src="/api/qrcode/${encodeURIComponent(code)}" alt="">
        <div class="etiquette-texte">
          <span class="etiquette-code">${echapperHtml(code)}</span>
          <span class="etiquette-nom">${echapperHtml(e.nom || '')}</span>
          <span class="etiquette-categorie">${echapperHtml(e.categorie || '')}</span>
        </div>
      </div>`;
  }).join('');

  await Promise.all(
    [...zone.querySelectorAll('img')].map((img) => img.decode().catch(() => {}))
  );
  window.print();
});

window.addEventListener('stock-modifie', charger);

charger();
