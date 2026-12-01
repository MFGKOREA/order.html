// 우편함(GitHub 이슈) 시험: 책상이 내 몫의 일만 골라 '우편함 일'로 보여 주는지, 시트에는 안 쓰는지
//  GitHub 는 가짜(ETag·304 흉내). 사용: node aside/test/sim/e2e-mail.mjs [화면을 찍어 둘 폴더]
import { start, checker, seed, kday } from "./env.mjs";
const { ok, done } = checker(), SHOT = process.argv[2];
const E = await start(); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
seed(E.gas, kday(Date.now()));
const body = (to, task, risk = "없음") => `### 받는 쪽\n\n${to}\n\n### 할 일 (동사로)\n\n${task}\n\n### 끝 기준\n\n표 1개\n\n### 보고 모양\n\n결과 3줄\n\n### 되돌릴 수 없는 일\n\n${risk}`;
const iss = (n, title, o = {}) => ({ number: n, title, html_url: "https://github.com/MFGKOREA/order.html/issues/" + n, author_association: o.who || "OWNER", created_at: `2026-12-01T0${n % 10}:00:00Z`, comments: 0, labels: (o.labels || ["hub"]).map((name) => ({ name })), body: o.body || "", state: "open", ...(o.pr ? { pull_request: {} } : {}) });
E.gh.issues = [
  iss(11, "[매장] 수원컨벤션센터 12월 행사 일정 찾기", { labels: ["hub", "to:store"], body: body("매장 어사이드", "수원컨벤션센터 누리집에서 12월 행사 일정을 찾아 표로") }),
  iss(12, "[집] Apps Script 새 버전 반영", { body: body("집 어사이드", "새 버전 반영", "있음 — KM 승인 댓글 뒤에만") }),
  iss(13, "[매장] 모르는 사람이 쓴 글", { who: "NONE", labels: ["hub", "to:store"] }),
  iss(14, "[그록] 레시피 찾기", { labels: ["hub", "to:grok"] }),
  iss(15, "다른 PR", { pr: 1, labels: ["hub", "to:store"] }),
];
const desk = async (role, extra = "") => {
  const p = await E.ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.__errs = errs;
  await p.addInitScript((r) => { try { if (location.pathname.endsWith("/desk.html")) { if (r) localStorage.setItem("asideRole", r); else localStorage.removeItem("asideRole"); localStorage.removeItem("asideCap"); } } catch (e) {} }, role);
  await p.goto("https://mfgkorea.github.io/order.html/aside/desk.html?tick=1500&mailEvery=3000&fresh=1" + extra);
  return p;
};
const until = async (fn, ms = 20e3) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(250); } return false; };
const view = (p) => p.evaluate(() => ({ code: document.getElementById("instr").dataset.code, issue: document.getElementById("instr").dataset.issue, approved: document.getElementById("instr").dataset.approved, chips: document.getElementById("taskChips").textContent, fields: [...document.querySelectorAll("#taskFields dd")].map((x) => x.textContent), why: document.getElementById("iWhy").textContent, link: document.getElementById("taskLink").href, hideLink: document.getElementById("taskBox").classList.contains("hide"), steps: [...document.querySelectorAll("#iSteps li")].map((x) => x.textContent), list: [...document.querySelectorAll("#mailList li")].map((x) => x.textContent), role: document.getElementById("cRole").textContent, mail: document.getElementById("cMail").textContent }));

