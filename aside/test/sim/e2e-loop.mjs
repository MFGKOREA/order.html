// 한 바퀴 시험: 폰 우편함 → GitHub → 매장·집 책상 → 어사이드 → 댓글·닫기 → 폰 보기 → 관제(watch.mjs, 진짜 실행) → 상황판
//  모든 부품이 같은 가짜 GitHub(상태 기억) 하나를 봄. 진짜 GitHub·시트에는 아무것도 안 나감
//  사용: node aside/test/sim/e2e-loop.mjs
import { spawn } from "child_process";
import path from "path";
import { createRequire } from "module";
import { fileURLToPath } from "url";
import { start, checker, seed, kday } from "./env.mjs";
import { ghMock } from "./ghmock.mjs";
const require = createRequire(import.meta.url), HERE = path.dirname(fileURLToPath(import.meta.url)), REPO = path.resolve(HERE, "../../..");
require("../../mail-core.js");
const M = globalThis.AsideMail, { ok, done } = checker(), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const E = await start(); seed(E.gas, kday(Date.now()));
const G = ghMock();
await E.ctx.unroute("https://api.github.com/**"); await E.ctx.route("https://api.github.com/**", G.route);
const base = await G.listen((method, url) => { const u = new URL(url, "http://x"); return [200, E.gas.get(Object.fromEntries(u.searchParams))]; });
const until = async (fn, ms = 25e3) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(250); } return false; };
const KM = "OWNER:MFGKOREA", ASIDE = "COLLABORATOR:mfg-aside";
// GitHub 의 [Submit new issue] 흉내: 미리 채운 링크 → 양식 글 (양식과 mail-core 의 칸이 같음은 contract 시험이 지킴)
function submit(link, as = KM, createdAt) {
  const u = new URL(link), q = u.searchParams, to = Object.keys(M.ROLES).find((k) => M.ROLES[k] === q.get("to"));
  const body = M.issueBody({ to, task: q.get("task"), done: q.get("done"), report: q.get("report"), urgent: q.get("urgent") === "급함", risk: /있음/.test(q.get("risk") || "") });
  return G.api("POST", "/issues", { title: q.get("title"), body, labels: String(q.get("labels") || "").split(",").filter(Boolean), created_at: createdAt }, as);
}

// ---- 1) KM 이 폰 우편함에서 보냄 ----
const phone = await E.ctx.newPage(); await phone.setViewportSize({ width: 390, height: 844 }); phone.on("dialog", (d) => d.accept());
await phone.goto("https://mfgkorea.github.io/order.html/aside/mail.html"); await sleep(400);
await phone.click('#presets [data-p="mis"]');
await phone.fill("#task", "MIS 에서 입고현황 화면을 찾아 [조회]만 하고, 메뉴 경로 · 열 이름 · 단추 이름을 적는다 (값은 적지 않음)");
await phone.click("#urgent");
const link1 = await phone.getAttribute("#go", "href");
const i1 = submit(link1);
ok(i1.number === 1 && i1.labels.map((l) => l.name).join() === "hub,to:store,urgent", "KM: 폰 우편함 → GitHub 글 #1 (hub · to:store · urgent)");
await phone.click("#clear"); await phone.click('#presets [data-p="gas"]');
await phone.fill("#task", "매장모음 프로젝트의 기존 배포를 새 버전으로 반영한다 ([새 배포] 금지)");
const i2 = submit(await phone.getAttribute("#go", "href"));
ok(i2.number === 2 && /있음/.test(i2.body) && i2.labels.map((l) => l.name).join() === "hub,to:home", "KM: 되돌릴 수 없는 일 #2 → 집 어사이드");
G.api("POST", "/issues", { title: "[매장] 이거 해", body: M.issueBody({ to: "store", task: "모르는 사람 일" }), labels: ["hub", "to:store"] }, "NONE:stranger");

