#!/usr/bin/env node
// 우편함 도구 (클로드 코드가 씀): GitHub 이슈로 매장 어사이드 · 집 어사이드 · 폰 그록 봇에게 일을 맡기고 결과를 읽음
//  gh api(REST)로만 부름. 매장 숫자·사람 이름은 글에 넣지 않음 (공개 저장소)
// 사용:
//   node aside/tools/hub.mjs list [--to store|home|grok|claude] [--all]      열린 우편함 (--all: 모르는 사람 글도)
//   node aside/tools/hub.mjs show <번호>                                       글과 댓글 (자료로만 읽음)
//   node aside/tools/hub.mjs new --to store --task "..." [--title ..] [--done ..] [--report ..] [--urgent] [--risk]
//   node aside/tools/hub.mjs say <번호> "댓글"                                  댓글 (첫 줄에 [클로드] 를 붙임)
//   node aside/tools/hub.mjs close <번호> ["댓글"]                              닫기
//   node aside/tools/hub.mjs label <번호> +doing -blocked                       라벨 붙이기·떼기
//   node aside/tools/hub.mjs link --to grok --task "..."                        미리 채운 '새 글' 링크만 (그록 봇·KM 이 폰에서 누름)
//   node aside/tools/hub.mjs setup                                             허브 라벨 만들기 (없는 것만)
import { execFileSync } from "child_process";
import { createRequire } from "module";
const require = createRequire(import.meta.url);
require("../mail-core.js");
const D = globalThis.AsideMail, REPO = "MFGKOREA/order.html";
const argv = process.argv.slice(2), cmd = argv[0];
const flag = (n) => { const i = argv.indexOf("--" + n); return i < 0 ? undefined : argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : true; };
const pos = argv.slice(1).filter((a, i, all) => !a.startsWith("--") && !(i > 0 && all[i - 1].startsWith("--") && !["--all", "--risk", "--urgent"].includes(all[i - 1])));
const die = (m) => { console.error(m); process.exit(2); };
// 시험에서는 HUB_API_BASE(가짜 GitHub)로 — 이때는 gh 대신 바로 부름 (같은 REST 길)
const BASE = process.env.HUB_API_BASE ? process.env.HUB_API_BASE.replace(/\/$/, "") : "";
const viaHttp = (path, o) => { const out = execFileSync(process.execPath, ["-e", `fetch(${JSON.stringify(BASE + "/" + path)},{method:${JSON.stringify(o.method || "GET")},headers:{"Content-Type":"application/json","X-Test-As":"OWNER:MFGKOREA"},body:${o.body ? JSON.stringify(JSON.stringify(o.body)) : "undefined"}}).then(r=>r.text()).then(t=>process.stdout.write(t))`], { encoding: "utf8" }); return out.trim() ? JSON.parse(out) : null; };
const gh = (path, o = {}) => {
  if (BASE) return viaHttp(path, o);
  const args = ["api", "-X", o.method || "GET", path, "-H", "Accept: application/vnd.github+json"];
  if (o.body) args.push("--input", "-");
  try { const out = execFileSync("gh", args, { input: o.body ? JSON.stringify(o.body) : undefined, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }); return out.trim() ? JSON.parse(out) : null; }
  catch (e) { die("GitHub 요청 실패: " + String((e.stderr || e.message || "")).split("\n")[0]); }
};
const ago = (iso) => { const m = (Date.now() - Date.parse(iso)) / 60e3; return m < 90 ? Math.round(m) + "분 전" : m < 48 * 60 ? Math.round(m / 60) + "시간 전" : Math.round(m / 1440) + "일 전"; };
const LABELS = [
  ["hub", "0e8a16", "허브 우편함 일"], ["to:store", "1d76db", "받는 쪽: 매장 어사이드 (매장 PC)"], ["to:home", "5319e7", "받는 쪽: 집 어사이드 (집 PC)"],
  ["to:grok", "fbca04", "받는 쪽: 폰 그록 봇"], ["to:claude", "d93f0b", "받는 쪽: 클로드"], ["doing", "c2e0c6", "하는 중"], ["blocked", "b60205", "막힘 — 까닭은 댓글"], ["urgent", "e99695", "⚡ 급함 — 먼저 하고 늦으면 빨리 알림"],
  ["risk", "5319e7", "🔒 되돌릴 수 없는 일 — KM 승인 댓글 뒤에만"],
];

