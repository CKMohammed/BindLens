// What Bindex understood, in a few words of the language of the request: "Entiendo: subrayar en azul las fechas de
// este documento." - so the person sees it thought about the request, and sees at once when it got it wrong.
import { S, SN, sayLang } from "../say.js";

const COLOR = { yellow: "in yellow", green: "in green", blue: "in blue", pink: "in pink", orange: "in orange", red: "in red", purple: "in purple", grey: "in grey", black: "in black", brown: "in brown" };
const KIND = { dates: "the dates", money: "the amounts", emails: "the email addresses", phones: "the phone numbers", iban: "the bank account numbers", percent: "the percentages" };
const STATUS = { Checked: "checked", Signed: "signed", Done: "done", Urgent: "urgent", Waiting: "waiting", Pending: "pending" };
const TOOL = { print: "Print", signature: "Sign", scan: "Scan", templates: "Templates", settings: "Settings", versions: "Earlier versions", protect: "Protect with a password", write: "Write" };

function pagesText(p) {
  if (!p) return "";
  if (p.type === "all") return S("every page");
  if (p.type === "current") return S("this page");
  if (p.type === "last") return p.back ? S("the page before the last") : S("the last page");
  if (p.type === "even") return S("the even pages");
  if (p.type === "odd") return S("the odd pages");
  if (p.type === "list") return p.list.length === 1 ? S("page {0}", p.list[0]) : p.list.length > 2 && p.list[p.list.length - 1] - p.list[0] === p.list.length - 1 ? S("pages {0} to {1}", p.list[0], p.list[p.list.length - 1]) : S("pages {0}", p.list.join(", "));
  return "";
}
function where(sl, o = {}) {
  if (sl.docName) return "«" + sl.docName.replace(/\.[a-z0-9]{2,5}$/i, "") + "»";
  if (sl.bookName && !o.docOnly) return "«" + sl.bookName + "»";
  if (sl.thisDoc) return o.book ? S("this book") : S("this document");
  if (sl.thisBook) return S("this book");
  if (sl.all && !o.book) return S("all your documents");
  return o.book ? S("this book") : S("this document");
}
function posText(sl) {
  const p = sl.pos;
  if (!p) return "";
  if (p.at === "start") return S("at the start");
  if (p.at === "end") return S("at the end");
  if (p.at === "after") return S("after page {0}", p.page);
  if (p.at === "before") return S("before page {0}", p.page);
  return "";
}

