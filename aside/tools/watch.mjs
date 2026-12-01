#!/usr/bin/env node
// 관제: 시트(읽기만)·우편함을 보고 ① 상황판 글(라벨 status-board)을 고치고 ② 늦은 일에 알림 댓글을 한 번 남김
//  GitHub Actions(.github/workflows/hub-watch.yml)가 1시간마다 돌림. 손으로도: node aside/tools/watch.mjs [--write]
//  --write 가 없으면 아무 데도 안 쓰고 무엇을 할지만 보여 줌
//  지킬 것: 시트에는 절대 쓰지 않음 · 발주 시트 주소를 찍지 않음(공개 기록) · 상황판에는 있다/없다·시각·건수만
//  GitHub: Actions 에서는 GITHUB_TOKEN 으로, 손으로는 gh api 로
import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";
import { createRequire } from "module";
import { fileURLToPath } from "url";
const require = createRequire(import.meta.url), HERE = path.dirname(fileURLToPath(import.meta.url)), REPO_DIR = path.resolve(HERE, "../..");
require("../mail-core.js"); require("../watch-core.js");
const W = globalThis.AsideWatch, REPO = process.env.GITHUB_REPOSITORY || "MFGKOREA/order.html", WRITE = process.argv.includes("--write");
const API_BASE = (process.env.HUB_API_BASE || "https://api.github.com").replace(/\/$/, ""); // 시험에서는 가짜 GitHub 주소
const say = (m) => console.log(m);

