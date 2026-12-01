// 연결 계약 시험: 부품들이 같은 이름·칸·라벨·주소를 쓰는지 (하나라도 어긋나면 "연결"이 끊긴 것)
//  글 양식(hub.yml) ↔ 우편함 규칙(mail-core) ↔ 책상(desk) ↔ 관제(watch) ↔ 클로드 도구(hub.mjs) ↔ 문서 ↔ 워크플로
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import { createRequire } from "module";
import { fileURLToPath } from "url";
const require = createRequire(import.meta.url), HERE = path.dirname(fileURLToPath(import.meta.url)), REPO = path.resolve(HERE, "../..");
require("../mail-core.js"); require("../desk-core.js"); require("../watch-core.js");
const M = globalThis.AsideMail, D = globalThis.AsideDesk, W = globalThis.AsideWatch;
const read = (p) => fs.readFileSync(path.join(REPO, p), "utf8");
let yaml; try { yaml = require("yaml"); } catch (e) { yaml = null; }
// 아주 작은 YAML 읽기 (이 양식 모양만): id·label·options·labels
function readForm() {
  const t = read(".github/ISSUE_TEMPLATE/hub.yml"), out = { labels: [], fields: [] };
  const lab = /^labels:\s*\[(.*)\]/m.exec(t); if (lab) out.labels = lab[1].split(",").map((s) => s.trim().replace(/^"|"$/g, ""));
  const blocks = t.split(/\n  - type: /).slice(1);
  for (const b of blocks) {
    const type = b.split("\n")[0].trim(), id = (/\n    id: (\S+)/.exec(b) || [])[1], label = (/\n      label: (.+)/.exec(b) || [])[1];
    const opts = []; const o = /\n      options:\n((?:        - .+\n?)+)/.exec(b); if (o) o[1].trim().split("\n").forEach((l) => opts.push(l.replace(/^\s*- /, "").trim()));
    const def = /\n      default: (\d+)/.exec(b), req = /\n      required: true/.test(b);
    if (id) out.fields.push({ type, id, label: label && label.trim(), options: opts, required: req, def: def ? +def[1] : null });
  }
  return out;
}
const HUB_LABELS = (() => { const t = read("aside/tools/hub.mjs"); return [...t.matchAll(/\["([\w:-]+)", "[0-9a-f]{6}"/g)].map((m) => m[1]); })();

// GitHub 가 우편함 링크로 연 새 글 양식을 [Create] 했을 때 만드는 글 (12.02 #21 에서 본 대로):
//  제목·라벨·글칸(input·textarea)은 주소 값으로 채워지고, 드롭다운은 주소 값을 쓰지 않음 → 기본값(default) 또는 None(_No response_)
//  필수(required) 칸이 비면 "An option must be selected" 로 막힘
function githubSubmit(url) {
  const f = readForm(), q = new URL(url).searchParams, missing = [];
  const body = f.fields.filter((x) => x.type !== "markdown").map((x) => {
    const v = x.type === "dropdown" ? (x.def != null ? x.options[x.def] : "") : (q.get(x.id) || "");
    if (x.required && !v) missing.push(x.label);
    return `### ${x.label}\n\n${v || "_No response_"}`;
  }).join("\n\n");
  return { missing, issue: { number: 99, title: q.get("title"), body, labels: (q.get("labels") || "").split(",").filter(Boolean).map((name) => ({ name })), author_association: "OWNER", state: "open" } };
}

test("우편함 링크 → GitHub 양식: 손대지 않고 바로 [Create] 가 통과하고, 받는 쪽·급함·되돌릴 수 없는 일이 그대로 읽힘 (16가지)", () => {
  for (const to of Object.keys(M.ROLES)) for (const urgent of [false, true]) for (const risk of [false, true]) {
    const r = githubSubmit(M.issueLink({ to, task: "할 일 " + to, done: "끝", urgent, risk })), x = M.parseIssue(r.issue), tag = `${to}·${urgent ? "급함" : "보통"}·${risk ? "위험" : "없음"}`;
    assert.deepEqual(r.missing, [], tag + ": 필수 칸이 비어 [Create] 가 막힘 — " + r.missing.join(", "));
    assert.equal(x.to, to, tag + ": 받는 쪽"); assert.equal(!!x.urgent, urgent, tag + ": 급함"); assert.equal(!!x.risk, risk, tag + ": 되돌릴 수 없는 일");
    assert.ok(x.hub && x.trusted, tag + ": 우편함 글로 보임");
    assert.equal(M.mailFor([r.issue], to).length, 1, tag + ": 받는 쪽 책상에 뜸");
  }
});

test("글 양식 ↔ 우편함 규칙: 칸 이름·순서·선택지가 같음", () => {
  const f = readForm(), byId = Object.fromEntries(f.fields.map((x) => [x.id, x]));
  assert.deepEqual(f.labels, ["hub"], "양식이 hub 라벨을 붙여야 책상·관제가 봄");
  assert.deepEqual(byId.to.options, Object.values(M.ROLES), "받는 쪽 선택지 = ROLES");
  assert.deepEqual(byId.urgent.options, ["보통", "급함"]);
  assert.deepEqual(byId.risk.options, ["없음", "있음 — KM 승인 댓글 뒤에만"]);
  // 양식이 만드는 글(### 칸 이름) 과 mail-core 가 쓰는 글이 같은 칸 이름·순서
  const formOrder = f.fields.filter((x) => x.type !== "markdown").map((x) => x.label);
  const coreOrder = [...M.issueBody({ to: "store", task: "a", done: "b", report: "c" }).matchAll(/^### (.+)$/gm)].map((m) => m[1]);
  assert.deepEqual(coreOrder, formOrder, "본문 칸 순서가 양식과 같아야 GitHub 가 만든 글과 클로드 도구가 만든 글을 똑같이 읽음");
  // 링크 칸 이름(query) = 양식 id
  const u = new URL(M.issueLink({ to: "store", task: "a", done: "b", report: "c", urgent: true, risk: true }));
  for (const k of ["to", "task", "done", "report", "urgent", "risk"]) assert.ok(byId[k], "양식에 칸이 있어야 미리 채워짐: " + k);
  for (const k of [...u.searchParams.keys()]) assert.ok(["template", "labels", "title"].includes(k) || byId[k], "링크의 칸 " + k + " 이 양식에 없음");
  assert.equal(u.searchParams.get("template"), "hub.yml"); assert.ok(fs.existsSync(path.join(REPO, ".github/ISSUE_TEMPLATE", u.searchParams.get("template"))));
  // 양식 글(GitHub 가 만든 모양)을 규칙이 그대로 읽음
  const ghBody = formOrder.map((l) => `### ${l}\n\n` + ({ "받는 쪽": "집 어사이드", "급한 정도": "급함", "되돌릴 수 없는 일": "있음 — KM 승인 댓글 뒤에만" }[l] || "x")).join("\n\n");
  const x = M.parseIssue({ number: 1, labels: [{ name: "hub" }], body: ghBody, author_association: "OWNER" });
  assert.deepEqual([x.to, x.urgent, x.risk, x.hub], ["home", true, true, true]);
});

test("라벨: 코드가 쓰는 라벨은 모두 클로드 도구가 만드는 목록에 있음", () => {
  const used = new Set(["hub", "doing", "blocked", "urgent", "epic", "status-board", ...Object.keys(M.ROLES).map((k) => "to:" + k)]);
  for (const l of used) assert.ok(HUB_LABELS.includes(l) || ["epic", "status-board"].includes(l), "hub.mjs setup 에 없음: " + l);
  for (const l of new URL(M.issueLink({ to: "grok", task: "a", urgent: true })).searchParams.get("labels").split(",")) assert.ok(HUB_LABELS.includes(l), l);
});

test("댓글 틀 ↔ 댓글 읽기: 우편함 규칙과 관제가 같은 사람·같은 종류로 읽음", () => {
  for (const r of ["store", "home", "claude"]) for (const k of ["결과", "진행", "막힘"]) {
    const t = M.replyTemplate(r, k), c = M.readComment({ body: t });
    assert.deepEqual([c.who, c.kind], [r, k], t);
    assert.equal(W.whoSaid(t), r, "관제가 다르게 읽음: " + t);
  }
  // 짧은 첫머리도 둘이 같게
  for (const [t, r] of [["[매장] 결과: 됨", "store"], ["[집] 막힘: x", "home"]]) assert.equal(W.whoSaid(t), M.readComment({ body: t }).who, t);
  // 클로드 도구가 다는 댓글 첫머리
  assert.match(read("aside/tools/hub.mjs"), /body: "\[클로드\] " \+ text/);
});

test("책상 순서 글 ↔ 책상 단추: 글에 나오는 단추가 화면에 있음", () => {
  const html = read("aside/desk.html");
  const steps = D.steps({ code: "TASK", risk: 1 }).concat(D.steps({ code: "TASK" }), D.steps({ code: "READ" }), D.steps({ code: "ARM" }), D.steps({ code: "CLOSE" }));
  for (const k of ["진행", "결과", "막힘"]) assert.match(html, new RegExp(`data-reply="${k}">${k} 댓글 복사<`), k);
  for (const name of [...steps.join(" ").matchAll(/\[([^\]]+)\]/g)].map((m) => m[1])) {
    if (/Comment|Close with comment|경영정보|막힘: 로그인 창/.test(name)) continue; // GitHub·GW 화면 단추와 책상 막힘 단추
    assert.ok(html.includes(name.replace(/ #N/, "")) || /우편함 글/.test(name), "책상에 없는 단추: " + name);
  }
  assert.ok(html.indexOf('src="mail-core.js"') > 0 && html.indexOf('src="mail-core.js"') < html.indexOf('src="desk-core.js"'), "책상은 mail-core 를 먼저 불러야 함");
  assert.match(read("aside/mail.html"), /src="mail-core\.js"/);
  // 어사이드 되풀이 일 글(runbook)이 말하는 책상 단추도 있음
  const rb = read("docs/aside/runbook-store-pc.md");
  for (const b of ["진행 댓글 복사", "결과 댓글 복사", "막힘 댓글 복사", "막힘: 로그인 창", "막힘: GW 가 안 열림", "막힘: 시작 코드 실행 안 됨"]) { assert.ok(rb.includes(b), "runbook 에 없음: " + b); assert.ok(html.includes(b), "책상에 없음: " + b); }
});

test("문서 링크: 저장소 안을 가리키는 링크는 모두 있는 파일", () => {
  const md = [];
  const walk = (d) => fs.readdirSync(path.join(REPO, d), { withFileTypes: true }).forEach((e) => { const p = path.join(d, e.name); if (e.isDirectory() && !/^(\.git|node_modules|\.claude|label-list)$/.test(e.name)) walk(p); else if (/\.md$/.test(e.name)) md.push(p); });
  walk(".");
  const bad = [];
  for (const f of md) {
    const t = read(f);
    for (const m of t.matchAll(/\]\(([^)\s]+)\)/g)) {
      let u = m[1].split("#")[0]; if (!u || /^(https?:|mailto:)/.test(u)) continue;
      if (!fs.existsSync(path.resolve(REPO, path.dirname(f), u))) bad.push(`${f} → ${m[1]}`);
    }
    for (const m of t.matchAll(/https:\/\/github\.com\/MFGKOREA\/order\.html\/blob\/main\/([^\s)`"]+)/g)) { const u = m[1].split("#")[0]; if (!fs.existsSync(path.join(REPO, u))) bad.push(`${f} → blob/main/${u}`); }
    for (const m of t.matchAll(/https:\/\/mfgkorea\.github\.io\/order\.html\/([\w./-]+\.(?:html|js))/g)) if (!fs.existsSync(path.join(REPO, m[1]))) bad.push(`${f} → Pages ${m[1]}`);
  }
  assert.deepEqual(bad, []);
});

test("그록 안내서의 링크는 그대로 쓸 수 있음", () => {
  const t = read("docs/aside/grok-guide.md");
  const mails = [...t.matchAll(/https:\/\/mfgkorea\.github\.io\/order\.html\/aside\/mail\.html\?[^\s`]+/g)].map((m) => new URL(m[0]));
  const ghs = [...t.matchAll(/https:\/\/github\.com\/MFGKOREA\/order\.html\/issues\/new\?[^\s`]+/g)].map((m) => new URL(m[0]));
  assert.ok(mails.length >= 1 && ghs.length >= 1);
  for (const u of mails) if (u.searchParams.get("to") !== "받는쪽") { assert.ok(M.ROLES[u.searchParams.get("to")], u.href); assert.ok(u.searchParams.get("task")); }
  for (const u of ghs) { assert.equal(u.searchParams.get("template"), "hub.yml"); const ls = u.searchParams.get("labels").split(","); for (const l of ls) assert.ok(HUB_LABELS.includes(l), l); assert.ok(ls.some((l) => /^to:(store|home|grok|claude)$/.test(l)), "받는 쪽은 라벨로 (GitHub 는 드롭다운을 주소로 안 채움)"); assert.deepEqual(githubSubmit(u.href).missing, [], "손대지 않고 [Create] 가 통과해야 함"); }
});

test("워크플로·화면이 가리키는 파일이 있음", () => {
  for (const wf of fs.readdirSync(path.join(REPO, ".github/workflows"))) {
    const t = read(".github/workflows/" + wf);
    for (const m of t.matchAll(/node (?:--test )?(aside\/[\w./*-]+)/g)) { const p = m[1]; if (p.includes("*")) assert.ok(fs.readdirSync(path.join(REPO, path.dirname(p))).some((f) => f.endsWith(".test.mjs")), p); else assert.ok(fs.existsSync(path.join(REPO, p)), wf + " → " + p); }
  }
  for (const f of ["aside/desk.html", "aside/mail.html", "aside/link.html", "aside/selftest.html", "aside/starter.js", "aside/probe.js", "aside/verify-core.js", "aside/mail-core.js", "aside/desk-core.js", "aside/watch-core.js"]) assert.ok(fs.existsSync(path.join(REPO, f)), f);
  // 책상 시작 코드가 가리키는 파일
  assert.match(D.snippet("https://mfgkorea.github.io/order.html/aside/", "shadow"), /aside\/starter\.js\?mode=shadow/);
  // 관제 상황판의 링크
  const b = W.board(Date.now(), {}).md;
  for (const m of b.matchAll(/blob\/main\/([^\s)]+)/g)) assert.ok(fs.existsSync(path.join(REPO, m[1])), m[1]);
});

test("공개 저장소: 시트 주소·이메일이 저장소 파일에 없음", () => {
  const files = [];
  const walk = (d) => fs.readdirSync(path.join(REPO, d), { withFileTypes: true }).forEach((e) => { const p = path.join(d, e.name); if (e.isDirectory() && !/^(\.git|node_modules|\.claude|label-list)$/.test(e.name)) walk(p); else if (/\.(md|js|mjs|html|yml|json)$/.test(e.name) && e.name !== "skills-lock.json") files.push(p); });
  walk(".");
  const bad = [];
  for (const f of files) { const t = read(f); if (/script\.google\.com\/macros\/s\/AKfy/.test(t)) bad.push(f + " 시트 주소"); const em = t.match(/[\w.+-]+@(?!example\.com|anthropic\.com)[\w-]+\.(com|io|kr|net)\b/g); if (em) bad.push(f + " 이메일 " + em[0]); }
  assert.deepEqual(bad, []);
});
