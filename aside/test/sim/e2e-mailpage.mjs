// 폰 우편함(mail.html) 시험: 보내기(추천·틀·공개 글 점검·미리 보기·링크) · 보기(상태·거르기·끝난 일·오류)
//  GitHub 는 가짜. 사용: node aside/test/sim/e2e-mailpage.mjs [화면을 찍어 둘 폴더]
import { start, checker } from "./env.mjs";
const { ok, done } = checker(), SHOT = process.argv[2];
const E = await start(); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const H = (h) => new Date(Date.now() - h * 3600e3).toISOString();
const body = (to, risk = "없음") => `### 받는 쪽\n\n${to}\n\n### 할 일 (동사로)\n\n일\n\n### 급한 정도\n\n보통\n\n### 되돌릴 수 없는 일\n\n${risk}`;
const iss = (n, title, o = {}) => ({ number: n, title, state: o.state || "open", html_url: "https://github.com/MFGKOREA/order.html/issues/" + n, author_association: o.who || "OWNER", created_at: H(o.age || 1), closed_at: o.closed ? H(o.closed) : null, comments: o.c || 0, labels: (o.labels || ["hub"]).map((name) => ({ name })), body: o.body || "" });
const cm = (n, text, o = {}) => ({ body: text, author_association: o.who || "COLLABORATOR", created_at: H(o.age || 0.5), user: { login: o.login || "mfg-aside" }, issue_url: "https://api.github.com/repos/MFGKOREA/order.html/issues/" + n });
E.gh.issues = [
  iss(21, "[매장] 우편함 연결 확인", { labels: ["hub", "to:store"], age: 5 }),
  iss(22, "[집] Apps Script 새 버전", { labels: ["hub", "to:home"], body: body("집 어사이드", "있음 — KM 승인 댓글 뒤에만"), age: 3 }),
  iss(23, "⚡ [매장] 12월 행사 일정", { labels: ["hub", "to:store", "urgent"], age: 2, c: 1 }),
  iss(24, "[그록] 레시피 찾기", { labels: ["hub", "to:grok", "doing"], age: 4 }),
  iss(25, "[매장] MIS 입고현황 확인", { labels: ["hub", "to:store"], age: 6, c: 1 }),
  iss(26, "[클로드] 그록 연결됨", { labels: ["hub", "to:claude"], state: "closed", closed: 1, age: 8, c: 1 }),
  iss(27, "[매장] 모르는 사람 글", { labels: ["hub", "to:store"], who: "NONE" }),
  iss(28, "PR", { labels: ["hub"] }),
];
E.gh.issues[7].pull_request = {};
E.gh.comments = [cm(23, "[매장 어사이드] 결과: 행사 3개 찾음\n- 근거: 누리집"), cm(25, "[매장 어사이드] 막힘: 입고현황 메뉴가 안 보임"), cm(26, "[클로드] 결과: 그록 연결 확인함", { who: "OWNER", login: "MFGKOREA" })];

