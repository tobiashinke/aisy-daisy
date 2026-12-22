/* Formateret tekst med få, kendte dele: overskrifter, afsnit, fed, kursiv,
 * lister og tabeller. Alt bygges op forfra uden attributter, så hverken
 * indsat tekst fra Word eller noget ondsindet kan slippe med ind. Bruges
 * både i spillet og på siden, hvor teksterne rettes. */
const RIGE = { H3: 'h3', H4: 'h4', P: 'p', B: 'b', EM: 'em', UL: 'ul', OL: 'ol', LI: 'li',
  TABLE: 'table', TR: 'tr', TH: 'th', TD: 'td', BR: 'br',
  H1: 'h3', H2: 'h3', H5: 'h4', H6: 'h4', STRONG: 'b', I: 'em', DIV: 'p' };
const BLOKKE = /^(H3|H4|P|UL|OL|TABLE)$/;
const VÆK = /^(SCRIPT|STYLE|TEMPLATE|TITLE|HEAD|SVG|MATH|IFRAME|OBJECT)$/i;

function rensRig(html) {
  const kilde = new DOMParser().parseFromString(html, 'text/html').body;
  const kopi = (fra, til) => fra.childNodes.forEach((n) => {
    if (n.nodeType === 3) { til.appendChild(document.createTextNode(n.data.replace(/\s+/g, ' '))); return; }
    if (n.nodeType !== 1 || VÆK.test(n.tagName)) return;
    const navn = RIGE[n.tagName];
    if (!navn) return kopi(n, til);          // ukendt: behold teksten, smid pakken væk
    const ny = document.createElement(navn);
    kopi(n, ny);
    til.appendChild(ny);
  });
  const rå = document.createElement('div');
  kopi(kilde, rå);

  // Yderst må der kun ligge hele blokke. En liste inde i et afsnit løftes ud.
  const ud = document.createDocumentFragment();
  const læg = (noder) => {
    let p = null;
    noder.forEach((n) => {
      if (n.nodeType === 1 && BLOKKE.test(n.tagName)) {
        p = null;
        if (n.tagName === 'P' && [...n.childNodes].some((b) => b.nodeType === 1 && BLOKKE.test(b.tagName))) læg([...n.childNodes]);
        else ud.appendChild(n);
        return;
      }
      if (!p) { if (!n.textContent.trim()) return; p = document.createElement('p'); ud.appendChild(p); }
      p.appendChild(n);
    });
  };
  læg([...rå.childNodes]);
  // Tomme afsnit er bare luft, og afstanden sætter spillet selv
  [...ud.children].forEach((e) => { if (!e.textContent.trim()) e.remove(); });
  return ud;
}

// Den samme tekst giver altid den samme streng, så to udgaver kan sammenlignes
function rigSomTekst(html) {
  const d = document.createElement('div');
  d.appendChild(rensRig(html));
  return d.innerHTML.replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ')
    .replace(/<\/?tbody>/g, '')
    .replace(/ ?(<\/?(?:h3|h4|p|ul|ol|li|table|tr|th|td)>) ?/g, '$1').trim();
}
