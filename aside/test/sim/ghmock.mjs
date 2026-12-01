// 가짜 GitHub (상태를 기억함): 이슈 · 댓글 · 닫기 · ETag/304 — 브라우저 화면(Playwright 가로채기)과 node 관제(http 서버)가 같은 상태를 봄
//  누가 썼는지는 요청 머리 X-Test-As: "OWNER:MFGKOREA" · "COLLABORATOR:mfg-aside" · "NONE:stranger" (없으면 OWNER)
import http from "http";
export function ghMock() {
  const S = { issues: [], comments: [], n: 0, hits: 0 };
  const now = () => new Date().toISOString();
  const etagOf = (s) => '"' + s.length + "-" + [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) + '"';
  const who = (h) => { const [assoc, login] = String(h || "OWNER:MFGKOREA").split(":"); return { assoc, login: login || "x" }; };
  const view = (x) => Object.assign({}, x, { comments: S.comments.filter((c) => c.n === x.number).length, labels: x.labels.map((name) => ({ name })), html_url: "https://github.com/MFGKOREA/order.html/issues/" + x.number });
  function handle(method, url, body, headers) {
    S.hits++;
    const u = new URL(url, "http://x"), p = u.pathname.replace(/^\/repos\/[^/]+\/[^/]+/, ""), q = u.searchParams, as = who(headers["x-test-as"]);
    if (q.get("page") && +q.get("page") > 1) return [200, []];
    let m;
    if (method === "GET" && p === "/issues") {
      const st = q.get("state") || "open", lb = q.get("labels"), since = q.get("since") ? Date.parse(q.get("since")) : 0;
      return [200, S.issues.filter((x) => (st === "all" || x.state === st) && (!lb || x.labels.includes(lb)) && (!since || Date.parse(x.updated_at) >= since)).map(view)];
    }
    if (method === "GET" && p === "/issues/comments") { const since = q.get("since") ? Date.parse(q.get("since")) : 0; return [200, S.comments.filter((c) => Date.parse(c.created_at) >= since).map((c) => Object.assign({}, c))]; }
    if ((m = /^\/issues\/(\d+)\/comments$/.exec(p))) {
      const n = +m[1], it = S.issues.find((x) => x.number === n); if (!it) return [404, { message: "Not Found" }];
      if (method === "GET") return [200, S.comments.filter((c) => c.n === n)];
      const c = { n, id: S.comments.length + 1, body: body.body, author_association: as.assoc, user: { login: as.login }, created_at: body.created_at || now(), issue_url: "https://api.github.com/repos/MFGKOREA/order.html/issues/" + n };
      S.comments.push(c); it.updated_at = now(); return [201, c];
    }
    if ((m = /^\/issues\/(\d+)$/.exec(p))) {
      const it = S.issues.find((x) => x.number === +m[1]); if (!it) return [404, { message: "Not Found" }];
      if (method === "PATCH") { if (body.state) { it.state = body.state; it.closed_at = body.state === "closed" ? now() : null; } if (body.body != null) it.body = body.body; if (body.labels) it.labels = body.labels; it.updated_at = now(); }
      return [200, view(it)];
    }
    if ((m = /^\/issues\/(\d+)\/labels(?:\/(.+))?$/.exec(p))) {
      const it = S.issues.find((x) => x.number === +m[1]); if (!it) return [404, { message: "Not Found" }];
      if (method === "POST") (body.labels || []).forEach((l) => { if (!it.labels.includes(l)) it.labels.push(l); });
      if (method === "DELETE") it.labels = it.labels.filter((l) => l !== decodeURIComponent(m[2] || ""));
      it.updated_at = now(); return [200, it.labels.map((name) => ({ name }))];
    }
    if (method === "GET" && p === "/labels") return [200, ["hub", "to:store", "to:home", "to:grok", "to:claude", "doing", "blocked", "urgent"].map((name) => ({ name }))];
    if (method === "POST" && p === "/issues") {
      const it = { number: ++S.n, title: body.title, body: body.body || "", labels: (body.labels || []).slice(), state: "open", author_association: as.assoc, user: { login: as.login }, created_at: body.created_at || now(), updated_at: now(), closed_at: null };
      S.issues.push(it); return [201, view(it)];
    }
    return [404, { message: "Not Found " + method + " " + p }];
  }
  // 브라우저용: Playwright route
  const route = async (r) => {
    const q = r.request(), [st, data] = handle(q.method(), q.url(), q.postData() ? JSON.parse(q.postData()) : {}, q.headers());
    const text = JSON.stringify(data), et = etagOf(text);
    const h = { ETag: et, "Access-Control-Allow-Origin": "*", "Access-Control-Expose-Headers": "ETag" };
    if (q.method() === "GET" && q.headers()["if-none-match"] === et) return r.fulfill({ status: 304, headers: h });
    r.fulfill({ status: st, contentType: "application/json", body: text, headers: h });
  };
  // node 용: http 서버 (관제 watch.mjs 가 HUB_API_BASE 로 씀). /sheet 은 sheet(…) 로 넘김
  let server = null;
  const listen = (sheet) => new Promise((ok) => {
    server = http.createServer(async (rq, rs) => {
      let b = ""; for await (const c of rq) b += c;
      if (rq.url.startsWith("/sheet")) { const [st, data] = sheet(rq.method, rq.url, b); rs.writeHead(st, { "Content-Type": "application/json" }); return rs.end(JSON.stringify(data)); }
      const [st, data] = handle(rq.method, rq.url, b ? JSON.parse(b) : {}, rq.headers);
      rs.writeHead(st, { "Content-Type": "application/json" }); rs.end(JSON.stringify(data));
    }).listen(0, "127.0.0.1", () => ok("http://127.0.0.1:" + server.address().port));
  });
  // 손으로 바로 쓰기 (시험 속 사람·AI 가 GitHub 에 쓰는 것)
  const api = (method, path, body, as) => { const [st, data] = handle(method, "http://x/repos/MFGKOREA/order.html" + path, body || {}, { "x-test-as": as }); return data; };
  return { S, handle, route, listen, api, close: () => server && server.close() };
}
