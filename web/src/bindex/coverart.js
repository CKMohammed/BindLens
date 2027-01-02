// The covers Bindex designs: five styles and several palettes. "Hazla más llamativa" moves to a bolder style,
// "más elegante" to the classic one, "más sencilla" to the minimal one, "otro diseño" to the next, "en azul" changes
// the colours. Every cover is drawn (engine/design.js), so it is sharp, and its words can still be found.
import { fold } from "./text.js";

export const STYLES = ["band", "gradient", "geometric", "classic", "minimal"];
export const PALETTES = {
  vivid: [[0.91, 0.25, 0.46], [0.99, 0.62, 0.24], [0.31, 0.18, 0.6]],
  ocean: [[0.1, 0.45, 0.78], [0.2, 0.78, 0.76], [0.05, 0.14, 0.36]],
  forest: [[0.18, 0.55, 0.35], [0.76, 0.86, 0.33], [0.06, 0.24, 0.17]],
  sunset: [[0.95, 0.4, 0.27], [0.99, 0.8, 0.32], [0.45, 0.13, 0.33]],
  royal: [[0.38, 0.25, 0.78], [0.9, 0.38, 0.75], [0.12, 0.09, 0.3]],
  gold: [[0.78, 0.6, 0.27], [0.97, 0.87, 0.6], [0.16, 0.13, 0.1]],
  mono: [[0.16, 0.17, 0.21], [0.62, 0.63, 0.67], [0.08, 0.08, 0.1]],
};
const COLOURS = [
  [/\b(azul|azules|blue|bleu|blau|blu|azuis)\b/, "ocean"], [/\b(verde|verdes|green|vert|grun|gruen|verdi)\b/, "forest"],
  [/\b(rojo|rojos|roja|red|rouge|rot|rosso|vermelho|naranja|orange|arancione|laranja)\b/, "sunset"],
  [/\b(morado|lila|violeta|purple|violet|lila|viola|roxo)\b/, "royal"], [/\b(rosa|pink|rose)\b/, "vivid"],
  [/\b(dorado|oro|gold|or|golden|dore|oro|dourado)\b/, "gold"], [/\b(negro|gris|black|grey|gray|noir|gris|schwarz|grau|nero|grigio|preto|cinza)\b/, "mono"],
  [/\b(amarillo|yellow|jaune|gelb|giallo|amarelo)\b/, "sunset"],
];
const BOLD = /\b(llamativ\w*|creativ\w*|colorid\w*|atrevid\w*|impactant\w*|vistos\w*|divertid\w*|alegre\w*|original\w*|moderna?s?|bonit\w*|espectacular\w*|increible|bold|striking|creative|colou?rful|vibrant|fun|modern|eye catching|catchy|beautiful|pretty|cool|accrocheu\w*|creati\w*|coloree?s?|moderne|jolie|audacieu\w*|auffallig\w*|auffaellig\w*|kreativ\w*|bunt\w*|moderner?|schon\w*|vistos[ao]|colorat[ao]|vivace|criativ\w*|chamativ\w*|bonit[ao])\b/;
const CLASSIC = /\b(elegante?s?|sobri[ao]s?|formal\w*|seri[ao]s?|clasic[ao]s?|profesional\w*|elegant|classic|classy|professional|serious|sober|elegante|classique|serieu\w*|sobre|klassisch\w*|serios\w*|seriös\w*|elegant\w*|classic[ao]|elegante|classica|serio|classic[ao]|sobri[ao]|profissional)\b/;
const SIMPLE = /\b(simple|sencill[ao]|minimalista?|limpi[ao]|minimal\w*|clean|plain|simpler|epure\w*|sobre|schlicht\w*|minimalistisch\w*|einfach\w*|semplice|pulit[ao]|simples|minimalista|limp[ao])\b/;
const NEXT = /\b(otro diseno|otra portada|otro estilo|cambia(?:le)? (?:el )?diseno|diferente|distinta|another|different|other design|new design|autre|differente|anderes?|andere|neues design|altro|diversa|outro|outra|diferente)\b/;

