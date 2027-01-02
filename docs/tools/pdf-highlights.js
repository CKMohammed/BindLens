/* BindLens free tool: extract the highlights, underlines and comments of PDFs. Everything runs in the browser; no file is uploaded. */
(function () {
  'use strict';
  var L = (document.documentElement.lang || 'en').slice(0, 2);
  var TT = {
    en: { reading: 'Reading', of: 'of', none: 'No highlights or comments found in', fail: 'could not be opened', page: 'p.', comment: 'Comment', found: 'highlights and comments in', files: 'files', file: 'file', copy: 'Copy all', copied: 'Copied', md: 'Download .md', csv: 'Download .csv', txt: 'Download .txt', kinds: { Highlight: 'Highlight', Underline: 'Underline', StrikeOut: 'Strike-out', Squiggly: 'Squiggly', Text: 'Note', FreeText: 'Text box' }, scan: 'This PDF has highlights but no text under them (a scan?). Their comments are listed.' },
    es: { reading: 'Leyendo', of: 'de', none: 'No hay subrayados ni comentarios en', fail: 'no se pudo abrir', page: 'pág.', comment: 'Comentario', found: 'subrayados y comentarios en', files: 'archivos', file: 'archivo', copy: 'Copiar todo', copied: 'Copiado', md: 'Descargar .md', csv: 'Descargar .csv', txt: 'Descargar .txt', kinds: { Highlight: 'Resaltado', Underline: 'Subrayado', StrikeOut: 'Tachado', Squiggly: 'Ondulado', Text: 'Nota', FreeText: 'Cuadro de texto' }, scan: 'Este PDF tiene subrayados pero sin texto debajo (¿escaneado?). Se muestran sus comentarios.' }
  };
  var T = TT[L] || TT.en;
  var $ = function (id) { return document.getElementById(id); };
  var out = []; // {file, page, kind, text, note, color, author, y}
  if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = '/tools/pdfjs/pdf.worker.min.js';
  function status(m) { $('st').textContent = m; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var MARKUP = { Highlight: 1, Underline: 1, StrikeOut: 1, Squiggly: 1 };
  var NOTES = { Text: 1, FreeText: 1 };

  // the boxes an annotation covers, in PDF units: [[x0, y0, x1, y1], ...]
  function quads(a) {
    var q = a.quadPoints, boxes = [];
    if (q && q.length) {
      if (typeof q[0] === 'number') {
        for (var i = 0; i + 7 < q.length; i += 8) {
          var xs = [q[i], q[i + 2], q[i + 4], q[i + 6]], ys = [q[i + 1], q[i + 3], q[i + 5], q[i + 7]];
          boxes.push([Math.min.apply(0, xs), Math.min.apply(0, ys), Math.max.apply(0, xs), Math.max.apply(0, ys)]);
        }
      } else {
        q.forEach(function (pts) {
          var xs = pts.map(function (p) { return p.x; }), ys = pts.map(function (p) { return p.y; });
          boxes.push([Math.min.apply(0, xs), Math.min.apply(0, ys), Math.max.apply(0, xs), Math.max.apply(0, ys)]);
        });
      }
    }
    if (!boxes.length && a.rect) boxes.push([a.rect[0], a.rect[1], a.rect[2], a.rect[3]]);
    return boxes;
  }
  // the words of the page under those boxes (a word counts when most of it is inside)
  function textUnder(items, boxes) {
    var parts = [];
    boxes.forEach(function (b) {
      var line = [];
      items.forEach(function (it) {
        if (!it.str || !it.str.trim()) return;
        var x = it.transform[4], y = it.transform[5], w = it.width || 0, h = it.height || Math.abs(it.transform[3]) || 8;
        var cy = y + h * 0.4;
        if (cy < b[1] - 1 || cy > b[3] + 1) return;
        if (x + w < b[0] || x > b[2]) return;
        if (w <= 0) { line.push({ x: x, s: it.str }); return; }
        // only the letters inside the box
        var n = it.str.length, a0 = Math.max(0, Math.round((b[0] - x) / w * n)), a1 = Math.min(n, Math.round((b[2] - x) / w * n));
        if (a1 <= a0) return;
        var s = it.str.slice(a0, a1);
        // whole words: widen to the word edges by at most 2 letters
        while (a0 > 0 && /[\p{L}\p{N}]/u.test(it.str[a0 - 1]) && /[\p{L}\p{N}]/u.test(it.str[a0]) && s.length < n) { a0--; s = it.str.slice(a0, a1); if ((b[0] - x) / w * n - a0 > 2) break; }
        while (a1 < n && /[\p{L}\p{N}]/u.test(it.str[a1]) && /[\p{L}\p{N}]/u.test(it.str[a1 - 1])) { a1++; s = it.str.slice(a0, a1); if (a1 - (b[2] - x) / w * n > 2) break; }
        line.push({ x: x + w * a0 / n, s: s });
      });
      line.sort(function (p, q) { return p.x - q.x; });
      var t = line.map(function (p) { return p.s; }).join(' ').replace(/\s+/g, ' ').trim();
      if (t) parts.push(t);
    });
    return parts.join(' ').replace(/(\p{L})- (\p{Ll})/gu, '$1$2').replace(/\s+/g, ' ').trim();
  }
  function hex(c) {
    if (!c || c.length < 3) return '#ffd54a';
    return '#' + [0, 1, 2].map(function (i) { var v = Math.round(c[i]); return (v < 16 ? '0' : '') + v.toString(16); }).join('');
  }

  async function read(files) {
    files = Array.prototype.filter.call(files, function (f) { return /\.pdf$/i.test(f.name) || f.type === 'application/pdf'; });
    if (!files.length) return;
    out = []; $('res').replaceChildren(); $('acts').hidden = true;
    var bad = [], empty = [];
    for (var i = 0; i < files.length; i++) {
      var f = files[i], name = f.webkitRelativePath || f.name, before = out.length, noText = false;
      status(T.reading + ' ' + (i + 1) + ' ' + T.of + ' ' + files.length + ': ' + name);
      try {
        var pdf = await pdfjsLib.getDocument({ data: await f.arrayBuffer() }).promise;
        for (var p = 1; p <= pdf.numPages; p++) {
          var pg = await pdf.getPage(p);
          var an = (await pg.getAnnotations()).filter(function (a) { return MARKUP[a.subtype] || NOTES[a.subtype]; });
          if (!an.length) continue;
          var items = (await pg.getTextContent()).items;
          an.forEach(function (a) {
            var note = (a.contentsObj && a.contentsObj.str) || a.contents || '';
            var text = MARKUP[a.subtype] ? textUnder(items, quads(a)) : '';
            if (MARKUP[a.subtype] && !text && !note) { noText = true; return; }
            if (!text && !note) return;
            var r = a.rect || [0, 0, 0, 0];
            out.push({ file: name, page: p, kind: a.subtype, text: text, note: String(note).trim(), color: hex(a.color), author: (a.titleObj && a.titleObj.str) || a.title || '', y: -r[3], x: r[0] });
          });
        }
        pdf.destroy();
        if (out.length === before) empty.push(name + (noText ? ' — ' + T.scan : ''));
      } catch (e) { bad.push(name); }
    }
    out.sort(function (a, b) { return a.file === b.file ? (a.page - b.page || a.y - b.y || a.x - b.x) : (a.file < b.file ? -1 : 1); });
    show(files.length, bad, empty);
  }

  function show(n, bad, empty) {
    var nf = {}; out.forEach(function (o) { nf[o.file] = 1; });
    var k = Object.keys(nf).length, html = '', last = '';
    status(out.length + ' ' + T.found + ' ' + k + ' ' + (k === 1 ? T.file : T.files) +
      (empty.length ? ' · ' + T.none + ': ' + empty.join(', ') : '') + (bad.length ? ' · ' + bad.join(', ') + ' ' + T.fail : ''));
    out.forEach(function (o) {
      if (o.file !== last) { html += '<h3 class="hf">' + esc(o.file) + '</h3>'; last = o.file; }
      html += '<div class="hl"><span class="dot" style="background:' + o.color + '"></span><div><div class="hm">' + T.page + ' ' + o.page + ' · ' + (T.kinds[o.kind] || o.kind) + (o.author ? ' · ' + esc(o.author) : '') + '</div>' +
        (o.text ? '<blockquote>' + esc(o.text) + '</blockquote>' : '') + (o.note ? '<p class="nt"><b>' + T.comment + ':</b> ' + esc(o.note) + '</p>' : '') + '</div></div>';
    });
    $('res').innerHTML = html;
    $('acts').hidden = !out.length;
    if ($('cta2')) $('cta2').hidden = !out.length;
  }

  function asMd() {
    var s = '', last = '';
    out.forEach(function (o) {
      if (o.file !== last) { s += (s ? '\n' : '') + '## ' + o.file + '\n\n'; last = o.file; }
      if (o.text) s += '> ' + o.text + ' (' + T.page + ' ' + o.page + ')\n';
      if (o.note) s += (o.text ? '\n' : '') + '**' + T.comment + ':** ' + o.note + (o.text ? '' : ' (' + T.page + ' ' + o.page + ')') + '\n';
      s += '\n';
    });
    return s;
  }
  function asTxt() { return out.map(function (o) { return o.file + ' — ' + T.page + ' ' + o.page + (o.text ? '\n' + o.text : '') + (o.note ? '\n' + T.comment + ': ' + o.note : ''); }).join('\n\n') + '\n'; }
  function asCsv() {
    var q = function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; };
    return '\ufefffile,page,type,text,comment,color,author\n' + out.map(function (o) { return [o.file, o.page, T.kinds[o.kind] || o.kind, o.text, o.note, o.color, o.author].map(q).join(','); }).join('\n') + '\n';
  }
  function save(text, ext, type) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type }));
    a.download = 'highlights.' + ext; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  $('pick').addEventListener('change', function (e) { read(e.target.files); });
  $('pickdir').addEventListener('change', function (e) { read(e.target.files); });
  var dz = $('dz');
  ['dragenter', 'dragover'].forEach(function (t) { dz.addEventListener(t, function (e) { e.preventDefault(); dz.classList.add('on'); }); });
  ['dragleave', 'drop'].forEach(function (t) { dz.addEventListener(t, function (e) { e.preventDefault(); dz.classList.remove('on'); }); });
  dz.addEventListener('drop', function (e) { read(e.dataTransfer.files); });
  $('bcopy').addEventListener('click', function () {
    var b = this;
    (navigator.clipboard ? navigator.clipboard.writeText(asMd()) : Promise.reject()).then(function () { b.textContent = T.copied; setTimeout(function () { b.textContent = T.copy; }, 1500); }, function () {});
  });
  $('bmd').addEventListener('click', function () { save(asMd(), 'md', 'text/markdown'); });
  $('bcsv').addEventListener('click', function () { save(asCsv(), 'csv', 'text/csv'); });
  $('btxt').addEventListener('click', function () { save(asTxt(), 'txt', 'text/plain'); });
  window.__bindlensHighlights = { read: read, get: function () { return out; }, md: asMd };
})();
