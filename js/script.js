// Nom unique : toutes les applis du même compte GitHub Pages partagent la même mémoire.
const NOM_APPLI = 'preparation-filetage';

// --- Outils ---
const el = id => document.getElementById(id);
const CLE_HISTORIQUE = NOM_APPLI+'-historique';
const lireHistorique = () => JSON.parse(localStorage.getItem(CLE_HISTORIQUE)) || [];
const ecrireHistorique = data => localStorage.setItem(CLE_HISTORIQUE, JSON.stringify(data));
// Accepte 12,5 comme 12.5 ; renvoie NaN si ce n'est pas un nombre positif
function lireNombre(texte){
  const t=texte.trim().replace(',','.');
  return /^\d*\.?\d+$|^\d+\.$/.test(t) && Number(t)>0 ? Number(t) : NaN;
}
const arrondi = (n,dec=2) => Number(n.toFixed(dec));
const fr = n => String(n).replace('.',',');
// Les limites sont arrondies vers l'intérieur, pour ne jamais sortir de la tolérance
const versHaut = n => Math.ceil(n*100-1e-6)/100;
const versBas = n => Math.floor(n*100+1e-6)/100;
// '1 1/4' -> 1.25
const pouces = t => t.split(' ').reduce((s,x)=>{ const [a,b]=x.split('/'); return s+a/(b||1); },0);

// --- Calculs ---
// Chaque fonction renvoie les limites exactes en mm :
// axeMax / axeMin : diamètre à tourner ; fondAxe : fond de filet de l'axe
// trouMin / trouMax : diamètre à percer ; trou : perçage conseillé ; fondEcrou : fond de filet de l'écrou
function calculMetrique(d,pas,standard){
  const [jeu,tolAxe,tolTrou]=TOLERANCES_METRIQUES[pas].map(x=>x/1000);
  const axeMax=d-jeu, trouMin=d-1.082532*pas;
  let trou=arrondi(d-pas);
  // Forets du commerce au dixième : 6,75 devient 6,8 mais 10,25 devient 10,2
  if(standard && pas===1.25) trou=arrondi(trou+0.05);
  if(standard && (pas===0.75||pas===1.75)) trou=arrondi(trou-0.05);
  return {axeMax, axeMin:axeMax-tolAxe, fondAxe:axeMax-1.226869*pas,
          trouMin, trouMax:trouMin+tolTrou, trou, fondEcrou:d};
}

// Tolérances BS 84 : axe classe moyenne, écrou classe normale (formules en pouces)
function calculWhitworth(d,filets,foret){
  const D=d/25.4, p=1/filets;
  const T=0.002*Math.cbrt(D)+0.003*Math.sqrt(D)+0.005*Math.sqrt(p);
  const jeu=D<=0.75+1e-9 ? 0.3*T : 0;
  const axeMax=d-jeu*25.4;
  const trouMin=d-1.280654*p*25.4;
  const tolTrou=(0.2*p+(filets>=26 ? 0.004 : filets>=22 ? 0.005 : 0.007))*25.4;
  return {axeMax, axeMin:axeMax-(T+0.01*Math.sqrt(p))*25.4, fondAxe:axeMax-1.280654*p*25.4,
          trouMin, trouMax:trouMin+tolTrou, trou:foret||arrondi(trouMin+tolTrou*2/3,1), fondEcrou:d};
}

function calculGaz([,,d,tolAxe,trouMin,tolTrou,foret]){
  return {axeMax:d, axeMin:d-tolAxe, fondAxe:trouMin,
          trouMin, trouMax:trouMin+tolTrou, trou:foret||arrondi(trouMin+tolTrou*2/3,1), fondEcrou:d};
}

// --- Les séries, construites à partir de la base de données (filetages.js) ---
const textePas = (pas,filets) => filets ? `${fr(filets)} filets/pouce (${fr(arrondi(25.4/filets,3))} mm)` : `${fr(pas)} mm`;
const metrique = (d,pas,fin) => ({nom:`M${fr(d)}${fin ? ' x '+fr(pas) : ''}`, d, pas, cotes:calculMetrique(d,pas,true)});
const anglais = suffixe => ([t,filets,foret]) => {
  const d=pouces(t)*25.4;
  return {nom:`${t}" ${suffixe}`, d, filets, cotes:calculWhitworth(d,filets,foret)};
};
const series = {
  M:   {nom:'Métrique pas normal (M)', liste:METRIQUE_NORMAL.map(([d,p])=>metrique(d,p))},
  MF:  {nom:'Métrique pas fin (MF)', liste:METRIQUE_FIN.flatMap(([d,tous])=>tous.map(p=>metrique(d,p,true)))},
  BSW: {nom:'Whitworth normal (BSW)', liste:WHITWORTH_NORMAL.map(anglais('BSW'))},
  BSF: {nom:'Whitworth fin (BSF)', liste:WHITWORTH_FIN.map(anglais('BSF'))},
  G:   {nom:'Whitworth gaz (G / BSP)', liste:GAZ.map(g=>({nom:`G ${g[0]}"`, d:g[2], filets:g[1], cotes:calculGaz(g)}))},
};
const trouver = (serie,nom) => series[serie] && series[serie].liste.find(f=>f.nom===nom);
const diametreAxe = c => arrondi((c.axeMax+c.axeMin)/2);

