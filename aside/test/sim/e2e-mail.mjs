// 우편함(GitHub 이슈) 시험: 책상이 내 몫의 일만 골라 '우편함 일'로 보여 주는지, 시트에는 안 쓰는지
//  GitHub 는 가짜(ETag·304 흉내). 사용: node aside/test/sim/e2e-mail.mjs [화면을 찍어 둘 폴더]
import { start, checker, seed, kday } from "./env.mjs";
const { ok, done } = checker(), SHOT = process.argv[2];
const E = await start(); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
seed(E.gas, kday(Date.now()));
const body = (to, task, risk = "없음") => `### 받는 쪽\n\n${to}\n\n### 할 일 (동사로)\n\n${task}\n\n### 끝 기준\n\n표 1개\n\n### 보고 모양\n\n결과 3줄\n\n### 되돌릴 수 없는 일\n\n${risk}`;
const iss = (n, title, o = {}) => ({ number: n, title, html_url: "https://github.com/MFGKOREA/order.html/issues/" + n, author_association: o.who || "OWNER", created_at: `2026-12-01T0${n % 10}:00:00Z`, comments: 0, labels: (o.labels || ["hub"]).map((name) => ({ name })), body: o.body || "", state: "open", ...(o.pr ? { pull_request: {} } : {}) });
E.gh.issues = [
  iss(11, "[매장] 수원컨벤션센터 12월 행사 일정 찾기", { labels: ["hub", "to:store"] }),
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
const view = (p) => p.evaluate(() => ({ code: document.getElementById("instr").dataset.code, why: document.getElementById("iWhy").textContent, link: document.getElementById("taskLink").href, hideLink: document.getElementById("taskBox").classList.contains("hide"), steps: [...document.querySelectorAll("#iSteps li")].map((x) => x.textContent), list: [...document.querySelectorAll("#mailList li")].map((x) => x.textContent), role: document.getElementById("cRole").textContent, mail: document.getElementById("cMail").textContent }));

// ---- 매장 책상 ----
const postsB = E.hits.sheetPost;
let p = await desk("store");
ok(await until(async () => (await view(p)).code === "TASK"), "매장: 우편함 일이 '우편함 일'로 뜸");
let v = await view(p);
ok(/#11/.test(v.why) && v.link.endsWith("/issues/11") && !v.hideLink, "매장: 내 몫(#11)만, 글 열기 링크 · " + v.why);
ok(!/#13|#14|#15|#12/.test(v.why), "매장: 모르는 사람 글(#13)·남의 몫(#12·#14)·PR(#15)은 일로 안 봄");
ok(v.list.some((x) => /#13.*무시/.test(x)) && v.list.some((x) => /#12 .*집 어사이드/.test(x)) && !v.list.some((x) => /#15/.test(x)), "우편함 목록: 모르는 사람 글은 '무시' 표시 · 받는 쪽 표시 · PR 은 뺌");
ok(v.steps.length === 5 && v.steps.some((x) => /결과:/.test(x)) && v.steps.some((x) => /공개 저장소/.test(x)), "할 일 순서 5줄 (결과 댓글 · 공개 저장소 주의)");
ok(/매장 어사이드/.test(v.role) && /우편함 1개/.test(v.mail), "자리·우편함 표시 · " + v.role + " · " + v.mail);
const h0 = E.gh.hits, n0 = E.gh.n304; await sleep(7000);
ok(E.gh.hits > h0 && E.gh.n304 > n0, `바뀐 게 없으면 304 로 받음 (확인 ${E.gh.hits - h0}번 중 304 ${E.gh.n304 - n0}번)`);
ok(E.hits.sheetPost === postsB, "우편함 일은 시트에 아무것도 안 씀 (이 PC 한도 '보기만')");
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
ok(/#12/.test(v.why) && v.steps.some((x) => /⚠️.*승인/.test(x)), "집: #12 · 되돌릴 수 없는 단계가 있으면 'KM 승인 댓글이 있을 때만' 경고");
await p.close();

// ---- 자리를 안 정한 PC: 우편함을 안 봄 ----
const hB = E.gh.hits; p = await desk("");
await sleep(4000); v = await view(p);
ok(v.code === "IDLE" && E.gh.hits === hB && /안 봄/.test(v.mail), "자리를 안 정한 PC 는 GitHub 에 묻지도 않음 · " + v.mail);
await p.close();

await E.stop();
process.exit(done("우편함 시험") ? 1 : 0);
