// What the words of a request mean, for Bindex to understand any way of asking (Spanish and English, with the usual
// mistakes). Each concept: whole words (a pattern over one folded word), phrases of several words, and the plain
// words used to put right a word written wrong ("subrallar" -> "subrayar", "portda" -> "portada").
// Words are folded: no accents, small letters. French, German, Italian and Portuguese: lex-multi.js, merged below.
import { MULTI, MULTI_NUM, MULTI_ORD } from "./lex-multi.js";

export const CONCEPTS = {
  // ---- what to do
  A_CREATE: { re: /^(hago|genero|preparo|crea(r|me|la|lo|las|los|melo|mela|mos)?|creame|creamela|hacer|haz(me|la|las|los|melo|mela|meuna|meun)?|hagas|haga|hagamos|genera(r|me|la|lo)?|prepara(r|me|la|lo)?|elabora(r|me)?|disena(r|me)?|monta(r|me)?|construye|fabrica|confecciona(r|me)?|make|makes|making|create|creates|creating|generate|build|design|produce|prepare|craft)$/,
    words: ["crear", "crea", "creame", "hacer", "haz", "hazme", "genera", "prepara", "elabora", "disena", "make", "create", "generate", "build", "design", "prepare"] },
  A_WANT: { re: /^(quiero|quisiera|queria|necesito|necesitaria|deseo|want|wants|need|needs|wanna)$/, phrases: ["me gustaria", "me gustaria que", "id like", "i would like", "would like", "me hace falta", "hace falta"],
    words: ["quiero", "necesito", "quisiera", "want", "need"] },
  A_ADD: { re: /^(anado|agrego|inserto|meto|pongo|coloco|anad\w{0,7}|agreg\w{0,7}|insert\w{0,6}|meter?|mete(me|la|lo|las|los|le)?|pon(er|me|le|la|lo|las|los|les|ga|gas|gan|melo|mela|selo|sela|edme)?|pongas|ponga|pongan|coloca(r|me|la|lo|le)?|incluy\w{0,4}|inclu(ir|ye|yeme)|incorpora\w{0,4}|adjunta\w{0,4}|add|adds|adding|insert|inserts|put|puts|append|include|attach|place|stick)$/,
    words: ["anade", "anadir", "agrega", "inserta", "mete", "pon", "ponme", "coloca", "incluye", "incorpora", "add", "insert", "put", "append", "include", "attach"] },
  A_REMOVE: { re: /^(quito|borro|elimino|fuera|sobra|sobran|sobrante|repetida|duplicada|quit(a|ar|ame|ala|alo|alas|alos|ale|ales|amelas|amelos|amelo|en|es|emos)|borr(a|ar|ame|ala|alo|alas|alos|en|es|amelas|amelos)|elimin(a|ar|ame|ala|alo|alas|alos|en|es)|suprim\w{0,5}|limpia(r|me)?|deshazte|remove|removes|removing|delete|deletes|deleting|erase|clear|wipe|drop|strip|unmark|unhighlight)$/,
    phrases: ["take out", "take away", "take off", "get rid of", "get rid", "saca fuera", "fuera de", "de mas", "esta de mas", "no quiero", "no necesito", "no hace falta", "is not needed", "not needed", "has to go", "is extra", "should go", "dont want", "dont need"],
    words: ["quita", "quitar", "quitalas", "borra", "borrar", "elimina", "eliminar", "suprime", "remove", "delete", "erase", "clear"] },
  A_HL: { re: /^(resalto|destaco|resalt\w{0,8}|destac(a|ar|ame|ala|alo|alas|alos|amelas|amelos|amelo)|ilumin\w{0,6}|fosforit\w{0,3}|highlight\w{0,3}|hilite|hightlight\w{0,2}|highlite\w{0,1}|hilight\w{0,3}|higlight\w{0,3}|highligth\w{0,1}|higligh\w{0,2}|hihglight)$/,
    words: ["resalta", "resaltar", "resaltalas", "destaca", "ilumina", "highlight"] },
  A_UL: { re: /^(subrayo|subray\w{0,8}|underline\w{0,2}|underscor\w{0,3})$/, words: ["subraya", "subrayar", "subrayalas", "underline"] },
  A_STRIKE: { re: /^(tach(a|ar|ame|ala|alo|alas|alos|en|amelas)|strike\w{0,3}|strikethrough)$/, phrases: ["cross out", "cross off", "cross through", "strike through", "raya encima"],
    words: ["tacha", "tachar", "strike"] },
  A_MARK: { re: /^(marco|senalo|marc(a|ar|ame|ala|alo|alas|alos|amelas|amelos|amelo|ale|ales|ad\w{0,3}|en|es|alas)|senal(a|ar|ame|ala|alo|alas|alos|amelas|amelos)|mark|marks|marking|tag)$/,
    words: ["marca", "marcar", "marcalas", "senala", "mark"] },
  A_ROTATE: { re: /^(giro|roto|volteo|enderezo|torcid[oa]s?|girad[oa]s?|tumbad[oa]s?|sideways|rotated|tilted|gir(a|ar|ame|ala|alo|alas|alos|amela|amelo|en|es)|rot(a|ar|ala|alo|alas|alos|ame|en|es)|volte(a|ar|ala|alo|alas|alos|ame)|endereza(r|la|lo|las|los|me)?|rotate\w{0,2}|turn|turns|flip|straighten)$/,
    phrases: ["da la vuelta", "dale la vuelta", "dale vuelta", "de lado", "pon derecha", "ponla derecha", "ponlas derechas", "upside down", "the right way up", "right way up", "al reves", "boca abajo", "del reves", "wrong way", "the wrong way round", "on its side"],
    words: ["gira", "girar", "rota", "rotar", "voltea", "endereza", "rotate", "turn", "flip"] },
  A_SORT: { re: /^(ordeno|organizo|clasifico|orden(a|ar|ame|alos|alas|alo|ala|en|es|emos)|organiz\w{0,6}|clasific\w{0,6}|sort\w{0,3}|arrange\w{0,2}|organi[sz]e\w{0,1}|reorder)$/, phrases: ["put in order", "pon en orden", "ponlos en orden", "order the", "order my", "order these", "order all", "in order by", "in order of", "in alphabetical order", "en orden alfabetico", "por orden alfabetico", "por orden de", "en orden de", "alfabeticamente", "alphabetically"],
    words: ["ordena", "ordenar", "organiza", "clasifica", "sort", "arrange", "organise", "organize"] },
  A_MOVE: { re: /^(muevo|llevo|traslado|muev(e|as|elo|ela|elos|elas|eme)|mover|mueve|llev(a|ar|alo|ala|alos|alas|ame)|pas(alo|ala|alos|alas|amelo)|trasl\w{0,6}|traslada|move|moves|moving|transfer|relocate|shift)$/,
    phrases: ["pasa a", "pasar a", "pasa al", "manda al libro", "manda a la carpeta", "mandalo al", "mandalo a la", "put it in", "put this in", "put it into", "put them in", "va en", "va al", "va a la carpeta", "va dentro de", "tiene que ir en", "debe ir en", "deberia ir en", "goes in", "goes into", "belongs in", "should go in", "should be in"],
    words: ["mueve", "mover", "lleva", "traslada", "move", "transfer"] },
  A_RENAME: { re: /^(renombro|renombr\w{0,6}|rename\w{0,2}|retitle|llamalo|llamala|llamale)$/, phrases: ["cambia el nombre", "cambiale el nombre", "cambiar el nombre", "cambia de nombre", "cambia su nombre", "ponle de nombre", "ponle nombre", "ponle el nombre", "ponle por nombre", "que se llame", "change the name", "change its name", "call it", "name it", "give it the name", "call this", "call the document", "call the file", "call the book", "name this", "name the document", "name the file"],
    words: ["renombra", "renombrar", "rename"] },
  A_CHANGE: { re: /^(cambi(a|ar|ame|ala|alo|alas|alos|ale|en|es)|modific\w{0,6}|change\w{0,2}|modify|switch|edit|edita\w{0,3}|convierte|convertir|convert)$/, words: ["cambia", "cambiar", "modifica", "change", "modify", "edit", "convierte"] },
  A_PAINT: { re: /^(pint(a|ar|alo|ala|ame)|colore(a|ar|alo|ala)|tine|tinelo|paint|tint)$/, words: ["pinta", "colorea", "paint"] },
  A_OPEN: { re: /^(abro|abr(e|ir|eme|elo|ela|as|a|emelo|emela)|muestr(a|ame|amelo|amela|alo|ala)|ensen(a|ame|amelo|amela)|visualiza\w{0,3}|open|opens|show|display|view|pull up)$/, phrases: ["pull up", "bring up", "saca en pantalla"],
    words: ["abre", "abrir", "abreme", "muestra", "muestrame", "ensename", "open", "show", "display"] },
  A_GOTO: { re: /^(llevame|saltar?|salta|navega|vete|scroll)$/, phrases: ["ve a", "vete a", "ir a", "vamos a", "salta a", "baja a", "sube a", "llevame a", "go to", "jump to", "take me to", "skip to", "scroll to", "move to page", "turn to"],
    words: ["llevame", "salta", "vete"] },
  A_MERGE: { re: /^(junto|combino|fusiono|un(e|ir|elos|elas|amos|ame|emelos|emelas)|junt(a|ar|alos|alas|ame|amelos)|combin(a|ar|alos|alas|ame)|fusion(a|ar|alos|alas|ame)|agrup(a|ar|alos|alas)|concaten\w{0,5}|merge\w{0,2}|combine\w{0,2}|join|joins|unify|concatenate)$/, phrases: ["put together", "todo junto", "en uno solo", "en un solo"],
    words: ["une", "unir", "junta", "juntar", "combina", "fusiona", "agrupa", "merge", "combine", "join"] },
  A_SPLIT: { re: /^(divido|separo|parto|divid(e|ir|elo|ela|emelo)|separ(a|ar|alo|ala|alas|alos|ame)|parte(lo|la|melo)|partir|trocea\w{0,3}|split\w{0,3}|separate|separately|break up)$/, phrases: ["una por pagina", "un pdf por pagina", "cada pagina en un pdf", "one per page", "a pdf per page", "each page", "por separado", "una a una", "hoja por hoja", "pagina por pagina", "page by page", "one by one", "cada hoja", "cada pagina", "en archivos distintos", "in separate files"],
    words: ["divide", "dividir", "separa", "separar", "trocea", "split", "separate"] },
  A_EXTRACT: { re: /^(extraigo|saco|exporto|extra(e|er|eme|elo|ela|elas|elos)|sac(a|ar|ame|alo|ala|alas|alos|amelas|amelos|amelo)|export(a|ar|ame|alo|ala|alas|alos)|extract\w{0,3}|export\w{0,2}|pull)$/, phrases: ["pull out", "copia aparte", "en un pdf aparte", "en otro pdf", "in a new pdf", "as a new pdf", "as a separate pdf", "save pages", "guarda las paginas", "guardame las paginas"],
    words: ["extrae", "extraer", "saca", "sacar", "exporta", "extract", "export"] },
  A_COMPRESS: { re: /^(comprimo|reduzco|comprim(e|ir|elo|ela|emelo)|compres\w{0,4}|reduc(e|ir|elo|ela|emelo)|aligera\w{0,3}|compacta\w{0,3}|optimiz\w{0,4}|compress\w{0,3}|shrink\w{0,3}|minify|lighter)$/, phrases: ["mas pequeno", "mas pequena", "mas ligero", "mas ligera", "menos pesado", "menos peso", "pese menos", "ocupe menos", "make smaller", "make it smaller", "smaller", "smaller size", "reduce size", "reduce the size", "file size", "es enorme", "pesa mucho", "pesa demasiado", "es muy grande", "ocupa mucho", "ocupa muchisimo", "demasiado grande", "too big", "too large", "is huge", "too heavy", "no me deja mandarlo", "no me deja enviarlo", "no me deja subirlo", "wont let me send it"],
    words: ["comprime", "comprimir", "reduce", "reducir", "aligera", "optimiza", "compress", "shrink"] },
  A_SHARE: { re: /^(comparto|envio|mando|compart(e|ir|elo|ela|emelo)|envi(a|ar|alo|ala|ame|amelo|amela|es|alos|alas)|mand(a|ar|alo|ala|amelo|amela|alos|alas)|share\w{0,2}|send\w{0,2}|forward|email|mail)$/, phrases: ["por correo", "por email", "por whatsapp", "by email", "via email"],
    words: ["comparte", "compartir", "envia", "enviar", "manda", "share", "send", "forward"] },
  A_REMIND: { re: /^(recuerdame\w{0,3}|recordarme|avisame\w{0,3}|avisarme|notificame|alertame|remind\w{0,2}|alert|notify|apuntame|anotame|apuntamelo|anotamelo)$/, phrases: ["no me dejes olvidar", "que no se me olvide", "que no me olvide", "dont let me forget", "do not let me forget", "set a reminder", "set reminder", "ponme un aviso", "pon un aviso", "ponme una alarma", "toma nota de que tengo que", "tengo que acordarme"],
    words: ["recuerdame", "avisame", "remind", "alert", "apuntame", "anotame"] },
  A_REMEMBER: { re: /^(recuerda|recordad|memoriza\w{0,3}|remember|memori[sz]e|acuerdate)$/, phrases: ["ten en cuenta", "tenlo en cuenta", "guarda en tu memoria", "guardalo en tu memoria", "keep in mind", "take note that", "bear in mind", "note that", "quedate con"],
    words: ["recuerda", "memoriza", "remember", "acuerdate"] },
  A_FORGET: { re: /^(olvid(a|ar|alo|ala|ate|es|emos)|forget\w{0,3})$/, words: ["olvida", "olvidar", "forget"] },
  A_COMPARE: { re: /^(compar(a|ar|ame|alos|alas|acion|aciones)|contrast\w{0,4}|diff|difference|differences|diferencia\w{0,2}|cotej\w{0,4}|compare\w{0,1}|comparison)$/, phrases: ["en que se diferencian", "que cambia entre", "que ha cambiado entre", "what changed between", "whats different between", "what is different"],
    words: ["compara", "comparar", "diferencias", "compare", "differences"] },
  A_QUIZ: { re: /^(examiname|examinarme|preguntame|evaluame|testeame|quiz|quizz|quizme)$/, phrases: ["ponme a prueba", "pon a prueba", "test me", "quiz me", "examine me", "ask me questions", "hazme preguntas", "preguntas para estudiar", "para estudiar", "to study", "para repasar", "to revise", "to review"],
    words: ["examiname", "preguntame", "quiz"] },
  A_SUMMARY: { re: /^(resum(e|ir|eme|elo|ela|en|amos)|resumen|resumenes|sintetiz\w{0,4}|summar\w{0,6}|recap|tldr)$/, phrases: ["sum up", "en pocas palabras", "in a nutshell", "de que va", "de que trata", "what is it about"],
    words: ["resume", "resumen", "resumir", "summary", "summarise", "summarize"] },
  A_FIND: { re: /^(busc(a|ar|ame|alo|ala|alas|alos|amelo|amelas)|encuentr(a|ame|alo|ala|alas|alos)|encontrar|localiz\w{0,5}|find\w{0,3}|search\w{0,3}|look|locate|where|donde)$/, phrases: ["look for", "look up"],
    words: ["busca", "buscar", "encuentra", "localiza", "find", "search", "locate"] },
  A_GIVE: { re: /^(dame|dime|damelas|damelos|dimelo|pasame|give|tell|list|lista|listame|enumera)$/, phrases: ["give me", "tell me", "list me"], words: ["dame", "dime", "give", "tell", "list", "lista"] },
  A_REPORT: { re: /^(informe|informes|reporte|reportes|listado|report|reports|tabla|table|spreadsheet|hoja de calculo)$/, words: ["informe", "reporte", "listado", "report", "tabla", "table"] },
  A_PRINT: { re: /^(imprimo|imprim(e|ir|elo|ela|emelo|amos)|print\w{0,3})$/, words: ["imprime", "imprimir", "print"] },
  A_SIGN: { re: /^(firmo|firm(a|ar|alo|ala|ame|emos|amelo)|sign|signs|signing)$/, words: ["firma", "firmar", "sign"] },
  A_SCAN: { re: /^(escaneo|escane(a|ar|o|ame)|escanear|digitaliz\w{0,5}|scan\w{0,3})$/, words: ["escanea", "escanear", "digitaliza", "scan"] },
  A_WRITE: { re: /^(escribo|redacto|escrib(e|ir|eme|elo|ela|amos)|redact(a|ar|ame|alo|ala)|write\w{0,2}|draft\w{0,2}|compose)$/, words: ["escribe", "escribir", "redacta", "write", "draft"] },
  A_TRANSLATE: { re: /^(traduzco|traduc(e|ir|eme|elo|ela|elas)|traducelo|translat\w{0,4})$/, words: ["traduce", "traducir", "translate"] },
  A_UNDO: { re: /^(deshago|deshaz\w{0,3}|deshacer|undo)$/, phrases: ["vuelve atras", "marcha atras", "como estaba", "como antes", "como lo tenia", "como era", "as it was", "as before", "the way it was", "go back to how it was"], words: ["deshaz", "deshacer", "undo"] },
  A_RECALL: { re: /^(recuerdas|acuerdas|memorizado|memorizaste|memorised|memorized)$/, phrases: ["sabes de mi", "te he dicho", "te dije", "know about me", "do you remember", "you remember", "told you", "in your memory", "en tu memoria", "tu memoria", "your memory"], words: ["recuerdas"] },
  A_EXPLAIN: { re: /^(explic(a|ame|amelo|ar|ale)|aclar(a|ame|amelo)|interpret(a|ame|ar)|significa|significan|explain\w{0,2}|clarify|mean|means|meaning|decir|decirme|dices|say|says|said|pone|dice|dicen|tell)$/, phrases: ["que significa", "what does it mean", "what is meant", "que quiere decir", "what is on", "whats on", "que hay en", "que pone", "que dice"], words: ["explica", "explicame", "aclara", "explain", "significa"] },
  A_SEE: { re: /^(ver|verla|verlo|verlas|verlos|mirar|mira|consultar|consulta|saber|conocer|see|know|check|checking|revisar)$/, phrases: ["quiero ver", "quiero saber", "necesito saber", "i want to know", "i need to know", "echa un vistazo", "have a look", "take a look"], words: ["ver", "mirar", "consultar", "saber", "see", "know"] },
  A_EDITTEXT: { re: /^(corrig(e|ir|elo|ela)|reescrib(e|ir|elo)|retoca\w{0,3}|replace|reword|rewrite|correct|fix)$/, phrases: ["cambia el texto", "cambiar el texto", "cambia la frase", "cambia el parrafo", "cambia la palabra", "cambia lo que pone", "cambia lo que dice", "edita el texto", "editar el texto", "modifica el texto", "change the text", "change the words", "edit the text", "change the wording", "edit the pdf text", "sustituye", "reemplaza", "pon en vez de", "en lugar de"], words: ["corrige", "reescribe", "replace", "rewrite", "correct"] },
  A_JOT: { re: /^(apunta|anota|apuntar|anotar|jot|write down)$/, phrases: ["toma nota", "take a note", "write down"], words: ["apunta", "anota"] },
  A_STAMP: { re: /^(sell(a|ar|alo|ala|alas|alos|ame)|estamp(a|ar|alo|ala)|stamp(ed)?)$/, words: ["sella", "sellar", "estampa", "stamp"] },
  A_DO: { re: /^(hazlo|hazla|hazlos|hazlas|hacerlo|do)$/, phrases: ["do it", "hazlo tu", "do that", "hazlo ya"], words: ["hazlo"] },

  // ---- on what
  O_COVER: { re: /^(tapa|tapas|portada\w{0,2}|caratula\w{0,2}|cubierta\w{0,1}|cover|covers|frontispicio|portadilla)$/, phrases: ["pagina de titulo", "pagina del titulo", "pagina de portada", "hoja de portada", "hoja de presentacion", "pagina de presentacion", "hoja con el titulo", "pagina con el titulo", "hoja con el nombre", "pagina con el nombre", "hoja delante con", "primera hoja con", "primera pagina con", "page with the title", "sheet with the name", "page with the name", "title page", "front page", "front sheet", "cover page", "cover sheet", "first page with the title"],
    words: ["portada", "caratula", "cubierta", "cover"] },
  O_CONTENTS: { re: /^(indice|indices|sumario|contenidos|toc|contents|index)$/, phrases: ["tabla de contenidos", "tabla de contenido", "table of contents", "contents page", "index page", "lista de documentos", "list of documents", "lista de contenidos"],
    words: ["indice", "sumario", "contenidos", "contents"] },
  O_PAGE: { re: /^(pagina\w{0,2}|paginas|pag|pags|hoja|hojas|folio|folios|carilla\w{0,1}|page|pages|pg|pp|sheet|sheets)$/, words: ["pagina", "paginas", "hoja", "hojas", "page", "pages", "sheet"] },
  O_BLANK: { re: /^(blanco|blanca|blancas|blancos|vacia|vacias|vacio|vacios|blank|empty)$/, phrases: ["en blanco", "sin nada", "sin escribir"], words: ["blanco", "blanca", "vacia", "blank", "empty"] },
  O_NEW: { re: /^(nuev(o|a|os|as)|otra|otro|otras|otros|new|another|extra|adicional\w{0,2})$/, words: ["nuevo", "nueva", "otra", "new", "another"] },
  O_DOC: { re: /^(documento|documentos|doc|docs|archivo|archivos|fichero|ficheros|pdf|pdfs|file|files|document|documents|escrito)$/, phrases: ["the scan", "this scan", "el escaneo", "este escaneo", "the scanned page", "la hoja escaneada", "el escaneado"], words: ["documento", "archivo", "fichero", "pdf", "file", "document"] },
  O_BOOK: { re: /^(libro|libros|carpeta|carpetas|archivador|archivadores|book|books|folder|folders|binder|binders)$/, words: ["libro", "carpeta", "archivador", "book", "folder", "binder"] },
  O_LIB: { re: /^(biblioteca|library|estanteria|shelf)$/, words: ["biblioteca", "library"] },
  O_MARKS: { re: /^(marcas|subrayad\w{0,2}|resaltad\w{0,2}|marcad\w{0,2}|destacad\w{0,2}|anotacion\w{0,2}|highlights|underlines|marks|annotations|markings|highlighted|underlined|marked)$/, phrases: ["lo que has marcado", "lo que marcaste", "lo marcado", "lo subrayado", "lo resaltado", "what you marked", "what you highlighted"],
    words: ["marcas", "subrayados", "resaltados", "anotaciones", "highlights", "marks"] },
  O_TASK: { re: /^(tarea|tareas|recordatorio|recordatorios|aviso|avisos|pendiente|pendientes|task|tasks|reminder|reminders|to-do|todo-list)$/, phrases: ["to do", "to do list", "lista de tareas", "cosas que hacer", "cosas pendientes", "things to do"],
    words: ["tarea", "tareas", "recordatorio", "aviso", "pendiente", "task", "reminder"] },
  O_WATERMARK: { re: /^(watermark\w{0,2}|filigrana)$/, phrases: ["marca de agua", "marcas de agua", "sello de agua"], words: ["watermark"] },
  O_NAME: { re: /^(nombre|nombres|titulo|titulos|name|names|title|titles|rotulo)$/, words: ["nombre", "titulo", "name", "title"] },
  O_COLOR: { re: /^(color|colores|colour|colours|tono)$/, words: ["color", "colour"] },
  O_TEST: { re: /^(test|tests|examen|examenes|cuestionario\w{0,1}|quiz\w{0,2}|preguntas|flashcards?|tarjetas|simulacro\w{0,1}|questions|exam|exams)$/, words: ["test", "examen", "cuestionario", "preguntas", "quiz", "flashcards"] },
  O_NOTE: { re: /^(nota|notas|comentario\w{0,1}|post-?it\w{0,1}|postit\w{0,1}|note|notes|comment\w{0,1}|sticky)$/, phrases: ["nota adhesiva", "sticky note"], words: ["nota", "comentario", "postit", "note", "comment"] },
  O_STAMP: { re: /^(sello\w{0,1}|stamp\w{0,1}|tampon)$/, words: ["sello", "stamp"] },
  O_SIGNATURE: { re: /^(firma|firmas|signature\w{0,1}|rubrica)$/, words: ["firma", "signature"] },
  O_MEMORY: { re: /^(memoria|memory)$/, words: ["memoria", "memory"] },
  O_STATUS: { re: /^(estado|estados|etiqueta|status|label)$/, words: ["estado", "etiqueta", "status"] },
  S_STATUSWORD: { re: /^(revisad\w|comprobad\w|verificad\w|firmad\w|hech\w|terminad\w|completad\w|acabad\w|urgente\w{0,1}|pendiente|pending|esperando|checked|reviewed|verified|signed|done|finished|complete|completed|urgent|waiting|leid\w|read|aprobad\w|approved)$/, phrases: ["en espera", "on hold", "por revisar", "to check", "to review"] },
  O_PANEL: { re: /^(ajustes|configuracion|opciones|settings|preferences|plantilla\w{0,1}|template\w{0,1}|versiones|versions|historial|history|contrasena|password|proteger|protect)$/, words: ["ajustes", "configuracion", "plantillas", "settings", "templates", "versiones"] },
  O_TEXT: { re: /^(texto|textos|palabra|palabras|frase|frases|text|word|words|phrase|phrases|expresion)$/, words: ["texto", "palabra", "frase", "text", "word", "phrase"] },

  // ---- kinds of things written in documents
  K_DATE: { re: /^(fecha|fechas|dia|dias|plazo|plazos|vencimiento\w{0,2}|caducidad\w{0,2}|date|dates|deadline\w{0,1}|day|days|due)$/, words: ["fecha", "fechas", "plazo", "vencimiento", "date", "dates", "deadline"] },
  K_MONEY: { re: /^(importe\w{0,1}|cantidad\w{0,2}|dinero|precio\w{0,1}|euro\w{0,1}|dolar\w{0,2}|cifra\w{0,1}|total\w{0,2}|coste\w{0,1}|costo\w{0,1}|pago\w{0,1}|amount\w{0,1}|money|price\w{0,1}|figure\w{0,1}|costs?|payment\w{0,1}|sums?|cuantia\w{0,1}|€|eur)$/,
    words: ["importe", "importes", "cantidades", "dinero", "precio", "euros", "cifras", "total", "amount", "amounts", "money", "price", "prices", "figures"] },
  K_EMAIL: { re: /^(emails?|e-?mails?|correos?|mail|mails|correo-?e)$/, phrases: ["correos electronicos", "correo electronico", "direcciones de correo", "email addresses"], words: ["email", "correo"] },
  K_PHONE: { re: /^(telefono\w{0,1}|movil\w{0,2}|phone\w{0,1}|tel|tlf|telf)$/, phrases: ["numeros de telefono", "phone numbers"], words: ["telefono", "movil", "phone"] },
  K_IBAN: { re: /^(iban\w{0,1}|swift|bic)$/, phrases: ["cuenta bancaria", "cuentas bancarias", "numero de cuenta", "numeros de cuenta", "bank account", "bank accounts", "account numbers"], words: ["iban"] },
  K_PERCENT: { re: /^(porcentaje\w{0,1}|percent\w{0,3}|tanto por ciento|%)$/, words: ["porcentaje", "porcentajes", "percentage"] },

  // ---- where
  C_COLOR: { re: /^(amarill\w{1,2}|verde\w{0,1}|azul\w{0,2}|roj\w{1,2}|rosa\w{0,1}|rosad\w{1,2}|naranja\w{0,1}|morad\w{1,2}|lila\w{0,1}|violeta\w{0,1}|gris\w{0,2}|negr\w{1,2}|marron\w{0,2}|dorad\w{1,2}|celeste\w{0,1}|fucsia\w{0,1}|turquesa|yellow|green|blue|red|pink|orange|purple|violet|grey|gray|black|brown|gold|cyan|magenta|lilac)$/,
    words: ["amarillo", "verde", "azul", "rojo", "rosa", "naranja", "morado", "lila", "violeta", "gris", "negro", "marron", "dorado", "yellow", "green", "blue", "red", "pink", "orange", "purple", "violet", "grey", "black"] },
  P_START: { re: /^(principio|inicio|comienzo|delante|primera|primero|start|beginning|front|first|top)$/, phrases: ["al principio", "al inicio", "al comienzo", "de primera", "en primer lugar", "at the start", "at the beginning", "at the front", "in front"], words: ["principio", "inicio", "delante", "primera", "start", "beginning", "front", "first"] },
  P_END: { re: /^(final|fin|detras|ultima|ultimo|end|last|bottom|back)$/, phrases: ["al final", "al fondo", "at the end", "at the back"], words: ["final", "detras", "ultima", "end", "last"] },
  P_AFTER: { re: /^(despues|tras|after|behind)$/, phrases: ["detras de", "a continuacion de"], words: ["despues", "tras", "after"] },
  P_BEFORE: { re: /^(antes|before)$/, phrases: ["delante de"], words: ["antes", "before"] },
  S_THISDOC: { phrases: ["este documento", "este pdf", "este archivo", "este fichero", "este doc", "esta pagina", "esta hoja", "el documento abierto", "el que tengo abierto", "el documento actual", "este escrito", "this document", "this pdf", "this file", "this page", "this doc", "the open document", "the current document", "this one"], re: /^(aqui|esto|here|this|current|actual)$/ },
  S_THISBOOK: { phrases: ["este libro", "esta carpeta", "este archivador", "el libro abierto", "el libro actual", "this book", "this folder", "this binder", "the open book", "the current book"] },
  S_ALL: { re: /^(todo|todos|todas|toda|all|every|everything|each|cada)$/, phrases: ["todos los documentos", "toda la biblioteca", "todos los libros", "todos mis documentos", "all documents", "all my documents", "all books", "every document", "the whole library"] },
  S_ALLPAGES: { phrases: ["todas las paginas", "todas las hojas", "todo el documento", "el documento entero", "cada pagina", "every page", "all pages", "all the pages", "the whole document", "each page", "todas ellas", "all of them"] },

  // ---- how it is said
  Q_WORD: { re: /^(que|cual|cuales|quien|quienes|cuando|como|cuanto|cuanta|cuantos|cuantas|porque|what|which|who|whom|whose|when|how|why|is|are|does|do|did|was|were|has|have)$/ },
  Q_SUPER: { phrases: ["mas grande", "mas pesado", "mas reciente", "mas nuevo", "mas antiguo", "mas viejo", "plus gros", "plus lourd", "plus recent", "plus ancien", "piu grande", "piu pesante", "piu recente", "piu vecchio", "mais pesado", "mais recente", "mais antigo", "mais velho"], re: /^(biggest|largest|heaviest|newest|latest|oldest|grosste|groesste|neueste|alteste|aelteste|maior)$/ },
  Q_COUNT: { re: /^(cuantos|cuantas|combien|wieviele|quanti|quante|quantos|quantas)$/, phrases: ["how many", "wie viele", "wie viel", "numero de", "number of", "nombre de", "anzahl der"] },
  POLITE: { re: /^(porfa|porfavor|please|pls|plz|gracias|thanks|thank|oye|hey|hola|hi|hello|bindex|venga|vale|ok|okay|bueno)$/, phrases: ["por favor", "hazme el favor", "si puedes", "if you can", "thank you"] },
  CAN: { re: /^(puedes|podrias|podras|sabes|can|could|would|will)$/, phrases: ["me puedes", "me podrias", "eres capaz de", "can you", "could you", "would you", "will you", "are you able to", "is it possible to", "es posible", "se puede"] },
  FOLLOW: { re: /^(tambien|ademas|igual|again|also|too|same|ahora|now|luego|then|otra)$/, phrases: ["lo mismo", "otra vez", "de nuevo", "el mismo", "la misma", "same thing", "once more", "one more time", "y en", "and in", "and on"] },
  PRON: { re: /^\w{3,}(las|los|melas|melos|selas|selos)$/ },
  PRON1: { re: /^(marcalo|marcala|ponlo|ponla|dejalo|dejala|sellalo|sellala|firmalo|firmala|etiquetalo|etiquetala|abrelo|abrela|muevelo|muevela|giralo|girala|borralo|borrala|quitalo|quitala|enviamelo|mandalo|compartelo|imprimelo|comprimelo|renombralo)$/ },
  NEG: { re: /^(no|nope|nah|tampoco|mal|wrong|incorrecto)$/ },
};