let mode = 'standard';

// --- Onglets ---
function ouvrirOnglet(nom){
  ['calcul','liste'].forEach(o=>el(o).style.display=o===nom ? 'block' : 'none');
  el('ongletCalcul').classList.toggle('active',nom==='calcul');
  el('ongletListe').classList.toggle('active',nom==='liste');
}

// --- Saisie ---
function choisirMode(m){
  mode=m;
  el('btnStandard').classList.toggle('actif',m==='standard');
  el('btnLibre').classList.toggle('actif',m==='libre');
  el('zoneStandard').style.display=m==='standard' ? 'block' : 'none';
  el('zoneLibre').style.display=m==='libre' ? 'block' : 'none';
  effacerResultat();
}

function remplirTailles(){
  el('taille').innerHTML='<option value="">-- Choisir --</option>';
  series[el('serie').value].liste.forEach(f=>{
    const detail=el('serie').value==='MF' ? '' : f.filets ? ` - ${fr(f.filets)} filets/pouce` : ` - pas ${fr(f.pas)}`;
    el('taille').add(new Option(f.nom+detail,f.nom));
  });
  effacerResultat();
}

function remplirPas(){
  const w=el('profil').value==='whitworth';
  el('pas').innerHTML='<option value="">-- Choisir le pas --</option>';
  (w ? PAS_WHITWORTH : PAS_METRIQUES).forEach(p=>el('pas').add(new Option(w ? textePas(null,p) : textePas(p),p)));
  afficherRepere();
  effacerResultat();
}

// Repère : le pas du filetage normal le plus proche du diamètre saisi
function afficherRepere(){
  const d=lireNombre(el('diametre').value);
  if(isNaN(d)){ el('aidePas').textContent=''; return; }
  const liste=series[el('profil').value==='whitworth' ? 'BSW' : 'M'].liste;
  const f=liste.reduce((x,y)=>Math.abs(y.d-d)<Math.abs(x.d-d) ? y : x);
  el('aidePas').textContent=`Repère : ${f.nom}, le plus proche en pas normal, a un pas de ${textePas(f.pas,f.filets)}.`;
}

// --- Calcul ---
function calculer(){
  let titre, pasTexte, cotes, entree, alerte='';
  if(mode==='standard'){
    const f=trouver(el('serie').value,el('taille').value);
    if(!f){ alert('Choisissez une taille.'); return; }
    titre=f.nom; pasTexte=textePas(f.pas,f.filets); cotes=f.cotes;
    entree={mode, serie:el('serie').value, nom:f.nom};
  }else{
    const d=lireNombre(el('diametre').value), p=Number(el('pas').value), w=el('profil').value==='whitworth';
    if(isNaN(d)){ alert('Entrez le diamètre du filetage.'); return; }
    if(!p){ alert('Choisissez le pas.'); return; }
    const pasMm=w ? 25.4/p : p;
    if(pasMm>d/2){ alert('Ce pas est trop gros pour ce diamètre.'); return; }
    if(pasMm>d*0.27) alerte='Pas très gros pour ce diamètre : le fond de filet sera fragile.';
    cotes=w ? calculWhitworth(d,p) : calculMetrique(d,p,false);
    titre=`Ø ${fr(d)} ${w ? 'Whitworth' : 'métrique'}`; pasTexte=w ? textePas(null,p) : textePas(p);
    entree={mode, profil:el('profil').value, d, pas:p};
  }
  const axe=diametreAxe(cotes), trou=cotes.trou;
  const limites=(a,b)=>`<span class="insecable">entre ${fr(versHaut(a))} et ${fr(versBas(b))} mm</span>`;
  const profAxe=arrondi((axe-cotes.fondAxe)/2), profEcrou=arrondi((cotes.fondEcrou-trou)/2);

  el('result').innerHTML=`<strong>${titre}</strong><br><strong>Pas :</strong> ${pasTexte}
    <div class="bloc" style="margin-top:12px"><h4>Axe à fileter</h4>
      <div class="big">Tourner à Ø ${fr(axe)}</div>${limites(cotes.axeMin,cotes.axeMax)}<br>
      <strong>Fond de filet :</strong> Ø ${fr(arrondi(cotes.fondAxe))} mm<br>
      <strong>Profondeur :</strong> ${fr(profAxe)} mm au rayon</div>
    <div class="bloc"><h4>Écrou à tarauder</h4>
      <div class="big">Percer à Ø ${fr(trou)}</div>${limites(cotes.trouMin,cotes.trouMax)}<br>
      <strong>Fond de filet :</strong> Ø ${fr(arrondi(cotes.fondEcrou))} mm minimum<br>
      <strong>Profondeur :</strong> ${fr(profEcrou)} mm au rayon</div>
    ${alerte ? `<div class="alerte">${alerte}</div>` : ''}`;
  el('grandResultat').textContent=`Axe Ø ${fr(axe)}\nPerçage Ø ${fr(trou)}`;
  el('overlayInfo').innerHTML=`<strong>${titre}</strong><br>Pas : ${pasTexte}<br>Axe ${limites(cotes.axeMin,cotes.axeMax)}<br>Perçage ${limites(cotes.trouMin,cotes.trouMax)}`;

  const court=mode==='standard' ? titre : `Ø ${fr(entree.d)} ${entree.profil==='whitworth' ? `W ${fr(entree.pas)} f/p` : `x ${fr(entree.pas)}`}`;
  const ligne={...entree, texte:`${court} → axe ${fr(axe)} | perçage ${fr(trou)}`};
  const data=lireHistorique().filter(h=>h.texte!==ligne.texte);
  data.unshift(ligne); // le plus récent en haut
  ecrireHistorique(data);
  afficherHistorique();
}

