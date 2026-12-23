/* Terningen tegnes punkt for punkt som én massiv klods med runde kanter.
 *
 * Før var den seks flade sider sat sammen i rummet. De kan ikke have runde
 * kanter: i hjørnerne var der hul, og man kunne se ind på bagsidens øjne.
 * Her skydes en stråle ind for hvert punkt på lærredet, og dér, hvor den
 * rammer klodsen, regnes lyset ud. Det er ikke mere arbejde, end at en
 * telefon kan nå det for to terninger i hvert billede.
 */
const Terning3D = (() => {
  const HALV = 0.5, RUND = 0.13;          // i terningens egen bredde
  const FLADE = HALV - RUND;
  const ØJE = 0.092, PLADS = 0.255;       // øjets størrelse og afstanden fra midten
  const RAND = 1.9;                       // lærredet er lidt større end terningen
  const LYS = [-0.36, -0.74, 0.57];       // ovenfra, lidt fra venstre
  const GLANS = (() => {                  // midt mellem lyset og øjet, der ser
    const v = [LYS[0], LYS[1], LYS[2] + 1], l = Math.hypot(...v);
    return v.map((x) => x / l);
  })();
  const FELTER = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
  const PUNKTER = FELTER.map((f) => f.map((i) => [(i % 3 - 1) * PLADS, (Math.floor(i / 3) - 1) * PLADS]));

  // Terningens akser, som de står på skærmen. Samme drejning som CSS bruger
  function akser(rx, ry) {
    const r = Math.PI / 180;
    const X = (a, [x, y, z]) => [x, y * Math.cos(a * r) - z * Math.sin(a * r), y * Math.sin(a * r) + z * Math.cos(a * r)];
    const Y = (a, [x, y, z]) => [x * Math.cos(a * r) + z * Math.sin(a * r), y, -x * Math.sin(a * r) + z * Math.cos(a * r)];
    const vend = (n) => X(-7, Y(9, X(rx, Y(ry, n))));
    return [vend([1, 0, 0]), vend([0, 1, 0]), vend([0, 0, 1])];
  }

  // De øjne, der vender mod den, der ser — og hvor lige de vender
  function viser(rx, ry) {
    const [x, y, z] = akser(rx, ry);
    const s = [[1, z[2]], [6, -z[2]], [2, x[2]], [5, -x[2]], [4, y[2]], [3, -y[2]]];
    return s.reduce((a, b) => (b[1] > a[1] ? b : a));
  }

  /* Tegn på lærredet. Ligger terningen stille, regnes hvert punkt ud fra fire
   * stråler, så øjnene på de smalle sider bliver runde og ikke takkede. */
  function tegn(ctx, bred, px, rx, ry, krop, prik, fint, mat) {
    const billede = ctx._billede && ctx._billede.width === bred ? ctx._billede
      : (ctx._billede = ctx.createImageData(bred, bred));
    const ud = billede.data;
    if (!fint) {
      ud.fill(0);
      stråler(ud, bred, px, rx, ry, krop, prik, mat);
    } else {
      const b2 = bred * 2, stor = new Uint8ClampedArray(b2 * b2 * 4);
      stråler(stor, b2, px * 2, rx, ry, krop, prik, mat);
      for (let j = 0; j < bred; j++) for (let i = 0; i < bred; i++) {
        const o = (j * bred + i) * 4, q = (j * 2 * b2 + i * 2) * 4;
        const f = [q, q + 4, q + b2 * 4, q + b2 * 4 + 4];
        const a = stor[f[0] + 3] + stor[f[1] + 3] + stor[f[2] + 3] + stor[f[3] + 3];
        for (let k = 0; k < 3; k++) {
          ud[o + k] = a ? f.reduce((sum, n) => sum + stor[n + k] * stor[n + 3], 0) / a : 0;
        }
        ud[o + 3] = a / 4;
      }
    }
    ctx.putImageData(billede, 0, 0);
  }

  /* `mat` er terningen til det neutrale bræt: samme form, men uden genskin,
   * med svagere skyggesider og næsten flade øjne. */
  function stråler(ud, bred, px, rx, ry, krop, prik, mat) {
    const [ax, ay, az] = akser(rx, ry);
    // Strålen går lige ind i skærmen. Set fra terningen har den denne retning
    const dx = -ax[2], dy = -ay[2], dz = -az[2];
    const ix = 1 / (dx || 1e-9), iy = 1 / (dy || 1e-9), iz = 1 / (dz || 1e-9);
    const punkt = 1 / px, midt = bred / 2, H = HALV + punkt;
    const mørk = krop[0] + krop[1] + krop[2] < 500;

    for (let j = 0; j < bred; j++) {
      const sy = (j + 0.5 - midt) * punkt;
      for (let i = 0; i < bred; i++) {
        const sx = (i + 0.5 - midt) * punkt;
        if (sx * sx + sy * sy > 0.74) continue;
        const ox = sx * ax[0] + sy * ax[1], oy = sx * ay[0] + sy * ay[1], oz = sx * az[0] + sy * az[1];
        // Hvor går strålen ind i den firkantede kasse uden om klodsen?
        const a1 = (-H - ox) * ix, a2 = (H - ox) * ix, b1 = (-H - oy) * iy, b2 = (H - oy) * iy,
          c1 = (-H - oz) * iz, c2 = (H - oz) * iz;
        const ind = Math.max(Math.min(a1, a2), Math.min(b1, b2), Math.min(c1, c2));
        const slut = Math.min(Math.max(a1, a2), Math.max(b1, b2), Math.max(c1, c2));
        if (ind > slut) continue;

        // Følg den ind til overfladen
        let t = ind, bedst = 1, bt = ind;
        for (let k = 0; k < 48; k++) {
          const qx = Math.max(0, Math.abs(ox + t * dx) - FLADE), qy = Math.max(0, Math.abs(oy + t * dy) - FLADE),
            qz = Math.max(0, Math.abs(oz + t * dz) - FLADE);
          const s = Math.sqrt(qx * qx + qy * qy + qz * qz) - RUND;
          if (s < bedst) { bedst = s; bt = t; }
          if (s < 0.004) break;
          t += s;
          if (t > slut) break;
        }
        if (bedst > punkt) continue;
        const dæk = bedst < 0.004 ? 1 : 1 - bedst / punkt;      // blød kant

        const x = ox + bt * dx, y = oy + bt * dy, z = oz + bt * dz;
        let nx = Math.sign(x) * Math.max(0, Math.abs(x) - FLADE), ny = Math.sign(y) * Math.max(0, Math.abs(y) - FLADE),
          nz = Math.sign(z) * Math.max(0, Math.abs(z) - FLADE);
        const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;

        // Hvilken side er det, og hvor på siden?
        const mx = Math.abs(x), my = Math.abs(y), mz = Math.abs(z);
        let side, u, v;
        if (mz >= mx && mz >= my) { side = z > 0 ? 1 : 6; u = z > 0 ? x : -x; v = y; }
        else if (mx >= my) { side = x > 0 ? 2 : 5; u = x > 0 ? -z : z; v = y; }
        else { side = y > 0 ? 4 : 3; u = x; v = y > 0 ? -z : z; }

        let iØje = 0, hu = 0, hv = 0;
        const p = PUNKTER[side];
        for (let k = 0; k < p.length; k++) {
          const eu = u - p[k][0], ev = v - p[k][1], e = Math.sqrt(eu * eu + ev * ev);
          if (e < ØJE + punkt) {
            iØje = Math.min(1, (ØJE + punkt * 0.5 - e) / punkt);
            hu = eu / ØJE; hv = ev / ØJE;
            break;
          }
        }
        // Øjet er en lille skål: overfladen hælder ind mod midten
        if (iØje > 0) {
          const g = (mat ? -0.2 : -0.75) * iØje;
          if (side === 1 || side === 6) { nx += (side === 1 ? hu : -hu) * g; ny += hv * g; }
          else if (side === 2 || side === 5) { nz += (side === 2 ? -hu : hu) * g; ny += hv * g; }
          else { nx += hu * g; nz += (side === 4 ? -hv : hv) * g; }
          const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
          nx /= l; ny /= l; nz /= l;
        }

        // Til skærmens retninger, og så lyset
        const wx = nx * ax[0] + ny * ay[0] + nz * az[0], wy = nx * ax[1] + ny * ay[1] + nz * az[1],
          wz = nx * ax[2] + ny * ay[2] + nz * az[2];
        const lys = wx * LYS[0] + wy * LYS[1] + wz * LYS[2];
        const g = Math.max(0, wx * GLANS[0] + wy * GLANS[1] + wz * GLANS[2]);
        const g2 = g * g, g4 = g2 * g2, g8 = g4 * g4, g32 = g8 * g8 * g8 * g8;
        // Lidt mørkere ned mod bordet, hvor der kommer mindre lys til
        const styrke = mat ? Math.max(0.6, 0.9 + 0.16 * lys - 0.02 * sy)
          : Math.max(0.42, 0.745 + 0.4 * lys - 0.07 * sy - 0.03 * sx);
        const skin = mat ? (mørk ? 0.035 + 0.05 * lys + 0.06 * (1 - Math.max(0, wz)) ** 2 : 0) : (mørk ? 0.05 * g8 + 0.4 * g32 * g8 : 0.03 * g8 + 0.3 * g32 * g8) * (iØje > 0 ? 0.6 : 1)
          + (mørk ? 0.1 * (1 - Math.max(0, wz)) ** 2 : 0);      // kanten af en mørk terning fanger lyset

        const o = (j * bred + i) * 4;
        for (let k = 0; k < 3; k++) {
          const farve = krop[k] + (prik[k] - krop[k]) * iØje;
          // Skyggen på en lys terning er varm, som når lyset kastes tilbage fra bordet
          const tone = styrke < 1 && !mat ? Math.pow(styrke, k === 2 ? 1.18 : (k === 1 ? 1.06 : 1)) : styrke;
          ud[o + k] = Math.min(255, farve * tone + 255 * skin);
        }
        ud[o + 3] = 255 * dæk;
      }
    }
  }

  return { tegn, viser, RAND };
})();