// the usual little words: never "put right" into a concept
export const COMMON = new Set(("a al el la los las lo le les un una unos unas uno y e o u de del en con sin por para sobre entre hasta desde " +
  "que se me te nos mi mis tu tus su sus este esta estos estas ese esa esos esas eso esto aqui alli ahi " +
  "muy mas menos ya si no bien mal todo toda todos todas cada otro otra mismo misma ser es son era fue estar esta estan hay " +
  "tiene tengo tienes tener quiero puedo puedes favor gracias vale pues entonces cuando donde como cual quien " +
  "the a an and or of to in on at by for from with without into over under about as is are was were be been it its this that " +
  "these those there here what which who when where why how do does did can could should would will my your his her our their " +
  "me you we they them him please not yes all any some each every more most other same so than too very just also " +
  "one two three dos tres cuatro cinco seis siete ocho nueve diez primera primero segunda segundo tercera tercero " +
  // real words that look like a command word written wrong: never "put right"
  "dale dalo dala pasa para casa cara caso cosa coste costa cuesta gasto gastos gaste gasté lista listo listas preguntar pregunta preguntando preguntale " +
  "llamar llama llamada pagar paga pague pago comprar compra hablar habla revisar revisa renovar renueva enviar envio mandar mando ver vera mira mirar " +
  "saber sabes decir dime digo hacerlo hazlo hacer hago poner puesto sacar saco meter quitar tener tengo tiene tienen estar estoy esta estan " +
  "octubre noviembre diciembre enero febrero marzo abril mayo junio julio agosto septiembre lunes martes miercoles jueves viernes sabado domingo " +
  "mañana manana tarde noche semana mes ano hoy ayer luego antes despues ahora siempre nunca casi solo sola solos juntos junto " +
  "gracias vale venga hola adios perfecto genial bien mejor peor mucho poco bastante demasiado algo nada nadie alguien todo " +
  "madrid dublin londres barcelona españa ireland spain london " +
  "banco bancos piso pisos coche coches cliente clientes contrato contratos factura facturas seguro seguros recibo recibos nomina nominas cuenta cuentas " +
  "gestor gestora gestoria abogado abogada notario medico gasto luz agua gas tasa tasas multa multas renta iva irpf dni nie poliza oficina empresa trabajo " +
  "jefe jefa equipo proyecto reunion acta informe tesis tema temas clase clases curso cursos mesa mesas masa pesa peso pisa cama cara clara claro " +
  "banca marca marcas lleva lleve llevo pasar pase paso pasos sale sala salas valor valores total suma media parte partes punto puntos linea lineas " +
  "bank banks plan plans case rent rents fee fees loan loans lease leases deal deals " +
  "give gave gone done make made take took tell told said says show shown find found list lists page pages sheet sheets " +
  "date dates data datum name names file files book books note notes mark marks part parts turn turns copy copies case cases").split(" "));

