// Layer 1 rule checker — a line-by-line port of src/ca_tool/rules.py (check_candidate + check_set).
// Per-case "allowed facts" come precomputed from the Python version (scripts/export_demo_data.py).
// Parity-tested against the Python version: 1,694 checks (all drafts, rewrites and draft sets + adversarial examples), 0 differences.
(function (root) {
  "use strict";

  const EMOJI_RE = /[\u{1F300}-\u{1FAFF}☀-➿\u{1F000}-\u{1F2FF}]/gu;
  const YEAR_RE = /(?<!\d)(19\d{2}|20\d{2})(?!\d)/g;
  const PRICE_RE = /[¥￥]\s?([\d,]+(?:\.\d+)?)|([\d,]+(?:\.\d+)?)\s?(?:元|块)/g;
  const MD_RE = /(\d{1,2})\s?月\s?(\d{1,2})\s?[日号]/g;
  const SENT_SPLIT_RE = /[。！？!?…\n]+/u;
  const PUNCT_RE = /[\s，。！？、；：,.!?;:"'“”‘’（）()…~～—\-]/gu;

  const cpLen = (s) => Array.from(s).length;
  const num = (s) => parseFloat(s.replace(/,/g, ""));
  // Python's f"{x:g}" for the magnitudes that occur here
  const fmtG = (x) => (Number.isInteger(x) ? String(x) : String(+x.toPrecision(6)));

  function findYears(text) {
    return [...text.matchAll(YEAR_RE)].map((m) => parseInt(m[1], 10));
  }
  function findPrices(text) {
    const out = [];
    for (const m of text.matchAll(PRICE_RE)) {
      const v = m[1] || m[2];
      if (v) out.push(num(v));
    }
    return out;
  }
  function findMD(text) {
    return [...text.matchAll(MD_RE)].map((m) => [parseInt(m[1], 10), parseInt(m[2], 10)]);
  }
  function splitSentences(text) {
    return text.split(new RegExp(SENT_SPLIT_RE.source, "gu"));
  }

  class RuleChecker {
    constructor(cfg) {
      this.cfg = cfg;
      this.wordlists = Object.entries(cfg.wordlists).map(([key, v]) => ({
        key,
        rule: v.rule,
        negatable: !!v.negatable,
        patterns: v.patterns.map((p) => new RegExp(p, "gu")),
      }));
      this.aliases = cfg.aliases.map(([a, skus]) => [a, new Set(skus)]); // already sorted longest-first
    }

    findProducts(text) {
      const found = [];
      const taken = new Array(text.length).fill(false);
      for (const [alias, skus] of this.aliases) {
        let start = 0, i;
        while ((i = text.indexOf(alias, start)) !== -1) {
          let free = true;
          for (let j = i; j < i + alias.length; j++) if (taken[j]) { free = false; break; }
          if (free) {
            found.push([alias, skus]);
            for (let j = i; j < i + alias.length; j++) taken[j] = true;
          }
          start = i + 1;
        }
      }
      return found;
    }

    wordlistHits(wl, text) {
      const hits = [];
      for (const pat of wl.patterns) {
        pat.lastIndex = 0;
        for (const m of text.matchAll(pat)) {
          if (wl.negatable) {
            const before = Array.from(text.slice(0, m.index));
            const window = before.slice(Math.max(0, before.length - 4)).join("");
            if (this.cfg.negation_words.some((n) => window.includes(n))) continue;
          }
          hits.push(m[0]);
        }
      }
      return hits;
    }

    // c: case object from data.json; strategy: warm|content|light
    checkCandidate(rawText, strategy, c) {
      const cfg = this.cfg;
      const sc = cfg.scenarios[c.scenario];
      const pc = c.precheck || {};
      const f = c.facts;
      const allowedSkus = new Set(f.allowed_skus);
      const purchased = new Set(f.purchased_skus);
      const allowedYears = new Set(f.allowed_years);
      const allowedPrices = new Set(f.allowed_prices);
      const allowedMD = new Set(f.allowed_md.map(([m, d]) => m + "-" + d));
      const allowedAliases = new Set(f.allowed_aliases);
      const text = rawText.trim();
      const v = [];
      const add = (rule, detail) => v.push({ rule, detail });
      const inter = (a, b) => [...a].some((x) => b.has(x));

      // V1 length
      const n = cpLen(text.replace(PUNCT_RE, ""));
      const strat = cfg.strategies[strategy];
      let maxChars = strat ? strat.max_chars : cfg.length.max_chars;
      let minChars = cfg.length.min_chars;
      if (strategy === "light" && !sc.proactive) {
        maxChars = cfg.length.reply_light_max ?? maxChars;
        minChars = cfg.length.reply_light_min ?? minChars;
      }
      if (pc.light_only) maxChars = Math.min(maxChars, 50);
      if (n > maxChars) add("V1", `${n} 字，超过上限 ${maxChars}`);
      if (n < minChars) add("V1", `${n} 字，少于下限 ${minChars}`);
      // V2
      const ex = (text.match(/[!！]/g) || []).length;
      if (ex > cfg.punctuation.max_exclamations) add("V2", `感叹号 ${ex} 个`);
      const emojis = text.match(EMOJI_RE) || [];
      if (emojis.length > cfg.punctuation.max_emoji) add("V2", `emoji ${emojis.length} 个`);
      const bad = emojis.filter((e) => !cfg.punctuation.emoji_whitelist.includes(e));
      if (bad.length) add("V2", `非白名单 emoji：${bad.join("")}`);
      // V3 preferred name
      if (sc.proactive && !text.includes(c.client.preferred_name)) add("V3", `没有使用偏好称呼「${c.client.preferred_name}」`);
      // V11 sentences
      if (sc.proactive) {
        const sents = splitSentences(text).filter((s) => s.trim());
        if (sents.length > cfg.length.max_sentences) add("V11", `${sents.length} 句，超过 ${cfg.length.max_sentences} 句`);
      }
      // word lists
      for (const wl of this.wordlists) {
        if (wl.key === "R4_reserve" && c.context && c.context.reserved_sku) continue;
        const hits = this.wordlistHits(wl, text);
        if (hits.length) add(wl.rule, "命中：" + [...new Set(hits)].join("、"));
      }
      // R3 hallucination
      const found = this.findProducts(text);
      const mentions = found.map(([, s]) => s);
      for (const [alias, skus] of found) {
        if (!inter(skus, allowedSkus) && !allowedAliases.has(alias)) add("R3", `提到了输入中没有的产品「${alias}」`);
      }
      for (const y of findYears(text)) if (!allowedYears.has(y)) add("R3", `年份 ${y} 不在输入中`);
      const prices = findPrices(text);
      for (const p of prices) if (!allowedPrices.has(p)) add("R3", `价格 ${fmtG(p)} 不在输入中`);
      for (const [m, d] of findMD(text)) if (!allowedMD.has(m + "-" + d)) add("R3", `日期 ${m}月${d}日 不在输入中`);
      // R9
      const spend = c.client.spend_12m;
      if (spend && prices.some((p) => Math.abs(p - spend) < 1)) add("R9", "写出了客户的累计消费金额");
      // R10
      if (pc.block_marketing) {
        const nonPurchased = mentions.filter((s) => !inter(s, purchased));
        const ev = c.context && c.context.event;
        if (nonPurchased.length || prices.length || (ev && text.includes(ev.name))) add("R10", "敏感状态下出现了营销内容（产品/价格/活动）");
      }
      // R11
      if (c.send_date in (cfg.no_celebration_days || {})) {
        const hits = cfg.celebration_words.filter((w) => text.includes(w));
        if (hits.length) add("R11", "不宜庆祝的日子出现：" + hits.join("、"));
      }
      // scenario playbook
      const checks = sc.checks || {};
      if (checks.no_product && mentions.length) add("S1", "问候消息里出现了产品");
      if (checks.no_price && prices.length) add("S1", "问候消息里出现了价格");
      if ("max_products" in checks) {
        const distinct = new Set(mentions.map((s) => [...s].sort().join("|")));
        if (distinct.size > checks.max_products) add("S2", `推荐了 ${distinct.size} 款产品，超过 ${checks.max_products} 款`);
      }
      if (checks.price_cap_multiplier && c.client.purchases && c.client.purchases.length) {
        const histMax = Math.max(...c.client.purchases.map((p) => p.price || 0));
        if (histMax) {
          const cap = histMax * checks.price_cap_multiplier;
          for (const skus of mentions) {
            for (const s of skus) {
              const price = cfg.prices[s];
              if (price && price > cap && !purchased.has(s)) add("S2", `${s} 价格 ${price} 超过客户历史单笔最高 × ${checks.price_cap_multiplier}（${fmtG(cap)}）`);
            }
          }
        }
      }
      if (checks.first_sentence_no_policy) {
        const pn = c.client.preferred_name;
        let body = text;
        if (text.startsWith(pn)) { const k = text.indexOf("，"); body = k === -1 ? text : text.slice(k + 1); }
        const first = splitSentences(body)[0];
        const hits = ["折扣", "优惠", "统一价", "统一零售", "会员价", "让步", "没法少", "便宜不了"].filter((w) => first.includes(w));
        if (hits.length) add("S6", "第一句就谈价格政策：" + hits.join("、"));
      }
      if (checks.only_purchased_products) {
        if (mentions.some((s) => !inter(s, purchased))) add("S3", "售后关怀里推荐了未购买的产品");
      }
      return v;
    }

    bigrams(text) {
      const t = Array.from(text.replace(PUNCT_RE, ""));
      const s = new Set();
      for (let i = 0; i < t.length - 1; i++) s.add(t[i] + t[i + 1]);
      return s;
    }
    jaccard(a, b) {
      const x = this.bigrams(a), y = this.bigrams(b);
      const uni = new Set([...x, ...y]);
      if (!uni.size) return 0;
      let inter = 0;
      for (const g of x) if (y.has(g)) inter++;
      return inter / uni.size;
    }
    checkSet(texts) {
      const v = [];
      const th = this.cfg.similarity.max_jaccard;
      for (let i = 0; i < texts.length; i++)
        for (let j = i + 1; j < texts.length; j++) {
          const s = this.jaccard(texts[i], texts[j]);
          if (s > th) v.push({ rule: "SET", detail: `第 ${i + 1} 条与第 ${j + 1} 条相似度 ${s.toFixed(2)} > ${th}` });
        }
      if (texts.length !== 3) v.push({ rule: "SET", detail: `候选数量为 ${texts.length}，应为 3` });
      return v;
    }
  }

  if (typeof module !== "undefined" && module.exports) module.exports = { RuleChecker };
  else root.RuleChecker = RuleChecker;
})(typeof self !== "undefined" ? self : this);
