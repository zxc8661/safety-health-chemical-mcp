/**
 * 문서 바이너리 → 텍스트 추출.
 * - PDF: pdf-parse (§8.1: lib 직접 임포트 — index.js는 ESM에서 디버그 모드 ENOENT)
 * - HWPX(zip): fflate로 풀어 Contents/section*.xml 태그 제거
 * - HWP(OLE)·기타: 추출 불가 → undefined (호출부에서 링크 폴백)
 */
import { unzipSync, strFromU8 } from "fflate";
// @ts-expect-error pdf-parse는 타입 정의가 없음 (lib 경로 직접 임포트)
import pdfParse from "pdf-parse/lib/pdf-parse.js";

export type DocKind = "pdf" | "hwpx" | "hwp" | "unknown";

/** §8.1: 확장자를 믿지 말고 매직바이트로 판별 */
export function detectKind(bytes: Buffer): DocKind {
  if (bytes.length < 8) return "unknown";
  if (bytes.subarray(0, 5).toString("latin1") === "%PDF-") return "pdf";
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return "hwpx"; // PK.. (zip)
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) return "hwp"; // OLE
  return "unknown";
}

/**
 * §8.1: 추출이 "성공"해도 빈/깨진 텍스트일 수 있음(스캔본·폰트 인코딩).
 * 최소 글자수 + 한글 비율 게이트.
 */
export function passesQualityGate(text: string, minChars = 200, minHangulRatio = 0.15): boolean {
  const compact = text.replace(/\s+/g, "");
  if (compact.length < minChars) return false;
  const hangul = (compact.match(/[가-힣]/g) ?? []).length;
  return hangul / compact.length >= minHangulRatio;
}

async function extractPdf(bytes: Buffer): Promise<string> {
  const result = (await pdfParse(bytes)) as { text: string };
  return result.text ?? "";
}

function extractHwpx(bytes: Buffer): string {
  const files = unzipSync(new Uint8Array(bytes));
  const sections = Object.keys(files)
    .filter((name) => /Contents\/section\d+\.xml$/i.test(name))
    .sort();
  const parts: string[] = [];
  for (const name of sections) {
    const xml = strFromU8(files[name]);
    parts.push(
      xml
        .replace(/<\/hp:p>/g, "\n")
        .replace(/<[^>]+>/g, " ")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"')
        .replace(/[ \t]{2,}/g, " "),
    );
  }
  return parts.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export interface ExtractResult {
  kind: DocKind;
  /** 품질 게이트 통과한 텍스트. 실패/미지원이면 undefined */
  text?: string;
}

export async function extractText(bytes: Buffer): Promise<ExtractResult> {
  const kind = detectKind(bytes);
  let text: string | undefined;
  try {
    if (kind === "pdf") text = await extractPdf(bytes);
    else if (kind === "hwpx") text = extractHwpx(bytes);
  } catch {
    text = undefined;
  }
  if (text !== undefined && !passesQualityGate(text)) text = undefined;
  return { kind, text };
}
