// Makes as many ways of asking Bindex as wanted (Spanish and English, polite or not, with the usual mistakes),
// each with what it means. Used to train the model of src/bindex/nlu and to test it with millions of requests.
// Grammar: (a|b) one of them, [a] maybe, {X} a word from the list X.
import { T_MULTI } from "./gen-multi.mjs";

export const BOOKS = ["Facturas 2026", "Contratos", "Clientes", "Seguros", "Impuestos 2025", "Apuntes", "Tesis", "Proyectos", "Invoices", "Contracts", "Clients",
  "Taxes", "Lecture notes", "Home manuals", "Work other", "Recibos", "Nominas", "Banco", "Coche", "Casa", "Research papers", "Meeting notes"];
export const FILES = ["Contrato alquiler 2026.pdf", "Factura 4471.pdf", "Presupuesto obra.pdf", "Poliza coche.pdf", "Lease - Main Street.pdf", "Invoice 4502 - Cleaning.pdf",
  "Budget 2026.pdf", "Chapter 1 - Introduction.pdf", "AS ROOM 1 SEPTEMBE TEMP.pdf", "Weekly Plan BSCD.pdf", "Nomina enero.pdf", "Tax return summary.pdf",
  "Acta reunion marzo.pdf", "Manual caldera.pdf", "Escritura piso.pdf", "Declaracion renta 2025.pdf", "Project plan - Website launch.pdf", "Service agreement - IT support.pdf"];
const L = {
  BOOK: BOOKS, DOC: FILES.map(f => f.replace(/\.pdf$/, "")),
  COLES: ["amarillo", "verde", "azul", "rojo", "rosa", "naranja", "morado", "lila", "violeta", "gris"], COLEN: ["yellow", "green", "blue", "red", "pink", "orange", "purple", "grey"],
  N: ["1", "2", "3", "4", "5", "7", "10", "12", "15", "20", "25", "40", "100"], NW: ["dos", "tres", "cuatro", "cinco"], NWE: ["two", "three", "four", "five"],
  WORDES: ["presupuesto", "penalización", "alquiler", "fianza", "cliente", "total", "plazo", "garantía", "Madrid", "IVA", "renovación", "cláusula", "seguro", "pago", "firma del cliente"],
  WORDEN: ["budget", "penalty", "rent", "deposit", "client", "total", "deadline", "warranty", "London", "VAT", "renewal", "clause", "insurance", "payment"],
  TITLEES: ["Facturas del año", "Mi proyecto", "Documentación 2026", "Expediente García", "Trabajo final", "Informe anual"], TITLEEN: ["Annual report", "My project", "Documents 2026", "Final work", "Client file"],
  DATEES: ["el 15 de marzo", "mañana", "el lunes", "el viernes que viene", "en 3 días", "el 1 de abril", "pasado mañana", "la semana que viene", "el 30/06/2027"],
  DATEEN: ["on 15 March", "tomorrow", "on Monday", "next Friday", "in 3 days", "on 1 April", "the day after tomorrow", "next week"],
  TASKES: ["pagar el alquiler", "llamar al casero", "renovar el seguro del coche", "enviar la factura", "revisar el contrato", "presentar la declaración", "hablar con la gestora", "pedir presupuesto"],
  TASKEN: ["pay the rent", "call the landlord", "renew the car insurance", "send the invoice", "check the contract", "file the tax return", "call the accountant"],
  FACTES: ["mi gestora se llama Laura", "prefiero respuestas cortas", "mi empresa es BindLens", "el IVA que aplico es el 21%", "trabajo en Dublín", "mis clientes son de Madrid"],
  FACTEN: ["my accountant is called Laura", "I like short answers", "my company is BindLens", "I work in Dublin", "my clients are in London"],
  THINGES: ["la cláusula de rescisión", "las mascotas", "la garantía", "la fianza", "el IVA", "el cliente", "el casero", "el plazo de entrega", "el pago", "el importe", "el total", "los gastos", "la dirección", "el teléfono del proveedor", "la penalización", "el seguro", "la limpieza", "el alquiler", "la renta", "la obra", "las vacaciones", "el horario", "la duración", "la renovación", "las conclusiones", "la metodología", "la hipótesis", "el capítulo 2", "la caldera", "la revisión", "la nómina", "la retención", "el préstamo", "la hipoteca", "el recibo de la luz"],
  THINGEN: ["the termination clause", "pets", "the warranty", "the deposit", "VAT", "the client", "the landlord", "the delivery date", "the payment", "the amount", "the total", "the expenses", "the address", "the penalty", "the insurance", "the cleaning", "the rent", "the duration", "the renewal", "the conclusions", "the method", "the boiler", "the payslip", "the loan", "the mortgage"],
  MARKW: ["Pendiente", "Pagado", "Complete", "Draft", "Revisado", "Firmado", "Urgente", "Hecho", "Submit", "Aprobado"],
  TOPICES: ["estadística", "economía", "el tema 3", "regresión", "la introducción", "el contrato"], TOPICEN: ["statistics", "economics", "chapter 2", "regression", "the introduction"],
};

// ---- a tiny grammar
function rnd(r, n) { return Math.floor(r() * n); }
function expand(t, r) {
  let out = "", i = 0;
  const read = (close) => { let s = "", depth = 0; while (i < t.length) { const c = t[i]; if ((c === "(" || c === "[") ) depth++; if ((c === ")" || c === "]")) { if (depth === 0) break; depth--; } s += c; i++; } i++; return s; };
  const split = (s) => { const parts = []; let cur = "", d = 0; for (const c of s) { if (c === "(" || c === "[") d++; if (c === ")" || c === "]") d--; if (c === "|" && d === 0) { parts.push(cur); cur = ""; } else cur += c; } parts.push(cur); return parts; };
  while (i < t.length) {
    const c = t[i];
    if (c === "(") { i++; const body = read(")"); const parts = split(body); out += expand(parts[rnd(r, parts.length)], r); }
    else if (c === "[") { i++; const body = read("]"); if (r() < 0.5) { const parts = split(body); out += expand(parts[rnd(r, parts.length)], r); } }
    else if (c === "{") { const j = t.indexOf("}", i); const k = t.slice(i + 1, j); const list = L[k]; out += list ? list[rnd(r, list.length)] : k; i = j + 1; }
    else { out += c; i++; }
  }
  return out;
}

// ---- how people start and end (polite, in a hurry, correcting Bindex...)
const PRE_ES = "[(por favor |oye |bindex, |venga |vale, |porfa |no, |no. |ahora |bueno, |a ver, |hola, |)]";
const CAN_ES = "(puedes |podrías |me puedes |me podrías |quiero que |necesito que |me gustaría que |serías capaz de |hazme el favor de |)";
const END_ES = "[( por favor| porfa| gracias|, gracias| ya| rápido| cuando puedas|!|.|?| ahora| porfavor)]";
const PRE_EN = "[(please |hey |bindex, |ok |no, |now |hi, |so |)]";
const CAN_EN = "(can you |could you |could you please |would you |i want you to |i need you to |id like you to |please |)";
const END_EN = "[( please| thanks|, thank you| now| asap|!|.|?)]";

