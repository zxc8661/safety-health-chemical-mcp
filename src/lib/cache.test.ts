import { test } from "node:test";
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { CACHE_DIR, putEntry, getEntry, readMarkdown, markStaleIfNewer } from "./cache.js";

function cleanup() {
  rmSync(CACHE_DIR, { recursive: true, force: true });
}

test("cache: put → get → read md 왕복 + 규정번호 정규화", () => {
  cleanup();
  putEntry(
    { guideNo: "p-140-2020", name: "테스트 지침", publishedAt: "2020-12-01", file: "", extractedAt: "t" },
    "# P-140-2020 테스트 지침\n본문",
  );
  const entry = getEntry("P - 140 - 2020");
  assert.ok(entry);
  assert.equal(entry.guideNo, "P-140-2020");
  assert.equal(readMarkdown(entry), "# P-140-2020 테스트 지침\n본문");
  cleanup();
});

test("cache: 개정 감지 — 더 새로운 공표일자면 stale 마킹 (§3.1)", () => {
  cleanup();
  putEntry(
    { guideNo: "H-1-2019", name: "지침", publishedAt: "2019-01-01", file: "", extractedAt: "t" },
    "md",
  );
  markStaleIfNewer("H-1-2019", "2018-01-01"); // 더 오래됨 → 유지
  assert.equal(getEntry("H-1-2019")?.stale, false);
  markStaleIfNewer("H-1-2019", "2024-06-01"); // 개정 → stale
  assert.equal(getEntry("H-1-2019")?.stale, true);
  cleanup();
});
