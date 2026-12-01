// 관제(watch-core.js) 시험 — node --test aside/test/
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "module";
createRequire(import.meta.url)("../mail-core.js"); createRequire(import.meta.url)("../watch-core.js");
const W = globalThis.AsideWatch, MIN = 60e3, HOUR = 3600e3;
const at = (day, hhmm) => Date.parse(`${day}T${hhmm}:00+09:00`);
const raw = (n, o = {}) => ({ number: n, title: o.title || "일 " + n, state: o.state || "open", author_association: o.who || "OWNER", created_at: new Date(o.at).toISOString(), closed_at: o.closed ? new Date(o.closed).toISOString() : null, labels: (o.labels || ["hub", "to:store"]).map((name) => ({ name })), body: o.body || "" });
const cm = (body, t, login = "MFGKOREA") => ({ body, created_at: new Date(t).toISOString(), user: { login } });

test("누가 썼나: 댓글 첫머리", () => {
  assert.equal(W.whoSaid("[매장 어사이드] 결과: 됨"), "store"); assert.equal(W.whoSaid("  [집 어사이드]\n결과"), "home");
  assert.equal(W.whoSaid("[클로드] 확인함"), "claude"); assert.equal(W.whoSaid("결과: 됨"), "");
});

test("영업시간만 셈: 매장은 09~22시", () => {
  assert.equal(W.busyMinutes(at("2026-12-01", "21:00"), at("2026-12-02", "10:00"), [540, 1320]), 120);
  assert.equal(W.busyMinutes(at("2026-12-01", "23:00"), at("2026-12-02", "08:00"), [540, 1320]), 0);
  assert.equal(W.busyMinutes(at("2026-12-01", "10:00"), at("2026-12-01", "11:30")), 90);
});

test("늦은 일 알림: 받는 쪽 차례인데 기준을 넘긴 것만 · 차례마다 한 번 · 모르는 사람·막힘·답 옴은 빼고", () => {
  const M = globalThis.AsideMail, now = at("2026-12-01", "15:00");
  const mk = (n, o, cs = []) => { const x = M.parseIssue(raw(n, o)); return Object.assign(x, { s: M.mailState(x, cs) }); };
  const c = (body, t, who = "COLLABORATOR", login = "mfg-aside") => ({ body, created_at: new Date(t).toISOString(), author_association: who, user: { login } });
  const xs = [
    mk(3, { at: at("2026-12-01", "10:00") }),                                                                         // 매장 5시간 → 알림
    mk(4, { at: at("2026-12-01", "14:00") }),                                                                         // 1시간 → 아직
    mk(5, { at: at("2026-12-01", "08:00") }, [c("[매장 어사이드] 결과: 됨", at("2026-12-01", "09:10"))]),           // 답 옴
    mk(6, { at: at("2026-12-01", "08:00") }, [c("[매장 어사이드] 막힘: 메뉴 없음", at("2026-12-01", "09:10"))]),     // 막힘
    mk(7, { at: at("2026-12-01", "08:00"), who: "NONE" }),                                                            // 모르는 사람
    mk(9, { at: at("2026-11-29", "10:00"), labels: ["hub", "to:home"] }),                                             // 집 2일 넘음 → 알림
    mk(12, { at: at("2026-12-01", "08:00"), labels: ["hub", "to:claude"] }, [c("[클로드] 결과: 봄", at("2026-12-01", "08:30"), "OWNER", "MFGKOREA")]),
    mk(13, { at: at("2026-11-30", "10:00"), labels: ["hub", "to:claude"] }),                                          // 클로드 8시간 넘음 → 알림
    mk(14, { at: at("2026-11-28", "10:00") }, [c("[매장 어사이드] 결과: 됨", at("2026-11-28", "11:00")), c("출처도 붙여 줘", at("2026-12-01", "11:00"), "OWNER", "MFGKOREA")]), // KM 이 더 물음 11시부터 → 알림
    mk(15, { at: at("2026-12-01", "08:00") }, [c("⏰ …\n<!-- watch:late:store:" + Math.floor(at("2026-12-01", "08:00") / 60e3) + " -->", at("2026-12-01", "11:00"), "NONE", "github-actions[bot]")]), // 이 차례엔 이미 알림
    mk(16, { at: at("2026-11-30", "08:00") }, [c("[매장 어사이드] 진행: 시작함", at("2026-11-30", "09:00"))]),       // 하는 중 후 오래 → 멈춤 알림
  ];
  const ns = W.nudges(now, xs);
  assert.deepEqual(ns.map((x) => x.n + ":" + x.kind), ["3:late", "9:late", "13:late", "14:late", "16:stall"]);
  assert.match(ns[0].body, /매장 어사이드.*답이 아직 없어요.*영업시간/s); assert.match(ns[0].body, /<!-- watch:late:store:\d+ -->/);
  assert.match(ns[4].body, /하는 중/);
});

