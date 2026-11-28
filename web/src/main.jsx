import { render, Component } from "preact";
import "./styles.css";
import { App } from "./ui/App.jsx";
import { toast } from "./state.js";
import "./install.js";
import { _t } from "./i18n.js";

// anything that goes wrong is said in a line at the bottom, not lost
window.addEventListener("unhandledrejection", (e) => {
  const m = String(e.reason?.message || e.reason || "");
  if (!m || /AbortError|The user aborted/i.test(m)) return;
  console.error(e.reason);
  toast(_t("Something did not work: ") + m, "bad", 6000);
});

// 1.0: an error in one part of the screen is said in a line and the app keeps working (no blank page)
window.addEventListener("error", (e) => {
  const m = String(e.message || "");
  if (!m || /ResizeObserver loop|Script error/i.test(m)) return;
  console.error(e.error || m);
  toast(_t("Something did not work: ") + m, "bad", 6000);
});

class Safe extends Component {
  constructor(p) { super(p); this.state = { err: null }; }
  componentDidCatch(err) { console.error(err); this.setState({ err }); toast(_t("Something did not work: ") + (err && err.message || err), "bad", 6000); }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div style={{ padding: "48px 20px", textAlign: "center", fontFamily: "system-ui,sans-serif" }}>
        <p><b>{_t("Something did not work.")}</b></p>
        <p style={{ opacity: 0.7 }}>{_t("Your documents and marks are safe.")}</p>
        <button class="btn" onClick={() => { this.setState({ err: null }); }}>{_t("Try again")}</button>{" "}
        <button class="btn ghost" onClick={() => location.reload()}>{_t("Reload")}</button>
      </div>
    );
  }
}

render(<Safe><App /></Safe>, document.getElementById("app"));

// works offline once opened: the app is kept in the browser (sw.js); a new version comes in on the next visit
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  const v = (/assets\/index-([\w-]+)\.js/.exec(import.meta.url) || [])[1] || "1";
  const reg = () => navigator.serviceWorker.register("/app/sw.js?v=" + v, { scope: "/app/" }).catch(() => {});
  if (document.readyState === "complete") reg(); else window.addEventListener("load", reg);
}
