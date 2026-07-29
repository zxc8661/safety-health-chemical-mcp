/**
 * 단계 0 라이브 스모크 — .env에 키를 채운 뒤 실행: npm run smoke
 * 미확정 명세(스마트검색 파라미터, MSDS 엔드포인트, KOSHA 필드명)를 실응답으로 확정하기 위해
 * 원본 응답 일부를 그대로 출력한다.
 */
import "./env.js";
import { lawSearch, lawService, formatItems, formatLawBody } from "./lib/law.js";
import { smartSearch } from "./lib/srch.js";
import { listGuides } from "./lib/kosha.js";
import { searchMsds } from "./lib/msds.js";
import { getAnnex } from "./lib/annex.js";

const out = (s: string) => process.stdout.write(s + "\n");
const section = (name: string) => out(`\n${"=".repeat(60)}\n## ${name}\n${"=".repeat(60)}`);

async function run(name: string, fn: () => Promise<string>): Promise<void> {
  section(name);
  try {
    out(await fn());
  } catch (err) {
    out(`FAILED: ${err instanceof Error ? err.message : String(err)}`);
  }
}

// 1. 법제처 — 검색·조문·시행예정
await run("법제처 search_law: 산안법", async () => {
  const items = await lawSearch({ query: "산안법", target: "law" });
  return formatItems(items, 3);
});
await run("법제처 get_law: 산업안전보건법 제36조 (MST는 위 결과에서 수동 확인)", async () => {
  const items = await lawSearch({ query: "산업안전보건법", target: "law" });
  const mst = Object.entries(items[0] ?? {}).find(([k]) => /일련번호|MST/i.test(k))?.[1];
  if (!mst) return "MST 필드 미발견 — 원본: " + JSON.stringify(items[0]).slice(0, 500);
  const json = await lawService({ target: "law", id: String(mst), article: "제36조" });
  return formatLawBody(json).slice(0, 1500);
});
await run("법제처 시행예정(eflaw): 산업안전보건법", async () => {
  const items = await lawSearch({ query: "산업안전보건법", target: "eflaw" });
  return formatItems(items, 3);
});
await run("법제처 별표(licbyl): 산업안전보건법 시행규칙 별표4", async () => {
  const r = await getAnnex("산업안전보건법 시행규칙", "별표4");
  return `${r.title} | ${r.note}\n${(r.text ?? "").slice(0, 800)}`;
});

// 2. 스마트검색 — [단계 0] 파라미터명·응답 필드 확정용 원본 출력
await run("스마트검색: 위험성평가 (원본 응답 확인)", async () => {
  const { items, raw } = await smartSearch("위험성평가");
  return `items=${items.length}\n--- 원본(2000자) ---\n${JSON.stringify(raw).slice(0, 2000)}`;
});
await run("스마트검색 유의어: 스카이", async () => {
  const { items } = await smartSearch("스카이");
  return formatItems(items, 5);
});

// 3. KOSHA GUIDE — [단계 0] 필드명 확정용 원본 출력
await run("KOSHA 목록: 밀폐공간 (원본 필드 확인)", async () => {
  const guides = await listGuides("밀폐공간");
  const first = guides[0];
  return (
    guides.slice(0, 5).map((g) => `${g.guideNo} | ${g.name} | ${g.publishedAt} | ${g.url}`).join("\n") +
    `\n--- 원본(1000자) ---\n${JSON.stringify(first?.raw ?? {}).slice(0, 1000)}`
  );
});

// 4. MSDS — [단계 0] 엔드포인트 확정용
await run("MSDS 검색: 톨루엔 (엔드포인트/필드 확인)", async () => {
  const items = await searchMsds("톨루엔");
  return formatItems(items, 5);
});

out("\n스모크 완료 — FAILED 항목은 계획서 §8 미확정 명세 확정 후 코드 반영");
