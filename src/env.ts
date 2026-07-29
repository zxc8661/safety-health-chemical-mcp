import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

/** 프로젝트 루트 (dist/env.js 기준 상위) — 한글/공백 경로 안전하게 절대경로로 고정 */
export const PROJECT_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** 의존성 없는 최소 .env 로더. UTF-8 BOM strip 포함 (§8.1: Windows 메모장 대비) */
function loadDotEnv(): void {
  for (const candidate of [join(PROJECT_ROOT, ".env"), join(process.cwd(), ".env")]) {
    let raw: string;
    try {
      raw = readFileSync(candidate, "utf8");
    } catch {
      continue;
    }
    raw = raw.replace(/^\uFEFF/, "");
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (!m) continue;
      if (process.env[m[1]] === undefined) {
        process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
      }
    }
    break;
  }
}

loadDotEnv();

export function requireEnv(name: "LAW_OC" | "DATA_GO_KR_KEY"): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} 환경변수가 없습니다. she-mcp/.env.example을 .env로 복사해 키를 채우세요.` +
        (name === "DATA_GO_KR_KEY" ? " (반드시 Decoding 키)" : ""),
    );
  }
  return value;
}