test("상황판: 값 없이 있다/없다·시각·건수 · 지금 볼 것", () => {
  const now = at("2026-12-01", "14:00");
  const full = {
    forecast: { "2026-11-30": { act: "5123456" } }, "menuDay.2026-11-30": { at: at("2026-12-01", "06:43"), rows: [{ m: "비밀메뉴", q: 77 }] },
    misRecvScan: { at: at("2026-12-01", "10:00") }, nowSales: { at: at("2026-12-01", "12:40"), day: "2026-12-01", gross: 987654 },
    asideDesk: { at: at("2026-12-01", "09:00"), reads: "shadow", orders: "off", instr: "IDLE" }, asideShadow: { runs: { 1: { at: at("2026-12-01", "10:45"), ok: true, kind: "recv", same: 31, nDiff: 0, nMiss: 0 } } },
  };
  const light = { misAgent: { at: at("2026-12-01", "13:59"), ver: "1.17.7", mode: "ondemand" }, gwDiag: { code: "vpn", at: at("2026-11-24", "10:00") } };
  const issues = [W.slimIssue(raw(3, { at: at("2026-12-01", "10:00") }), []), W.slimIssue(raw(4, { at: at("2026-12-01", "10:00"), labels: ["hub", "to:home", "blocked"] }), []), W.slimIssue(raw(9, { at: at("2026-11-29", "10:00"), labels: ["hub"], body: "### 받는 쪽\n\n폰 그록 봇" }), [])];
  const b = W.board(now, { full, light, issues });
  assert.match(b.md, /# 📊 허브 상황판/); assert.match(b.md, /<!-- watch:board -->/);
  assert.match(b.md, /\| 매장 어사이드 \| 1 \| 0 \| 0 \|/); assert.match(b.md, /\| 폰 그록 봇 \| 1 \|/);
  assert.match(b.md, /어제 Gross \(forecast\) \| ✅/); assert.match(b.md, /어제 세트 판매 \| ❌/); assert.match(b.md, /같음 31 · 다름 0/);
  assert.ok(b.warn.some((w) => /책상 화면 소식이/.test(w)), "책상 소식이 3시간 넘으면 경고");
  assert.ok(b.warn.some((w) => /#4 막힘/.test(w)));
  assert.ok(!b.warn.some((w) => /진단: vpn/.test(w)), "오래된 진단은 경고로 안 올림");
  assert.doesNotMatch(b.md, /5123456|987654|비밀메뉴|77/, "매출·수량·메뉴 이름이 안 새어 나감");
});

test("상황판: 지난달 비교수불부 — 마감 확인된 것만 ✅ · 5일 전엔 없어도 ⏳ · 품목·수량은 안 담음", () => {
  const base = { forecast: {} };
  const row = (now, full) => W.board(now, { full: Object.assign({}, base, full), issues: [] }).md.split("\n").find((l) => /지난달 비교수불부/.test(l)) || "";
  assert.match(row(at("2026-12-02", "10:00"), {}), /\(2026-11\) \| ⏳ \| 없음/);
  assert.match(row(at("2026-12-05", "10:00"), {}), /\(2026-11\) \| ❌/);
  assert.match(row(at("2026-12-05", "10:00"), { "ledgerMis.2026-11": { at: at("2026-12-01", "20:58"), ok: true, rows: [{ code: "900001", name: "비밀품목", use: 4321 }] } }), /\| ✅ \| 12\.01 20:58/);
  assert.match(row(at("2026-12-02", "10:00"), { "ledgerMis.2026-11": { at: at("2026-12-01", "20:58"), ok: false, rows: [{}] } }), /⚠️ 마감 전 값/);
  assert.match(row(at("2027-01-01", "09:00"), {}), /\(2026-12\)/);
  const md = W.board(at("2026-12-05", "10:00"), { full: { "ledgerMis.2026-11": { at: 1, ok: true, rows: [{ name: "비밀품목", use: 4321 }] } }, issues: [] }).md;
  assert.doesNotMatch(md, /비밀품목|4321/);
});

test("상황판: 열린 일을 하나하나 (상태·급함·답 첫 줄) · 최근 끝난 일", () => {
  const M = globalThis.AsideMail, now = at("2026-12-01", "14:00");
  const mk = (n, o) => { const x = M.parseIssue(raw(n, o)); return Object.assign(x, { s: M.mailState(x, o.cs || []) }); };
  const items = [
    mk(3, { at: at("2026-12-01", "10:00") }),
    mk(4, { at: at("2026-12-01", "11:00"), labels: ["hub", "to:store", "urgent"], cs: [{ body: "[매장 어사이드] 결과: 행사 3개 찾음", created_at: new Date(at("2026-12-01", "12:00")).toISOString(), author_association: "COLLABORATOR", user: { login: "a" } }] }),
    mk(5, { at: at("2026-11-30", "10:00"), state: "closed", closed: at("2026-12-01", "09:00"), cs: [{ body: "[매장 어사이드] 결과: 끝냄", created_at: new Date(at("2026-12-01", "08:00")).toISOString(), author_association: "COLLABORATOR", user: { login: "a" } }] }),
  ];
  const b = W.board(now, { items, issues: [] });
  const lines = b.md.split("\n");
  const i4 = lines.findIndex((l) => /#4 /.test(l)), i3 = lines.findIndex((l) => /#3 /.test(l));
  assert.ok(i4 > 0 && i4 < i3, "급한 일이 먼저");
  assert.match(lines[i4], /⚡ 💬 답 옴 · 매장 어사이드 · \[#4 /); assert.match(lines[i4], /행사 3개 찾음/);
  assert.match(lines[i3], /🆕 기다림/);
  assert.match(b.md, /### 최근 끝난 일\n- ✅ \[#5 /); assert.match(b.md, /끝냄/);
});

test("늦은 일 알림: 급한 일은 더 빨리 (매장 30분)", () => {
  const M = globalThis.AsideMail, now = at("2026-12-01", "15:00");
  const mk = (n, o) => { const x = M.parseIssue(raw(n, o)); return Object.assign(x, { s: M.mailState(x, []) }); };
  const xs = [mk(3, { at: at("2026-12-01", "14:20"), labels: ["hub", "to:store", "urgent"] }), mk(4, { at: at("2026-12-01", "14:20") })];
  const ns = W.nudges(now, xs);
  assert.deepEqual(ns.map((x) => x.n), [3]); assert.match(ns[0].body, /⚡ 급한 일/);
});

test("상황판: 피클 허브 다리 · label-list [업무] 흐름도 한 판에", () => {
  const now = at("2026-12-01", "14:00");
  let b = W.board(now, { full: { asideDesk: { at: now - 60e3, reads: "off", orders: "off", ledger: "on", ledgerAt: now - 20 * 60e3 } }, issues: [], work: [{ n: 41, title: "[업무] 인벤토리 합계 MIS 넣기", url: "https://github.com/MFGKOREA/label-list/issues/41", at: at("2026-11-29", "10:00") }] });
  assert.match(b.md, /\| 피클 허브 \(드라이브 장부\) \| 매장 어사이드가 장부를 본 때 20분 전 \|/);
  assert.match(b.md, /### label-list \[업무\] 흐름\n열린 일 1개 · 가장 오래된 2일 전\n- \[#41 인벤토리 합계 MIS 넣기\]/);
  b = W.board(now, { full: {}, issues: [] });
  assert.match(b.md, /다리 꺼짐/); assert.doesNotMatch(b.md, /label-list \[업무\]/, "못 읽었으면 뺌");
});

