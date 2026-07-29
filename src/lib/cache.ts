/**
 * KOSHA GUIDE 로컬 캐시 (계획서 §3.1).
 * .cache/kosha/index.json (매니페스트) + {규정번호}.md (본문). PDF는 보관하지 않음.
 * §8.1: index.json은 atomic write (tmp + rename) — 다중 세션 동시 쓰기 대비.
 */
import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";
import { join } from "node:path";
import { PROJECT_ROOT } from "../env.js";

export const CACHE_DIR = join(PROJECT_ROOT, ".cache", "kosha");
const INDEX_PATH = join(CACHE_DIR, "index.json");

export interface CacheEntry {
  guideNo: string;
  name: string;
  /** 목록 API의 공표일자 (개정 감지 기준) */
  publishedAt: string;
  file: string;
  extractedAt: string;
  stale?: boolean;
}

export type CacheIndex = Record<string, CacheEntry>;

function normalizeNo(no: string): string {
  return no.replace(/\s+/g, "").toUpperCase();
}

export function readIndex(): CacheIndex {
  try {
    return JSON.parse(readFileSync(INDEX_PATH, "utf8").replace(/^\uFEFF/, "")) as CacheIndex;
  } catch {
    return {};
  }
}

export function writeIndex(index: CacheIndex): void {
  mkdirSync(CACHE_DIR, { recursive: true });
  const tmp = INDEX_PATH + `.tmp-${process.pid}-${Date.now()}`;
  writeFileSync(tmp, JSON.stringify(index, null, 2), "utf8");
  renameSync(tmp, INDEX_PATH);
}

export function getEntry(guideNo: string): CacheEntry | undefined {
  return readIndex()[normalizeNo(guideNo)];
}

export function putEntry(entry: CacheEntry, markdown: string): void {
  mkdirSync(CACHE_DIR, { recursive: true });
  const key = normalizeNo(entry.guideNo);
  const file = join(CACHE_DIR, `${key.replace(/[^A-Z0-9가-힣-]/g, "_")}.md`);
  writeFileSync(file, markdown, "utf8");
  const index = readIndex();
  index[key] = { ...entry, guideNo: key, file, stale: false };
  writeIndex(index);
}

export function readMarkdown(entry: CacheEntry): string | undefined {
  try {
    return readFileSync(entry.file, "utf8");
  } catch {
    return undefined;
  }
}

/** 목록 조회 시 개정 감지: 공표일자가 캐시 기록보다 새로우면 stale 마킹 */
export function markStaleIfNewer(guideNo: string, publishedAt: string): void {
  const key = normalizeNo(guideNo);
  const index = readIndex();
  const entry = index[key];
  if (entry && publishedAt && publishedAt > entry.publishedAt) {
    entry.stale = true;
    writeIndex(index);
  }
}

export function hasCacheDir(): boolean {
  return existsSync(CACHE_DIR);
}
