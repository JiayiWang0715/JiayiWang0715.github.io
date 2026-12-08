// Language toggle (EN / 中文). Remembers the choice per browser; falls back to the browser language.
(function () {
  const root = document.documentElement;
  let lang = null;
  try { lang = localStorage.getItem("lang"); } catch (e) {}
  if (lang !== "en" && lang !== "zh") lang = /^zh/i.test(navigator.language || "") ? "zh" : "en";

  function apply(l) {
    root.dataset.lang = l;
    root.lang = l === "zh" ? "zh-CN" : "en";
    document.querySelectorAll("[data-set-lang]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.setLang === l)));
    document.querySelectorAll("[data-title-" + l + "]").forEach((el) => { document.title = el.getAttribute("data-title-" + l); });
    document.dispatchEvent(new CustomEvent("langchange", { detail: l }));
  }
  apply(lang);
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-set-lang]");
    if (!b) return;
    const l = b.dataset.setLang;
    try { localStorage.setItem("lang", l); } catch (err) {}
    apply(l);
  });
  window.siteLang = () => root.dataset.lang;
})();