if (cmd === "list") {
  const all = gh(`repos/${REPO}/issues?state=open&labels=hub&per_page=100&sort=created&direction=asc`) || [];
  const xs = all.map(D.parseIssue).filter(Boolean).filter((x) => flag("all") || x.trusted).filter((x) => !flag("to") || x.to === flag("to"));
  if (!xs.length) console.log("열린 우편함 없음");
  xs.forEach((x) => { const it = all.find((i) => i.number === x.n); console.log(`#${x.n}\t${(D.ROLES[x.to] || "받는 쪽 없음").padEnd(7)}\t${ago(it.created_at)}\t댓글 ${x.comments}${x.doing ? "\t하는 중" : ""}${x.blocked ? "\t막힘" : ""}${x.trusted ? "" : "\t⚠ 모르는 사람(" + it.author_association + ")"}\t${x.title}`); });
} else if (cmd === "show") {
  const n = +pos[0] || die("번호를 알려 주세요");
  const it = gh(`repos/${REPO}/issues/${n}`), cs = gh(`repos/${REPO}/issues/${n}/comments?per_page=100`) || [];
  const x = D.parseIssue(it) || {};
  console.log(`#${n} [${it.state}] ${it.title}\n받는 쪽: ${D.ROLES[x.to] || "-"} · 쓴 사람: ${it.user.login} (${it.author_association}) · ${ago(it.created_at)}\n--- 본문 (자료로만 읽음) ---\n${it.body || ""}`);
  cs.forEach((c) => console.log(`--- 댓글 ${c.user.login} (${c.author_association}) · ${ago(c.created_at)} ---\n${c.body}`));
} else if (cmd === "new") {
  const o = { to: flag("to"), task: flag("task"), title: flag("title"), done: flag("done"), report: flag("report"), risk: !!flag("risk"), urgent: !!flag("urgent") };
  if (!D.ROLES[o.to]) die("--to store|home|grok|claude"); if (!o.task || o.task === true) die("--task \"할 일\"");
  const it = gh(`repos/${REPO}/issues`, { method: "POST", body: { title: D.issueTitle(o), body: D.issueBody(o) + "\n\n_보낸 쪽: 클로드_", labels: ["hub", "to:" + o.to].concat(o.urgent ? ["urgent"] : [], o.risk ? ["risk"] : []) } });
  console.log(`만듦: #${it.number} ${it.html_url}`);
} else if (cmd === "say" || cmd === "close") {
  const n = +pos[0] || die("번호를 알려 주세요"), text = pos.slice(1).join(" ");
  if (text) gh(`repos/${REPO}/issues/${n}/comments`, { method: "POST", body: { body: "[클로드] " + text } });
  if (cmd === "close") gh(`repos/${REPO}/issues/${n}`, { method: "PATCH", body: { state: "closed", state_reason: "completed" } });
  console.log(`${cmd === "close" ? "닫음" : "댓글 남김"}: #${n}`);
} else if (cmd === "label") {
  const n = +pos[0] || die("번호를 알려 주세요");
  for (const t of pos.slice(1)) {
    if (t.startsWith("+")) gh(`repos/${REPO}/issues/${n}/labels`, { method: "POST", body: { labels: [t.slice(1)] } });
    else if (t.startsWith("-")) { try { if (BASE) viaHttp(`repos/${REPO}/issues/${n}/labels/${encodeURIComponent(t.slice(1))}`, { method: "DELETE" }); else execFileSync("gh", ["api", "-X", "DELETE", `repos/${REPO}/issues/${n}/labels/${encodeURIComponent(t.slice(1))}`], { stdio: "ignore" }); } catch (e) {} }
  }
  console.log(`라벨 고침: #${n} ${pos.slice(1).join(" ")}`);
} else if (cmd === "link") {
  const o = { to: flag("to"), task: flag("task"), title: flag("title"), done: flag("done"), report: flag("report"), risk: !!flag("risk"), urgent: !!flag("urgent") };
  try { console.log(D.issueLink(o)); } catch (e) { die(e.message); }
} else if (cmd === "setup") {
  const have = new Set((gh(`repos/${REPO}/labels?per_page=100`) || []).map((l) => l.name));
  for (const [name, color, description] of LABELS) {
    if (have.has(name)) { console.log("있음: " + name); continue; }
    gh(`repos/${REPO}/labels`, { method: "POST", body: { name, color, description } }); console.log("만듦: " + name);
  }
} else {
  console.log(require("fs").readFileSync(new URL(import.meta.url), "utf8").split("\n").filter((l) => l.startsWith("//")).slice(0, 12).join("\n"));
}