// ---- each meaning, many ways (es: Spanish, en: English); e: the details it must understand
const T = {
  cover: { es: [
    `${PRE_ES}${CAN_ES}(crea|crear|créame|hazme|haz|hacer|genera|prepara|diseña|ponme|pon|añade|añadir|mete|agrega|inserta) (una|la|otra|) (portada|carátula|cubierta|página de título|hoja de presentación|página de portada|portadilla) [(bonita|sencilla|nueva|elegante|)] [(al principio|al inicio|delante|como primera página|en la primera página|antes de todo)] [(de|para|en|a|del) (este libro|esta carpeta|el libro|este archivador|{BOOK}|el libro {BOOK})] [(que ponga|titulada|con el título) {TITLEES}]${END_ES}`,
    `${PRE_ES}(quiero|necesito|me hace falta|me gustaría) (una|) (portada|carátula|cubierta|página de título) (para|en|de) (este libro|esta carpeta|{BOOK}|este documento|este pdf)${END_ES}`,
    `${PRE_ES}(portada|carátula) (para|en|de) (este libro|{BOOK}|este documento)${END_ES}`,
    `${PRE_ES}(pon|ponle|añade|añádele|mete|métele) (una|) (portada|carátula|página de título) (a|al) (este documento|este pdf|este archivo|{DOC})${END_ES}`,
    `${PRE_ES}(el libro|este libro|{BOOK}) (necesita|debería tener|tiene que tener) (una|) (portada|carátula)${END_ES}`,
    `${PRE_ES}${CAN_ES}(hacer|crear|poner) (una|) (portada|carátula) [con el índice] [al principio]${END_ES}`,
    `${PRE_ES}(pon|ponme|mete|añade) (delante|al principio) una (hoja|página) con (el nombre del libro|el título|el nombre)( y la fecha|)${END_ES}`,
    `${PRE_ES}(quiero|necesito) que (el libro|este libro) tenga una (primera hoja|primera página|hoja delante) con (el título|el nombre)${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(make|create|add|put|insert|generate|design|build|prepare) (a|the|another|) [(nice|simple|new|clean)] (cover|cover page|title page|front page|cover sheet) [(at the start|at the beginning|in front|as the first page|first)] [(for|of|to|in|on) (this book|this folder|the book|{BOOK}|the book {BOOK}|this document|this pdf)] [(titled|called|that says|saying) {TITLEEN}]${END_EN}`,
    `${PRE_EN}(i want|i need|id like) (a|) (cover|cover page|title page) (for|on) (this book|{BOOK}|this document)${END_EN}`,
    `${PRE_EN}(cover page|cover) (for|on) (this book|{BOOK})${END_EN}`,
  ] },
  contents: { es: [
    `${PRE_ES}${CAN_ES}(crea|crear|hazme|haz|genera|prepara|pon|ponme|añade|añadir|mete|inserta) (un|el|una|) (índice|indice|tabla de contenidos|tabla de contenido|sumario|lista de documentos|índice de contenidos) [(al principio|al inicio|delante)] [(de|para|en|del) (este libro|esta carpeta|el libro|{BOOK})]${END_ES}`,
    `${PRE_ES}(quiero|necesito) (un|el) (índice|sumario|tabla de contenidos) (de|para|en) (este libro|{BOOK}|esta carpeta)${END_ES}`,
    `${PRE_ES}(índice|sumario) (de|para|del) (este libro|{BOOK})${END_ES}`,
    `${PRE_ES}${CAN_ES}(haz|hazme|crea|pon|genera) (un|el) (índice|sumario) (con|de) (todos los documentos|los documentos|lo que hay|todo lo que tiene el libro|las páginas)${END_ES}`,
    `${PRE_ES}(lista|una lista) de (lo que hay|los documentos) (en este libro|del libro) al principio[, como un índice]${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(make|create|add|put|generate|build|insert) (a|the|an|) (table of contents|contents page|index page|contents|index|list of documents) [(at the start|at the front|first)] [(for|of|in|to) (this book|the book|{BOOK}|this folder)]${END_EN}`,
    `${PRE_EN}(i need|i want) (a|the) (table of contents|contents page|index) (for|of) (this book|{BOOK})${END_EN}`,
  ] },
  blank: { es: [
    `${PRE_ES}${CAN_ES}(añade|añadir|añádeme|agrega|inserta|insertar|mete|meter|pon|ponme|crea|haz) (una|otra|{NW}|{N}|) (página|páginas|hoja|hojas|hoja nueva|página nueva|página más|hojas más) (en blanco|vacía|vacías|blanca|blancas|nueva|nuevas|) [(al final|al principio|al inicio|delante|detrás|después de la página {N}|antes de la página {N}|tras la {N}|después de la {N})] [(de|en|a) (este documento|este pdf|este archivo|{DOC}|aquí)]${END_ES}`,
    `${PRE_ES}(quiero|necesito) (una|otra|{NW}) (página|hoja|páginas|hojas) (en blanco|vacía|vacías|más) [(al final|al principio|después de la {N})]${END_ES}`,
    `${PRE_ES}(una|otra) (página|hoja) (en blanco|vacía) (al final|al principio|después de la {N}|aquí)${END_ES}`,
    `${PRE_ES}${CAN_ES}(inserta|mete|añade|pon) (una|otra|{NW}) (hoja|página|hojas|páginas) [(en blanco|vacía|nueva)] entre la {N} y la {N}${END_ES}`,
    `${PRE_ES}${CAN_ES}(deja|déjame) (una|) (página|hoja) en blanco (al final|al principio|después de la {N})${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(add|insert|put|append|create|make) (a|another|{NWE}|{N}|one|an extra|a new) (blank|empty|new|extra|) (page|pages|sheet|sheets) [(at the end|at the start|at the beginning|after page {N}|before page {N}|in front)] [(to|in|of) (this document|this pdf|this file|{DOC}|here)]${END_EN}`,
    `${PRE_EN}(i need|i want) (a|another|{NWE}) (blank|empty) (page|pages) [(at the end|after page {N})]${END_EN}`,
  ] },
  delete_page: { es: [
    `${PRE_ES}${CAN_ES}(quita|quitar|quítame|borra|borrar|bórrame|elimina|eliminar|suprime|saca fuera|fuera) (la página|la hoja|las páginas|la pág|la pag|la) ({N}|{N} y {N}|{N} a {N}|última|primera|en blanco|vacía|que sobra|repetida|de más) [(de|del|en) (este documento|este pdf|{DOC}|aquí)]${END_ES}`,
    `${PRE_ES}${CAN_ES}(quita|borra|elimina) (la última página|la primera página|la última hoja|las páginas en blanco|esta página|la página actual|las páginas {N}-{N})${END_ES}`,
    `${PRE_ES}(sobra|no quiero|no necesito) la página {N}[, (quítala|bórrala|elimínala)]${END_ES}`,
    `${PRE_ES}(la página|la hoja) {N} (sobra|fuera|no vale|está de más)${END_ES}`,
    `${PRE_ES}(bórrame|quítame|elimíname|bórrala|quita|borra|elimina) la {N}${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(delete|remove|take out|get rid of|drop|erase) (page|pages|the page|the last page|the first page|the blank page|this page|the current page|sheet) [({N}|{N} and {N}|{N}-{N}|{N} to {N})] [(of|from|in) (this document|this pdf|{DOC})]${END_EN}`,
    `${PRE_EN}(page|sheet) {N} (is not needed|has to go|should go|is extra)[, (remove it|delete it)]${END_EN}`,
  ] },
  extract: { es: [
    `${PRE_ES}${CAN_ES}(saca|sácame|extrae|extraer|exporta|guarda|guárdame|copia) (las páginas|la página|las hojas|la hoja|de la página) ({N}|{N} a {N}|{N}-{N}|{N} y {N}|{N} hasta la {N}) [(de|del) (este documento|este pdf|{DOC})] [(en|como|a) (un pdf aparte|otro pdf|un pdf nuevo|un documento nuevo|un archivo nuevo|pdf)]${END_ES}`,
    `${PRE_ES}(quiero|necesito) (las páginas|la página) ({N} a {N}|{N}-{N}|{N}) (en un pdf aparte|en otro pdf|en un documento nuevo|sueltas|por separado)${END_ES}`,
    `${PRE_ES}${CAN_ES}(haz|crea|hazme) (un pdf|un documento|un archivo) (nuevo|aparte|) (con|solo con) (las páginas|la página) ({N} a {N}|{N}-{N}|{N} y {N}|{N})${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(extract|export|save|pull out|copy|take) (pages|page|the pages) ({N}|{N}-{N}|{N} to {N}|{N} and {N}) [(of|from) (this document|this pdf|{DOC})] [(as|into|in) (a new pdf|a separate pdf|a new file|another pdf)]${END_EN}`,
    `${PRE_EN}${CAN_EN}(make|create) (a new pdf|a pdf|a file) (with|of|from) (pages|page) ({N}-{N}|{N} to {N}|{N})${END_EN}`,
  ] },
  rotate: { es: [
    `${PRE_ES}${CAN_ES}(gira|girar|gírame|rota|rotar|voltea|voltear|endereza|enderezar|da la vuelta a|dale la vuelta a|pon derecha) (la página|esta página|la hoja|las páginas|todas las páginas|la|el documento|este documento|la primera página|la última página|la página actual) [({N}|{N} a {N}|{N}-{N})] [(a la derecha|a la izquierda|90 grados|180 grados|hacia la derecha|hacia la izquierda|al revés|boca abajo)] [(de|del|en) (este documento|este pdf|{DOC})]${END_ES}`,
    `${PRE_ES}(la página|la hoja|esta página) {N} (está|sale|se ve) (torcida|al revés|de lado|girada|boca abajo)[, (gírala|rótala|endérezala|ponla bien)]${END_ES}`,
    `${PRE_ES}(gírala|rótala|dale la vuelta|ponla derecha|endérezala) [(a la derecha|a la izquierda|180 grados)]${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(rotate|turn|flip|straighten) (page|the page|this page|pages|all pages|every page|the last page|the first page|it|the document|this document) [({N}|{N}-{N}|{N} to {N})] [(to the right|to the left|left|right|90 degrees|180 degrees|clockwise|anticlockwise|upside down)] [(of|in) (this document|this pdf|{DOC})]${END_EN}`,
    `${PRE_EN}(page|this page) {N} is (upside down|sideways|rotated|the wrong way)[, (fix it|rotate it|turn it)]${END_EN}`,
    `${PRE_EN}(the scan|this scan|the scanned page|the photo) is (upside down|sideways|the wrong way round)[, (fix it|rotate it|turn it)]${END_EN}`,
    `${PRE_ES}(el escaneo|la hoja escaneada|la foto|la página escaneada) (está|sale) (al revés|de lado|boca abajo|torcida)[, (gírala|arréglalo|ponla derecha)]${END_ES}`,
  ] },
  merge: { es: [
    `${PRE_ES}${CAN_ES}(une|unir|únelos|junta|juntar|júntalos|combina|combinar|fusiona|fusionar|agrupa|pon juntos|mete juntos) (todos los documentos|los documentos|los pdf|todo|todos los pdf|el libro|todo el libro|este libro|los archivos|las facturas) [(de|del) (este libro|esta carpeta|{BOOK})] (en un (solo|único|) (pdf|documento|archivo)|en uno|en uno solo|todo junto)${END_ES}`,
    `${PRE_ES}(quiero|necesito) (todo el libro|el libro entero|todos los documentos|este libro|{BOOK}) en un (solo |)(pdf|documento|archivo)${END_ES}`,
    `${PRE_ES}${CAN_ES}(haz|hazme|crea|genera) un (solo |único |)(pdf|documento|archivo) con (todo el libro|todos los documentos|todo|el libro entero|{BOOK})${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(merge|combine|join|put together) (all the documents|the documents|all the pdfs|everything|the whole book|this book|the files|{BOOK}) (into|in|as) (one|a single|one single) (pdf|document|file)${END_EN}`,
    `${PRE_EN}${CAN_EN}(make|create|export) (one|a single) pdf (of|with|from) (the whole book|this book|everything|{BOOK})${END_EN}`,
  ] },
  split: { es: [
    `${PRE_ES}${CAN_ES}(divide|dividir|divídelo|separa|separar|sepáralo|parte|pártelo|trocea) (este documento|este pdf|el pdf|el documento|{DOC}|esto) [(en páginas|en un pdf por página|en varios pdf|por páginas|una por página|en trozos|página a página)]${END_ES}`,
    `${PRE_ES}(quiero|necesito) (cada página|las páginas) (en un pdf|por separado|sueltas) [(de|del) (este documento|{DOC})]${END_ES}`,
    `${PRE_ES}(cada hoja|cada página|todas las páginas|las hojas) (por separado|en un archivo distinto|en archivos distintos|una a una|sueltas)${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(split|separate|break up|divide) (this document|this pdf|the pdf|{DOC}|it) [(into pages|into single pages|one pdf per page|into separate files|page by page)]${END_EN}`,
  ] },
  compress: { es: [
    `${PRE_ES}${CAN_ES}(comprime|comprimir|comprímelo|reduce|reducir|redúcelo|aligera|aligerar|optimiza|haz más pequeño|haz que pese menos|baja el peso de) (este documento|este pdf|el pdf|el archivo|{DOC}|esto|el tamaño de este pdf|el tamaño del archivo)${END_ES}`,
    `${PRE_ES}(este pdf|el archivo|este documento|{DOC}) (pesa mucho|es muy grande|ocupa mucho|es enorme)[, (redúcelo|comprímelo|hazlo más pequeño)]${END_ES}`,
    `${PRE_ES}(este pdf|el archivo|este archivo|este documento) (es enorme|pesa mucho|es muy grande|ocupa muchísimo)(,| y) no (me deja|puedo) (mandarlo|enviarlo|subirlo|adjuntarlo)${END_ES}`,
    `${PRE_ES}(quiero|necesito) (que pese menos|que ocupe menos|un pdf más pequeño|reducir el tamaño|comprimirlo)${END_ES}`,
    `${PRE_ES}${CAN_ES}(reduce|comprime|aligera) (el tamaño del archivo|este pdf|el documento) (para mandarlo por correo|para enviarlo|para subirlo|que no me deja enviarlo|que pesa mucho|para el email)${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(compress|shrink|reduce the size of|make smaller|optimise|optimize|reduce) (this pdf|this document|the file|{DOC}|it)${END_EN}`,
    `${PRE_EN}(this pdf|the file|this document) is (too big|huge|too large|too heavy)[, (shrink it|compress it|make it smaller)]${END_EN}`,
  ] },
  share: { es: [
    `${PRE_ES}${CAN_ES}(comparte|compartir|envía|enviar|envíalo|manda|mandar|mándalo|pásale) (este documento|este pdf|el documento|el archivo|{DOC}|esto) [(por correo|por email|por whatsapp|a mi jefe|a un cliente|a la gestora|con un compañero)]${END_ES}`,
    `${PRE_ES}(quiero|necesito) (compartir|enviar|mandar) (este documento|este pdf|{DOC})${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(share|send|email|forward|mail) (this document|this pdf|the file|{DOC}|it) [(by email|to my boss|to a client|with a colleague)]${END_EN}`,
  ] },
  sort: { es: [
    `${PRE_ES}${CAN_ES}(ordena|ordenar|ordéname|organiza|organizar|clasifica|pon en orden) (los documentos|los archivos|los pdf|el libro|este libro|las facturas|todo|los documentos de este libro|{BOOK}) [(por nombre|por fecha|por tamaño|por tipo|alfabéticamente|del más nuevo al más antiguo|del más antiguo al más nuevo|por orden alfabético|los más recientes primero|por fecha al revés|de la z a la a)]${END_ES}`,
    `${PRE_ES}(quiero|necesito) (los documentos|este libro|{BOOK}) (ordenados|en orden|organizados) (por nombre|por fecha|por tamaño|alfabéticamente)${END_ES}`,
    `${PRE_ES}(ordénalos|ordénamelos|organízalos|clasifícalos|ponlos en orden) [(alfabéticamente|por nombre|por fecha|por tamaño|de más nuevo a más antiguo|al revés)]${END_ES}`,
    `${PRE_ES}(ordena|organiza|clasifica) (esto|todo esto|lo de aquí|esta carpeta) (por nombre|por fecha|por tamaño|alfabéticamente)${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(sort|order|arrange|organise|organize|put in order) (the documents|the files|this book|the book|{BOOK}|everything|my documents) [(by name|by date|by size|by type|alphabetically|newest first|oldest first|from a to z|from z to a)]${END_EN}`,
  ] },
  move: { es: [
    `${PRE_ES}${CAN_ES}(mueve|mover|muévelo|lleva|llévalo|pasa|pásalo|traslada|trasládalo|mete|méteme|manda) (este documento|este pdf|el documento|este archivo|esto|{DOC}|la factura|el contrato) (a|al|al libro|a la carpeta|en|dentro de) {BOOK}${END_ES}`,
    `${PRE_ES}(quiero|necesito) (este documento|{DOC}|esto) en (el libro |la carpeta |){BOOK}${END_ES}`,
    `${PRE_ES}(mete|méteme|pon|ponme|guarda|guárdame) (esta factura|este documento|esto|el contrato|{DOC}|este pdf) en {BOOK}${END_ES}`,
    `${PRE_EN}(put|save|file|keep) (this invoice|this document|it|this|{DOC}) in {BOOK}${END_EN}`,
    `${PRE_ES}({DOC}|este documento|esto|este|esta|la factura|el contrato) (va|debería ir|tiene que ir|va dentro de) en (el libro |la carpeta |){BOOK}${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(move|transfer|put|shift) (this document|this pdf|this file|it|this|{DOC}|the invoice) (to|into|in) (the book |the folder |){BOOK}${END_EN}`,
    `${PRE_EN}({DOC}|this document|this) (goes|belongs|should go) in (the book |){BOOK}${END_EN}`,
  ] },
  rename: { es: [
    `${PRE_ES}${CAN_ES}(renombra|renombrar|cambia el nombre de|cámbiale el nombre a|ponle de nombre|ponle por nombre) (este documento|este pdf|el documento|este archivo|esto|{DOC}|este libro|el libro|{BOOK}) (a|como|por|) "{TITLEES}"${END_ES}`,
    `${PRE_ES}${CAN_ES}(llámalo|que se llame|ponle el nombre|ponle nombre) "{TITLEES}"${END_ES}`,
    `${PRE_ES}${CAN_ES}(renombra|cambia el nombre de) (este documento|este libro|{DOC})${END_ES}`,
    `${PRE_ES}(el nombre|el título) de (este documento|este libro|{DOC}) (debe ser|tiene que ser|será) "{TITLEES}"${END_ES}`,
    `${PRE_ES}(el nombre|el título|su nombre) (debería ser|tiene que ser|debe ser|será|mejor) ("{TITLEES}"|{TITLEES})${END_ES}`,
    `${PRE_ES}(cambia|cámbiale) el nombre (del libro|del documento|de esto|) (a|por) {TITLEES}${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(rename|change the name of) (this document|this pdf|this file|it|{DOC}|this book|the book|{BOOK}) (to|as|) "{TITLEEN}"${END_EN}`,
    `${PRE_EN}${CAN_EN}(call it|name it) "{TITLEEN}"${END_EN}`,
    `${PRE_EN}${CAN_EN}(call|name) (this document|this file|this book|the document|the file) ({TITLEEN}|"{TITLEEN}")${END_EN}`,
  ] },
  color: { es: [
    `${PRE_ES}${CAN_ES}(cambia|cambiar|cámbiale|pon|ponle|pinta|pintar|colorea) (el color de|el color del|) (este libro|el libro|esta carpeta|{BOOK}) (de|en|a|al|de color|en color|color) {COLES}${END_ES}`,
    `${PRE_ES}${CAN_ES}(pon|pinta|haz) (este libro|el libro|{BOOK}) {COLES}${END_ES}`,
    `${PRE_ES}(quiero|me gustaría) (este libro|{BOOK}) (en|de color) {COLES}${END_ES}`,
    `${PRE_ES}(el libro|este libro|{BOOK}) (de color|en) {COLES}${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(change the colour of|change the color of|make|paint|colour|color|set) (this book|the book|{BOOK}) (to|) {COLEN}${END_EN}`,
    `${PRE_EN}(i want|id like) (this book|{BOOK}) (in|to be) {COLEN}${END_EN}`,
  ] },
  newbook: { es: [
    `${PRE_ES}${CAN_ES}(crea|crear|créame|haz|hazme|abre|añade|genera) (un|otro|) (libro|carpeta|archivador) (nuevo|nueva|) [(llamado|llamada|que se llame|con el nombre|de nombre) "{TITLEES}"]${END_ES}`,
    `${PRE_ES}(quiero|necesito) (un|otro) (libro|carpeta|archivador) (nuevo|nueva|) [(para|de) (facturas|contratos|el coche|la casa|los impuestos)]${END_ES}`,
    `${PRE_ES}(nuevo libro|nueva carpeta) [(llamado|llamada) "{TITLEES}"]${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(make|create|add|start|set up) (a|another|a new) (book|folder|binder) [(called|named) "{TITLEEN}"]${END_EN}`,
    `${PRE_EN}(new book|new folder) [(called|named) "{TITLEEN}"]${END_EN}`,
  ] },
  open: { es: [
    `${PRE_ES}${CAN_ES}(abre|abrir|ábreme|muéstrame|enséñame|abre el documento|abre el libro|enséñame el documento) ({DOC}|el libro {BOOK}|{BOOK}|el contrato de alquiler|la póliza del coche)${END_ES}`,
    `${PRE_ES}(quiero ver|necesito ver|déjame ver) ({DOC}|el libro {BOOK})${END_ES}`,
    `${PRE_ES}(abre|ábreme|enséñame|muéstrame) (el|la) (presupuesto|escritura|nómina|manual de la caldera|declaración de la renta|acta)${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(open|show me|pull up|bring up|display) ({DOC}|the book {BOOK}|{BOOK}|the lease)${END_EN}`,
    `${PRE_EN}(i want to see|let me see) ({DOC}|the book {BOOK})${END_EN}`,
    `${PRE_EN}(open|show me) the (lease|boiler manual|budget|payslip|policy|tax return)${END_EN}`,
  ] },
  goto: { es: [
    `${PRE_ES}${CAN_ES}(ve a|vete a|ir a|llévame a|salta a|baja a|sube a|vamos a) (la página|la hoja|la pág|la) ({N}|última|primera|{N} de este documento)${END_ES}`,
    `${PRE_ES}(página|pág) {N}${END_ES}`,
    `${PRE_ES}(quiero ver|enséñame|muéstrame|ábreme) la página {N}${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(go to|jump to|take me to|skip to|scroll to|turn to) (page|the last page|the first page|page number) [{N}]${END_EN}`,
    `${PRE_EN}(show me|open) page {N}${END_EN}`,
  ] },
  watermark: { es: [
    `${PRE_ES}${CAN_ES}(pon|ponle|añade|añádele|mete|agrega|crea) (una|la) marca de agua [(que ponga|con el texto|diciendo|de) "(CONFIDENCIAL|BORRADOR|COPIA|NO VÁLIDO)"] [(a|en) (este documento|este pdf|{DOC}|todas las páginas)]${END_ES}`,
    `${PRE_ES}(quiero|necesito) (una|) marca de agua (en|para) (este documento|este pdf|{DOC})${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(add|put|place|stamp) (a|the) watermark [(saying|that says|with the text) "(CONFIDENTIAL|DRAFT|COPY)"] [(on|to) (this document|this pdf|{DOC}|every page)]${END_EN}`,
  ] },
  status: { es: [
    `${PRE_ES}${CAN_ES}(marca|márcalo|márcala|pon|ponle|ponlo|déjalo|etiqueta) (este documento|este pdf|esto|{DOC}|el documento|) como (revisado|firmado|hecho|terminado|pendiente|urgente|completado|leído|en espera|acabado)${END_ES}`,
    `${PRE_ES}${CAN_ES}(ponle|pon|cambia) el estado (a|de|en) (revisado|firmado|hecho|pendiente|urgente|en espera)${END_ES}`,
    `${PRE_ES}(este documento|{DOC}|esto) (ya está|está) (revisado|firmado|hecho|terminado)${END_ES}`,
    `${PRE_ES}(déjalo|ponlo|márcalo|déjala|ponla) como (pendiente|revisado|firmado|urgente|hecho|en espera)${END_ES}`,
    `${PRE_ES}(márcalo|márcala|ponlo|ponla|déjalo|etiquétalo) (urgente|revisado|firmado|hecho|pendiente|terminado)${END_ES}`,
    `${PRE_ES}(ya lo he|lo he|ya está) (revisado|firmado|terminado)[, (márcalo|ponlo así|apúntalo)]${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(mark|tag|set|label) (this document|this pdf|it|{DOC}|this) as (checked|reviewed|signed|done|finished|pending|urgent|waiting|complete|read)${END_EN}`,
    `${PRE_EN}${CAN_EN}(set|change) the status (to|of this document to) (checked|signed|done|pending|urgent)${END_EN}`,
  ] },
  note: { es: [
    `${PRE_ES}${CAN_ES}(añade|añádeme|pon|ponme|mete|agrega|crea|escribe|deja) (una|un) (nota|comentario|post-it|nota adhesiva|notita) [(en la página {N}|en esta página|aquí|en este documento|en {DOC})] (que (diga|ponga)|diciendo|con el texto|:) (revisar esto|llamar al cliente|falta la firma|ojo con esta cláusula|comprobar el importe)${END_ES}`,
    `${PRE_ES}${CAN_ES}(añade|pon|deja) (una|un) (nota|comentario) [(en la página {N}|aquí)]${END_ES}`,
    `${PRE_ES}(apunta|anota|escribe|pon) (aquí|en esta página|en la página {N}|en el margen): (preguntar a Juan|revisar esto|llamar al cliente|falta firmar|ojo)${END_ES}`,
    `${PRE_EN}(write|note|put) (here|on this page|on page {N}|in the margin): (ask John|check this|call the client)${END_EN}`,
    `${PRE_EN}(comment|note|annotate) (on page {N}|here|on this page|on the first page): (check the total|missing signature|ask the lawyer)${END_EN}`,
    `${PRE_ES}(comentario|nota) (en la página {N}|aquí|en esta página|en la primera hoja): (revisar el total|falta la firma|preguntar al abogado)${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(add|put|leave|write|stick) (a|an) (note|comment|sticky note|post-it) [(on page {N}|on this page|here|on this document)] (saying|that says|with the text|:) (check this|call the client|signature missing|watch this clause)${END_EN}`,
  ] },
  stamp: { es: [
    `${PRE_ES}${CAN_ES}(pon|ponle|añade|estampa|mete) (un|el) sello (de|que ponga|) (aprobado|pagado|rechazado|revisado|urgente|recibido|copia|confidencial) [(en|a) (este documento|la página {N}|esta página|{DOC})]${END_ES}`,
    `${PRE_ES}(séllalo|sella este documento|sella la página {N}|sella esta factura|sella el contrato|séllala) (como|con|de) (aprobado|pagado|revisado|recibido|recibida|pagada|aprobada)${END_ES}`,
    `${PRE_ES}(un |el |)sello de (recibido|pagado|aprobado|revisado|urgente|copia) (en la primera hoja|en la página {N}|aquí|en esta página|en la última página|)${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(add|put|place) (a|an|the) (approved|paid|rejected|reviewed|urgent|received|copy|confidential) stamp [(on|to) (this document|page {N}|this page|{DOC})]${END_EN}`,
    `${PRE_EN}${CAN_EN}stamp (it|this document|page {N}) (as|with) (approved|paid|received)${END_EN}`,
  ] },
  print: { es: [
    `${PRE_ES}${CAN_ES}(imprime|imprimir|imprímelo|imprímeme|saca por impresora) (este documento|este pdf|esto|el libro|este libro|{DOC}|la página {N}|las páginas {N} a {N}|)${END_ES}`,
    `${PRE_ES}(quiero|necesito) imprimir (esto|este documento|{DOC}|el libro|)${END_ES}`,
  ], en: [`${PRE_EN}${CAN_EN}(print|print out) (this document|this pdf|it|this book|{DOC}|page {N}|)${END_EN}`] },
  sign: { es: [
    `${PRE_ES}${CAN_ES}(firma|firmar|fírmalo|fírmame|pon mi firma en|añade mi firma a|mete mi firma en|pon la firma en) (este documento|este pdf|esto|el contrato|{DOC}|)${END_ES}`,
    `${PRE_ES}(quiero|necesito|tengo que) firmar (este documento|esto|el contrato|{DOC})${END_ES}`, `${PRE_ES}(necesito|tengo que|quiero|hay que) (firmarlo|firmarla|firmarlos)${END_ES}`,
  ], en: [`${PRE_EN}${CAN_EN}(sign|add my signature to|put my signature on) (this document|this pdf|it|the contract|{DOC})${END_EN}`, `${PRE_EN}(i need to|i have to|i want to) sign (this|this document|the contract)${END_EN}`] },
  scan: { es: [`${PRE_ES}${CAN_ES}(escanea|escanear|escanéame|digitaliza) (un documento|una factura|un recibo|esto|una hoja|papeles|) [(con el móvil|con la cámara|con mi teléfono)]${END_ES}`, `${PRE_ES}(quiero|necesito) escanear (un documento|una factura|algo|)${END_ES}`],
    en: [`${PRE_EN}${CAN_EN}(scan|digitise|digitize) (a document|a receipt|an invoice|something|a page|) [(with my phone|with the camera|with my mobile)]${END_EN}`, `${PRE_EN}(i want|i need) to scan (a document|something|)${END_EN}`] },
  write: { es: [
    `${PRE_ES}${CAN_ES}(escribe|escribir|escríbeme|redacta|redactar|redáctame) (una carta|un email|un correo|una página|un documento|un escrito|una nota de entrega|un acta|un contrato) [(para|a) (el cliente|mi casero|la gestora|el banco)] [(sobre|de|con) (el retraso|la factura|la reunión|el alquiler)]${END_ES}`,
    `${PRE_ES}(quiero|necesito) (escribir|redactar) (una carta|un documento|un email|una página)${END_ES}`,
  ], en: [`${PRE_EN}${CAN_EN}(write|draft|compose) (a letter|an email|a page|a document|a note|the minutes) [(to|for) (the client|my landlord|the bank)] [(about|on) (the delay|the invoice|the meeting)]${END_EN}`] },
  edit_text: { es: [
    `${PRE_ES}${CAN_ES}(cambia|cambiar|corrige|corregir|modifica|edita|editar|reescribe|retoca) (el texto|la frase|el párrafo|lo que pone|lo que dice|la palabra {WORDES}|el nombre del cliente|una frase|una palabra|el título de la página) [(de la página {N}|de este documento|del pdf|aquí|en la página {N}|del párrafo {N})] [(por|a) {WORDES}]${END_ES}`,
    `${PRE_ES}${CAN_ES}(sustituye|reemplaza|cambia) {WORDES} (por|con) {WORDES} [(en este documento|en la página {N})]${END_ES}`,
    `${PRE_ES}(quiero|necesito) (cambiar|corregir|editar) (el texto|una frase|lo que pone|una palabra) (de este pdf|en la página {N}|del documento|aquí)${END_ES}`,
    `${PRE_ES}(tiene una errata|está mal escrito|tiene un error) (la página {N}|el párrafo {N}|este documento)[, (corrígelo|cámbialo|arréglalo)]${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(change|edit|rewrite|fix|correct) (the text|the wording|this paragraph|the sentence|what it says|a word|the title) [(on page {N}|in this document|in paragraph {N})]${END_EN}`,
    `${PRE_EN}${CAN_EN}replace {WORDEN} with {WORDEN} [(in this document|on page {N})]${END_EN}`,
    `${PRE_EN}there is a (typo|mistake) (on page {N}|in this document)[, (fix it|correct it)]${END_EN}`,
  ] },
  stats: { es: [
    `${PRE_ES}¿(cuántos|cuantos) (documentos|archivos|pdf|ficheros) (hay|tengo|tiene) (en este libro|en la biblioteca|en {BOOK}|en total|)?`,
    `${PRE_ES}¿(cuántas|cuantas) (páginas|hojas) (tiene|hay en) (este documento|{DOC}|este libro|este pdf)?`,
    `${PRE_ES}¿(cuántos|cuantos) (libros|carpetas|archivadores) tengo?`,
    `${PRE_ES}¿(qué|cuáles) (libros|carpetas) tengo?`,
    `${PRE_ES}(lista|lístame|enséñame|muéstrame|dime) (los documentos|los archivos|todo lo que hay|los pdf) (de|en|del) (este libro|{BOOK}|la biblioteca)${END_ES}`,
    `${PRE_ES}¿(cuál|cual|qué) es el (documento|archivo|pdf) más (grande|pesado|reciente|nuevo|antiguo|viejo) (de este libro|de la biblioteca|)?`,
    `${PRE_ES}¿qué (hay|tengo) en (este libro|{BOOK}|la biblioteca)?`,
  ], en: [
    `${PRE_EN}how many (documents|files|pdfs) (are there|do i have|does this book have) (in this book|in the library|in {BOOK}|in total|)?`,
    `${PRE_EN}how many pages (does this document have|are in this document|does {DOC} have|is this pdf)?`,
    `${PRE_EN}how many (books|folders) do i have?`,
    `${PRE_EN}what books do i have?`,
    `${PRE_EN}(list|show me) (the documents|the files|everything) (in|of) (this book|{BOOK}|the library)${END_EN}`,
    `${PRE_EN}(which|what) is the (biggest|largest|newest|latest|oldest) (document|file|pdf) (in this book|in the library|)?`,
    `${PRE_EN}what is in (this book|{BOOK}|my library)?`,
  ] },
  undo: { es: [`${PRE_ES}${CAN_ES}(deshaz|deshacer|deshazlo|deshaz eso|deshaz lo último|vuelve atrás|déjalo como estaba|quita lo último que has hecho|marcha atrás)${END_ES}`, `${PRE_ES}(no|mal|no era eso), (deshazlo|déjalo como estaba|vuelve atrás)${END_ES}`, `${PRE_ES}(vuelve a dejarlo|déjalo|ponlo|vuelve a ponerlo) como (antes|estaba|era)${END_ES}`],
    en: [`${PRE_EN}${CAN_EN}(undo|undo that|undo the last change|put it back as it was|go back|revert that)${END_EN}`] },
  settings: { es: [`${PRE_ES}${CAN_ES}(abre|ábreme|muéstrame|llévame a|quiero ver|ve a) (los ajustes|la configuración|las opciones|las plantillas|las versiones|el historial de versiones|proteger con contraseña)${END_ES}`, `${PRE_ES}(ajustes|configuración|opciones)${END_ES}`,
    `${PRE_ES}¿(dónde están|dónde está|cómo abro|cómo llego a) (los ajustes|la configuración|las opciones|las plantillas)?`],
    en: [`${PRE_EN}${CAN_EN}(open|show me|go to|take me to) (the settings|settings|preferences|the templates|the versions|version history)${END_EN}`, `${PRE_EN}(where are|where is|how do i open) (the settings|settings|preferences|the templates)?`] },
  mark: { es: [
    `${PRE_ES}${CAN_ES}(subraya|subrayar|subráyame|resalta|resaltar|resáltame|destaca|márcame|marca|marcar|señala|señálame|ilumina|pasa el fosforito por|tacha) (todas las|las|cada|todos los|los|) ({K}) [(de vencimiento|que vencen|importantes|)] [(en|de|del) (este documento|este pdf|este libro|todos los documentos|{DOC}|la página {N}|aquí)] [(en|con|de|con el color|en color|de color) {COLES}]${END_ES}`,
    `${PRE_ES}${CAN_ES}(subraya|resalta|marca|destaca|señala|tacha) (la palabra|las palabras|el texto|la frase|donde pone|cada vez que aparece|) ("{WORDES}"|{WORDES}) [(en|de) (este documento|este libro|todos los documentos|{DOC})] [(en|con|de color) {COLES}]${END_ES}`,
    `${PRE_ES}(encuentra|busca|localiza) (las|los|todas las|todos los) ({K}) y (subráyalas|resáltalas|márcalas|subráyalos|resáltalos|márcalos|destácalas|señálalas) [(en|de color) {COLES}]${END_ES}`,
    `${PRE_ES}(quiero|necesito) (las|los|todas las) ({K}) (subrayadas|resaltadas|marcadas|destacadas|subrayados|resaltados|marcados) [(en|de) {COLES}]${END_ES}`,
    `${PRE_ES}(quiero ver|quiero tener|me gustaría ver) (resaltado|subrayado|marcado|en amarillo|en color) (donde dice|donde pone|cada vez que sale) {WORDES}${END_ES}`,
    `${PRE_ES}(pon|ponme) (en|de) {COLES} (las|los|todas las) ({K})${END_ES}`,
    `${PRE_ES}(pinta|píntame|colorea) (de|en) {COLES} (las|los|todas las|todos los) ({K})${END_ES}`,
    `${PRE_ES}(subráyalas|resáltalas|márcalas|subráyalos|márcamelas|resáltamelas) [(tú|en {COLES}|todas)]${END_ES}`,
    `${PRE_ES}${CAN_ES}(marca|resalta|subraya|señala|destaca) (los|las|todos los|todas las|cada|) ({MARKW}|"{MARKW}") [(en|de|con) {COLES}] [(en este documento|aquí|en la tabla)]${END_ES}`,
    `${PRE_ES}${CAN_ES}(subraya|resalta|marca|señálame|destácame) (los|las) ({K}) y (los|las) ({K}) [(en|de) {COLES}]${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(highlight|underline|mark|strike through|cross out) (all the|all|every|the|each|) ({KEN}) [(in|on|of) (this document|this pdf|this book|all documents|{DOC}|page {N})] [(in|with) {COLEN}]${END_EN}`,
    `${PRE_EN}${CAN_EN}(highlight|underline|mark) (the word|the words|the text|wherever it says|every time it says|) ("{WORDEN}"|{WORDEN}) [(in|on) (this document|this book|all documents|{DOC})] [(in|with) {COLEN}]${END_EN}`,
    `${PRE_EN}(find|look for|search for) (all the|the|every) ({KEN}) and (highlight|underline|mark) them [(in|with) {COLEN}]${END_EN}`,
  ] },
  unmark: { es: [
    `${PRE_ES}${CAN_ES}(quita|quitar|quítame|borra|borrar|bórrame|elimina|eliminar|limpia|deshaz) (las marcas|los subrayados|lo subrayado|lo resaltado|los resaltados|las anotaciones|lo que has marcado|lo que marcaste|todas las marcas|las marcas de bindex|lo marcado|los resaltes) [(de|del|en) (este documento|este pdf|este libro|{DOC}|todo)]${END_ES}`,
    `${PRE_ES}(quítalas|bórralas|elimínalas|quítalos|bórralos)[ (todas|todos|ya)]${END_ES}`,
    `${PRE_ES}(no quiero|sobran) (las marcas|los subrayados|los resaltados)[, (quítalas|bórralas|quítalos)]${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(remove|delete|clear|erase|take off|take away|get rid of) (the marks|the highlights|the underlines|all the marks|all marks|the annotations|what you marked|what you highlighted|the highlighting) [(in|from|on) (this document|this pdf|this book|{DOC})]${END_EN}`,
    `${PRE_EN}(remove them|delete them|take them away|clear them)${END_EN}`,
  ] },
  remind: { es: [
    `${PRE_ES}${CAN_ES}(recuérdame|avísame|apúntame|anótame|ponme un aviso para|ponme un recordatorio para|que no se me olvide|no me dejes olvidar) {TASKES} {DATEES}${END_ES}`,
    `${PRE_ES}${CAN_ES}(recuérdame|avísame) {TASKES} {N} (días|semanas) antes de que (venza|caduque|termine) (el contrato|el seguro|la póliza|el alquiler)${END_ES}`,
    `${PRE_ES}${CAN_ES}(añade|crea|pon|apunta|añádeme|créame|agrega) (una|otra|una nueva|) (tarea|recordatorio|aviso|tarea pendiente) [(para|:)] {TASKES} [{DATEES}]${END_ES}`,
    `${PRE_ES}(tengo que|debo|hay que) {TASKES} {DATEES}[, (recuérdamelo|avísame|apúntalo)]${END_ES}`,
    `${PRE_ES}(nueva tarea|tarea|recordatorio): {TASKES} [{DATEES}]${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(remind me to|alert me to|dont let me forget to|set a reminder to) {TASKEN} {DATEEN}${END_EN}`,
    `${PRE_EN}${CAN_EN}(add|create|make|set up) (a|another|a new) (task|reminder|to do) [(to|:)] {TASKEN} [{DATEEN}]${END_EN}`,
    `${PRE_EN}(new task|task|reminder): {TASKEN} [{DATEEN}]${END_EN}`,
    `${PRE_EN}(i have to|i need to|i must) {TASKEN} {DATEEN}[, (remind me|add it to my tasks)]${END_EN}`,
  ] },
  tasks: { es: [
    `${PRE_ES}(qué tareas tengo|qué tengo pendiente|cuáles son mis tareas|mis tareas|lista de tareas|qué tengo que hacer|muéstrame mis tareas|enséñame las tareas|qué me queda por hacer|tareas pendientes|abre mis tareas|qué avisos tengo)${END_ES}`,
  ], en: [`${PRE_EN}(what tasks do i have|what do i have to do|show my tasks|my tasks|my to do list|what is pending|open my tasks|what reminders do i have|list my tasks)${END_EN}`] },
  remember: { es: [
    `${PRE_ES}(recuerda que|ten en cuenta que|memoriza que|acuérdate de que|guarda en tu memoria que|quédate con que|toma nota de que) {FACTES}${END_ES}`,
  ], en: [`${PRE_EN}(remember that|keep in mind that|note that|bear in mind that|memorise that|take note that) {FACTEN}${END_EN}`] },
  recall: { es: [`${PRE_ES}(qué recuerdas|qué sabes de mí|qué tienes en tu memoria|qué te he dicho|muéstrame tu memoria|qué has memorizado)${END_ES}`],
    en: [`${PRE_EN}(what do you remember|what do you know about me|show your memory|what have i told you|what is in your memory)${END_EN}`] },
  forget: { es: [`${PRE_ES}(olvida|olvídate de|borra de tu memoria|olvida lo de|olvida que) {FACTES}${END_ES}`, `${PRE_ES}(olvídalo todo|olvida todo|borra tu memoria)${END_ES}`],
    en: [`${PRE_EN}(forget|forget about|forget that|remove from your memory) {FACTEN}${END_EN}`, `${PRE_EN}(forget everything|clear your memory)${END_EN}`] },
  compare: { es: [
    `${PRE_ES}${CAN_ES}(compara|comparar|compárame|haz una comparación de|dime las diferencias entre|qué cambia entre|en qué se diferencian|coteja) "{DOC}" (con|y) "{DOC}"${END_ES}`,
    `${PRE_ES}${CAN_ES}(compara|compárame) (este documento|esto) con {DOC}${END_ES}`,
    `${PRE_ES}(diferencias entre|qué ha cambiado entre) (el contrato de 2025 y el de 2026|las dos versiones|{DOC} y {DOC})${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(compare|diff|contrast) "{DOC}" (with|and|to) "{DOC}"${END_EN}`,
    `${PRE_EN}(what changed between|whats different between|differences between) {DOC} and {DOC}${END_EN}`,
  ] },
  quiz: { es: [
    `${PRE_ES}${CAN_ES}(hazme|haz|crea|créame|genera|prepara|prepárame|dame|ponme) (un test|un examen|preguntas|{NW} preguntas|{N} preguntas|un cuestionario|un simulacro|tarjetas para estudiar|flashcards) [(de|sobre|del|para estudiar) (este documento|este libro|{TOPICES}|los apuntes|el tema|todo)]${END_ES}`,
    `${PRE_ES}(ponme a prueba|examíname|pregúntame|hazme preguntas) [(de|sobre) ({TOPICES}|este libro|los apuntes)]${END_ES}`,
    `${PRE_ES}(quiero|necesito) (estudiar|repasar|un test de|preguntas de) ({TOPICES}|este libro|los apuntes) [con preguntas]${END_ES}`,
  ], en: [
    `${PRE_EN}${CAN_EN}(make|create|give me|generate|prepare) (a quiz|a test|{NWE} questions|{N} questions|flashcards|an exam|practice questions) [(on|about|from|of) (this document|this book|{TOPICEN}|my notes|everything)]${END_EN}`,
    `${PRE_EN}(quiz me|test me|ask me questions) [(on|about) ({TOPICEN}|this book|my notes)]${END_EN}`,
  ] },
  ask: { es: [
    `${PRE_ES}¿(qué|que) (dice|pone|pone en|dicen) (la portada|el índice|la página {N}|el contrato|la póliza|la factura {N}|este documento|la cláusula {N}|el sello|la marca de agua|la nota)( sobre (las mascotas|el pago|la fianza|el plazo)|)?`,
    `${PRE_ES}¿(cuándo|cuando) (vence|caduca|termina|se renueva|hay que pagar|se firmó) (el seguro|el contrato|la póliza|el alquiler|la factura|la garantía)( del coche| de la casa|)?`,
    `${PRE_ES}¿(cuánto|cuanto) (cuesta|vale|es|sale|pago de|suma|hay que pagar por) (la limpieza|el alquiler|el seguro|la factura {N}|el total|todo|el presupuesto|la obra)?`,
    `${PRE_ES}¿(quién|quien) (firma|firmó|es el cliente de|es el casero de|paga|envió) (el contrato|la factura|la póliza|esto|este documento)?`,
    `${PRE_ES}¿(dónde|donde|en qué página) (está|aparece|sale|pone) (el índice|la portada|la firma|el total|la cláusula de rescisión|el importe|la fecha de vencimiento|mi nombre)?`,
    `${PRE_ES}¿(cuántas|cuantas) (facturas|fechas|marcas|cláusulas|veces sale {WORDES}) (tiene|hay en|tengo en) (este documento|este libro|{BOOK}|la biblioteca|el contrato)?`,
    `${PRE_ES}¿(qué|cuál) (color|marca|modelo) (tiene|es|pone) (el coche|la póliza|el libro)( en la póliza|)?`,
    `${PRE_ES}(resume|resúmeme|resumen de|haz un resumen de|dame un resumen de|de qué va|explícame|explica) (este documento|este libro|el contrato|{DOC}|la página {N}|todo)${END_ES}`,
    `${PRE_ES}(busca|búscame|encuentra|encuéntrame|localiza|dónde está) (las facturas de marzo|el contrato de alquiler|la póliza|los documentos de {BOOK}|algo sobre el IVA|la palabra {WORDES}|{WORDES})${END_ES}`,
    `${PRE_ES}(dame|dime|muéstrame|enséñame|saca|sácame|lista|lístame|quiero ver) (todas las fechas|las fechas de vencimiento|todos los importes|los importes|los totales|los correos|los teléfonos|las cantidades|los nombres de los clientes|las fechas)( de este libro| de {BOOK}| de todos los documentos|)${END_ES}`,
    `${PRE_ES}(haz|hazme|genera|crea|prepara|dame) (un informe|un listado|una tabla|un reporte) (de|con) (las fechas|los importes|los gastos|las facturas|los vencimientos|los clientes|todo)${END_ES}`,
    `${PRE_ES}(traduce|tradúceme|tradúcelo) (esto|este documento|la página {N}|el contrato) al (inglés|español|francés)${END_ES}`,
    `${PRE_ES}¿(hay|existe|tengo) (alguna|algún) (cláusula|factura|documento|fecha|pago) (de|sobre|con|que) (penalización|marzo|el IVA|vencimiento|pendiente|mascotas)?`,
    `${PRE_ES}(qué|cuáles) (son|fueron) (los gastos|las fechas|los pagos|las conclusiones|los riesgos|las obligaciones) (de|del|en) (este documento|este libro|el contrato|octubre|{DOC})${END_ES}`,
    `${PRE_ES}(el total|la suma|la media) de (las facturas|los gastos|los importes)( de {BOOK}| de este libro|)${END_ES}`,
    `${PRE_ES}¿(es|está) (válido|vigente|caducado|firmado) (el contrato|el seguro|este documento)?`,
    `${PRE_ES}(y|e) (la|el) (del coche|de la casa|de marzo|otra)?`,
    `${PRE_ES}(facturas|contratos|importes|fechas) (de|del) ({BOOK}|2025|marzo|este libro)${END_ES}`,
    `${PRE_ES}(necesito|quiero) (saber|ver|conocer) (cuándo vence el seguro|el total de las facturas|quién firmó el contrato|qué dice la cláusula {N}|lo que pone en la portada)${END_ES}`,
    `${PRE_ES}¿(me puedes decir|me dices|sabes|puedes decirme|podrías decirme|me podrías decir|me explicas) (cuándo vence|qué dice|cuánto es|dónde está|quién firmó|qué pone en|cuál es) {THINGES}?`,
    `${PRE_ES}¿(qué|que) (dice|pone|hay|sale) (sobre|de|acerca de|respecto a|en) {THINGES}( en este documento| en el contrato| en {BOOK}|)?`,
    `${PRE_ES}¿(hay|tengo|existe|aparece|sale) (algo|algún dato|alguna mención|información) (sobre|de) {THINGES}?`,
    `${PRE_ES}{THINGES}( del contrato| de la póliza| de la factura| de este documento|)?`,
    `${PRE_ES}(explícame|explica|aclárame|qué significa|qué quiere decir|interprétame) {THINGES}( del contrato| de este documento|)${END_ES}`,
    `${PRE_ES}¿(qué|que) (he|has|hemos) (subrayado|marcado|resaltado|puesto|hecho|añadido) (en este documento|hoy|aquí|en el libro|)?`,
    `${PRE_ES}¿(qué|cuántas|cuáles) (marcas|notas|anotaciones|subrayados) (hay|tiene|tengo) (en este documento|aquí|en el libro)?`,
    `${PRE_ES}¿(qué|que) (hay|pone|sale|dice) en la (página|hoja) {N}?`,
    `${PRE_ES}(quiero|necesito) (ver|saber|consultar|mirar) (las fechas de pago|los importes|el total|lo que dice {THINGES}|las condiciones|los plazos)${END_ES}`,
    `${PRE_ES}¿(cuál|cual) es (el nombre del cliente|el título del documento|el color del coche|la marca del coche|la última página|la primera fecha|el total|el importe)?`,
    `${PRE_ES}¿(está|esta) (firmado|pagado|vigente|caducado|revisado) (el contrato|la factura|el seguro|esto)?`,
    `${PRE_ES}¿(puedes|podrías) (buscar|encontrar|decirme|mirar) {THINGES}?`,
    `${PRE_ES}¿(qué|cuál|cuánto|cuándo|quién|de qué) (color|marca|importe|fecha|nombre|precio|modelo) (tiene|es|pone|sale) {THINGES} (según|en) (la póliza|el contrato|{DOC}|{BOOK}|la factura)?`,
    `${PRE_ES}(lista|lístame|dame|enséñame|quiero) (los|las|todos los|todas las) (clientes|proveedores|facturas|contratos|pagos|gastos) (de|en|del) (Madrid|marzo|2025|{BOOK}|este libro)${END_ES}`,
    `${PRE_ES}¿(qué|cuántos|cuáles) (clientes|proveedores|documentos|contratos) (hay|tengo) en {BOOK}?`,
    `${PRE_ES}según {DOC}, ¿(cuándo vence|cuánto es|qué dice) {THINGES}?`,
    `${PRE_ES}¿(qué|que) tengo que (hacer|pagar|presentar|firmar|entregar) (con|según|para|por) {THINGES}( según la cláusula {N}| del contrato|)?`,
    `${PRE_ES}(todas las|todos los|las|los) (facturas|contratos|recibos|gastos|pagos|fechas|importes|nóminas|pólizas) (de|del|en) (2026|2025|marzo|octubre|{BOOK}|este libro|la obra)${END_ES}`,
    `${PRE_ES}(informe|listado|tabla|reporte|lista|resumen) de (vencimientos|fechas|importes|gastos|facturas|clientes|pagos|contactos)( de {BOOK}| de este libro| de 2026|)${END_ES}`,
  ], en: [
    `${PRE_EN}what does (the cover|the contents page|page {N}|the contract|the policy|invoice {N}|this document|clause {N}|the stamp|the note) say( about (pets|payment|the deposit)|)?`,
    `${PRE_EN}when (does|did) (the insurance|the contract|the policy|the lease|the warranty) (expire|end|renew|start)?`,
    `${PRE_EN}how much (is|does|was) (the cleaning|the rent|the insurance|invoice {N}|the total|the budget)( cost|)?`,
    `${PRE_EN}who (signed|pays|is the client in|sent) (the contract|the invoice|this document)?`,
    `${PRE_EN}where (is|does it say|can i find) (the contents page|the cover|the signature|the total|the termination clause)?`,
    `${PRE_EN}how many (invoices|dates|marks|clauses|times it says {WORDEN}) (does this document have|are in this book|do i have|are there)?`,
    `${PRE_EN}(summarise|summarize|sum up|give me a summary of|explain) (this document|this book|the contract|{DOC}|page {N})${END_EN}`,
    `${PRE_EN}(find|search for|look for|where is) (the invoices from march|the lease|the policy|anything about VAT|the word {WORDEN})${END_EN}`,
    `${PRE_EN}(give me|show me|list|tell me) (all the dates|the expiry dates|all the amounts|the totals|the emails|the phone numbers)( in this book| in {BOOK}|)${END_EN}`,
    `${PRE_EN}(make|create|give me|generate) (a report|a list|a table) (of|with) (the dates|the amounts|the expenses|the invoices|the deadlines)${END_EN}`,
    `${PRE_EN}(translate) (this|this document|page {N}) (into|to) (spanish|english|french)${END_EN}`,
    `${PRE_EN}is there (a|any) (clause|invoice|document|payment) (about|on|with) (penalties|march|VAT|pets)?`,
    `${PRE_EN}(and|what about) (the car one|the house one|march|the other one)?`,
    `${PRE_EN}(can you tell me|could you tell me|do you know|tell me) (when|what|where|how much|who) (is|does|did) {THINGEN}( say| expire| cost| signed|)?`,
    `${PRE_EN}what does it say about {THINGEN}( in this document| in the contract|)?`,
    `${PRE_EN}(is there|do i have) anything (about|on) {THINGEN}?`,
    `${PRE_EN}(explain|what does it mean|clarify) {THINGEN}${END_EN}`,
    `${PRE_EN}what (have i|did i) (highlighted|marked|underlined|added)( in this document| today|)?`,
    `${PRE_EN}(whats|what is) on page {N}?`,
    `${PRE_EN}(i want to|i need to) (see|know|check) (the payment dates|the amounts|the total|the conditions)${END_EN}`,
    `${PRE_EN}{THINGEN}?`,
    `${PRE_EN}(what|which|how much|when) (colour|color|brand|amount|date|name) (is|does) {THINGEN} (in|according to) (the policy|the contract|{DOC}|{BOOK})?`,
    `${PRE_EN}(list|show me|give me) (all the|the) (clients|suppliers|invoices|payments) (from|in|of) (London|march|2025|{BOOK})${END_EN}`,
  ] },
};
// the things that can be marked, said in many ways
L.K = ["fechas", "fechas de vencimiento", "vencimientos", "plazos", "días", "importes", "cantidades", "precios", "euros", "cifras", "totales", "correos", "emails", "correos electrónicos", "teléfonos", "móviles", "ibans", "cuentas bancarias", "porcentajes", "fechas importantes"];
L.KEN = ["dates", "due dates", "deadlines", "amounts", "prices", "figures", "totals", "emails", "email addresses", "phone numbers", "ibans", "bank accounts", "percentages"];