// the style and palette a request asks for, from the ones the cover has now
export function styleFor(text, now = null) {
  const t = fold(text);
  const cur = now || { style: "band", palette: "vivid" };
  let style = cur.style, palette = cur.palette;
  const col = COLOURS.find(([re]) => re.test(t));
  if (col) palette = col[1];
  if (CLASSIC.test(t)) style = "classic";
  else if (SIMPLE.test(t)) style = "minimal";
  else if (BOLD.test(t)) { style = cur.style === "gradient" ? "geometric" : "gradient"; if (!col && (palette === "mono" || palette === "gold")) palette = "vivid"; }
  else if (NEXT.test(t) || (now && !col)) { style = STYLES[(STYLES.indexOf(cur.style) + 1) % STYLES.length]; }
  if (!now && !col && !CLASSIC.test(t) && !SIMPLE.test(t) && !BOLD.test(t)) style = "band";
  return { style, palette };
}
export const wantsRestyle = (text) => BOLD.test(fold(text)) || CLASSIC.test(fold(text)) || SIMPLE.test(fold(text)) || NEXT.test(fold(text)) || COLOURS.some(([re]) => re.test(fold(text)));

const W = 595, H = 842;
const WHITE = [1, 1, 1], INK = [0.1, 0.1, 0.14], GREY = [0.42, 0.42, 0.48];
// the drawing of a cover: { title, sub, date, list: [names], style, palette }
export function coverSpec({ title, sub = "", date = "", list = [], style = "band", palette = "vivid" }) {
  const [c0, c1, c2] = PALETTES[palette] || PALETTES.vivid;
  const it = [];
  const listAt = (x, y, color, align = "left", font = "Helvetica") => {
    // y null: right under the words before
    list.slice(0, 12).forEach((n, i) => it.push({ t: "text", s: n, x, ...(y == null ? { after: i ? 4 : 26 } : { y: y + i * 16 }), size: 10.5, font, fill: color, align, maxw: W - 2 * 70, lines: 1, min: 8 }));
  };
  if (style === "band") {
    it.push({ t: "grad", x: 0, y: 0, w: W, h: H * 0.6, from: c0, to: c2, dir: "d", steps: 140 });
    it.push({ t: "ellipse", cx: W - 70, cy: 110, rx: 150, ry: 150, fill: c1, alpha: 0.35 });
    it.push({ t: "ellipse", cx: W - 30, cy: 250, rx: 60, ry: 60, fill: WHITE, alpha: 0.12 });
    it.push({ t: "poly", pts: [[-2, H * 0.5], [W + 2, H * 0.42], [W + 2, H * 0.61], [-2, H * 0.61]], fill: WHITE });
    it.push({ t: "rect", x: 60, y: H * 0.19, w: 56, h: 6, fill: c1 });
    it.push({ t: "text", s: title, x: 60, y: H * 0.19 + 56, size: 44, font: "Helvetica-Bold", fill: WHITE, maxw: W - 130, lines: 3, min: 22 });
    if (sub) it.push({ t: "text", s: sub, x: 62, after: 22, size: 15, font: "Helvetica", fill: WHITE, alpha: 0.92, maxw: W - 130, lines: 1 });
    listAt(62, H * 0.66, INK);
    it.push({ t: "rect", x: 0, y: H - 14, w: W, h: 14, fill: c1 });
    if (date) it.push({ t: "text", s: date, x: 62, y: H - 40, size: 11, font: "Helvetica", fill: GREY });
  } else if (style === "gradient") {
    it.push({ t: "grad", x: 0, y: 0, w: W, h: H, from: c0, to: c2, dir: "d", steps: 160 });
    it.push({ t: "ellipse", cx: 80, cy: 140, rx: 210, ry: 210, fill: c1, alpha: 0.45 });
    it.push({ t: "ellipse", cx: W - 40, cy: H - 160, rx: 240, ry: 240, fill: WHITE, alpha: 0.1 });
    it.push({ t: "ellipse", cx: W - 120, cy: 190, rx: 46, ry: 46, fill: WHITE, alpha: 0.22 });
    it.push({ t: "ellipse", cx: W / 2, cy: H * 0.46, rx: 250, ry: 250, stroke: WHITE, lw: 1.2, alpha: 0.35 });
    it.push({ t: "text", s: title, x: W / 2, y: H * 0.43, size: 50, font: "Helvetica-Bold", fill: WHITE, align: "center", maxw: W - 120, lines: 3, min: 24 });
    if (sub) it.push({ t: "text", s: sub, x: W / 2, after: 26, size: 16, font: "Helvetica", fill: WHITE, alpha: 0.9, align: "center", maxw: W - 140, lines: 1 });
    listAt(W / 2, H * 0.72, WHITE, "center");
    if (date) it.push({ t: "text", s: date, x: W / 2, y: H - 46, size: 11, font: "Helvetica", fill: WHITE, alpha: 0.85, align: "center" });
  } else if (style === "geometric") {
    it.push({ t: "rect", x: 0, y: 0, w: W, h: H, fill: [0.985, 0.975, 0.955] });
    it.push({ t: "ellipse", cx: W - 60, cy: 120, rx: 190, ry: 190, fill: c0, alpha: 0.95 });
    it.push({ t: "ellipse", cx: W - 250, cy: 270, rx: 105, ry: 105, fill: c1, alpha: 0.9 });
    it.push({ t: "ellipse", cx: W - 60, cy: 360, rx: 64, ry: 64, fill: c2, alpha: 0.92 });
    it.push({ t: "poly", pts: [[0, H], [0, H - 170], [170, H]], fill: c1, alpha: 0.85 });
    it.push({ t: "poly", pts: [[0, H], [0, H - 90], [90, H]], fill: c2, alpha: 0.9 });
    it.push({ t: "rect", x: 60, y: H * 0.55, w: 70, h: 8, fill: c0 });
    it.push({ t: "text", s: title, x: 60, y: H * 0.55 + 58, size: 46, font: "Helvetica-Bold", fill: INK, maxw: W - 120, lines: 3, min: 22 });
    if (sub) it.push({ t: "text", s: sub, x: 62, after: 24, size: 15, font: "Helvetica", fill: c2, maxw: W - 130, lines: 1 });
    listAt(62, null, GREY);
    if (date) it.push({ t: "text", s: date, x: W - 60, y: H - 44, size: 11, font: "Helvetica", fill: GREY, align: "right" });
  } else if (style === "classic") {
    it.push({ t: "rect", x: 0, y: 0, w: W, h: H, fill: [0.99, 0.975, 0.945] });
    for (const [inset, lw] of [[28, 2.2], [38, 0.8]]) {
      it.push({ t: "line", x1: inset, y1: inset, x2: W - inset, y2: inset, stroke: c2, lw }); it.push({ t: "line", x1: W - inset, y1: inset, x2: W - inset, y2: H - inset, stroke: c2, lw });
      it.push({ t: "line", x1: W - inset, y1: H - inset, x2: inset, y2: H - inset, stroke: c2, lw }); it.push({ t: "line", x1: inset, y1: H - inset, x2: inset, y2: inset, stroke: c2, lw });
    }
    it.push({ t: "text", s: title, x: W / 2, y: H * 0.4, size: 40, font: "Times-Bold", fill: c2, align: "center", maxw: W - 150, lines: 3, min: 22 });
    it.push({ t: "line", x1: W / 2 - 90, y1: H * 0.4 + 92, x2: W / 2 - 12, y2: H * 0.4 + 92, stroke: c0, lw: 1.2 });
    it.push({ t: "line", x1: W / 2 + 12, y1: H * 0.4 + 92, x2: W / 2 + 90, y2: H * 0.4 + 92, stroke: c0, lw: 1.2 });
    it.push({ t: "poly", pts: [[W / 2, H * 0.4 + 86], [W / 2 + 6, H * 0.4 + 92], [W / 2, H * 0.4 + 98], [W / 2 - 6, H * 0.4 + 92]], fill: c0 });
    if (sub) it.push({ t: "text", s: sub, x: W / 2, y: H * 0.4 + 124, size: 15, font: "Times-Italic", fill: GREY, align: "center", maxw: W - 160, lines: 1 });
    listAt(W / 2, H * 0.62, INK, "center", "Times-Roman");
    if (date) it.push({ t: "text", s: date, x: W / 2, y: H - 66, size: 12, font: "Times-Roman", fill: GREY, align: "center" });
  } else {
    it.push({ t: "rect", x: 0, y: 0, w: W, h: H, fill: WHITE });
    it.push({ t: "rect", x: 60, y: H * 0.5, w: 4, h: 150, fill: c0 });
    it.push({ t: "text", s: title, x: 84, y: H * 0.5 + 40, size: 38, font: "Helvetica-Bold", fill: INK, maxw: W - 150, lines: 3, min: 20 });
    if (sub) it.push({ t: "text", s: sub, x: 85, after: 20, size: 13, font: "Helvetica", fill: c0, maxw: W - 150, lines: 1 });
    listAt(85, null, GREY);
    if (date) it.push({ t: "text", s: date, x: 60, y: H - 50, size: 10, font: "Helvetica", fill: GREY });
  }
  return { w: W, h: H, items: it };
}

export const STYLE_NAMES = { band: "a band of colour", gradient: "a gradient with circles", geometric: "geometric shapes", classic: "classic, with a frame", minimal: "minimal" };
