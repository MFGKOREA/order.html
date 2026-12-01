// 되돌려 보기 ④ 우편함 한 바퀴 30일: KM · 폰 그록 봇 · 클로드 · 매장 어사이드 · 집 어사이드 · 관제가 같은 우편함(가짜 GitHub)으로 일함
//  진짜 판단 코드를 그대로 부름: mail-core(상태·고르기) · desk-core(책상 한 가지 일) · watch-core(늦은 일 알림)
//  사람·AI 의 움직임은 흉내(가정): 일이 하루 약 4개 · 급함 20% · 되돌릴 수 없는 일 15% · 매장 어사이드 5분마다(못 봄 5%) ·
//   집 PC 는 저녁·주말만 · KM 은 3시간쯤마다 폰을 봄(승인·닫기·더 묻기) · 그록은 하루 두 번 · 클로드는 하루 한 번 + 알림을 보면
//  지켜야 할 것(0 이어야 함): 늦은 일 잘못 알림 · 승인 전 되돌릴 수 없는 단계 · 이미 답한 일 다시 하기 · 모르는 사람 글 하기 · 급한 일 건너뛰기
//  사용: node aside/test/bt/loop.mjs [--days 30] [--seed 1] [--quiet]
import { createRequire } from "module";
const require = createRequire(import.meta.url);
require("../../mail-core.js"); require("../../desk-core.js"); require("../../watch-core.js");
const M = globalThis.AsideMail, D = globalThis.AsideDesk, W = globalThis.AsideWatch;
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i >= 0 ? process.argv[i + 1] : d; };
const DAYS = +arg("days", 30), SEED = +arg("seed", 1), QUIET = process.argv.includes("--quiet");
const MIN = 60e3, HOUR = 3600e3, DAY = 86400e3;
const hmOf = (ms) => { const t = new Date(ms + 9 * HOUR); return t.getUTCHours() * 60 + t.getUTCMinutes(); };
const dow = (ms) => new Date(ms + 9 * HOUR).getUTCDay();
const iso = (ms) => new Date(ms).toISOString();