// ---- the usual mistakes
const NEAR = { a: "qs", b: "vn", c: "xv", d: "sf", e: "wr", f: "dg", g: "fh", h: "gj", i: "uo", j: "hk", k: "jl", l: "k", m: "n", n: "mb", o: "ip", p: "o", q: "w", r: "et", s: "ad", t: "ry", u: "yi", v: "cb", w: "qe", x: "zc", y: "tu", z: "x" };
const SOUND = [["ll", "y"], ["y", "ll"], ["v", "b"], ["b", "v"], ["ce", "se"], ["ci", "si"], ["z", "s"], ["s", "z"], ["h", ""], ["qu", "k"], ["gu", "g"], ["rr", "r"]];
const stripAccents = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export function noisy(text, r, level = 1) {
  let words = text.split(" ");
  words = words.map(w => {
    if (w.length < 4 || /^["{]/.test(w) || r() > 0.14 * level) return w;
    const k = rnd(r, 6), i = 1 + rnd(r, w.length - 2);
    if (k === 0) return w.slice(0, i) + w.slice(i + 1);                                   // a letter missing
    if (k === 1) return w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2);                 // two letters swapped
    if (k === 2) return w.slice(0, i) + w[i] + w.slice(i);                                // a letter twice
    if (k === 3) { const n = NEAR[w[i]]; return n ? w.slice(0, i) + n[rnd(r, n.length)] + w.slice(i + 1) : w; }   // the key next to it
    if (k === 4) { for (const [a, b] of SOUND) if (w.includes(a) && r() < 0.6) return w.replace(a, b); return w; }   // as it sounds
    return stripAccents(w);
  });
  let t = words.join(" ");
  if (r() < 0.3 * level) t = stripAccents(t);
  if (r() < 0.15) t = t.toUpperCase();
  else if (r() < 0.4) t = t.charAt(0).toUpperCase() + t.slice(1);
  if (r() < 0.3) t = t.replace(/[¿?¡!.,]/g, "");
  return t.replace(/\s+/g, " ").trim();
}

export function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return (s >>> 0) / 4294967296; }; }

