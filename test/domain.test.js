import test from "node:test";
import assert from "node:assert/strict";
import {
  VIDEO_STATUS,
  VIDEO_STATUS_LABEL,
  calculateProgress,
  formatPercent,
  isPlatform,
  isVideoStatus
} from "../src/shared/domain.js";

test("processed progress counts every marked status", () => {
  const progress = calculateProgress([
    { status: VIDEO_STATUS.UNMARKED },
    { status: VIDEO_STATUS.WANTED },
    { status: VIDEO_STATUS.WATCHING },
    { status: VIDEO_STATUS.WATCHED },
    { status: VIDEO_STATUS.SKIPPED }
  ]);
  assert.deepEqual(progress, {
    totalCount: 5,
    processedCount: 4,
    completionRate: 0.8,
    watchedCount: 1,
    watchTargetCount: 2,
    watchedRate: 0.5,
    isCompleted: false
  });
});

test("empty catalog is not completed", () => {
  assert.deepEqual(calculateProgress([]), {
    totalCount: 0,
    processedCount: 0,
    completionRate: 0,
    watchedCount: 0,
    watchTargetCount: 0,
    watchedRate: 0,
    isCompleted: false
  });
});

test("catalog is complete when every item has a decision or active status", () => {
  assert.equal(
    calculateProgress([
      { status: VIDEO_STATUS.WANTED },
      { status: VIDEO_STATUS.WATCHING },
      { status: VIDEO_STATUS.WATCHED },
      { status: VIDEO_STATUS.SKIPPED }
    ]).isCompleted,
    true
  );
});

test("watched rate uses wanted plus watched as its denominator", () => {
  const progress = calculateProgress([
    { status: VIDEO_STATUS.WANTED },
    { status: VIDEO_STATUS.WANTED },
    { status: VIDEO_STATUS.WATCHED },
    { status: VIDEO_STATUS.WATCHING },
    { status: VIDEO_STATUS.SKIPPED }
  ]);
  assert.equal(progress.watchedCount, 1);
  assert.equal(progress.watchTargetCount, 3);
  assert.equal(progress.watchedRate, 1 / 3);
});

test("status validation and percentage formatting", () => {
  assert.equal(isVideoStatus("watching"), true);
  assert.equal(isVideoStatus("deleted"), false);
  assert.equal(VIDEO_STATUS_LABEL.watched, "看过");
  assert.equal(formatPercent(0.456), "46%");
});

test("supported platforms are explicit and isolated", () => {
  assert.equal(isPlatform("bilibili"), true);
  assert.equal(isPlatform("youtube"), true);
  assert.equal(isPlatform("youtube:video"), false);
});