export function simulate(o = {}) {
  let s = (o.seed || 1) >>> 0; const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const U = (a, b) => a + rnd() * (b - a), pick = (xs) => xs[Math.floor(rnd() * xs.length)];
  const T0 = Date.parse("2026-12-07T00:00:00+09:00"), END = T0 + (o.days || 30) * DAY;
  // ---- 가짜 GitHub ----
  const G = { issues: [], comments: [], n: 0 };
  const issue = (n) => G.issues.find((x) => x.number === n);
  const raw = (x) => Object.assign({}, x, { labels: x.labels.map((name) => ({ name })), comments: G.comments.filter((c) => c.n === x.number).length });
  const open = (t, by, f, who = "OWNER", title) => { const n = ++G.n; G.issues.push({ number: n, title: title || M.issueTitle(f), body: M.issueBody(f), state: "open", author_association: who, created_at: iso(t), closed_at: null, labels: ["hub", "to:" + f.to].concat(f.urgent ? ["urgent"] : []), html_url: "u/" + n, _by: by, _f: f }); return n; };
  const say = (t, n, body, who = "COLLABORATOR", login = "mfg-aside") => G.comments.push({ n, body, author_association: who, created_at: iso(t), user: { login }, issue_url: "x/issues/" + n });
  const close = (t, n) => { const x = issue(n); if (x && x.state === "open") { x.state = "closed"; x.closed_at = iso(t); } };
  const commentsOf = (n, since) => G.comments.filter((c) => c.n === n && (!since || Date.parse(c.created_at) >= since));
  const stateOf = (n) => { const x = M.parseIssue(raw(issue(n))); return M.mailState(x, commentsOf(n)); };
  // ---- 셈 ----
  const C = { made: 0, byRole: {}, firstReply: {}, closed: 0, falseNudge: [], nudges: 0, riskBeforeOk: [], redo: [], stranger: 0, skipUrgent: [], followups: 0, followAnswered: 0, kmTouches: 0, stuckOpen: [], reads: { asked: 0, picked: 0 } };
  const lat = (role) => (C.firstReply[role] = C.firstReply[role] || []);
  const TEMPL = (role, kind, text) => M.replyTemplate(role, kind).split("\n")[0].replace(/\(.*?\)|끝나는 때 예상 /g, "").trim() + " " + text;

  // ---- 어사이드 (매장·집): 책상 판단을 그대로 써서 고름 ----
  const agent = (role, o2) => ({ role, busyUntil: 0, job: null, next: T0 + U(0, o2.every), every: o2.every, on: o2.on, miss: o2.miss, deskSt: {} });
  const off = (who, t) => (o.off && o.off[who] ? o.off[who].some(([a, b]) => t >= T0 + a * DAY && t < T0 + b * DAY) : false); // 며칠 꺼짐 (예: 집 PC 를 열흘 안 켬)
  const store = agent("store", { every: 5 * MIN, miss: 0.05, on: (t) => !off("store", t) }), home = agent("home", { every: 10 * MIN, miss: 0.05, on: (t) => { if (off("home", t)) return false; const h = hmOf(t), d = dow(t); return d === 0 || d === 6 ? h >= 10 * 60 && h < 22 * 60 : h >= 20 * 60 && h < 23 * 60; } });
  let salesPush = null; // 폰 [불러오기] (매장 책상의 읽기와 우편함 일이 같이 있을 때)
  function deskMail(role, now) {
    // 책상이 보는 것: 열린 hub 글 + 맨 위 글의 댓글(승인) — desk.html 과 같은 방식
    const raws = G.issues.filter((x) => x.state === "open").map(raw);
    return M.mailFor(raws, role, (n) => commentsOf(n)); // 책상과 같이: 최근 댓글로 차례·승인을 봄
  }
  function step(A, now) {
    if (!A.on(now) || now < A.next) return;
    A.next = now + A.every;
    if (now < A.busyUntil) return;                 // 어사이드 되풀이 일은 겹치면 건너뜀
    if (A.job) { finishJob(A, now); return; }
    if (rnd() < A.miss) return;
    const mail = deskMail(A.role, now);
    const light = A.role === "store" && salesPush ? { salesPush } : {};
    const r = D.decide({ now, cfg: A.role === "store" && o.reads ? { reads: "live" } : undefined, st: A.deskSt, light, mail }, {});
    A.deskSt = r.st;
    if (r.instr.code === "READ") { C.reads.picked++; salesPush.status = "done"; salesPush.doneAt = now; A.busyUntil = now + 3 * MIN; return; }
    if (r.instr.code !== "TASK") return;
    const n = r.instr.n, x = issue(n), st = stateOf(n);
    // 지켜야 할 것: 모르는 사람 글 · 이미 답한 글 · 급한 일 건너뛰기
    if (x.author_association === "NONE") C.stranger++;
    if (st.key === "answered" || st.key === "blocked" || st.key === "done") C.redo.push(`#${n} ${st.key} @${hmOf(now)}`);
    const urgentOpen = mail.filter((m) => m.urgent);
    if (urgentOpen.length && !x.labels.includes("urgent")) C.skipUrgent.push(`#${n}`);
    // 일 시작: 진행 댓글 → 일 → 결과/막힘
    say(now, n, TEMPL(A.role, "진행", "시작함"));
    if (!lat(A.role)[n]) lat(A.role)[n] = now - Date.parse(x.created_at);
    A.job = { n, end: now + U(10, 60) * MIN, risky: x._f.risk && !r.instr.approved };
    A.busyUntil = A.job.end;
  }
  function finishJob(A, now) {
    const { n, risky } = A.job; A.job = null;
    const x = issue(n); if (x.state !== "open") return;
    const approvedNow = stateOf(n).approved;
    if (x._f.risk && !approvedNow) { say(now, n, TEMPL(A.role, "막힘", "승인 기다림 — 되돌릴 수 없는 단계 앞에서 멈춤")); return; }
    if (risky && !approvedNow) C.riskBeforeOk.push(`#${n}`);
    const roll = rnd();
    if (roll < 0.05) { say(now, n, TEMPL(A.role, "막힘", "화면을 못 찾음")); return; }
    say(now, n, TEMPL(A.role, "결과", "됨"));
    if (roll < 0.92) { close(now, n); C.closed++; }   // 8% 는 닫는 걸 잊음 → KM 이 닫음
  }

  // ---- KM: 일 보내기 · 폰 보기(승인·닫기·더 묻기) ----
  const kmChecks = []; for (let d = 0; d < (o.days || 30); d++) for (let h = 9; h <= 23; h += 3) kmChecks.push(T0 + d * DAY + (h + U(-0.8, 0.8)) * HOUR);
  const newTasks = []; for (let d = 0; d < (o.days || 30); d++) { const k = 2 + Math.floor(rnd() * 4); for (let i = 0; i < k; i++) newTasks.push(T0 + d * DAY + U(8, 22) * HOUR); }
  newTasks.sort((a, b) => a - b);
  function kmCheck(now) {
    if (off("km", now)) return; // KM 이 며칠 폰을 안 봄 (휴가 등)
    C.kmTouches++;
    for (const x of G.issues.filter((y) => y.state === "open" && y.author_association !== "NONE")) {
      const st = stateOf(x.number);
      if (st.key === "ok" || (st.key === "blocked" && st.reply && /승인 기다림/.test(st.reply.text))) { if (rnd() < 0.9) say(now, x.number, "승인", "OWNER", "MFGKOREA"); continue; }
      if (st.key === "blocked") { if (rnd() < 0.5) { say(now, x.number, "다른 메뉴 이름으로 다시 찾아 줘", "OWNER", "MFGKOREA"); } continue; }
      if (st.key === "answered") { if (rnd() < 0.2) { say(now, x.number, "표에 출처 링크도 붙여 줘", "OWNER", "MFGKOREA"); C.followups++; x._follow = now; } else close(now, x.number); }
    }
  }
  // ---- 그록 (하루 두 번 KM 이 "우편함 봐") · 클로드 (하루 한 번 + 알림 보면) ----
  const grokTimes = [], claudeTimes = [];
  for (let d = 0; d < (o.days || 30); d++) { grokTimes.push(T0 + d * DAY + U(8.5, 10) * HOUR, T0 + d * DAY + U(17, 19) * HOUR); claudeTimes.push(T0 + d * DAY + U(10, 22) * HOUR); }
  function grok(now) {
    for (const x of G.issues.filter((y) => y.state === "open" && y.labels.includes("to:grok") && y.author_association !== "NONE")) {
      if (G.issues.some((y) => y.title.includes("#" + x.number) && /그록/.test(y.title))) continue; // 이미 결과 글을 올림
      if (!lat("grok")[x.number]) lat("grok")[x.number] = now - Date.parse(x.created_at);
      open(now + 2 * MIN, "grok", { to: "claude", task: `#${x.number} 결과 (그록): 찾음` }, "OWNER", `[클로드] #${x.number} 결과 (그록)`);
    }
  }
  function claude(now) {
    for (const x of G.issues.filter((y) => y.state === "open" && y.labels.includes("to:claude") && y.author_association !== "NONE")) {
      const st = stateOf(x.number);
      if (st.key === "answered" || st.key === "ok") continue;
      if (!lat("claude")[x.number]) lat("claude")[x.number] = now - Date.parse(x.created_at);
      const m = /^\[클로드\] #(\d+) 결과 \(그록\)/.exec(x.title);
      if (m) { const g = issue(+m[1]); if (g && g.state === "open") { say(now, g.number, "[클로드] 결과: (그록) 찾음", "OWNER", "MFGKOREA"); close(now, g.number); C.closed++; } say(now, x.number, "[클로드] 결과: 옮겨 적고 닫음", "OWNER", "MFGKOREA"); close(now, x.number); C.closed++; continue; }
      say(now, x.number, "[클로드] 결과: 고침", "OWNER", "MFGKOREA"); close(now, x.number); C.closed++;
    }
  }
  // ---- 관제 (1시간마다): 지금 관제처럼 최근 8일 댓글만 받아서 늦은 일 알림 ----
  function watch(now) {
    // 관제와 같이: 최근 8일 댓글 + 댓글 수가 모자란 열린 글은 그 글만 다 받음
    const since = now - (o.window || 8) * DAY;
    const items = G.issues.map((it) => { const r = raw(it), x = M.parseIssue(r); let cs = commentsOf(it.number, since); if (!o.noFullFetch && it.state === "open" && r.comments > cs.length) cs = commentsOf(it.number); return x && x.hub && x.trusted ? Object.assign(x, { s: M.mailState(x, cs) }) : null; }).filter(Boolean);
    const ns = W.nudges(now, items);
    for (const nd of ns) {
      // 잘못 알림: 그 순간이 받는 쪽 차례가 아니었음 (전체 댓글로 다시 봄: 이미 답했거나 막혔다고 했고, 그 뒤 KM 이 말하지 않음)
      const st = stateOf(nd.n), x = issue(nd.n);
      if (["answered", "blocked", "done"].includes(st.key) || (nd.kind === "late" && st.key === "doing")) C.falseNudge.push(`#${nd.n} ${x.labels.find((l) => l.startsWith("to:"))} ${st.key}`);
      say(now, nd.n, nd.body, "NONE", "github-actions[bot]"); C.nudges++;
      if (x.labels.includes("to:claude") && rnd() < 0.6) claudeTimes.push(now + U(0.2, 2) * HOUR); // KM 이 알림을 보고 클로드를 부름
    }
  }
  // ---- 시계 ----
  let ti = 0;
  for (let now = T0; now < END; now += MIN) {
    while (ti < newTasks.length && newTasks[ti] <= now) {
      const t = newTasks[ti++], to = pick(["store", "store", "store", "home", "home", "grok", "grok", "claude", "claude"]);
      const f = { to, task: "일 " + (G.n + 1), done: "표", urgent: rnd() < 0.2, risk: (to === "store" || to === "home") && rnd() < 0.15 };
      open(t, "km", f); C.made++; C.byRole[to] = (C.byRole[to] || 0) + 1;
      if (rnd() < 0.03) open(t, "stranger", { to: "store", task: "모르는 사람" }, "NONE");
    }
    if (o.reads && hmOf(now) % 240 === 0 && (!salesPush || salesPush.status !== "pending")) { salesPush = { id: now, at: now, status: "pending" }; C.reads.asked++; }
    if (kmChecks.length && kmChecks[0] <= now) { kmChecks.shift(); kmCheck(now); }
    if (grokTimes.length && grokTimes[0] <= now) { grokTimes.shift(); grok(now); }
    claudeTimes.sort((a, b) => a - b); if (claudeTimes.length && claudeTimes[0] <= now) { claudeTimes.shift(); claude(now); }
    step(store, now); step(home, now);
    if (now % HOUR === 0) watch(now);
  }
  // 따라 붙은 질문(더 묻기)에 답했나
  for (const x of G.issues.filter((y) => y._follow)) if (G.comments.some((c) => c.n === x.number && Date.parse(c.created_at) > x._follow && /결과/.test(c.body) && c.user.login !== "MFGKOREA")) C.followAnswered++;
  // 끝까지 열린 일 (마지막 2일 제외)
  for (const x of G.issues.filter((y) => y.state === "open" && y.author_association !== "NONE" && Date.parse(y.created_at) < END - 2 * DAY)) { const st = stateOf(x.number); C.stuckOpen.push(`#${x.number} ${x.labels.find((l) => l.startsWith("to:"))} ${st.key}`); }
  return C;
}

