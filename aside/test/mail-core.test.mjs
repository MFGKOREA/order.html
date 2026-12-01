// 우편함 공통 규칙(mail-core.js) 시험 — node --test aside/test/
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "module";
createRequire(import.meta.url)("../mail-core.js");
const M = globalThis.AsideMail;
const H = (h) => new Date(Date.UTC(2026, 11, 1, 12) - h * 3600e3).toISOString();
const cm = (body, o = {}) => ({ body, author_association: o.who || "COLLABORATOR", created_at: H(o.h || 0), user: { login: o.login || "mfg-aside" } });
const it = (o = {}) => ({ number: o.n || 1, title: "t", state: o.state || "open", author_association: "OWNER", created_at: H(5), labels: (o.labels || ["hub", "to:store"]).map((name) => ({ name })), body: o.body || "" });

test("댓글 읽기: 누가 · 무엇 · 승인", () => {
  assert.deepEqual((({ who, kind, text }) => ({ who, kind, text }))(M.readComment(cm("[매장 어사이드] 결과: 행사 3개 찾음\n- 근거"))), { who: "store", kind: "결과", text: "행사 3개 찾음" });
  assert.equal(M.readComment(cm("[집] 막힘: 로그인 창")).who, "home");
  assert.equal(M.readComment(cm("[클로드] 진행: 보는 중")).kind, "진행");
  assert.equal(M.readComment(cm("승인", { who: "OWNER" })).approve, true);
  assert.equal(M.readComment(cm("승인합니다 고마워요", { who: "OWNER" })).approve, false, "'승인' 한 낱말로 시작할 때만");
  assert.equal(M.readComment(cm("승인", { who: "COLLABORATOR" })).approve, false, "KM(OWNER) 만");
  assert.equal(M.readComment(cm("[매장 어사이드] 승인 기다림", { who: "OWNER" })).approve, false);
});

test("상태: 끝 · 막힘 · 답 옴 · 승인 필요 · 하는 중 · 기다림", () => {
  const S = (o, cs) => M.mailState(M.parseIssue(it(o)), cs).key;
  assert.equal(S({}, []), "new");
  assert.equal(S({ labels: ["hub", "to:store", "doing"] }, []), "doing");
  assert.equal(S({}, [cm("[매장 어사이드] 진행: 시작함")]), "doing");
  assert.equal(S({}, [cm("[매장 어사이드] 진행: 시작함", { h: 2 }), cm("[매장 어사이드] 결과: 됨", { h: 1 })]), "answered");
  assert.equal(S({}, [cm("[매장 어사이드] 막힘: 메뉴 없음")]), "blocked");
  assert.equal(S({ labels: ["hub", "to:store", "blocked"] }, []), "blocked");
  assert.equal(S({ state: "closed" }, [cm("[매장 어사이드] 결과: 됨")]), "done");
  const risky = { body: "### 받는 쪽\n\n매장 어사이드\n\n### 되돌릴 수 없는 일\n\n있음 — KM 승인 댓글 뒤에만" };
  assert.equal(S(risky, []), "ok");
  assert.equal(S(risky, [cm("승인", { who: "OWNER" })]), "new");
  assert.equal(S({}, [cm("[집 어사이드] 결과: 남의 답")]), "new", "다른 받는 쪽의 답은 셈하지 않음");
  assert.equal(S({}, [cm("결과: 첫머리 없음")]), "new");
  assert.equal(S({ labels: ["hub", "to:grok"] }, [cm("[클로드] 결과: (그록) 행사 3개", { who: "OWNER" })]), "answered", "그록 글에 클로드가 옮겨 적은 답 = 그록의 답");
  assert.equal(S({ labels: ["hub", "to:grok"] }, [cm("[클로드] 진행: 봄", { who: "OWNER" })]), "new", "그록 말이 아니면 그대로");
});

test("급함: 라벨이나 양식 칸 · 할 일 순서에서 먼저", () => {
  const a = it({ n: 1, labels: ["hub", "to:store"] }), b = it({ n: 2, labels: ["hub", "to:store", "urgent"] }), c = it({ n: 3, body: "### 받는 쪽\n\n매장 어사이드\n\n### 급한 정도\n\n급함" });
  c.created_at = H(9);
  assert.deepEqual(M.mailFor([a, b, c], "store").map((x) => x.n), [3, 2, 1]);
});

test("댓글 틀: 첫머리가 정확해야 관제가 알아봄", () => {
  for (const r of ["store", "home", "claude"]) for (const k of ["결과", "진행", "막힘"]) {
    const c = M.readComment(cm(M.replyTemplate(r, k)));
    assert.equal(c.who, r); assert.equal(c.kind, k);
  }
});

test("받는 쪽 추천", () => {
  assert.equal(M.suggestTo("MIS 입고현황 조회").to, "store");
  assert.equal(M.suggestTo("발주앱에서 버튼이 안 눌려 고쳐 줘").to, "claude");
  assert.equal(M.suggestTo("Apps Script 새 버전으로 배포").to, "home");
  assert.equal(M.suggestTo("다음 주 코엑스 행사 일정 찾아").to, "grok");
  assert.equal(M.suggestTo("안녕"), null);
});

test("공개 글 점검", () => {
  const w = (t) => M.privacyCheck(t).map((x) => x.what);
  assert.deepEqual(w("수원컨벤션센터 12월 행사 일정을 표로"), []);
  assert.ok(w("어제 매출 523만원").includes("돈 금액"));
  assert.ok(w("브로콜리 20개").includes("숫자 + 단위"));
  assert.ok(w("010-1234-5678 로").includes("전화번호"));
  assert.ok(w("a.b@example.com").includes("이메일"));
  assert.ok(w("비밀번호 알려줘").includes("비밀 낱말"));
  assert.ok(w("https://script.google.com/macros/s/x/exec").includes("시트 주소"));
  assert.deepEqual(w("Gross 와 Total Sales 칸 이름 확인"), []);
});

test("새 글 링크: 급함 라벨 · 양식 칸 · 길이 제한", () => {
  const u = new URL(M.issueLink({ to: "home", task: "가", urgent: true, risk: true }));
  assert.equal(u.searchParams.get("labels"), "hub,to:home,urgent,risk"); assert.equal(u.searchParams.get("urgent"), "급함"); assert.match(u.searchParams.get("title"), /^⚡ \[집\] 가/);
  assert.equal(M.parseIssue({ number: 9, labels: [{ name: "hub" }], body: M.issueBody({ to: "home", task: "가", urgent: true }), author_association: "OWNER" }).urgent, true);
  assert.throws(() => M.issueLink({ to: "home", task: "가".repeat(3000) }), /너무 길어요/);
  assert.throws(() => M.issueLink({ task: "가" }), /받는 쪽/);
});

test("자주 쓰는 일: 받는 쪽이 맞고 빈칸 ○○ 이 있음", () => {
  for (const p of M.PRESETS) { assert.ok(M.ROLES[p.to], p.id); assert.match(p.task, /○○/); }
  assert.equal(M.PRESETS.find((p) => p.id === "gas").risk, true);
});