// numbers and ordinals said in words
export const NUMWORDS = { un: 1, una: 1, uno: 1, one: 1, dos: 2, two: 2, tres: 3, three: 3, cuatro: 4, four: 4, cinco: 5, five: 5, seis: 6, six: 6,
  siete: 7, seven: 7, ocho: 8, eight: 8, nueve: 9, nine: 9, diez: 10, ten: 10, doce: 12, twelve: 12, quince: 15, fifteen: 15, veinte: 20, twenty: 20 };
export const ORDINALS = { primera: 1, primero: 1, primer: 1, first: 1, "1a": 1, "1ª": 1, segunda: 2, segundo: 2, second: 2, tercera: 3, tercero: 3, tercer: 3, third: 3,
  cuarta: 4, cuarto: 4, fourth: 4, quinta: 5, quinto: 5, fifth: 5, sexta: 6, sexto: 6, sixth: 6, septima: 7, septimo: 7, seventh: 7, octava: 8, octavo: 8, eighth: 8,
  novena: 9, noveno: 9, ninth: 9, decima: 10, decimo: 10, tenth: 10 };

export const COLORS = [
  [/^(amarill|yellow|gold|dorad)/, "yellow", [1, 0.87, 0.2]], [/^(verde|green)/, "green", [0.45, 0.85, 0.45]], [/^(azul|blue|celeste|cyan|turquesa)/, "blue", [0.45, 0.7, 1]],
  [/^(rosa|rosad|pink|fucsia|magenta)/, "pink", [1, 0.6, 0.8]], [/^(naranja|orange)/, "orange", [1, 0.68, 0.3]], [/^(roj|red)/, "red", [1, 0.45, 0.45]],
  [/^(morad|lila|violeta|purple|violet|lilac)/, "purple", [0.75, 0.6, 1]], [/^(gris|grey|gray)/, "grey", [0.7, 0.7, 0.72]], [/^(negr|black)/, "black", [0.2, 0.2, 0.22]], [/^(marron|brown)/, "brown", [0.7, 0.5, 0.3]],
];