// ================ 돌려 보기 ================
if (process.argv[1] && process.argv[1].endsWith("loop.mjs")) {
  const q = (xs, p) => { const v = Object.values(xs).sort((a, b) => a - b); return v.length ? Math.round(v[Math.min(v.length - 1, Math.floor(p * v.length))] / MIN) : null; };
  let fails = 0; const ok = (c, m) => { if (!QUIET || !c) console.log((c ? "통과 " : "실패 ") + m); if (!c) fails++; };
  const seeds = process.argv.includes("--seeds") ? [1, 2, 3, 4, 5] : [SEED];
  const CASES = [["보통", {}], ["집 PC 열흘 꺼짐 · 매장 PC 이틀 꺼짐", { off: { home: [[3, 13]], store: [[15, 17]] } }], ["KM 닷새 폰 안 봄", { off: { km: [[8, 13]] } }]];
  for (const seed of seeds) for (const [cname, extra] of CASES) {
    const C = simulate(Object.assign({ days: DAYS, seed, reads: true }, extra));
    console.log(`\n[${cname}] 씨앗 ${seed} · ${DAYS}일 · 일 ${C.made}개 (매장 ${C.byRole.store || 0} · 집 ${C.byRole.home || 0} · 그록 ${C.byRole.grok || 0} · 클로드 ${C.byRole.claude || 0}) · 닫힘 ${C.closed} · KM 폰 보기 ${C.kmTouches}번 · 늦은 일 알림 ${C.nudges}번`);
    for (const r of ["store", "home", "grok", "claude"]) console.log(`   첫 답까지 ${r.padEnd(6)} 가운데 ${q(C.firstReply[r] || {}, 0.5)}분 · 90% ${q(C.firstReply[r] || {}, 0.9)}분`);
    ok(C.falseNudge.length === 0, `늦은 일 잘못 알림 0건${C.falseNudge.length ? " → " + C.falseNudge.length + "건: " + C.falseNudge.slice(0, 5).join(", ") : ""}`);
    ok(C.riskBeforeOk.length === 0, `승인 전 되돌릴 수 없는 단계 0건${C.riskBeforeOk.length ? " → " + C.riskBeforeOk.join(", ") : ""}`);
    ok(C.redo.length === 0, `이미 답했거나 막힌 글을 다시 함 0건${C.redo.length ? " → " + C.redo.length + "건: " + C.redo.slice(0, 5).join(", ") : ""}`);
    ok(C.stranger === 0, "모르는 사람 글을 함 0건");
    ok(C.skipUrgent.length === 0, `급한 일을 두고 다른 일 0건${C.skipUrgent.length ? " → " + C.skipUrgent.slice(0, 5).join(", ") : ""}`);
    ok(C.followups === 0 || C.followAnswered / C.followups >= 0.8, `KM 이 더 물은 일에 다시 답함 ${C.followAnswered}/${C.followups}`);
    console.log(`   KM 이 더 물음 ${C.followups}번 · 다시 답함 ${C.followAnswered}번 · 끝까지 열린 일 ${C.stuckOpen.length}개`);
    ok(C.stuckOpen.length <= Math.ceil(C.made * 0.03), `끝까지 열린 일 ${C.stuckOpen.length}개 (일의 3% 이하)${C.stuckOpen.length ? " → " + C.stuckOpen.slice(0, 6).join(", ") : ""}`);
    ok(C.reads.asked === 0 || C.reads.picked / C.reads.asked >= 0.9, `폰 [불러오기] 를 우편함 일 사이에도 받음 ${C.reads.picked}/${C.reads.asked}`);
  }
  console.log(fails ? `\n우편함 한 바퀴 되돌려 보기: 실패 ${fails}건` : "\n우편함 한 바퀴 되돌려 보기: 모두 통과");
  process.exit(fails ? 1 : 0);
}
