// 1.0: Word and Excel into HTML, away from the screen (a big file takes a moment, the screen never stops)
import { docxToHtml, xlsxToHtml, sheetRowsHere } from "./office.js";
self.onmessage = async (e) => {
  const { id, kind, buf, name } = e.data || {};
  try {
    const html = kind === "word" ? await docxToHtml(buf) : kind === "rows" ? await sheetRowsHere(buf, name) : await xlsxToHtml(buf, name);
    self.postMessage({ id, ok: true, html });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String((err && err.message) || err) });
  }
};