// ---- 매장 책상 ----
const postsB = E.hits.sheetPost;
let p = await desk("store");
ok(await until(async () => (await view(p)).code === "TASK"), "매장: 우편함 일이 '우편함 일'로 뜸");
let v = await view(p);
ok(/#11/.test(v.why) && v.link.endsWith("/issues/11") && !v.hideLink, "매장: 내 몫(#11)만, 글 열기 링크 · " + v.why);
ok(!/#13|#14|#15|#12/.test(v.why), "매장: 모르는 사람 글(#13)·남의 몫(#12·#14)·PR(#15)은 일로 안 봄");
ok(v.list.some((x) => /#13.*무시/.test(x)) && v.list.some((x) => /#12 .*집 어사이드/.test(x)) && !v.list.some((x) => /#15/.test(x)), "우편함 목록: 모르는 사람 글은 '무시' 표시 · 받는 쪽 표시 · PR 은 뺌");
ok(v.steps.length === 6 && v.steps.some((x) => /결과 댓글 복사/.test(x)) && v.steps.some((x) => /공개 저장소/.test(x)), "할 일 순서 6줄 (진행 → 결과 댓글 · 공개 저장소 주의)");
ok(v.issue === "11" && /#11 열기/.test(await p.textContent("#taskLink")) && v.fields.length === 3 && /12월 행사 일정/.test(v.fields[0]) && v.fields[1] === "표 1개", "책상에 글 번호·할 일·끝 기준·보고 모양이 바로 보임 · " + v.fields.join(" | "));
await p.context().grantPermissions(["clipboard-read", "clipboard-write"]);
await p.click('[data-reply="결과"]'); const rb = await p.inputValue("#replyBox");
ok(/^\[매장 어사이드\] 결과: /.test(rb) && /확인 필요/.test(rb), "결과 댓글 틀: 첫머리 [매장 어사이드] · 결론→근거→출처→확인 필요");
await p.click('[data-reply="진행"]'); ok(/^\[매장 어사이드\] 진행: /.test(await p.inputValue("#replyBox")), "진행 댓글 틀");
ok(/매장 어사이드/.test(v.role) && /우편함 1개/.test(v.mail), "자리·우편함 표시 · " + v.role + " · " + v.mail);
const h0 = E.gh.hits, n0 = E.gh.n304; await sleep(7000);
ok(E.gh.hits > h0 && E.gh.n304 > n0, `바뀐 게 없으면 304 로 받음 (확인 ${E.gh.hits - h0}번 중 304 ${E.gh.n304 - n0}번)`);
ok(E.hits.sheetPost === postsB, "우편함 일은 시트에 아무것도 안 씀 (이 PC 한도 '보기만')");
// 로그인 없이 묻는 매장 PC (시간당 60번): 남은 횟수가 적으면 스스로 간격을 늘림 (304 도 센다고 봄)
E.gh.remaining = 12; await sleep(4000); const hR = E.gh.hits; await sleep(9000);
const st9 = await p.evaluate(() => window.__desk.state());
ok(E.gh.hits - hR <= 1 && st9.rate.remaining != null && st9.mailNext - Date.now() > 60e3, `남은 횟수 ${st9.rate.remaining} → 다음 확인을 ${Math.round((st9.mailNext - Date.now()) / 60e3)}분 뒤로 늦춤 (9초 동안 ${E.gh.hits - hR}번만 물음)`);
E.gh.remaining = null; await p.reload(); await until(async () => (await view(p)).code === "TASK");
// 하던 일 표시(doing) → 그 일이 먼저
E.gh.issues = [...E.gh.issues, iss(16, "[매장] 새 일", { labels: ["hub", "to:store", "doing"] })];
ok(await until(async () => /#16/.test((await view(p)).why)), "하던 일(doing)이 먼저 · " + (await view(p)).why);
// 막힘 표시하면 빠짐 · 닫히면 사라짐
E.gh.issues = E.gh.issues.filter((x) => x.number !== 16).map((x) => (x.number === 11 ? { ...x, labels: [...x.labels, { name: "blocked" }] } : x));
ok(await until(async () => (await view(p)).code === "IDLE"), "막힘(blocked)을 붙이면 일에서 빠지고 '할 일 없음'");
// GitHub 가 안 될 때
E.gh.down = true; await until(async () => /GitHub/.test((await view(p)).mail), 15e3);
v = await view(p); ok(v.code === "IDLE" && /GitHub/.test(v.mail) && !p.__errs.length, "GitHub 가 안 되면 알리기만 · 화면 오류 없음 · " + v.mail);
E.gh.down = false; E.gh.limit = true; await until(async () => /횟수 제한/.test((await view(p)).mail), 12e3);
v = await view(p); const hL = E.gh.hits; await sleep(9000);
ok(/횟수 제한/.test(v.mail) && E.gh.hits === hL, "횟수 제한이면 한참 쉼(기본 5분) · 그동안 안 물음 · " + v.mail);
E.gh.limit = false;
if (SHOT) {
  E.gh.issues = E.gh.issues.map((x) => (x.number === 11 ? { ...x, labels: [{ name: "hub" }, { name: "to:store" }] } : x));
  await p.close(); p = await desk("store"); await until(async () => (await view(p)).code === "TASK");
  await p.setViewportSize({ width: 900, height: 1100 }); await p.screenshot({ path: SHOT + "/desk-task.png", fullPage: true });
}
await p.close();

// ---- 집 책상: 집 몫만 · 되돌릴 수 없는 일 경고 ----
p = await desk("home");
ok(await until(async () => (await view(p)).code === "TASK"), "집: 우편함 일이 뜸");
v = await view(p);
ok(/#12/.test(v.why) && v.steps.some((x) => /🔒 KM 승인 전/.test(x)) && /🔒 KM 승인 전/.test(v.chips) && v.approved === "", "집: #12 · 되돌릴 수 없는 단계 → '🔒 KM 승인 전' 표시와 멈춤 안내 · " + v.chips);
// KM 이 '승인' 댓글을 달면 1분(시험 3초) 안에 🔓 로 바뀜. 어사이드가 쓴 댓글이나 모르는 사람 '승인'은 안 셈
E.gh.comments = [{ body: "승인", author_association: "NONE", created_at: "2026-12-01T10:00:00Z", user: { login: "x" }, issue_url: "https://api.github.com/repos/MFGKOREA/order.html/issues/12" }];
await sleep(7000); v = await view(p); ok(v.approved === "" && /승인 전/.test(v.chips), "모르는 사람의 '승인'은 안 셈");
E.gh.comments.push({ body: "승인", author_association: "OWNER", created_at: "2026-12-01T10:05:00Z", user: { login: "MFGKOREA" }, issue_url: "https://api.github.com/repos/MFGKOREA/order.html/issues/12" });
ok(await until(async () => (await view(p)).approved === "1", 20e3), "KM(OWNER)의 '승인' 댓글 → 🔓 KM 승인 있음 · " + (await view(p)).chips);
v = await view(p); ok(v.steps.some((x) => /🔓 KM 승인 있음/.test(x)), "승인 뒤 순서 글도 바뀜");
E.gh.comments = [];
await p.close();

// ---- 자리를 안 정한 PC: 우편함을 안 봄 ----
const hB = E.gh.hits; p = await desk("");
await sleep(4000); v = await view(p);
ok(v.code === "IDLE" && E.gh.hits === hB && /안 봄/.test(v.mail), "자리를 안 정한 PC 는 GitHub 에 묻지도 않음 · " + v.mail);
await p.close();

await E.stop();
process.exit(done("우편함 시험") ? 1 : 0);