// the other languages, into the same meanings
for (const [c, m] of Object.entries(MULTI)) {
  const d = CONCEPTS[c] || (CONCEPTS[c] = {});
  if (m.re) d.re = d.re ? new RegExp("(?:" + d.re.source + ")|(?:" + m.re.source + ")") : m.re;
  if (m.phrases) d.phrases = [...(d.phrases || []), ...m.phrases];
  if (m.words) d.words = [...(d.words || []), ...m.words];
}
Object.assign(NUMWORDS, MULTI_NUM);
Object.assign(ORDINALS, MULTI_ORD);
COLORS.unshift(
  [/^(jaune|gelb|giall|amarel)/, "yellow", [1, 0.87, 0.2]], [/^(vert|grun|gruen|verd)/, "green", [0.45, 0.85, 0.45]], [/^(bleu|blau|blu|azzurr)/, "blue", [0.45, 0.7, 1]],
  [/^(rouge|rot$|rote|roten|roter|ross|vermelh)/, "red", [1, 0.45, 0.45]], [/^(rose)/, "pink", [1, 0.6, 0.8]], [/^(arancion|laranja)/, "orange", [1, 0.68, 0.3]],
  [/^(violet|viola|rox|lilas)/, "purple", [0.75, 0.6, 1]], [/^(grau|grigi|cinz)/, "grey", [0.7, 0.7, 0.72]], [/^(noir|schwarz|nero|nera|neri|nere|pret)/, "black", [0.2, 0.2, 0.22]], [/^(brun|braun|marrone|castanh)/, "brown", [0.7, 0.5, 0.3]]);
