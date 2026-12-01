// 우편함 공통 규칙 (순수 함수): 폰 우편함(mail.html) · 책상(desk.html) · 관제(watch) · 클로드 도구(hub.mjs)가 같은 코드를 씀
//  우편함 = GitHub 이슈. 라벨 hub + 받는 쪽 to:store|home|grok|claude (+ urgent · risk). 글 모양은 .github/ISSUE_TEMPLATE/hub.yml 과 같음
//  GitHub 는 새 글 주소의 값으로 드롭다운을 채우지 않음(12.02 #21 확인) → 링크는 받는 쪽·급함·되돌릴 수 없는 일을 라벨로 실어 보내고, 라벨이 칸보다 앞섬
//  공개 저장소라 누구나 글을 열 수 있음 → KM·같이 쓰는 사람(OWNER·MEMBER·COLLABORATOR)이 연 글만 일로 봄
(function (G) {
  const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
  const ROLES = { store: "매장 어사이드", home: "집 어사이드", grok: "폰 그록 봇", claude: "클로드" };
  const HINT = { store: "매장 PC · GW·MIS", home: "웹 · Apps Script", grok: "폰에서 짧은 조사", claude: "앱·코드 고치기" };
  const TAG = { store: "[매장]", home: "[집]", grok: "[그록]", claude: "[클로드]" };
  const TRUST = /^(OWNER|MEMBER|COLLABORATOR)$/;
  const REPO_URL = "https://github.com/MFGKOREA/order.html";
  const RISK_YES = "있음 — KM 승인 댓글 뒤에만";

  // 양식이 만든 글에서 칸 하나: "### 칸 이름\n\n값"
  function field(body, name) {
    const m = new RegExp("###\\s*" + name + "[^\\n]*\\n+([\\s\\S]*?)(?=\\n###\\s|$)").exec(String(body || ""));
    const v = m ? m[1].replace(/\n+_보낸 쪽:[^\n]*_\s*$/, "").trim() : "";
    return v === "_No response_" ? "" : v;
  }
  const labelsOf = (it) => (it.labels || []).map((l) => String(typeof l === "string" ? l : l.name || ""));
  function fieldsOf(body) {
    return { task: field(body, "할 일"), done: field(body, "끝 기준"), report: field(body, "보고 모양"), risk: /있음/.test(field(body, "되돌릴 수 없는 일")), urgent: field(body, "급한 정도") === "급함" };
  }
  function parseIssue(it) {
    if (!isObj(it) || it.pull_request) return null;
    const labels = labelsOf(it), f = fieldsOf(it.body);
    let to = (labels.find((l) => /^to:(store|home|grok|claude)$/.test(l)) || "").slice(3);
    if (!to) { const who = field(it.body, "받는 쪽"); to = Object.keys(ROLES).find((k) => ROLES[k] === who) || ""; }
    return {
      n: it.number, title: String(it.title || "").slice(0, 120), url: it.html_url || REPO_URL + "/issues/" + it.number, to, state: it.state || "open",
      hub: labels.includes("hub") || !!field(it.body, "받는 쪽"), doing: labels.includes("doing"), blocked: labels.includes("blocked"),
      urgent: labels.includes("urgent") || f.urgent, risk: labels.includes("risk") || f.risk, trusted: TRUST.test(String(it.author_association || "")),
      at: Date.parse(it.created_at || "") || 0, closedAt: Date.parse(it.closed_at || "") || 0, comments: +it.comments || 0,
    };
  }
  // 이 자리(role)가 할 일: 믿을 수 있는 · 열린 · 막히지 않은 것. 급한 것 → 하던 것 → 오래된 것 순
  //  commentsOf(n) 를 주면 댓글 대화로 차례를 봄: 받는 쪽이 이미 답했거나(답 옴) 막혔다고 했으면(막힘) KM 이 다시 말할 때까지 빼 둠
  const ACTIONABLE = { new: 1, doing: 1, ok: 1 };
  function mailFor(issues, role, commentsOf) {
    if (!ROLES[role]) return [];
    return (Array.isArray(issues) ? issues : []).map(parseIssue).filter((x) => x && x.hub && x.trusted && !x.blocked && x.to === role && x.state === "open")
      .map((x) => { if (typeof commentsOf !== "function") return x; const st = mailState(x, commentsOf(x.n) || []); return Object.assign(x, { s: st, approved: st.approved, doing: x.doing || st.key === "doing" }); })
      .filter((x) => !x.s || ACTIONABLE[x.s.key])
      .sort((a, b) => (b.urgent - a.urgent) || (b.doing - a.doing) || (a.at - b.at) || (a.n - b.n));
  }

  // 댓글 하나: 누가([매장 어사이드] 처럼 첫머리) · 무엇(결과·진행·막힘·질문) · 승인(KM 이 '승인'으로 시작)
  const WHO = [["store", /^\[매장(?: 어사이드)?\]/], ["home", /^\[집(?: 어사이드)?\]/], ["claude", /^\[클로드\]/], ["grok", /^\[(?:폰 )?그록(?: 봇)?\]|^\(그록\)/]];
  function readComment(c) {
    const body = String((c && c.body) || "").trim(), at = Date.parse((c && c.created_at) || "") || 0;
    const w = WHO.find(([, re]) => re.test(body)), rest = w ? body.replace(w[1], "").trim() : body;
    const k = /^(결과|진행|막힘|질문|확인)\s*[:：]/.exec(rest);
    const owner = /^OWNER$/.test(String((c && c.author_association) || ""));
    return { who: w ? w[0] : "", kind: k ? k[1] : "", text: (k ? rest.slice(k[0].length) : rest).split("\n")[0].trim().slice(0, 140), at, approve: owner && !w && /^승인(\s|$|[.!])/.test(body), bot: /\[bot\]$/.test(((c && c.user) || {}).login || ""), raw: body.slice(0, 400) };
  }
  // 글의 지금 상태 (화면 셋이 같은 말을 씀)
  const STATE = {
    done: { emoji: "✅", label: "끝" }, blocked: { emoji: "⛔", label: "막힘" }, ok: { emoji: "🔒", label: "승인 필요" },
    answered: { emoji: "💬", label: "답 옴" }, doing: { emoji: "🔄", label: "하는 중" }, new: { emoji: "🆕", label: "기다림" },
  };
  // 차례는 '마지막에 누가 말했나'로: 받는 쪽이 마지막이면 그 말(결과·막힘·진행)대로, KM 이 마지막이면(승인·더 묻기) 받는 쪽 차례
  //  turnAt = 받는 쪽 차례가 된 때(글을 연 때 또는 KM 의 마지막 말) — 관제가 '늦었나'를 여기서부터 셈
  function mailState(x, comments) {
    const cs = (Array.isArray(comments) ? comments : []).map((c) => Object.assign(readComment(c), { trusted: TRUST.test(String((c && c.author_association) || "")) })).sort((a, b) => a.at - b.at);
    const human = cs.filter((c) => !c.bot);
    // 그록은 GitHub 에 댓글을 못 달아 클로드가 옮겨 적음: 그록 글에 '[클로드] 결과: (그록) …' 은 그록의 답으로 봄
    const relayed = (c) => x.to === "grok" && c.who === "claude" && /그록/.test(c.text);
    const mine = human.filter((c) => c.who && (c.who === x.to || !x.to || relayed(c))), reply = mine.length ? mine[mine.length - 1] : null;
    const km = human.filter((c) => !c.who && c.trusted), lastKm = km.length ? km[km.length - 1] : null;
    const approved = human.some((c) => c.approve), markers = cs.filter((c) => c.bot).map((c) => (/<!--\s*(watch:[\w:-]+)\s*-->/.exec(c.raw || "") || [])[1]).filter(Boolean);
    const agentLast = reply && (!lastKm || reply.at > lastKm.at);
    let key = "new";
    if (x.state === "closed") key = "done";
    else if (x.blocked) key = "blocked";
    else if (agentLast && reply.kind === "결과") key = "answered";
    else if (agentLast && reply.kind === "막힘") key = "blocked";
    else if (x.risk && !approved) key = "ok";
    else if (x.doing || (agentLast && (reply.kind === "진행" || reply.kind === "질문"))) key = "doing";
    const turnAt = Math.max(x.at || 0, lastKm ? lastKm.at : 0);
    return Object.assign({ key, approved, reply, turnAt, markers, kmAt: lastKm ? lastKm.at : 0 }, STATE[key]);
  }

  // 답 댓글 틀: 첫머리가 정확해야 관제·상황판이 누가 답했는지 앎 (label-list ai-protocol 3장: 결론 → 근거 → 확인 필요)
  function replyTemplate(role, kind) {
    const who = "[" + (ROLES[role] || "이름") + "]";
    if (kind === "진행") return `${who} 진행: 시작함 · 끝나는 때 예상 `;
    if (kind === "막힘") return `${who} 막힘: (까닭 한 줄)\n- 본 것: \n- 필요한 것: `;
    return `${who} 결과: (결론 한 줄)\n- 근거: (본 것 · 본 시각)\n- 출처: (주소 · 날짜)\n- 확인 필요: (없으면 이 줄을 지움)`;
  }

  // 받는 쪽 추천: 할 일 글에 나온 말로 (틀릴 수 있음 → 화면에서는 '추천'으로만 보여 줌)
  const SUGGEST = [
    ["store", /MIS|GW|그룹웨어|매장 ?PC|입고현황|주문현황|주문등록|실사|재고마감|라인체크|POS|경영정보/i, "MIS·GW·매장 PC 일"],
    ["claude", /발주앱|앱에서|앱을|코드|고쳐|고치기|버그|기능|계산|시험|화면을? ?바꿔|PR\b|깃허브 ?정리/i, "앱·코드 일"],
    ["home", /Apps ?Script|앱스 ?스크립트|배포|Firebase|파이어베이스|구글 ?(클라우드|콘솔|드라이브)|GitHub|깃허브|엑셀|스프레드시트|문서/i, "PC 웹 일"],
    ["grok", /찾아|조사|알아봐|검색|일정|가격|규격|뉴스|행사/i, "짧은 조사"],
  ];
  function suggestTo(text) { const t = String(text || ""); const hit = SUGGEST.find(([, re]) => re.test(t)); return hit ? { to: hit[0], why: hit[2] } : null; }

  // 공개 글 점검: 막지는 않고 알려 줌 (규격·가격 조사처럼 숫자가 괜찮은 때도 있어서)
  const PRIV = [
    [/\d[\d,.]*\s*(원|만\s?원)|₩\s*\d/, "돈 금액", "매장 매출·금액이면 빼 주세요"],
    [/\d+(\.\d+)?\s*(개|EA|ea|팩|박스|BOX|box|병|캔|PK|봉|kg|KG|g)(?![가-힣a-z])/, "숫자 + 단위", "매장 재고·발주 수량이면 빼 주세요 (규격 조사면 괜찮아요)"],
    [/01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}/, "전화번호", "지워 주세요"],
    [/[\w.+-]+@[\w-]+\.[\w.-]+/, "이메일", "지워 주세요"],
    [/\d{6}[-\s]?[1-4]\d{6}/, "주민번호 모양", "지워 주세요"],
    [/비밀\s?번호|패스워드|password|인증\s?번호|카드\s?번호|OTP|토큰|API\s?키/i, "비밀 낱말", "비밀번호·키는 우편함에 쓰지 않아요"],
    [/script\.google\.com\/macros/i, "시트 주소", "시트 주소는 공개 글에 쓰지 않아요"],
  ];
  function privacyCheck(text) { const t = String(text || ""); return PRIV.filter(([re]) => re.test(t)).map(([, what, fix]) => ({ what, fix })); }

  // 자주 쓰는 일 (빈칸 ○○ 은 고쳐 쓰기)
  const PRESETS = [
    { id: "event", label: "행사 일정 조사", to: "grok", task: "○○ 누리집에서 ○○ 기간 행사 일정을 찾아 표로 정리한다", done: "날짜 · 행사 이름 · 예상 인원 표, 출처 링크", report: "결과 3줄 + 표" },
    { id: "spec", label: "규격·가격 조사", to: "home", task: "○○ 품목의 규격(한 팩 무게·개수)을 공식 판매처에서 찾아 표로 정리한다", done: "품목 · 규격 · 출처 링크 표", report: "결과 3줄 + 표" },
    { id: "mis", label: "MIS 화면 확인", to: "store", task: "MIS 에서 ○○ 화면을 찾아 [조회]만 하고, 메뉴 경로 · 열 이름 · 단추 이름을 적는다 (값은 적지 않음)", done: "메뉴 경로 · 열 이름 · 단추 이름 3줄", report: "결과 3줄" },
    { id: "gas", label: "Apps Script 반영", to: "home", task: "○○ 프로젝트의 기존 배포를 새 버전으로 반영한다 ([배포] → [배포 관리] → 연필 → 새 버전, [새 배포] 금지)", done: "배포 관리에 새 버전 번호가 보임", report: "결과 1줄 + 새 버전 번호", risk: true },
    { id: "fix", label: "앱 고치기", to: "claude", task: "발주앱 ○○ 화면에서 ○○ 하면 ○○ 되게 고친다", done: "고친 화면을 폰에서 확인", report: "결과 3줄 + 고친 곳" },
  ];

  // 새 글: 본문(양식과 같은 모양) · 제목 · 미리 채운 GitHub 새 글 링크
  function issueBody(o) {
    o = o || {};
    const part = (name, v) => `### ${name}\n\n${String(v == null || v === "" ? "_No response_" : v).trim()}`;
    return [part("받는 쪽", ROLES[o.to] || ""), part("할 일 (동사로)", o.task), part("끝 기준", o.done), part("보고 모양", o.report), part("급한 정도", o.urgent ? "급함" : "보통"), part("되돌릴 수 없는 일", o.risk ? RISK_YES : "없음")].join("\n\n");
  }
  function issueTitle(o) { const t = String((o && o.title) || (o && o.task) || "").trim().split("\n")[0].slice(0, 90); return (o && o.urgent ? "⚡ " : "") + (TAG[o && o.to] && !t.includes(TAG[o.to]) ? TAG[o.to] + " " : "") + t.replace(/^⚡\s*/, ""); }
  function issueLink(o) {
    o = o || {};
    if (!ROLES[o.to]) throw new Error("받는 쪽을 골라 주세요");
    const q = [["template", "hub.yml"], ["labels", "hub,to:" + o.to + (o.urgent ? ",urgent" : "") + (o.risk ? ",risk" : "")], ["title", issueTitle(o)], ["to", ROLES[o.to]], ["task", o.task || ""], ["done", o.done || ""], ["report", o.report || ""], ["urgent", o.urgent ? "급함" : "보통"], ["risk", o.risk ? RISK_YES : "없음"]]
      .filter(([, v]) => v !== "").map(([k, v]) => k + "=" + encodeURIComponent(String(v)));
    const url = REPO_URL + "/issues/new?" + q.join("&");
    if (url.length > 7500) throw new Error("글이 너무 길어요 — 줄이거나 두 글로 나눠 주세요");
    return url;
  }

  G.AsideMail = { ROLES, HINT, TAG, STATE, PRESETS, REPO_URL, field, fieldsOf, parseIssue, mailFor, readComment, mailState, replyTemplate, suggestTo, privacyCheck, issueBody, issueTitle, issueLink };
})(typeof self !== "undefined" ? self : globalThis);
