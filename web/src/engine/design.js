// Designed pages (covers): shapes, colour bands and text drawn straight into a PDF page - sharp at any size, and the
// words stay words (they can be found and copied). spec = { w, h, items: [...] } in points, from the top left:
//   { t: "rect", x, y, w, h, fill, alpha }            { t: "ellipse", cx, cy, rx, ry, fill, alpha, stroke, lw }
//   { t: "poly", pts: [[x, y], ...], fill, alpha }     { t: "grad", x, y, w, h, from, to, dir: "v" | "h" | "d" }
//   { t: "line", x1, y1, x2, y2, stroke, lw, alpha }   { t: "text", s, x, y, size, font, fill, align, maxw, lines, lh }
// Colours are [r, g, b] from 0 to 1.
const K = 0.5522847498;

function ellipsePath(mupdf, cx, cy, rx, ry) {
  const p = new mupdf.Path();
  p.moveTo(cx + rx, cy);
  p.curveTo(cx + rx, cy + K * ry, cx + K * rx, cy + ry, cx, cy + ry);
  p.curveTo(cx - K * rx, cy + ry, cx - rx, cy + K * ry, cx - rx, cy);
  p.curveTo(cx - rx, cy - K * ry, cx - K * rx, cy - ry, cx, cy - ry);
  p.curveTo(cx + K * rx, cy - ry, cx + rx, cy - K * ry, cx + rx, cy);
  p.closePath();
  return p;
}
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// the width of a text in a font, in points
export function textWidth(font, s, size) {
  let w = 0;
  for (const ch of String(s)) { const g = font.encodeCharacter(ch.codePointAt(0)); w += font.advanceGlyph(g, 0); }
  return w * size;
}
// a text cut into lines no wider than maxw (and made smaller, down to minSize, to fit in "lines" lines)
export function fitText(font, s, size, maxw, lines = 3, minSize = 14) {
  for (let sz = size; sz >= minSize; sz -= 2) {
    const out = [];
    let cur = "";
    for (const word of String(s).split(/\s+/)) {
      const t = cur ? cur + " " + word : word;
      if (textWidth(font, t, sz) <= maxw || !cur) cur = t; else { out.push(cur); cur = word; }
    }
    if (cur) out.push(cur);
    if (out.length <= lines && out.every(l => textWidth(font, l, sz) <= maxw)) return { size: sz, lines: out };
    if (sz - 2 < minSize) return { size: minSize, lines: out.slice(0, lines) };
  }
  return { size: minSize, lines: [String(s)] };
}

export function drawDesign(mupdf, spec) {
  const W = spec.w || 595, H = spec.h || 842;
  const out = new mupdf.Buffer();
  const wr = new mupdf.DocumentWriter(out, "pdf", "compress");
  const dev = wr.beginPage([0, 0, W, H]);
  const rgb = mupdf.ColorSpace.DeviceRGB;
  const id = mupdf.Matrix.identity;
  const fonts = {};
  const fontOf = (n) => fonts[n] || (fonts[n] = new mupdf.Font(n || "Helvetica"));
  let below = 0;   // where the last text ends: a text with "after" goes that far under it
  for (const it of spec.items || []) {
    const a = it.alpha == null ? 1 : it.alpha;
    if (it.t === "rect") {
      const p = new mupdf.Path(); p.rect(it.x, it.y, it.x + it.w, it.y + it.h);
      dev.fillPath(p, false, id, rgb, it.fill, a);
    } else if (it.t === "ellipse") {
      const p = ellipsePath(mupdf, it.cx, it.cy, it.rx, it.ry);
      if (it.fill) dev.fillPath(p, false, id, rgb, it.fill, a);
      if (it.stroke) { const st = new mupdf.StrokeState({ lineWidth: it.lw || 2, lineCap: "Round", lineJoin: "Round", miterLimit: 10 }); dev.strokePath(p, st, id, rgb, it.stroke, a); }
    } else if (it.t === "poly") {
      const p = new mupdf.Path();
      it.pts.forEach(([x, y], i) => i ? p.lineTo(x, y) : p.moveTo(x, y));
      p.closePath();
      dev.fillPath(p, false, id, rgb, it.fill, a);
    } else if (it.t === "grad") {
      // a smooth change of colour, drawn as thin bands
      const n = it.steps || 90;
      for (let i = 0; i < n; i++) {
        const p = new mupdf.Path(), t = i / (n - 1);
        if (it.dir === "h") p.rect(it.x + it.w * i / n, it.y, it.x + it.w * (i + 1) / n + 2, it.y + it.h);
        else if (it.dir === "d") {
          // a diagonal: bands across the page from the top left to the bottom right
          const L = it.w + it.h, s0 = L * i / n, s1 = L * (i + 1) / n + 3;
          const pts = [[it.x + s0, it.y], [it.x + s1, it.y], [it.x + s1 - it.h, it.y + it.h], [it.x + s0 - it.h, it.y + it.h]];
          pts.forEach(([x, y], k) => k ? p.lineTo(x, y) : p.moveTo(x, y)); p.closePath();
        } else p.rect(it.x, it.y + it.h * i / n, it.x + it.w, it.y + it.h * (i + 1) / n + 2);
        dev.fillPath(p, false, id, rgb, mix(it.from, it.to, t), a);
      }
    } else if (it.t === "line") {
      const p = new mupdf.Path(); p.moveTo(it.x1, it.y1); p.lineTo(it.x2, it.y2);
      const st = new mupdf.StrokeState({ lineWidth: it.lw || 1, lineCap: "Butt", lineJoin: "Miter", miterLimit: 10 });
      dev.strokePath(p, st, id, rgb, it.stroke, a);
    } else if (it.t === "text") {
      const font = fontOf(it.font);
      const size = it.size || 14;
      const fit = it.maxw ? fitText(font, it.s, size, it.maxw, it.lines || 3, it.min || Math.min(size, 14)) : { size, lines: String(it.s).split("\n") };
      const lh = (it.lh || 1.18) * fit.size;
      const y0 = it.after != null ? below + it.after + fit.size * 0.8 : it.y;
      below = y0 + (fit.lines.length - 1) * lh + fit.size * 0.25;
      fit.lines.forEach((line, k) => {
        const w = textWidth(font, line, fit.size);
        const x = it.align === "center" ? it.x - w / 2 : it.align === "right" ? it.x - w : it.x;
        const y = y0 + k * lh;
        const tx = new mupdf.Text();
        tx.showString(font, [fit.size, 0, 0, -fit.size, x, y], line);
        dev.fillText(tx, id, rgb, it.fill || [0, 0, 0], a);
      });
    }
  }
  wr.endPage();
  wr.close();
  return out.asUint8Array().slice();
}