// a request with its meaning and the context it is asked in (what is open)
export function sample(r, { noise = 1, intents = null } = {}) {
  const names = intents || Object.keys(T);
  // questions are most of what people ask: more of them to learn from
  const intent = !intents && r() < 0.22 ? "ask" : !intents && r() < 0.06 ? "mark" : names[rnd(r, names.length)];
  // Spanish and English most, then French, German, Italian and Portuguese
  const x = r(), lang = x < 0.42 ? "es" : x < 0.66 ? "en" : x < 0.75 ? "fr" : x < 0.84 ? "de" : x < 0.92 ? "it" : "pt";
  const list = (T[intent][lang] || (T_MULTI[intent] && T_MULTI[intent][lang]) || T[intent].es);
  let text = expand(list[rnd(r, list.length)], r).replace(/\s+/g, " ").replace(/\s+([?.!,])/g, "$1").trim();
  text = text.replace(/^¿?\s*/, (m) => m).replace(/^(.*)$/, (s) => (s.includes("?") && !s.includes("¿") && lang === "es" && r() < 0.5 ? "¿" + s : s));
  // "¿cómo puedo ...?", "how do I ...?": a question about how to do the same thing (it means the same)
  if (intent !== "ask" && !["tasks", "recall", "stats", "remember", "forget"].includes(intent) && r() < 0.07) {
    const HOW = { es: ["¿cómo puedo ", "¿cómo se puede ", "¿cómo hago para "], en: ["how do i ", "how can i ", "how to "], fr: ["comment puis-je ", "comment faire pour "], de: ["wie kann ich "], it: ["come posso ", "come si fa a "], pt: ["como posso ", "como faço para "] }[lang];
    text = HOW[rnd(r, HOW.length)] + text.replace(/^[¿¡]/, "").replace(/^(por favor|please|oye|bindex,|venga|vale,|porfa|no,|no\.|ahora|bueno,|a ver,|hola,|hey|ok|now|hi,|so|puedes|podrías|me puedes|me podrías|can you|could you|would you|quiero que|necesito que|i want you to|i need you to)\s+/i, "").replace(/[.!]?$/, "?");
  }
  if (noise) text = noisy(text, r, noise);
  const docOpen = r() < 0.6, bookOpen = docOpen || r() < 0.5;
  return { text, intent, lang, ctx: { docOpen, bookOpen, files: FILES, books: BOOKS } };
}
export const TEMPLATES = T;