// what will be done, as a sentence without its full stop
export function describe(u) {
  const d = describe0(u);
  // German: after "in" and "von" the words take the dative
  // Portuguese: em + este is neste, de + este is deste
  if (sayLang() === "pt") return d.replace(/\bem (est[ae]s?)\b/g, "n$1").replace(/\bde (est[ae]s?)\b/g, "d$1");
  return sayLang() === "de" ? d.replace(/\b(in|von|aus|mit)\s+dieses\s+(Dokument|Buch)\b/g, "$1 diesem $2").replace(/\b(in|von|aus|mit)\s+diese\s+Seite\b/g, "$1 dieser Seite") : d;
}
function describe0(u) {
  const sl = u.slots || {};
  const col = sl.color ? " " + S(COLOR[sl.color.name] || "in yellow") : "";
  switch (u.intent) {
    case "mark": {
      const verb = sl.style === "Underline" ? S("underline") : sl.style === "StrikeOut" ? S("strike through") : S("highlight");
      const what = sl.kind ? (sl.kinds && sl.kinds.length > 1 ? sl.kinds.map(k => S(KIND[k])).join(" " + S("and") + " ") : S(sl.only ? "the expiry dates" : KIND[sl.kind])) : (sl.words && sl.words.length ? "«" + sl.words.join("», «") + "»" : sl.left && sl.left.length ? "«" + sl.left.join("», «") + "»" : S("what you said before"));
      return verb + col + " " + what + " " + S("in {0}", where(sl));
    }
    case "unmark": return (sl.everything ? S("take away all the marks of {0}", where(sl)) : S("take away the marks Bindex made in {0}", where(sl)));
    case "cover": return S("make a cover at the start of {0}", sl.thisDoc || sl.docName ? where(sl) : where(sl, { book: true })) + (sl.title ? " " + S("titled «{0}»", sl.title) : "");
    case "contents": return S("make a contents page for {0}", where(sl, { book: true }));
    case "blank": return SN(sl.count || 1, "add a blank page", "add {0} blank pages", sl.count || 1) + (posText(sl) ? " " + posText(sl) : "") + " " + S("in {0}", where(sl, { docOnly: true }));
    case "delete_page": return S("take out {0} of {1}", sl.blank && !(sl.pages && sl.pages.type === "list") ? S("the blank pages") : pagesText(sl.pages) || S("this page"), where(sl, { docOnly: true }));
    case "edit_text": return S("change the words of {0}", where(sl, { docOnly: true }));
    case "extract": return S("save {0} of {1} as a new PDF", pagesText(sl.pages) || S("this page"), where(sl, { docOnly: true }));
    case "rotate": return S("turn {0} of {1}", pagesText(sl.pages) || S("this page"), where(sl, { docOnly: true })) + " " + (sl.dir === -90 ? S("to the left") : sl.dir === 180 ? S("upside down") : S("to the right"));
    case "merge": return S("put the documents of {0} together in one PDF", where(sl, { book: true }));
    case "split": return S("split {0} into one PDF per page", where(sl, { docOnly: true }));
    case "compress": return S("make {0} smaller", where(sl, { docOnly: true }));
    case "share": return S("send {0}", where(sl, { docOnly: true }));
    case "sort": return S("sort the documents of {0}", where(sl, { book: true })) + " " + S(sl.sortKey === "date" ? (sl.newest ? "by date, newest first" : "by date, oldest first") : sl.sortKey === "size" ? "by size" : sl.sortKey === "type" ? "by type" : "by name");
    case "move": return S("move {0} to «{1}»", where(sl, { docOnly: true }), sl.destBook || "?");
    case "rename": return sl.newName ? S("rename {0} to «{1}»", where(sl), sl.newName) : S("rename {0}", where(sl));
    case "color": return S("change the colour of {0}", where(sl, { book: true })) + col;
    case "newbook": return S("make a new book") + (sl.title || sl.newName ? " «" + (sl.title || sl.newName) + "»" : "");
    case "open": return sl.docName || sl.bookName ? S("open {0}", where(sl)) : S("open a document");
    case "goto": return S("go to {0}", pagesText(sl.pages) || "?");
    case "watermark": return S("put a watermark on {0}", where(sl, { docOnly: true })) + (sl.quoted && sl.quoted[0] ? " «" + sl.quoted[0] + "»" : "");
    case "status": return S("mark {0} as {1}", where(sl, { docOnly: true }), S(STATUS[sl.status] || "checked"));
    case "note": return S("add a note to {0}", pagesText(sl.pages) || S("this page")) + (sl.note ? " «" + sl.note + "»" : "");
    case "stamp": return S("put a stamp on {0}", pagesText(sl.pages) || S("this page")) + (sl.stampText ? " «" + sl.stampText + "»" : "");
    case "print": case "sign": case "scan": case "settings": case "write": return S("open {0}", S(TOOL[sl.tool || (u.intent === "sign" ? "signature" : u.intent)] || "Settings"));
    case "undo": return S("undo the last change");
    case "remind": return S("add a reminder to your tasks");
    case "tasks": return S("show your tasks");
    case "remember": return S("remember what you told me");
    case "recall": return S("show what I remember");
    case "forget": return S("forget it");
    case "compare": return S("compare two documents");
    case "stats": return S("count and list what is in your library");
    case "quiz": return S("make a test to study");
    default: return S("look for it in your documents");
  }
}

// the name of a thing Bindex can do, for the buttons when it is not sure
export function intentName(it) {
  return S({ ask: "Look in my documents", mark: "Mark in the documents", unmark: "Take marks away", remind: "Add a reminder", tasks: "Show my tasks", remember: "Remember it",
    recall: "What you remember", forget: "Forget it", compare: "Compare documents", quiz: "Make a test", cover: "Make a cover", contents: "Make a contents page", blank: "Add a blank page",
    delete_page: "Take a page out", extract: "Save pages as a new PDF", rotate: "Turn pages", merge: "One PDF of the book", split: "Split it into pages", compress: "Make it smaller",
    share: "Send it", sort: "Sort the documents", move: "Move the document", rename: "Rename it", color: "Change the colour", newbook: "Make a book", open: "Open it", goto: "Go to the page",
    watermark: "Put a watermark", status: "Set its status", note: "Add a note", stamp: "Put a stamp", print: "Print it", sign: "Sign it", scan: "Scan a document", write: "Write something", undo: "Undo the last change", settings: "Open the settings", edit_text: "Change the words", stats: "What is in my library" }[it] || it);
}
