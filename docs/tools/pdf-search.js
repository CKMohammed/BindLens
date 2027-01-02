/* BindLens free tool: search inside many PDFs at once. Everything runs in the browser; no file is uploaded. */
(function () {
  'use strict';
  var ES = (document.documentElement.lang || '').slice(0, 2) === 'es';
  var T = ES ? {
    reading: 'Leyendo', of: 'de', ready: 'PDF listos para buscar', none: 'Elige primero tus PDF.',
    noText: 'sin texto (¿escaneado?)', fail: 'no se pudo abrir', matches: 'coincidencias', match: 'coincidencia',
    page: 'pág.', nothing: 'No hay coincidencias para', found: 'coincidencias en', found1: 'coincidencia en', files: 'archivos', file: 'archivo',
    open: 'Abrir página', type: 'Escribe una palabra para buscar.'
  } : {
    reading: 'Reading', of: 'of', ready: 'PDFs ready to search', none: 'Choose your PDFs first.',
    noText: 'no text (scanned?)', fail: 'could not be opened', matches: 'matches', match: 'match',
    page: 'p.', nothing: 'No matches for', found: 'matches in', found1: 'match in', files: 'files', file: 'file',
    open: 'Open page', type: 'Type a word to search.'
  };
  var $ = function (id) { return document.getElementById(id); };
  var docs = []; // {name, url, pages:[text], err}
  var busy = false;

  if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = '/tools/pdfjs/pdf.worker.min.js';

  function status(msg) { $('st').textContent = msg; }
  function esc(s) { return s.replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function norm(s) { return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }

  async function load(fileList) {
    var files = Array.prototype.filter.call(fileList, function (f) { return /\.pdf$/i.test(f.name) || f.type === 'application/pdf'; });
    if (!files.length) { status(T.none); return; }
    busy = true; $('res').replaceChildren();
    docs.forEach(function (d) { URL.revokeObjectURL(d.url); });
    docs = [];
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      status(T.reading + ' ' + (i + 1) + ' ' + T.of + ' ' + files.length + ': ' + f.name);
      var d = { name: f.webkitRelativePath || f.name, url: URL.createObjectURL(f), pages: [], err: '' };
      try {
        var buf = await f.arrayBuffer();
        var pdf = await pdfjsLib.getDocument({ data: buf }).promise;
        for (var p = 1; p <= pdf.numPages; p++) {
          var pg = await pdf.getPage(p);
          var tc = await pg.getTextContent();
          d.pages.push(tc.items.map(function (it) { return it.str; }).join(' ').replace(/\s+/g, ' '));
        }
        if (!d.pages.join('').trim()) d.err = T.noText;
        pdf.destroy();
      } catch (e) { d.err = T.fail; }
      docs.push(d);
    }
    busy = false;
    var bad = docs.filter(function (d) { return d.err; }).length;
    status(docs.length + ' ' + T.ready + (bad ? ' · ' + bad + ' ' + T.noText : ''));
    if ($('q').value.trim()) search();
    $('q').focus();
  }

  function search() {
    var q = $('q').value.trim();
    if (!docs.length) { status(T.none); return; }
    if (!q) { status(T.type); return; }
    var nq = norm(q), total = 0, nfiles = 0, out = [];
    docs.forEach(function (d) {
      var hits = [];
      d.pages.forEach(function (txt, i) {
        var n = norm(txt), from = 0, k;
        while ((k = n.indexOf(nq, from)) !== -1 && hits.length < 200) {
          var a = Math.max(0, k - 70), b = Math.min(txt.length, k + nq.length + 70);
          hits.push({ page: i + 1, html: (a > 0 ? '…' : '') + esc(txt.slice(a, k)) + '<mark>' + esc(txt.slice(k, k + nq.length)) + '</mark>' + esc(txt.slice(k + nq.length, b)) + (b < txt.length ? '…' : '') });
          from = k + nq.length;
        }
      });
      if (hits.length) {
        total += hits.length; nfiles++;
        out.push('<div class="tf"><div class="tfh"><b>' + esc(d.name) + '</b><span>' + hits.length + ' ' + (hits.length === 1 ? T.match : T.matches) + '</span></div>' +
          hits.map(function (h) { return '<a class="th" target="_blank" rel="noopener" href="' + d.url + '#page=' + h.page + '"><em>' + T.page + ' ' + h.page + '</em><span>' + h.html + '</span></a>'; }).join('') + '</div>');
      }
    });
    status(total ? total + ' ' + (total === 1 ? T.found1 : T.found) + ' ' + nfiles + ' ' + (nfiles === 1 ? T.file : T.files) : T.nothing + ' “' + q + '”');
    $('res').innerHTML = out.join('');
    $('cta2').hidden = false;
  }

  $('pick').addEventListener('change', function (e) { load(e.target.files); });
  $('pickdir').addEventListener('change', function (e) { load(e.target.files); });
  $('go').addEventListener('click', search);
  $('q').addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) search(); });
  var dz = $('dz');
  ['dragenter', 'dragover'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('on'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove('on'); }); });
  dz.addEventListener('drop', function (e) { if (!busy && e.dataTransfer && e.dataTransfer.files) load(e.dataTransfer.files); });
})();