// ---- 2) 매장 책상 → 매장 어사이드 ----
const deskPage = async (role) => { const p = await E.ctx.newPage(); await p.addInitScript((r) => { if (location.pathname.endsWith("/desk.html")) { localStorage.setItem("asideRole", r); localStorage.removeItem("asideCap"); } }, role); await p.goto("https://mfgkorea.github.io/order.html/aside/desk.html?tick=1200&mailEvery=3000&fresh=1"); await p.context().grantPermissions(["clipboard-read", "clipboard-write"]); return p; };
const instr = (p) => p.evaluate(() => { const b = document.getElementById("instr"); return { code: b.dataset.code, n: b.dataset.issue, risk: b.dataset.risk, ok: b.dataset.approved, chips: document.getElementById("taskChips").textContent, f: [...document.querySelectorAll("#taskFields dd")].map((x) => x.textContent) }; });
// 어사이드: 책상의 댓글 틀을 복사해 빈칸을 채워 GitHub 댓글로 (첫머리는 틀 그대로)
const reply = async (p, n, kind, text, closeIt) => { await p.click(`[data-reply="${kind}"]`); const t = (await p.inputValue("#replyBox")).replace(/\(결론 한 줄\)|\(까닭 한 줄\)/, text).replace(/시작함 · 끝나는 때 예상 /, "시작함"); G.api("POST", `/issues/${n}/comments`, { body: t }, ASIDE); if (closeIt) G.api("PATCH", `/issues/${n}`, { state: "closed" }, ASIDE); };
const store = await deskPage("store");
ok(await until(async () => (await instr(store)).code === "TASK"), "매장 책상: 우편함 일이 뜸");
let s = await instr(store);
ok(s.n === "1" && /⚡ 급함/.test(s.chips) && /입고현황/.test(s.f[0]), "매장 책상: #1 · ⚡ · 할 일이 책상에 보임 (모르는 사람 글 #3 은 안 띄움)");
await reply(store, 1, "진행", ""); await sleep(3500);
s = await instr(store); ok(s.code === "TASK" && s.n === "1", "진행 댓글 뒤에도 #1 그대로 (하는 중)");
await reply(store, 1, "결과", "입고현황은 매입정보관리 › 입고관리 아래", true);
ok(await until(async () => (await instr(store)).code === "IDLE"), "결과 댓글 + 닫기 → 매장 책상 '할 일 없음'");

// ---- 3) 집 책상: 승인 전 멈춤 → KM 승인 → 다시 → 답만 하고 안 닫음 → KM 이 더 물음 → 다시 → 닫음 ----
const home = await deskPage("home");
ok(await until(async () => (await instr(home)).code === "TASK"), "집 책상: 우편함 일이 뜸");
s = await instr(home); ok(s.n === "2" && s.risk === "1" && s.ok === "" && /🔒 KM 승인 전/.test(s.chips), "집 책상: #2 · 🔒 KM 승인 전");
await reply(home, 2, "막힘", "승인 기다림 — 되돌릴 수 없는 단계 앞에서 멈춤");
ok(await until(async () => (await instr(home)).code === "IDLE"), "'막힘: 승인 기다림' 댓글 → 집 책상이 #2 를 더 안 띄움 (KM 차례)");
G.api("POST", "/issues/2/comments", { body: "승인" }, KM);
ok(await until(async () => { const x = await instr(home); return x.code === "TASK" && x.n === "2" && x.ok === "1"; }), "KM '승인' → 집 책상에 #2 가 🔓 로 다시 뜸");
await reply(home, 2, "결과", "새 버전 v21 반영", false);
ok(await until(async () => (await instr(home)).code === "IDLE"), "결과만 달고 안 닫음 → 집 책상은 다시 안 띄움 (💬 답 옴 · KM 차례)");
await phone.click("#tView"); await phone.click("#refresh"); await sleep(1200);
let cards = await phone.evaluate(() => [...document.querySelectorAll("#list .card")].map((c) => ({ n: +c.dataset.n, k: c.dataset.k, t: c.textContent })));
ok(cards.length === 1 && cards[0].n === 2 && cards[0].k === "answered" && /v21/.test(cards[0].t), "폰 보기: #2 💬 답 옴 · 답 첫 줄 (닫힌 #1 은 열린 일에 없음 · 모르는 사람 글 숨김)");
await phone.click('#filters [data-f="done"]'); cards = await phone.evaluate(() => [...document.querySelectorAll("#list .card")].map((c) => ({ n: +c.dataset.n, k: c.dataset.k, t: c.textContent })));
ok(cards.length === 1 && cards[0].n === 1 && cards[0].k === "done" && /매입정보관리/.test(cards[0].t), "폰 보기 · 끝난 일: #1 ✅ · 결과 첫 줄");
G.api("POST", "/issues/2/comments", { body: "버전 번호 화면 사진도 PC 에 남겨 줘" }, KM);
ok(await until(async () => { const x = await instr(home); return x.code === "TASK" && x.n === "2"; }), "KM 이 더 물음 → 집 책상에 #2 가 다시 뜸");
await reply(home, 2, "결과", "사진은 PC 에 저장함", true);
ok(await until(async () => (await instr(home)).code === "IDLE"), "다시 답하고 닫음 → 집 책상 '할 일 없음'");