// Évite de laisser à l'écran le résultat d'anciennes valeurs
function effacerResultat(){
  el('result').innerHTML='Choisissez le filetage puis touchez Calculer.';
  el('grandResultat').textContent='';
}

function resetForm(){
  el('taille').value='';
  el('diametre').value='';
  el('pas').value='';
  afficherRepere();
  effacerResultat();
}

// Remet une saisie enregistrée ou choisie dans le tableau, puis calcule
function charger(e){
  choisirMode(e.mode);
  if(e.mode==='standard'){
    if(!trouver(e.serie,e.nom)) return; // filetage retiré de la base depuis
    el('serie').value=e.serie;
    remplirTailles();
    el('taille').value=e.nom;
  }else{
    el('profil').value=e.profil;
    el('diametre').value=fr(e.d);
    remplirPas();
    el('pas').value=e.pas;
  }
  calculer();
}

// --- Tableau des filetages ---
function afficherListe(){
  const serie=el('serieListe').value;
  el('listeCartes').innerHTML='';
  series[serie].liste.forEach(f=>{
    const li=document.createElement('li');
    const pas=serie==='MF' ? '' : f.filets ? ` - ${fr(f.filets)} filets/pouce` : ` - pas ${fr(f.pas)}`;
    li.innerHTML=`<div>${f.nom}${pas}</div><div class="carte-detail"><span>Axe : ${fr(diametreAxe(f.cotes))}</span><span>Perçage : ${fr(f.cotes.trou)}</span></div>`;
    li.onclick=()=>{
      ouvrirOnglet('calcul');
      charger({mode:'standard', serie, nom:f.nom});
      el('result').scrollIntoView({block:'center'});
    };
    el('listeCartes').appendChild(li);
  });
}

// --- Historique ---
function afficherHistorique(){
  const zone=el('history');
  zone.innerHTML='';
  lireHistorique().forEach((item,i)=>{
    const ligne=document.createElement('div');
    const texte=document.createElement('span');
    texte.className='entry-text';
    texte.textContent=item.texte;
    texte.onclick=()=>charger(item);
    const suppr=document.createElement('span');
    suppr.className='delete-btn';
    suppr.textContent='❌';
    suppr.onclick=()=>{ const d=lireHistorique(); d.splice(i,1); ecrireHistorique(d); afficherHistorique(); };
    ligne.append(texte,suppr);
    zone.appendChild(ligne);
  });
}

function supprimerHistorique(){
  localStorage.removeItem(CLE_HISTORIQUE);
  afficherHistorique();
}

// --- Plein écran ---
function ouvrirResult(){
  if(!el('grandResultat').textContent) return;
  el('fullscreenResult').style.display='flex';
  ajusterTailleTexte(el('grandResultat'));
}
function fermerResult(){
  el('fullscreenResult').style.display='none';
}
function ajusterTailleTexte(e){
  const largeur=e.parentElement.offsetWidth-40;
  let taille=10;
  e.style.fontSize=taille+'px';
  while(e.scrollWidth<largeur && taille<120){ taille+=2; e.style.fontSize=taille+'px'; }
  if(e.scrollWidth>largeur) e.style.fontSize=(taille-2)+'px';
}
window.addEventListener('resize',()=>{
  if(el('fullscreenResult').style.display==='flex') ajusterTailleTexte(el('grandResultat'));
});

// --- Démarrage ---
Object.entries(series).forEach(([cle,s])=>{
  el('serie').add(new Option(s.nom,cle));
  el('serieListe').add(new Option(s.nom,cle));
});
el('serie').onchange=remplirTailles;
el('taille').onchange=effacerResultat;
el('profil').onchange=remplirPas;
el('pas').onchange=effacerResultat;
el('diametre').oninput=()=>{ afficherRepere(); effacerResultat(); };
el('serieListe').onchange=afficherListe;
remplirTailles();
remplirPas();
afficherListe();
afficherHistorique();

// --- Mode hors ligne ---
if('serviceWorker' in navigator){
  navigator.serviceWorker.register('service-worker.js').catch(err=>console.error('Erreur SW:',err));
}
