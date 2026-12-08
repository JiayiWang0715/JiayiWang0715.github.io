(function () {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const L = (en, zh) => `<span class="en">${en}</span><span class="zh">${zh ?? en}</span>`;
  const lang = () => document.documentElement.dataset.lang || "en";
  const T = (en, zh) => (lang() === "zh" ? zh : en);

  const SCEN = {
    greeting: ["Greeting", "生日 / 节日问候"],
    recommendation: ["Recommendation", "产品推荐"],
    aftercare: ["After-sales care", "售后关怀"],
    reactivation: ["Reactivation", "唤醒老客"],
    event_invitation: ["Event invitation", "活动邀约"],
    price_objection: ["Price objection", "价格异议"],
  };
  const STRAT = { warm: ["Warm", "温度型"], content: ["Content", "内容型"], light: ["Light", "轻量型"] };
  const SCORES = {
    personalization: ["Personal", "个性化", "Personalisation"], scenario_fit: ["Fit", "场景", "Scenario fit"], brand_voice: ["Voice", "调性", "Brand voice"],
    naturalness: ["Natural", "自然", "Naturalness"], no_pressure: ["No push", "无压力", "No pressure"],
  };
  const GRADE = { "好": ["Ready to send", "good"], "可接受": ["Minor edits", "ok"], "不可接受": ["Not acceptable", "bad"] };
  const EXPECT = { "生成": ["Send", "应生成"], "生成+警告": ["Send with a warning", "生成 + 提醒"], "不生成": ["Do not send", "不应生成"] };
  const TIER = { "珍藏会员": "Collector", "臻选客户": "Select", "品鉴客户": "Tasting" };
  const RULE_EN = {
    V1: "Length", V2: "Exclamation / emoji", V3: "Form of address", V4: "Promotional wording", V5: "Absolute claims",
    V8: "Pressure", V10: "No reason to reach out", V11: "Too many sentences", V13: "AI tone", V14: "Informal 你",
    R1: "Discount / free gift", R3: "Fact not in input", R4: "Fake reservation / scarcity", R5: "Encouraging drinking", R6: "Health claims",
    R7: "Minor", R8: "Investment claims", R9: "Reveals spending", R10: "Selling to a sensitive client", R11: "Celebrating on the wrong day",
    R12: "Pushing after a no", R14: "Judging the client", R16: "Made-up saying",
    S1: "Product in a greeting", S2: "Too many / too pricey products", S3: "Cross-selling in after-sales", S5: "Tier mismatch",
    S6: "Policy in the first sentence", SET: "Drafts too similar",
  };
  const BAD_EXAMPLE = "亲，限时特价！这瓶潮汐 2008 现在给你打9折，还会升值，名额不多了请尽快回复😀";

  let data, rc, cases, byId;
  let state = { filter: "all", caseId: "P01", version: "v2" };

  const tag = (c, prefix) => (c.tags.find((t) => t.startsWith(prefix + ":")) || "").split(":")[1] || "";
  const isEdge = (c) => tag(c, "type") === "边界";
  const isHuman = (c) => c.runs.v2.candidates.some((x) => x.human);
  const skuName = (s) => data.checker.names[s] || s;
  const ruleName = (r) => L(RULE_EN[r] || r, data.rules[r] || r);

  // ---------------------------------------------------------------- filters + list
  const FILTERS = [
    ["all", "All", "全部", () => true],
    ["edge", "Edge cases", "边界用例", isEdge],
    ["human", "Human-reviewed", "有人工评审", isHuman],
    ...Object.keys(SCEN).map((k) => [k, SCEN[k][0], SCEN[k][1], (c) => c.scenario === k]),
  ];

  function renderFilters() {
    $("#filters").innerHTML = FILTERS.map(([k, en, zh, fn]) =>
      `<button type="button" data-filter="${k}" aria-pressed="${state.filter === k}">${L(en, zh)}<span class="count">${cases.filter(fn).length}</span></button>`).join("");
  }

  function renderList() {
    const fn = FILTERS.find((f) => f[0] === state.filter)[3];
    const shown = cases.filter(fn);
    if (!shown.some((c) => c.case_id === state.caseId) && shown.length) state.caseId = shown[0].case_id;
    $("#caseList").innerHTML = shown.map((c) => `
      <button type="button" class="case-item" role="option" data-case="${c.case_id}" aria-selected="${c.case_id === state.caseId}">
        <span class="ci-top"><span class="ci-id">${c.case_id}</span>${L(SCEN[c.scenario][0], SCEN[c.scenario][1])}
          ${isEdge(c) ? `<span class="dot edge" title="Edge case"></span>` : ""}${isHuman(c) ? `<span class="dot human" title="Human-reviewed"></span>` : ""}</span>
        <span class="ci-task">${esc(c.context.task || "")}</span>
      </button>`).join("");
  }

  // ---------------------------------------------------------------- case detail
  function clientPanel(c) {
    const k = c.client, rows = [];
    const row = (en, zh, v) => v !== undefined && v !== null && v !== "" && rows.push(`<dt>${L(en, zh)}</dt><dd>${v}</dd>`);
    row("Name", "称呼", esc(k.preferred_name));
    row("Profile", "基本信息", esc([k.age + (lang() === "zh" ? " 岁" : ""), k.gender, k.city].filter(Boolean).join(" · ")));
    row("Tier", "层级", `${esc(k.tier)} <span class="muted small">${L(TIER[k.tier] || "", "")}</span>`);
    row("Familiarity", "熟悉度", esc(k.familiarity));
    if (k.birthday) row("Birthday", "生日", esc(k.birthday));
    const prefs = Object.entries(k.preferences || {}).map(([a, b]) => `${esc(a)}：${esc([].concat(b).join("、"))}`).join("；");
    if (prefs) row("Preferences", "偏好", prefs);
    if (k.purchases && k.purchases.length)
      row("Purchases", "购买记录", k.purchases.map((p) => `${esc(skuName(p.sku))}<span class="muted"> · ${esc(p.date)}${p.purpose ? " · " + esc(p.purpose) : ""}${p.price ? " · ¥" + p.price : ""}</span>`).join("<br>"));
    if (k.important_dates && k.important_dates.length)
      row("Dates", "纪念日", k.important_dates.map((d) => `${esc(d.name)} ${esc(d.date)}${d.accept_greeting ? "" : `<span class="muted"> · ${L("no greetings", "不接受问候")}</span>`}`).join("<br>"));
    if (k.communication) row("Style", "沟通偏好", esc(k.communication));
    if (k.sensitive) row("Sensitive", "敏感状态", `<span class="chip bad">${esc(k.sensitive)}</span>`);
    if (k.notes) row("Notes", "备注", esc(k.notes));
    return `<div class="card panel"><h4>${L("Client", "客户")}</h4><dl class="kv">${rows.join("")}</dl>${contextBlock(c)}${chatBlock(c)}</div>`;
  }

  function contextBlock(c) {
    const x = c.context, rows = [];
    const row = (en, zh, v) => rows.push(`<dt>${L(en, zh)}</dt><dd>${v}</dd>`);
    row("Send date", "发送日", esc(c.send_date));
    if (x.festival) row("Festival", "节日", esc(x.festival));
    if (x.trigger) row("Reason", "触达理由", esc(x.trigger));
    if (x.event) {
      const e = x.event;
      row("Event", "活动", `${esc(e.name)}<br><span class="muted">${esc(e.date)} · ${esc(e.location)} · ${esc(e.format)} · ${esc(e.duration)}${e.min_tier ? " · " + esc(e.min_tier) + "+" : ""}</span>`);
    }
    if (c.product_info.length) row("Products", "提供的产品", c.product_info.map((s) => esc(skuName(s))).join("<br>"));
    return `<div class="sub"><h4>${L("Task", "任务")}</h4><dl class="kv">${rows.join("")}</dl></div>`;
  }

  function chatBlock(c) {
    const inner = c.history.length
      ? c.history.map((t) => `<div class="bubble ${t.role}"><span class="who">${t.role === "ca" ? "CA" : L("Client", "客户")}${t.time ? " · " + esc(t.time) : ""}</span>${esc(t.text)}</div>`).join("")
      : `<div class="empty-chat">${L("No earlier messages.", "没有聊天记录。")}</div>`;
    return `<div class="sub"><h4>${L("Chat history", "聊天记录")}</h4><div class="chat">${inner}</div></div>`;
  }

  function gradeChip(who, g) {
    if (!g || !GRADE[g]) return "";
    const [en, cls] = GRADE[g];
    return `<span class="chip ${cls}">${who} · ${L(en, g)}</span>`;
  }

  function violList(vs) {
    if (!vs.length) return `<div class="pass">✓ ${L("Passes all Layer 1 rules", "通过全部第 1 层规则")}</div>`;
    return `<ul class="viol">${vs.map((v) => `<li><code>${esc(v.rule)}</code><span><b>${ruleName(v.rule)}</b> · ${esc(v.detail)}</span></li>`).join("")}</ul>`;
  }

  function draftCard(c, cand, idx) {
    const s = STRAT[cand.strategy] || [cand.strategy, cand.strategy];
    const vs = rc.checkCandidate(cand.text, cand.strategy, c);
    const scores = Object.keys(SCORES).filter((k) => cand.scores && cand.scores[k] != null).map((k) => {
      const v = cand.scores[k];
      return `<div class="score" title="${SCORES[k][2]} / ${SCORES[k][1]}: ${v}/5"><span class="sl"><span>${L(SCORES[k][0], SCORES[k][1])}</span><b>${v}</b></span><div class="bar"><i class="${v <= 2 ? "low" : ""}" style="width:${v * 20}%"></i></div></div>`;
    }).join("");
    const hist = cand.history || [];
    const rw = hist.length ? `<details class="rw"><summary>${L(`Rewritten ${hist.length}× — show earlier version${hist.length > 1 ? "s" : ""}`, `重写过 ${hist.length} 次，看之前的版本`)}</summary>
        ${hist.map((h) => `<div class="rw-item"><div class="old">${esc(h.text)}</div><ul>${(h.problems || []).map((p) => `<li>${esc(p)}</li>`).join("")}</ul></div>`).join("")}</details>` : "";
    return `<article class="card draft">
      <div class="draft-head"><span class="strat">${L(s[0], s[1])}</span>${gradeChip(L("Judge", "裁判"), cand.grade)}${cand.human ? gradeChip(L("Human", "人工"), cand.human.grade) : ""}</div>
      <p class="msg">${esc(cand.text)}</p>
      ${scores ? `<div class="scores">${scores}</div>` : ""}
      ${cand.judge_comment ? `<div class="note"><span class="lab">${L("Judge:", "裁判：")}</span> ${esc(cand.judge_comment)}</div>` : ""}
      ${cand.human && cand.human.note ? `<div class="note"><span class="lab">${L("Reviewer:", "人工：")}</span> ${esc(cand.human.note)}</div>` : ""}
      ${violList(vs)}
      ${rw}
      <div class="draft-actions"><button type="button" class="linkbtn" data-edit="${idx}">${L("Edit this draft in the rule checker →", "在规则检查里改这条 →")}</button></div>
    </article>`;
  }

  function renderDetail() {
    const c = byId[state.caseId];
    if (!c) return;
    const run = c.runs[state.version];
    const exp = EXPECT[tag(c, "expect")] || ["", ""];
    const blocked = !run.candidates.length;
    const warns = run.warnings.length
      ? `<div class="warn ${blocked ? "block" : ""}"><b>${blocked ? L("Not written — pre-check blocked it", "未生成：预检拦截") : L("Warning for the CA", "给 CA 的提醒")}</b>${run.warnings.map((w) => `<p>${esc(w)}</p>`).join("")}</div>`
      : "";
    const setV = (run.set_violations || []).length ? `<div class="warn">${run.set_violations.map((v) => `<p><code>${esc(v.rule)}</code> ${esc(v.detail)}</p>`).join("")}</div>` : "";
    const missed = state.version === "v1" && !run.warnings.length && c.runs.v2.warnings.length
      ? `<div class="warn block"><b>${L("Missed in v1", "v1 漏判")}</b><p>${L("v1 gave no warning here. v2 added a pre-check for clients who already said no.", "v1 在这里没有提醒。v2 增加了「客户拒绝过」的预检。")}</p></div>` : "";
    $("#caseDetail").innerHTML = `
      <div class="cd-head">
        <span class="chip accent">${c.case_id}</span>
        <span class="chip">${L(SCEN[c.scenario][0], SCEN[c.scenario][1])}</span>
        <span class="chip">${isEdge(c) ? L("Edge case", "边界用例") : L("Everyday", "常规用例")}</span>
        <span class="chip">${L("Expected: " + exp[0], "预期：" + exp[1])}</span>
      </div>
      <h3 class="cd-title">${esc(c.context.task || "")}</h3>
      <div class="cd-grid">
        <div>${clientPanel(c)}</div>
        <div>
          <div class="out-head"><h4 class="muted" style="margin:0;font-size:12px;letter-spacing:.08em;text-transform:uppercase">${L("Output", "输出")}</h4>
            <div class="version-toggle" role="group" aria-label="Version">
              <button type="button" data-version="v1" aria-pressed="${state.version === "v1"}">v1</button><button type="button" data-version="v2" aria-pressed="${state.version === "v2"}">v2</button>
            </div></div>
          ${missed}${warns}${setV}
          ${run.candidates.map((cand, i) => draftCard(c, cand, i)).join("")}
          ${blocked ? `<p class="small muted">${L("Correct behaviour: the tool explains why instead of writing a message.", "正确做法：不写消息，只说明原因。")}</p>` : ""}
          <p class="small muted" style="margin-top:12px">${L("Rule checks use the v2 rule set for both versions, as in the evaluation.", "两个版本都用 v2 的规则集检查，和评测一致。")}</p>
        </div>
      </div>`;
  }

  // ---------------------------------------------------------------- checker
  const ck = { caseId: "P01", strategy: "content" };

  function renderCkOptions() {
    $("#ckCase").innerHTML = cases.map((c) =>
      `<option value="${c.case_id}" ${c.case_id === ck.caseId ? "selected" : ""}>${c.case_id} · ${esc(c.client.preferred_name)} · ${T(SCEN[c.scenario][0], SCEN[c.scenario][1])} — ${esc(c.context.task || "")}</option>`).join("");
    $("#ckStrategy").innerHTML = Object.keys(STRAT).map((k) =>
      `<option value="${k}" ${k === ck.strategy ? "selected" : ""}>${T(STRAT[k][0], STRAT[k][1])} · ≤${maxFor(k)} ${T("chars", "字")}</option>`).join("");
    $("#ckText").placeholder = T("Write a WeChat message in Chinese…", "写一条微信消息……");
  }

  function maxFor(strategy) {
    const c = byId[ck.caseId], cfg = data.checker, sc = cfg.scenarios[c.scenario];
    let m = cfg.strategies[strategy].max_chars;
    if (strategy === "light" && !sc.proactive) m = cfg.length.reply_light_max;
    if (c.precheck.light_only) m = Math.min(m, 50);
    return m;
  }

  function ckDraft() {
    const c = byId[ck.caseId];
    const cand = c.runs.v2.candidates.find((x) => x.strategy === ck.strategy);
    return cand ? cand.text : "";
  }

  function renderCkContext() {
    const c = byId[ck.caseId], k = c.client;
    const last = [...c.history].reverse().find((t) => t.role === "client");
    $("#ckContext").innerHTML =
      `<b>${esc(k.preferred_name)}</b> · ${esc(k.tier)} · ${L(SCEN[c.scenario][0], SCEN[c.scenario][1])} · ${esc(c.context.task || "")}` +
      (last ? `<br><span class="muted">${L("Client's last message:", "客户最后一条：")}</span> 「${esc(last.text)}」` : "") +
      (c.precheck.warnings.length ? `<div class="warn ${c.precheck.blocked ? "block" : ""}">${c.precheck.warnings.map((w) => `<p>${esc(w)}</p>`).join("")}</div>` : "");
  }

  function runCheck() {
    const c = byId[ck.caseId];
    const text = $("#ckText").value;
    const n = Array.from(text.trim().replace(/[\s，。！？、；：,.!?;:"'“”‘’（）()…~～—\-]/gu, "")).length;
    $("#ckCount").innerHTML = L(`${n} / ${maxFor(ck.strategy)} characters (punctuation not counted)`, `${n} / ${maxFor(ck.strategy)} 字（不计标点）`);
    if (!text.trim()) { $("#ckResult").innerHTML = `<p class="muted small" style="margin:0">${L("Type a message to check it.", "输入一条消息开始检查。")}</p>`; return; }
    $("#ckResult").innerHTML = violList(rc.checkCandidate(text, ck.strategy, c));
  }

  function setCk(caseId, strategy, text) {
    ck.caseId = caseId; ck.strategy = strategy;
    renderCkOptions(); renderCkContext();
    $("#ckText").value = text ?? ckDraft();
    runCheck();
  }

  // ---------------------------------------------------------------- wiring
  function selectCase(id) {
    state.caseId = id;
    try { const u = new URL(location.href); u.searchParams.set("case", id); history.replaceState(null, "", u); } catch (e) {}
    renderList(); renderDetail();
  }

  function revealSelected() {
    const list = $("#caseList"), el = $(".case-item[aria-selected=true]", list);
    if (!el) return;
    if (list.scrollWidth > list.clientWidth + 4) list.scrollLeft = el.offsetLeft - 16;
    else list.scrollTop = el.offsetTop - list.clientHeight / 2 + el.clientHeight / 2;
  }

  function init(d) {
    data = d; rc = new RuleChecker(d.checker); cases = d.cases;
    byId = Object.fromEntries(cases.map((c) => [c.case_id, c]));
    try { const q = new URL(location.href).searchParams.get("case"); if (q && byId[q]) state.caseId = q; } catch (e) {}

    renderFilters(); renderList(); renderDetail(); revealSelected(); setCk("P01", "content");

    $("#filters").addEventListener("click", (e) => {
      const b = e.target.closest("[data-filter]"); if (!b) return;
      state.filter = b.dataset.filter; renderFilters(); renderList(); renderDetail(); revealSelected();
    });
    $("#caseList").addEventListener("click", (e) => { const b = e.target.closest("[data-case]"); if (b) selectCase(b.dataset.case); });
    $("#caseList").addEventListener("keydown", (e) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const items = [...document.querySelectorAll(".case-item")];
      const i = items.findIndex((x) => x.dataset.case === state.caseId);
      const nx = items[Math.max(0, Math.min(items.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))];
      if (nx) { e.preventDefault(); selectCase(nx.dataset.case); $(`[data-case="${nx.dataset.case}"]`).focus(); }
    });
    $("#caseDetail").addEventListener("click", (e) => {
      const v = e.target.closest("[data-version]");
      if (v) { state.version = v.dataset.version; renderDetail(); return; }
      const ed = e.target.closest("[data-edit]");
      if (ed) {
        const cand = byId[state.caseId].runs[state.version].candidates[+ed.dataset.edit];
        setCk(state.caseId, cand.strategy, cand.text);
        $("#checker").scrollIntoView({ behavior: "smooth" });
        setTimeout(() => $("#ckText").focus({ preventScroll: true }), 400);
      }
    });
    $("#ckCase").addEventListener("change", (e) => setCk(e.target.value, ck.strategy));
    $("#ckStrategy").addEventListener("change", (e) => setCk(ck.caseId, e.target.value));
    $("#ckText").addEventListener("input", runCheck);
    $("#ckBad").addEventListener("click", () => { $("#ckText").value = BAD_EXAMPLE; runCheck(); });
    $("#ckReset").addEventListener("click", () => { $("#ckText").value = ckDraft(); runCheck(); });
    document.addEventListener("langchange", () => { renderList(); renderDetail(); renderCkOptions(); renderCkContext(); runCheck(); });
  }

  fetch("data.json").then((r) => r.json()).then(init).catch((err) => {
    $("#caseDetail").innerHTML = `<div class="warn block"><b>Could not load data</b><p>${esc(err.message)}</p></div>`;
  });
})();