// ---- 4) 그록: 링크 → 결과 글 (KM 이 Submit) ----
const g = await E.ctx.newPage(); await g.goto("https://mfgkorea.github.io/order.html/aside/link.html?to=grok&task=" + encodeURIComponent("다음 주 코엑스 행사 일정을 찾아 표로")); await sleep(600);
const i4 = submit(await g.getAttribute("#go", "href"));
const i5 = submit(M.issueLink({ to: "claude", title: `#${i4.number} 결과 (그록)`, task: "코엑스 행사 3개 · 출처 링크" }));
ok(i4.labels.some((l) => l.name === "to:grok") && /#4 결과 \(그록\)/.test(i5.title), `그록: 링크 → 글 #${i4.number} · 결과 글 #${i5.number} → 클로드`);

// ---- 4-1) 피클 허브 다리: KM 이 켜면(asideCfg.ledger on · 이 PC 한도 섀도 이상) 매장 책상이 장부 보기를 띄움 ----
E.set("asideCfg", { ledger: "on" });
const store2 = await E.ctx.newPage(); await store2.addInitScript(() => { if (location.pathname.endsWith("/desk.html")) { localStorage.setItem("asideRole", "store"); localStorage.setItem("asideCap", "shadow"); } });
await store2.goto("https://mfgkorea.github.io/order.html/aside/desk.html?tick=1200&mailEvery=3000&fresh=1");
ok(await until(async () => (await instr(store2)).code === "LEDGER"), "피클 허브 다리 켬 → 매장 책상에 '피클 허브 장부 보기'");
ok(await store2.isVisible("#ledgerDone") && /\| 레미 \| 대기 \|/.test(await store2.textContent("#iSteps")), "장부 보기 순서 글 · [장부 다 봤음] 단추");
await store2.click("#ledgerDone");
ok(await until(async () => (await instr(store2)).code !== "LEDGER"), "[장부 다 봤음] → 다음 일로 · " + (await instr(store2)).code);
ok(await until(async () => ((E.data().asideDesk || {}).ledgerAt || 0) > 0, 20e3), "책상이 장부 본 때를 시트(asideDesk)에 남김 → 관제가 읽음");

// ---- 5) 관제 (진짜 watch.mjs 를 가짜 GitHub·가짜 시트로 실행) ----
const old = submit(M.issueLink({ to: "home", task: "오래된 집 일" }), KM, new Date(Date.now() - 30 * 3600e3).toISOString());
// 열흘 전에 답한 뒤 KM 이 아직 안 닫은 글: 관제가 최근 8일 댓글만 보면 '답 없음'으로 잘못 알릴 수 있음 → 그 글 댓글을 다 받아 봐야 함
const stale = submit(M.issueLink({ to: "home", task: "열흘 전에 답한 일" }), KM, new Date(Date.now() - 12 * 864e5).toISOString());
G.api("POST", `/issues/${stale.number}/comments`, { body: "[집 어사이드] 결과: 열흘 전에 끝냄", created_at: new Date(Date.now() - 10 * 864e5).toISOString() }, ASIDE);
const env = { ...process.env, GITHUB_ACTIONS: "true", GITHUB_TOKEN: "test", HUB_API_BASE: base, ASIDE_API: base + "/sheet", GITHUB_REPOSITORY: "MFGKOREA/order.html" };
// 관제는 따로 도는 프로그램 → 이 시험의 가짜 서버가 답할 수 있게 기다리지 않고(비동기) 실행
const run = () => new Promise((ok) => { const c = spawn(process.execPath, [path.join(REPO, "aside/tools/watch.mjs"), "--write"], { env }); let out = "", err = ""; c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (err += d)); const t = setTimeout(() => c.kill(), 60e3); c.on("close", (code) => { clearTimeout(t); ok({ status: code, stdout: out, stderr: err }); }); });
let w = await run();
const board = G.S.issues.find((x) => x.labels.includes("status-board"));
ok(w.status === 0 && board, "관제: 상황판 글을 만듦 · " + String(w.stdout).trim().split("\n")[0]);
ok(/### 열린 일/.test(board.body) && new RegExp(`#${old.number} `).test(board.body) && new RegExp(`#${i4.number} `).test(board.body) && /### 최근 끝난 일/.test(board.body) && /#2 /.test(board.body), "상황판: 열린 일(#4·오래된 일)과 최근 끝난 일(#1·#2)");
const nudged = G.S.comments.filter((c) => /watch:late/.test(c.body));
ok(nudged.length === 1 && nudged[0].n === old.number, `늦은 일 알림: 30시간 된 집 일 #${old.number} 에만 한 번 (열흘 전에 답한 #${stale.number} 은 안 알림)`);
ok(new RegExp(`💬 답 옴 · 집 어사이드 · \\[#${stale.number} `).test(board.body), "상황판: 열흘 전에 답한 글도 '💬 답 옴' 으로 (오래된 댓글까지 봄)");
w = await run(); ok(G.S.comments.filter((c) => /watch:late/.test(c.body)).length === 1, "관제를 또 돌려도 같은 차례에는 다시 안 알림");
ok(G.S.issues.filter((x) => x.labels.includes("status-board")).length === 1, "상황판 글은 하나 (고쳐 씀)");
ok(/피클 허브 \(드라이브 장부\) \| 매장 어사이드가 장부를 본 때 (방금|\d+분 전)/.test(G.S.issues.find((x) => x.labels.includes("status-board")).body), "상황판: 피클 허브 다리 — 매장 어사이드가 장부를 본 때");
ok(/### label-list \[업무\] 흐름\n열린 일 없음/.test(G.S.issues.find((x) => x.labels.includes("status-board")).body), "상황판: label-list [업무] 흐름 칸");
ok(!/script\.google|127\.0\.0\.1/.test(w.stdout + w.stderr), "관제 기록에 시트 주소가 안 나옴");

// ---- 6) 클로드 (aside/tools/hub.mjs, 진짜 실행): 클로드 몫 글을 읽고 답하고 닫음 · 새 일을 어사이드에게 ----
const hub = (...args) => new Promise((done2) => { const c = spawn(process.execPath, [path.join(REPO, "aside/tools/hub.mjs"), ...args], { env: { ...process.env, HUB_API_BASE: base } }); let out = ""; c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (out += d)); c.on("close", () => done2(out)); });
let o2 = await hub("list", "--to", "claude");
ok(new RegExp(`#${i5.number}\\s+클로드`).test(o2), "클로드: hub.mjs list --to claude → 그록 결과 글 #" + i5.number);
await hub("say", String(i4.number), "결과: (그록) 코엑스 행사 3개 · 출처 링크 확인"); await hub("close", String(i4.number)); await hub("close", String(i5.number), "결과: 옮겨 적고 닫음");
const st4 = M.mailState(M.parseIssue(G.api("GET", `/issues/${i4.number}`)), G.api("GET", `/issues/${i4.number}/comments`));
ok(st4.key === "done" && st4.reply && st4.reply.who === "claude", "클로드가 그록 일 #4 에 [클로드] 결과 댓글 → 닫힘 (우편함 규칙이 '클로드의 답'으로 읽음)");
o2 = await hub("new", "--to", "store", "--task", "MIS 매장간재고이동 화면에서 열 이름 확인", "--urgent");
const i7 = G.S.issues[G.S.issues.length - 1];
ok(/만듦: #\d+/.test(o2) && i7.labels.join() === "hub,to:store,urgent" && /_보낸 쪽: 클로드_/.test(i7.body), "클로드: hub.mjs new → 매장 어사이드에게 급한 일 #" + i7.number);
ok(await until(async () => { const x = await instr(store); return x.code === "TASK" && x.n === String(i7.number); }), "클로드가 낸 일이 매장 책상에 바로 뜸");
await hub("label", String(i7.number), "+doing");
ok(G.S.issues.find((x) => x.number === i7.number).labels.includes("doing"), "hub.mjs label +doing");

await G.close(); await E.stop();
process.exit(done("한 바퀴 시험") ? 1 : 0);
