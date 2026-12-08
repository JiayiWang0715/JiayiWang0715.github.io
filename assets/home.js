(function () {
  "use strict";
  const lang = () => document.documentElement.dataset.lang || "en";
  const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- typed subtitle ---------- */
  const LINES = {
    en: ["build AI agents.", "work on robots that meet the real world.", "test whether models are actually any good.", "take photos of light. 📷", "eat too much chocolate. 🍫"],
    zh: ["做 AI agent。", "研究碰上真实世界的机器人。", "测模型到底靠不靠谱。", "拍光线。📷", "吃太多巧克力。🍫"],
  };
  const el = document.getElementById("typed");
  let li = 0, ci = 0, del = false, timer = null;
  function tick() {
    const words = LINES[lang()];
    const w = Array.from(words[li % words.length]);
    if (reduce) { el.textContent = w.join(""); return; }
    ci += del ? -1 : 1;
    el.textContent = w.slice(0, ci).join("");
    let wait = del ? 28 : 62;
    if (!del && ci === w.length) { del = true; wait = 1700; }
    else if (del && ci === 0) { del = false; li++; wait = 350; }
    timer = setTimeout(tick, wait);
  }
  function restartTyped() { clearTimeout(timer); li = 0; ci = 0; del = false; tick(); }
  restartTyped();

  /* ---------- hero network ---------- */
  const cv = document.getElementById("net");
  if (cv && cv.getContext) {
    const ctx = cv.getContext("2d");
    const COLORS = ["#d8b8ac", "#b4bca2", "#e2d5c1", "#b98d6f", "#f7f2ea"];
    let W, H, pts = [], raf;
    function size() {
      const r = cv.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1);
      W = r.width; H = r.height; cv.width = W * d; cv.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0);
      const n = Math.round(Math.min(70, Math.max(26, W * H / 16000)));
      pts = Array.from({ length: n }, () => ({
        x: Math.random() * W, y: Math.random() * H,
        vx: (Math.random() - .5) * .35, vy: (Math.random() - .5) * .35,
        r: 1.2 + Math.random() * 2.2, c: COLORS[(Math.random() * COLORS.length) | 0],
      }));
    }
    let mouse = { x: -999, y: -999 };
    cv.parentElement.addEventListener("pointermove", (e) => { const r = cv.getBoundingClientRect(); mouse = { x: e.clientX - r.left, y: e.clientY - r.top }; });
    cv.parentElement.addEventListener("pointerleave", () => { mouse = { x: -999, y: -999 }; });
    function frame() {
      ctx.clearRect(0, 0, W, H);
      const LINK = 120;
      for (const p of pts) {
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0 || p.x > W) p.vx *= -1;
        if (p.y < 0 || p.y > H) p.vy *= -1;
        const dx = p.x - mouse.x, dy = p.y - mouse.y, dm = Math.hypot(dx, dy);
        if (dm < 110) { p.x += dx / dm * 1.2; p.y += dy / dm * 1.2; }
      }
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
        const a = pts[i], b = pts[j], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < LINK) { ctx.strokeStyle = `rgba(247,242,234,${(1 - d / LINK) * .18})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      }
      for (const p of pts) { ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); }
      if (!reduce) raf = requestAnimationFrame(frame);
    }
    size(); frame();
    let rt; window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { cancelAnimationFrame(raf); size(); frame(); }, 150); });
    document.addEventListener("visibilitychange", () => { cancelAnimationFrame(raf); if (!document.hidden) frame(); });
  }

  document.addEventListener("langchange", restartTyped);
})();

/* photo lightbox */
(function () {
  const lb = document.getElementById("lightbox");
  const gal = document.getElementById("gallery");
  if (!lb || !gal) return;
  const img = lb.querySelector("img"), cap = lb.querySelector(".lb-cap");
  let last = null;
  function close() { lb.hidden = true; document.body.style.overflow = ""; if (last) last.focus(); }
  gal.addEventListener("click", (e) => {
    const b = e.target.closest(".lens-open"); if (!b) return;
    last = b;
    img.src = b.dataset.src; img.alt = b.querySelector("img").alt;
    const fc = b.parentElement.querySelector("figcaption");
    cap.innerHTML = fc ? fc.innerHTML : "";
    lb.hidden = false; document.body.style.overflow = "hidden";
    lb.querySelector(".lb-close").focus();
  });
  lb.addEventListener("click", (e) => { if (e.target === lb || e.target.closest(".lb-close")) close(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !lb.hidden) close(); });
})();

/* project detail dialogs */
(function () {
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-open]");
    if (b) {
      const d = document.getElementById(b.dataset.open);
      if (d && d.showModal) { d.showModal(); document.body.style.overflow = "hidden"; }
      return;
    }
    const c = e.target.closest(".pd-close");
    if (c) { c.closest("dialog").close(); return; }
    if (e.target.matches("dialog.pd")) e.target.close();   // click on backdrop
  });
  document.querySelectorAll("dialog.pd").forEach((d) => d.addEventListener("close", () => { document.body.style.overflow = ""; }));
})();
