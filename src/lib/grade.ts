/** 근거등급 라벨 — 모든 도구 응답에 고정 삽입 (계획서 §4 공통 설계 규칙) */
export const GRADE = {
  law: "근거등급: 법령 = 의무",
  admrule: "근거등급: 고시·행정규칙 = 사실상 의무",
  interpretation: "근거등급: 법령해석례 = 해석 (참고)",
  guide: "근거등급: KOSHA GUIDE = 권고 (법적 구속력 없음)",
  msds: "근거등급: MSDS = 참고 (MSDS 작성·제공 의무는 화학물질 제조·수입자에게 있음)",
  mixed: "근거등급: 결과별 상이 — 법령=의무 / 고시=사실상 의무 / KOSHA GUIDE=권고",
} as const;

export const DISCLAIMER =
  "※ 본 결과는 검토 보조 자료이며 최종 판단은 담당자 확인이 필요합니다.";

const MAX_CHARS = 20_000;

/** 대형 응답 truncate (§8.1: MB급 법령 전문으로 컨텍스트 폭발 방지) */
export function truncate(text: string, max = MAX_CHARS): string {
  if (text.length <= max) return text;
  return (
    text.slice(0, max) +
    `\n\n…[전체 ${text.length.toLocaleString()}자 중 ${max.toLocaleString()}자에서 절단 — 조문/항목을 좁혀 다시 조회하세요]`
  );
}

/** 도구 응답 포맷 공통 래퍼 */
export function formatResult(grade: string, body: string): string {
  return `[${grade}]\n\n${truncate(body)}\n\n${DISCLAIMER}`;
}