const ctx = await E.browser.newContext({ timezoneId: "Asia/Seoul", viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
for (const [pat, fn] of [["https://api.github.com/**", null], ["https://mfgkorea.github.io/order.html/**", null]]) {} // 같은 가로채기를 쓰려고 E.ctx 를 씀
const p = await E.ctx.newPage(); await p.setViewportSize({ width: 390, height: 844 });
const errs = []; p.on("pageerror", (e) => errs.push(e.message));
let dialogs = 0; p.on("dialog", (d) => { dialogs++; d.accept(); });
await p.goto("https://mfgkorea.github.io/order.html/aside/mail.html"); await sleep(600);
const S = () => p.evaluate(() => ({ go: document.getElementById("go").getAttribute("aria-disabled"), href: document.getElementById("go").href, hint: document.getElementById("hint").textContent, warn: document.getElementById("warn").hidden ? "" : document.getElementById("warn").textContent, pv: document.getElementById("pvTitle").textContent, meta: document.getElementById("pvMeta").textContent, rec: [...document.querySelectorAll("#who i")].map((i) => i.parentElement.dataset.to), pressed: [...document.querySelectorAll("#who button[aria-pressed=true]")].map((b) => b.dataset.to) }));
let s = await S();
ok(s.go === "true" && /누구에게/.test(s.hint), "처음: 보내기 단추 꺼짐 · '누구에게 보낼지 고르세요'");
await p.fill("#task", "MIS 입고현황 화면에서 조회만 해서 열 이름을 적는다"); s = await S();
ok(s.rec.join() === "store" && s.go === "true", "할 일에 MIS → '매장 어사이드' 추천 표시 (고르기 전엔 보내기 꺼짐)");
await p.click('#who [data-to="store"]'); s = await S();
let u = new URL(s.href);
ok(s.go === "false" && u.searchParams.get("labels") === "hub,to:store" && u.searchParams.get("urgent") === "보통" && /Submit new issue/.test(s.hint), "매장 고름 → 보내기 켜짐 · 링크 라벨 hub,to:store · 'Submit' 안내");
await p.click("#urgent"); s = await S(); u = new URL(s.href);
ok(u.searchParams.get("labels") === "hub,to:store,urgent" && /^⚡ \[매장\]/.test(s.pv) && /⚡ 급함/.test(s.meta), "⚡ 급함 → 라벨 urgent · 제목 앞 ⚡ · 미리 보기 · " + s.pv);
await p.fill("#task", "브로콜리 20개 발주하고 010-1234-5678 로 알려"); s = await S();
ok(/숫자 \+ 단위/.test(s.warn) && /전화번호/.test(s.warn) && s.go === "false", "공개 글 점검: 숫자+단위 · 전화번호 알림 (막지는 않음)");
await p.click('#presets [data-p="gas"]'); s = await S();
ok(dialogs === 1 && s.pressed.join() === "home" && /빈칸 ○○/.test(s.warn) && s.go === "true" && /🔒/.test(s.meta), "자주 쓰는 일 'Apps Script 반영' → 집 · 🔒 켜짐 · 빈칸 ○○ 이 있으면 보내기 꺼짐 (쓰던 글은 물어보고 바꿈)");
await p.fill("#task", "매장모음 프로젝트의 기존 배포를 새 버전으로 반영한다 ([새 배포] 금지)"); s = await S(); u = new URL(s.href);
ok(s.go === "false" && u.searchParams.get("risk") === "있음 — KM 승인 댓글 뒤에만", "빈칸을 채우면 보내기 켜짐 · risk 있음");
await p.reload(); await sleep(500); s = await S();
ok(s.pressed.join() === "home" && /매장모음/.test(await p.inputValue("#task")), "쓰던 글은 이 폰에 남음 (다시 열어도 그대로)");
await p.click("#clear"); s = await S(); ok(!(await p.inputValue("#task")) && s.pressed.length === 0, "[새로 쓰기] → 비움 (물어봄)");
if (SHOT) { await p.fill("#task", "수원컨벤션센터 누리집에서 12월 행사 일정을 찾아 표로 정리한다"); await p.click('#who [data-to="grok"]'); await p.fill("#done", "날짜 · 행사 이름 · 예상 인원 표, 출처 링크"); await p.screenshot({ path: SHOT + "/mail-send.png", fullPage: true }); }

// ---- 보기 ----
await p.click("#tView"); await sleep(800);
const V = () => p.evaluate(() => ({ sum: document.getElementById("sum").textContent, cards: [...document.querySelectorAll("#list .card")].map((c) => ({ n: +c.dataset.n, k: c.dataset.k, t: c.textContent })), foot: [...document.querySelectorAll("#list .foot")].map((x) => x.textContent).join(), open: document.getElementById("openN").textContent, bar: document.getElementById("bar").hidden }));
let v = await V();
const byN = Object.fromEntries(v.cards.map((c) => [c.n, c]));
ok(v.bar && v.open === "(5)", "보기 탭: 아래 보내기 막대 숨김 · 탭에 열린 일 (5)");
ok(byN[21].k === "new" && byN[22].k === "ok" && byN[23].k === "answered" && byN[24].k === "doing" && byN[25].k === "blocked", "상태: 🆕 기다림 · 🔒 승인 필요 · 💬 답 옴 · 🔄 하는 중 · ⛔ 막힘 — " + v.cards.map((c) => c.n + ":" + c.k).join(" "));
ok(v.cards[0].n === 23 && /⚡ 급함/.test(byN[23].t) && /행사 3개 찾음/.test(byN[23].t), "급한 일이 맨 위 · 답 첫 줄이 카드에 보임");
ok(/승인' 이라고/.test(byN[22].t) && /닫아 주세요/.test(byN[23].t), "할 일 안내: 🔒 '승인' 댓글 · 💬 확인하고 닫기");
ok(!byN[27] && !byN[28] && /모르는 사람이 쓴 글 1개는 숨김/.test(v.foot), "모르는 사람 글·PR 은 숨김 (숫자만 알림)");
ok(/🆕 기다림 1/.test(v.sum) && /⛔ 막힘 1/.test(v.sum) && /🔒 승인 필요 1/.test(v.sum), "위 요약 · " + v.sum);
await p.click('#filters [data-f="store"]'); v = await V();
ok(v.cards.every((c) => /매장 어사이드/.test(c.t)) && v.cards.length === 3, "매장만 거르기 (3)");
await p.click('#filters [data-f="done"]'); v = await V();
ok(v.cards.length === 1 && v.cards[0].n === 26 && v.cards[0].k === "done" && /그록 연결 확인함/.test(v.cards[0].t), "끝난 일: ✅ 끝 · 결과 첫 줄");
await p.click('#filters [data-f="all"]');
if (SHOT) { await p.screenshot({ path: SHOT + "/mail-view.png", fullPage: true }); }
E.gh.down = true; await p.click("#refresh"); await sleep(600); v = await V();
ok(/못 닿았어요/.test(await p.textContent("#list")), "GitHub 가 안 되면 '못 닿았어요' + [다시 불러오기]");
E.gh.down = false; await p.click("#list .err button"); await sleep(800); v = await V();
ok(v.cards.length === 5, "다시 불러오기 → 돌아옴");
const w = await p.evaluate(() => document.documentElement.scrollWidth);
ok(w <= 390 && !errs.length, `390px 폭에서 가로 넘침 없음 (${w}) · 화면 오류 없음` + (errs.length ? " · " + errs[0] : ""));

// ---- 그록 봇 링크로 열기 (주소에 채워 옴) ----
const g = await E.ctx.newPage(); await g.setViewportSize({ width: 390, height: 844 });
await g.goto("https://mfgkorea.github.io/order.html/aside/link.html?to=grok&task=" + encodeURIComponent("다음 주 코엑스 행사 일정을 찾아 표로") + "&urgent=1"); await sleep(800);
const gs = await g.evaluate(() => ({ url: location.pathname, task: document.getElementById("task").value, to: [...document.querySelectorAll("#who button[aria-pressed=true]")].map((b) => b.dataset.to).join(), urgent: document.getElementById("urgent").getAttribute("aria-pressed"), go: document.getElementById("go").getAttribute("aria-disabled") }));
ok(/mail\.html$/.test(gs.url) && gs.to === "grok" && /코엑스/.test(gs.task) && gs.urgent === "true" && gs.go === "false", "옛 주소 link.html?… → mail.html 로 넘어가 그대로 채워짐 (그록 봇 링크)");
if (SHOT) {
  const d = await E.browser.newContext({ timezoneId: "Asia/Seoul", viewport: { width: 390, height: 844 }, colorScheme: "dark" });
  await d.route("https://api.github.com/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(/comments/.test(r.request().url()) ? E.gh.comments : E.gh.issues.filter((x) => (x.state || "open") === (new URL(r.request().url()).searchParams.get("state") || "open"))) }));
  await d.route("https://mfgkorea.github.io/order.html/**", async (r) => { const f = new URL(r.request().url()).pathname.replace("/order.html/", ""); r.fulfill({ path: f, contentType: f.endsWith(".js") ? "text/javascript" : "text/html" }); });
  const dp = await d.newPage(); await dp.goto("https://mfgkorea.github.io/order.html/aside/mail.html#view"); await sleep(900); await dp.screenshot({ path: SHOT + "/mail-view-dark.png", fullPage: true });
}
await E.stop();
process.exit(done("폰 우편함 시험") ? 1 : 0);
