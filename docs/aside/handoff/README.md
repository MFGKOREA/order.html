# 다른 저장소로 넘기는 고침 (클로드 코드 → label-list)

이 세션은 label-list 를 **읽기만** 할 수 있어(쓰기 권한 요청이 거절됨) 고친 것을 패치로 둡니다.
label-list 에 쓸 수 있는 세션(GW 총괄)이 아래 글을 받아 붙이면 됩니다.

## GW Agent 1.17.11 — 4시간마다 (12.02 KM "GW 에이전트는 4시간마다 수집 조건으로 하자 · 너무 자주 뜬다")

파일: [`label-list-gw-agent-1.17.11.patch`](label-list-gw-agent-1.17.11.patch) · label-list main(12.01 `629e1b7`)에 그대로 붙는 것을 확인함

| 무엇 | 전 | 후 |
|---|---|---|
| 플젝 HR 읽기 | 매장 PC 1.17.7: 15분마다 **하루 56번** · main 1.17.10: 1시간마다 14번 | **08·12·16·20시 :05 — 하루 4번** (놓치면 그 시각 :29 까지만, 아니면 다음 차례) |
| 비교수불부(월) | 지난달 것이 있어도 **날마다** 다시 조회 (`ledgerMis.{PM}` 을 안 풂) | 지난달 것이 없을 때만 (클라우드 collect.py 와 같게) |
| 새 zip 안내 | 최소 버전 1.17.7 → 매장 PC 에 안내가 안 뜸 | 최소 버전 1.17.11 → 확장이 gwDiag 에 '새 zip 덮어쓰기' |

이미 4시간 이상 간격인 것(그대로): 당일 값 12·16·20시(`gw-plan.json` everyMin 240) · 클라우드 수집 10:23·15:23 · 저녁 마감 21:20 · 상시 수집(매장 PC 에서 꺼져 있음).

시험(이 세션에서): auto 32/32 · hr-due 7/7(새) · periodic 48/48 · diag 22/22 · autost 8/8 · hrsend 25/25. e2e-auto 는 8/10 — 실패 2개("다 받아 뒀으면 요청 없이 쉼", "하루 4번 요청한 뒤 쉼")는 **고치기 전 main 에서도 똑같이 실패**(따로 볼 일).

### label-list 세션에게 붙여 넣을 글

```text
order.html 쪽 클로드가 GW Agent 1.17.11 패치를 만들어 두었어. 받아서 붙이고 내보내 줘.
1. label-list main 최신에서:
   curl -sL https://raw.githubusercontent.com/MFGKOREA/order.html/70d5365/docs/aside/handoff/label-list-gw-agent-1.17.11.patch -o /tmp/gw-1.17.11.patch
   git am /tmp/gw-1.17.11.patch   (안 붙으면 멈추고 알려 줘)
2. cd gw-agent && zip -r -X ../gw-agent.zip . && cd ..  (zip 은 패치에 없음)
3. 시험: node order-src/test/gw/auto.test.mjs · hr-due.test.mjs · periodic.test.mjs · diag.test.mjs — 모두 통과해야 함
4. python3 tools/guard.py --staged 가 이상 없으면 zip 을 같은 커밋에 더해(amend) main 에 푸시
5. KM 에게: "매장 PC 에서 gw-agent.zip 을 받아 예전 gw-agent 폴더에 덮어쓰기 → chrome://extensions → GW Agent 새로고침 → 1.17.11 확인"
```

### KM 이 매장 PC 에서 (위가 끝난 뒤 한 번)
1. https://mfgkorea.github.io/label-list/gw-agent.zip 받기 → 예전 `gw-agent` 폴더에 덮어쓰기
2. 크롬 `chrome://extensions` → GW Agent **새로고침** → 버전 **1.17.11** 확인
3. 상황판 #17 의 "GW Agent" 줄이 1.17.11 로 바뀌면 끝
