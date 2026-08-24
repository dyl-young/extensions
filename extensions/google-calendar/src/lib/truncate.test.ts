import { test } from "node:test";
import assert from "node:assert/strict";
import { truncate } from "./text";

test("leaves short values untouched", () => {
  assert.equal(truncate("Cape Town Office"), "Cape Town Office");
  assert.equal(truncate(""), "");
});

test("cuts a long location on a word boundary", () => {
  assert.equal(truncate("Cape Town-2nd FL-St James Beach (6) [Zoom Room]"), "Cape Town-2nd FL-St James…");
});

test("never exceeds the budget", () => {
  const inputs = [
    "Cape Town-2nd FL-St James Beach (6) [Zoom Room]",
    "a".repeat(200),
    "Room " + "b".repeat(120),
    "https://impact.zoom.us/j/91736751929?pwd=K16MrVcQN2Ljr89JfmtbYKowhbHuRR.1",
  ];
  for (const input of inputs) {
    assert.ok(truncate(input).length <= 30, `${input.slice(0, 20)} -> ${truncate(input)}`);
  }
});

test("falls back to a hard cut when there is no usable word boundary", () => {
  assert.equal(truncate("a".repeat(50)), `${"a".repeat(29)}…`);
});

test("keeps as much as the budget allows", () => {
  assert.equal(truncate("Building A, Level 3, Meeting Room 12"), "Building A, Level 3, Meeting…");
});

test("does not leave dangling punctuation before the ellipsis", () => {
  // The word boundary here falls immediately after a comma.
  assert.equal(truncate("Building Alpha, Level Three, Meetingroom"), "Building Alpha, Level Three…");
});

test("collapses internal whitespace", () => {
  assert.equal(truncate("Room   A"), "Room A");
});

test("respects a custom budget", () => {
  assert.equal(truncate("Cape Town Office Building", 12), "Cape Town…");
});
