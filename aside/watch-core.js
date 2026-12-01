// 관제(watchdog) 판단: 시트·우편함을 읽기만 해서 ① 상황판 글 ② 늦은 일 알림 댓글을 만듦
//  화면·저장소·네트워크를 건드리지 않는 순수 함수 → GitHub Actions(tools/watch.mjs)와 시험이 같은 코드를 씀
//  원칙: 공개 저장소에 올라가므로 매출·수량·품목·사람 이름은 담지 않음. 있다/없다 · 시각 · 건수만
(function (G) {
  const MIN = 60e3, HOUR = 3600e3, DAY = 86400e3;
  const kst = (ms) => new Date(ms + 9 * HOUR);
  const ymd = (ms) => kst(ms).toISOString().slice(0, 10);
  const hmOf = (ms) => { const t = kst(ms); return t.getUTCHours() * 60 + t.getUTCMinutes(); };
  const hhmm = (ms) => (ms ? kst(ms).toISOString().slice(11, 16) : "–");
  const mdhm = (ms) => (ms ? kst(ms).toISOString().slice(5, 16).replace("-", ".").replace("T", " ") : "–");
  const addDay = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
  const atKst = (day, hm) => Date.parse(day + "T00:00:00+09:00") + hm * MIN;
  const ago = (now, t) => { if (!t) return "없음"; const m = (now - t) / MIN; return m < 1 ? "방금" : m < 90 ? Math.round(m) + "분 전" : m < 48 * 60 ? Math.round(m / 60) + "시간 전" : Math.round(m / 1440) + "일 전"; };
  const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
  const has = (v) => v != null && !["", "0"].includes(String(v).trim());
  const ROLES = { store: "매장 어사이드", home: "집 어사이드", grok: "폰 그록 봇", claude: "클로드" };
  // 받는 쪽마다 늦었다고 보는 때 (첫 답 댓글이 없을 때) · 영업시간에만 세는 쪽은 hours
  const SLA = { store: { min: 120, hours: [9 * 60, 22 * 60] }, home: { min: 24 * 60 }, grok: { min: 24 * 60 }, claude: { min: 8 * 60 } };
  const AGENT_TAG = { store: "[매장 어사이드]", home: "[집 어사이드]", grok: "(그록)", claude: "[클로드]" };

  const formTo = (body) => { const m = /###\s*받는 쪽[^\n]*\n+\s*([^\n]+)/.exec(String(body || "")); const v = m ? m[1].trim() : ""; return Object.keys(ROLES).find((k) => ROLES[k] === v) || ""; };
  // 그록은 댓글을 못 달고 KM 이 그록이 만든 링크로 새 글을 올림 → 제목에 '그록'과 원래 글 번호(또는 '그록 연결됨')가 있는 새 글을 그록의 답으로 봄
  const grokAnswered = (x, issues) => issues.some((y) => y.n !== x.n && y.at >= x.at && /그록/.test(y.title) && (y.title.includes("#" + x.n) || /그록 연결됨/.test(y.title)));
  // 이슈 하나 → 필요한 것만 (본문·댓글 내용은 들고 다니지 않음)
  function slimIssue(it, comments) {
    const labels = (it.labels || []).map((l) => String(typeof l === "string" ? l : l.name || ""));
    const to = (labels.find((l) => /^to:(store|home|grok|claude)$/.test(l)) || "").slice(3) || formTo(it.body);
    const cs = (comments || []).map((c) => ({ at: Date.parse(c.created_at || "") || 0, who: whoSaid(c.body), bot: /\[bot\]$/.test((c.user || {}).login || ""), marker: (/<!--\s*(watch:[\w:-]+)\s*-->/.exec(c.body || "") || [])[1] || "", first: String(c.body || "").replace(/^\s*\[[^\]]+\]\s*/, "").split("\n")[0].slice(0, 12) }));
    return {
      n: it.number, title: String(it.title || "").slice(0, 80), state: it.state, to, labels,
      hub: labels.includes("hub"), epic: labels.includes("epic"), board: labels.includes("status-board"),
      doing: labels.includes("doing"), blocked: labels.includes("blocked"), urgent: labels.includes("urgent") || /###\s*급한 정도[^\n]*\n+\s*급함/.test(it.body || ""), trusted: /^(OWNER|MEMBER|COLLABORATOR)$/.test(String(it.author_association || "")),
      at: Date.parse(it.created_at || "") || 0, closedAt: Date.parse(it.closed_at || "") || 0, comments: cs, pr: !!it.pull_request,
    };
  }
  // 댓글 첫머리로 누가 썼는지: [매장 어사이드] · [집 어사이드] · [클로드] · (그록) · 그 밖
  function whoSaid(body) {
    if (G.AsideMail) return G.AsideMail.readComment({ body }).who; // 우편함 규칙과 같은 읽기 (짧은 첫머리 [매장] 도)
    const b = String(body || "").trim();
    if (/^\[매장 어사이드\]/.test(b)) return "store";
    if (/^\[집 어사이드\]/.test(b)) return "home";
    if (/^\[클로드\]/.test(b)) return "claude";
    if (/^\[?그록|\(그록\)/.test(b)) return "grok";
    return "";
  }
  // 영업시간만 센 지난 분 (store 처럼 hours 가 있을 때). 아니면 그냥 지난 분
  function busyMinutes(from, to, hours) {
    if (!hours) return Math.max(0, (to - from) / MIN);
    let m = 0;
    for (let d = ymd(from); d <= ymd(to); d = addDay(d, 1)) {
      const a = Math.max(from, atKst(d, hours[0])), b = Math.min(to, atKst(d, hours[1]));
      if (b > a) m += (b - a) / MIN;
    }
    return m;
  }

  // 늦은 일 알림: 받는 쪽 차례(mail-core 의 상태 new·ok)인데 기준 시간을 넘긴 글에, 그 차례마다 한 번
  //  하는 중(doing)이라 했는데 오래 소식이 없으면 그것도 한 번. items = mail-core parseIssue + { s: mailState }
  //  차례는 '글을 연 때 또는 KM 이 마지막으로 말한 때'부터 셈 → KM 이 더 물으면 다시 셈, 받는 쪽이 답하면 멈춤
  function nudges(now, items) {
    const out = [];
    for (const x of items || []) {
      if (!x || !x.hub || !x.trusted || x.state !== "open" || !SLA[x.to] || !x.s) continue;
      const rule = SLA[x.to], limit = x.urgent ? Math.max(30, rule.min / 4) : rule.min;
      let since = 0, kind = "";
      if (x.s.key === "new" || x.s.key === "ok") { since = x.s.turnAt || x.at; kind = "late"; }
      else if (x.s.key === "doing" && x.s.reply && x.s.reply.at > (x.s.kmAt || 0)) { since = x.s.reply.at; kind = "stall"; }
      else continue;
      const marker = `watch:${kind}:${x.to}:${Math.floor(since / MIN)}`;
      if ((x.s.markers || []).includes(marker)) continue;
      const late = busyMinutes(since, now, rule.hours);
      if (late < (kind === "stall" ? Math.max(limit * 2, 4 * 60) : limit)) continue;
      const hrs = Math.round(late / 60 * 10) / 10, where = rule.hours ? " · 영업시간 기준" : "";
      const tip = x.to === "store" || x.to === "home" ? "책상 화면이 열려 있는지, 어사이드 되풀이 일(5분마다)이 켜져 있는지 봐 주세요." : x.to === "grok" ? "그록에게 \"우편함 봐\" 라고 말해 주세요." : "클로드에게 \"우편함 봐\" 라고 말해 주세요.";
      const head = kind === "stall" ? `⏳ ${ROLES[x.to]} 가 '하는 중'이라 한 뒤 ${hrs}시간${where} 소식이 없어요.` : `⏰ ${x.urgent ? "⚡ 급한 일 · " : ""}${ROLES[x.to]} 의 답이 아직 없어요 (${hrs}시간${where}).`;
      out.push({ n: x.n, marker, kind, body: `${head}\n${tip}\n\n<!-- ${marker} -->` });
    }
    return out;
  }

  // 상황판 글 (마크다운). d = 시트 전체(없으면 null), light = 시트 상태 칸, issues = 열린 글 + 최근 닫힌 글
  function board(now, o) {
    o = o || {};
    const d = o.full || {}, L = o.light || {}, issues = o.issues || [], T = ymd(now), Y = addDay(T, -1), hm = hmOf(now);
    const ok = (b) => (b ? "✅" : "❌"), warn = [], note = [];
    // 1) 네 쪽 + GW Agent
    const lastBy = (who) => Math.max(0, ...issues.flatMap((x) => x.comments.filter((c) => c.who === who).map((c) => c.at)), ...(who === "grok" ? issues.filter((x) => /그록/.test(x.title) && x.to === "claude").map((x) => x.at) : []));
    const desk = d.asideDesk || {}, ag = L.misAgent || d.misAgent || {}, diag = L.gwDiag || d.gwDiag || {}, adiag = d.asideDiag || {};
    const deskOn = desk.at && (desk.reads !== "off" || desk.orders !== "off");
    const rows = [
      ["매장 어사이드", desk.at ? `책상 ${ago(now, desk.at)} · ${desk.instr || "-"}${desk.stop ? " · 멈춤" : ""}` : "책상 소식 없음", ago(now, lastBy("store"))],
      ["집 어사이드", "—", ago(now, lastBy("home"))],
      ["폰 그록 봇", "—", ago(now, lastBy("grok")) + " (그록이 만든 글)"],
      ["클로드", "—", ago(now, lastBy("claude"))],
      ["피클 허브 (드라이브 장부)", desk.ledger === "on" ? `매장 어사이드가 장부를 본 때 ${ago(now, desk.ledgerAt)}` : "다리 꺼짐 (D-05·D-06 뒤 KM 이 켬)", "—"],
      ["GW Agent (크롬 확장)", ag.at ? `${ago(now, ag.at)} · ${ag.ver || "-"}${diag.code && now - (diag.at || 0) < 6 * HOUR ? " · 진단 " + diag.code : ""}` : "소식 없음", "—"],
    ];
    if (deskOn && now - desk.at > 3 * HOUR) warn.push(`매장 책상 화면 소식이 ${ago(now, desk.at)} — 매장 PC·어사이드 확인`);
    if (adiag.at && now - adiag.at < DAY && (!desk.at || adiag.at >= (desk.at - MIN))) warn.push(`어사이드 멈춤: ${String(adiag.why || adiag.code || "").slice(0, 80)}`);
    if (hm >= 8 * 60 && hm <= 22 * 60 && ag.at && now - ag.at > 30 * MIN && !/^aside/.test(String(ag.ver || ""))) warn.push(`GW Agent 소식이 ${ago(now, ag.at)} — 매장 PC 크롬 확인`);
    if (diag.code && now - (diag.at || 0) < 6 * HOUR) warn.push(`GW Agent 진단: ${diag.code}`);
    // 2) 우편함
    const open = issues.filter((x) => x.hub && x.trusted && x.state === "open");
    const per = Object.keys(ROLES).map((k) => { const xs = open.filter((x) => x.to === k); const oldest = xs.reduce((a, x) => (!a || x.at < a ? x.at : a), 0); return [ROLES[k], xs.length, xs.filter((x) => x.doing).length, xs.filter((x) => x.blocked).length, oldest ? ago(now, oldest) : "—"]; });
    const closed7 = issues.filter((x) => x.hub && x.trusted && x.state === "closed" && now - x.closedAt < 7 * DAY);
    const ttc = closed7.map((x) => (x.closedAt - x.at) / HOUR).sort((a, b) => a - b);
    const noTo = open.filter((x) => !x.to).length, strangers = issues.filter((x) => x.hub && !x.trusted && x.state === "open").length;
    if (noTo) warn.push(`받는 쪽이 없는 우편함 글 ${noTo}개`);
    open.filter((x) => x.blocked).forEach((x) => warn.push(`#${x.n} 막힘 — 댓글 확인`));
    // 3) 자료 신선도 (있다/없다 · 시각만)
    const fresh = [];
    if (o.full) {
      const md = d["menuDay." + Y], sd = d["setDay." + Y];
      fresh.push(["어제 Gross (forecast)", ok(has(((d.forecast || {})[Y] || {}).act)), ""]);
      fresh.push(["어제 메뉴 판매", ok(!!md), md && md.at > 1e12 ? mdhm(md.at) : ""]);
      fresh.push(["어제 세트 판매", ok(!!sd), sd && sd.at > 1e12 ? mdhm(sd.at) : ""]);
      for (const [k, name] of [["misRecvScan", "입고현황"], ["misOrderScan", "주문현황"], ["misXferScan", "매장간이동"], ["misSetScan", "세트 현황"]]) { const v = d[k] || {}; fresh.push([name + " 읽은 때", ok(v.at && now - v.at < 36 * HOUR), v.at ? mdhm(v.at) : "없음"]); }
      const nw = d.nowSales || {}, todaySlots = [12, 16, 20].filter((h) => hm >= h * 60 + 30);
      fresh.push(["오늘 값 (12·16·20시)", todaySlots.length ? ok(nw.day === T && (nw.at || 0) >= atKst(T, todaySlots[todaySlots.length - 1] * 60)) : "⏳", nw.at ? mdhm(nw.at) : "없음"]);
      fresh.push(["마감 기록 (어제 daySnap)", ok(!!d["daySnap." + Y]), ""]);
      // 지난달 비교수불부 (label-list 12.01 새 일 · MIS 조회만): 마감 확인(ok)된 것만 ✅ · 앱이 5일부터 씀 → 그 전엔 없어도 ⏳
      const PM = addDay(T.slice(0, 8) + "01", -1).slice(0, 7), lm = d["ledgerMis." + PM];
      fresh.push([`지난달 비교수불부 (${PM})`, lm ? (lm.ok ? "✅" : "⚠️ 마감 전 값") : +T.slice(8) < 5 ? "⏳" : "❌", lm && lm.at ? mdhm(lm.at) : "없음"]);
      if (!lm && +T.slice(8) >= 5) note.push(`지난달(${PM}) 비교수불부가 아직 없음 — 5일부터 앱이 씀`);
      if (hm >= 12 * 60 && !d["menuDay." + Y]) warn.push("어제 메뉴 판매가 정오가 지나도 없음");
      if (todaySlots.length && !(nw.day === T && (nw.at || 0) >= atKst(T, todaySlots[todaySlots.length - 1] * 60))) note.push(`오늘 값(${todaySlots.map((h) => h + "시").join("·")})이 안 들어옴 — 마지막 ${nw.at ? mdhm(nw.at) : "없음"}`);
      if (!d["daySnap." + Y]) { const ds = Object.keys(d).filter((k) => /^daySnap\./.test(k)).sort(); note.push(`어제 마감 기록 없음 — 마지막 ${ds.length ? ds[ds.length - 1].slice(-5).replace("-", ".") : "없음"}`); }
    }
    // 4) 섀도
    const runs = Object.values(((d.asideShadow || {}).runs) || {}).filter(isObj).sort((a, b) => b.at - a.at);
    const r7 = runs.filter((r) => now - r.at < 7 * DAY);
    const L1 = [];
    L1.push(`<!-- watch:board -->`);
    L1.push(`# 📊 허브 상황판`);
    L1.push(`관제가 1시간마다 고칩니다 · 마지막 ${mdhm(now)} (한국 시각) · 시트는 읽기만 · 매출·수량·이름은 담지 않음\n`);
    L1.push(`## 지금 볼 것`);
    L1.push(warn.length || note.length ? warn.map((w) => `- 🔴 ${w}`).concat(note.map((w) => `- 🟡 ${w}`)).join("\n") : "- 🟢 없음");
    L1.push(`\n## 네 쪽`);
    L1.push(`| 누구 | 상태 | 마지막 댓글 |\n|---|---|---|`);
    rows.forEach((r) => L1.push(`| ${r.join(" | ")} |`));
    L1.push(`\n## 우편함`);
    L1.push(`| 받는 쪽 | 열린 일 | 하는 중 | 막힘 | 가장 오래된 |\n|---|---|---|---|---|`);
    per.forEach((r) => L1.push(`| ${r.join(" | ")} |`));
    // 열린 일 하나하나 (상태는 mail-core 의 mailState 로 — 폰 우편함과 같은 말)
    const items = Array.isArray(o.items) ? o.items : [], openItems = items.filter((x) => x.state === "open");
    const ORDER = ["ok", "blocked", "answered", "new", "doing"];
    if (openItems.length) {
      L1.push(`\n### 열린 일`);
      openItems.sort((a, b) => (b.urgent - a.urgent) || (ORDER.indexOf(a.s.key) - ORDER.indexOf(b.s.key)) || (a.at - b.at)).slice(0, 15).forEach((x) => {
        const rp = x.s.reply && x.s.reply.text ? ` — “${x.s.reply.text.slice(0, 50)}”` : "";
        L1.push(`- ${x.urgent ? "⚡ " : ""}${x.s.emoji} ${x.s.label} · ${ROLES[x.to] || "받는 쪽 없음"} · [#${x.n} ${String(x.title).replace(/^(⚡\s*)?\[[^\]]+\]\s*/, "").replace(/[\[\]]/g, "").slice(0, 50)}](${x.url}) · ${ago(now, x.at)}${rp}`);
      });
    }
    const done7 = items.filter((x) => x.state === "closed" && now - x.closedAt < 7 * DAY).sort((a, b) => b.closedAt - a.closedAt).slice(0, 5);
    if (done7.length) { L1.push(`\n### 최근 끝난 일`); done7.forEach((x) => L1.push(`- ✅ [#${x.n} ${String(x.title).replace(/^(⚡\s*)?\[[^\]]+\]\s*/, "").replace(/[\[\]]/g, "").slice(0, 50)}](${x.url}) · ${ago(now, x.closedAt)}${x.s.reply && x.s.reply.text ? ` — “${x.s.reply.text.slice(0, 50)}”` : ""}`)); }
    // label-list 의 [업무] 흐름 (레미 → 클로드 코드 → GPT 반박 → 승인 카드): 같은 판에서 보이게
    if (Array.isArray(o.work)) {
      const ws = o.work.slice().sort((a, b) => a.at - b.at);
      L1.push(`\n### label-list [업무] 흐름`);
      L1.push(ws.length ? `열린 일 ${ws.length}개 · 가장 오래된 ${ago(now, ws[0].at)}\n` + ws.slice(0, 5).map((w) => `- [#${w.n} ${String(w.title).replace(/^\[업무\]\s*/, "").replace(/[\[\]]/g, "").slice(0, 50)}](${w.url}) · ${ago(now, w.at)}`).join("\n") : "열린 일 없음");
    }
    L1.push(`\n최근 7일 끝난 일 ${closed7.length}개${ttc.length ? ` · 끝내기까지 가운데 ${Math.round(ttc[Math.floor(ttc.length / 2)] * 10) / 10}시간` : ""}${strangers ? ` · 모르는 사람 글 ${strangers}개(무시)` : ""}`);
    if (fresh.length) { L1.push(`\n## 자료 (어제 = ${Y})`); L1.push(`| 무엇 | 됐나 | 시각 |\n|---|---|---|`); fresh.forEach((r) => L1.push(`| ${r.join(" | ")} |`)); }
    L1.push(`\n## 섀도 (GW Agent 와 맞춰 보기)`);
    L1.push(r7.length ? `최근 7일 ${r7.length}번 · 통과 ${r7.filter((r) => r.ok).length}번 · 마지막 ${mdhm(r7[0].at)} ${r7[0].kind || ""} 같음 ${r7[0].same || 0} · 다름 ${r7[0].nDiff || 0} · 없음 ${r7[0].nMiss || 0}` : "아직 없음 (섀도를 켜면 여기 나옴)");
    L1.push(`\n---\n[우편함 전체](https://github.com/MFGKOREA/order.html/issues?q=is%3Aopen+label%3Ahub) · [진행표](https://github.com/MFGKOREA/order.html/blob/main/docs/aside/connect.md) · [프로그램](https://github.com/MFGKOREA/order.html/blob/main/docs/program/README.md)`);
    return { md: L1.join("\n"), warn, note };
  }

  G.AsideWatch = { slimIssue, whoSaid, busyMinutes, nudges, board, SLA, ROLES };
})(typeof self !== "undefined" ? self : globalThis);