async function gh(method, p, body) {
  if (process.env.GITHUB_ACTIONS === "true" && process.env.GITHUB_TOKEN) {
    const r = await fetch(API_BASE + "/" + p, { method, headers: { Authorization: "Bearer " + process.env.GITHUB_TOKEN, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) throw new Error(`GitHub ${method} ${p.split("?")[0]} → ${r.status}`);
    return r.status === 204 ? null : r.json();
  }
  const out = execFileSync("gh", ["api", "-X", method, p, ...(body ? ["--input", "-"] : [])], { input: body ? JSON.stringify(body) : undefined, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
  return out.trim() ? JSON.parse(out) : null;
}
async function ghAll(p) { const out = []; for (let page = 1; page <= 10; page++) { const xs = await gh("GET", p + (p.includes("?") ? "&" : "?") + "per_page=100&page=" + page); out.push(...xs); if (xs.length < 100) break; } return out; }

// 발주 시트 주소: 이 저장소에 적지 않음 → 발주앱 코드(label-list)에서 찾음
async function sheetApi() {
  if (process.env.ASIDE_API) return process.env.ASIDE_API;
  const local = [process.env.LABEL_LIST, path.resolve(REPO_DIR, "../mfgkorea/label-list"), path.resolve(REPO_DIR, "label-list")].filter(Boolean).map((p) => path.join(p, "mis-agent.js")).find((f) => fs.existsSync(f));
  const text = local ? fs.readFileSync(local, "utf8") : await (await fetch("https://mfgkorea.github.io/label-list/mis-agent.js?t=" + Date.now())).text();
  const m = /const API = "(https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec)"/.exec(text);
  if (!m) throw new Error("발주 시트 주소를 못 찾음");
  return m[1];
}
const getJson = async (u, ms = 60e3) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); try { return await (await fetch(u, { signal: c.signal })).json(); } finally { clearTimeout(t); } };

const now = Date.now();
let light = {}, full = null, sheetNote = "";
try {
  const api = await sheetApi(), key = process.env.ASIDE_KEY ? "&k=" + encodeURIComponent(process.env.ASIDE_KEY) : "";
  const s = await getJson(api + "?api=1&status=1&t=" + now, 30e3); light = (s && s.status) || {};
  const f = await getJson(api + "?api=1&t=" + now + key, 90e3); if (f && f.ok && f.data) full = f.data; else sheetNote = f && f.auth ? "시트가 잠겨 있음(가게 키 필요)" : "시트 전체를 못 읽음";
} catch (e) { sheetNote = "시트를 못 읽음"; }

// 우편함: 열린 글 + 최근 8일 사이 바뀐 글, 댓글은 최근 8일 것만 한 번에
const since = new Date(now - 8 * 864e5).toISOString();
const raw = (await ghAll(`repos/${REPO}/issues?state=all&since=${since}&sort=created&direction=asc`)).filter((it) => !it.pull_request);
const openRaw = (await ghAll(`repos/${REPO}/issues?state=open&labels=hub`)).filter((it) => !it.pull_request);
const byN = new Map(); [...raw, ...openRaw].forEach((it) => byN.set(it.number, it));
const comments = await ghAll(`repos/${REPO}/issues/comments?since=${since}&sort=created&direction=asc`);
const cOf = new Map(); comments.forEach((c) => { const n = +String(c.issue_url || "").split("/").pop(); if (!cOf.has(n)) cOf.set(n, []); cOf.get(n).push(c); });
// 오래 열린 글은 8일보다 앞선 댓글이 있을 수 있음 → 댓글 수가 모자라면 그 글만 따로 다 받음 (차례를 잘못 보지 않게)
for (const it of openRaw) if ((it.comments || 0) > (cOf.get(it.number) || []).length) cOf.set(it.number, await ghAll(`repos/${REPO}/issues/${it.number}/comments`));
const issues = [...byN.values()].map((it) => W.slimIssue(it, cOf.get(it.number) || []));

const MAIL = globalThis.AsideMail;
const items = [...byN.values()].map((it) => { const x = MAIL.parseIssue(it); return x && x.hub && x.trusted ? Object.assign(x, { s: MAIL.mailState(x, cOf.get(it.number) || []) }) : null; }).filter(Boolean);
// label-list [업무] 흐름 (공개 저장소라 열쇠 없이도 읽힘). 못 읽으면 판에서 뺌
let work;
try {
  const r = await fetch(API_BASE + "/repos/MFGKOREA/label-list/issues?state=open&labels=" + encodeURIComponent("업무") + "&per_page=50", { headers: { Accept: "application/vnd.github+json", ...(process.env.GITHUB_ACTIONS === "true" && process.env.GITHUB_TOKEN ? { Authorization: "Bearer " + process.env.GITHUB_TOKEN } : {}) } });
  if (r.ok) work = (await r.json()).filter((it) => !it.pull_request).map((it) => ({ n: it.number, title: it.title, url: it.html_url, at: Date.parse(it.created_at) || 0 }));
} catch (e) {}
const b = W.board(now, { full, light, issues, items, work });
const md = b.md + (sheetNote ? `\n\n_${sheetNote}_` : "");
const ns = W.nudges(now, items);
say(`우편함 글 ${issues.filter((x) => x.hub).length}개 (열린 것 ${issues.filter((x) => x.hub && x.state === "open").length}) · 지금 볼 것 ${b.warn.length}개 · 늦은 일 알림 ${ns.length}개${sheetNote ? " · " + sheetNote : ""}`);

let boardIssue = issues.find((x) => x.board && x.state === "open");
if (!WRITE) { say("\n(--write 가 없어 아무 데도 안 씀)\n" + (process.argv.includes("--show") ? md : "")); ns.forEach((x) => say(`알림 예정: #${x.n}`)); process.exit(0); }
if (!boardIssue) {
  const it = await gh("POST", `repos/${REPO}/issues`, { title: "📊 허브 상황판 (관제가 1시간마다 고침)", body: md, labels: ["status-board"] });
  say(`상황판 글을 만듦: #${it.number}`);
} else {
  await gh("PATCH", `repos/${REPO}/issues/${boardIssue.n}`, { body: md });
  say(`상황판 고침: #${boardIssue.n}`);
}
for (const x of ns) { await gh("POST", `repos/${REPO}/issues/${x.n}/comments`, { body: x.body }); say(`늦은 일 알림: #${x.n}`); }
