import { test } from "node:test";
import assert from "node:assert/strict";
import { getHideKey, hideEvent, isEventHidden, unhideEvent, visibleEvents } from "./hidden-events";

// Two occurrences of the same recurring all-day event, as the API expands them:
// distinct ids, shared recurringEventId.
const OFFICE_DAY_MON = {
  id: "2o2li14nsebq2l4m4eih0igg0c_20260824",
  recurringEventId: "2o2li14nsebq2l4m4eih0igg0c",
  summary: "GCH - Office Day",
};
const OFFICE_DAY_NEXT_MON = {
  id: "2o2li14nsebq2l4m4eih0igg0c_20260831",
  recurringEventId: "2o2li14nsebq2l4m4eih0igg0c",
  summary: "GCH - Office Day",
};
const ONE_ON_ONE = { id: "3bhddgk0gehtk1n2laodss50am", summary: "Dylan Young / Min-Ju - 1 on 1" };

test("keys a recurring instance by its series, not its occurrence", () => {
  assert.equal(getHideKey(OFFICE_DAY_MON), "2o2li14nsebq2l4m4eih0igg0c");
  assert.equal(getHideKey(OFFICE_DAY_MON), getHideKey(OFFICE_DAY_NEXT_MON));
});

test("keys a one-off event by its id", () => {
  assert.equal(getHideKey(ONE_ON_ONE), "3bhddgk0gehtk1n2laodss50am");
});

test("hiding one occurrence hides every occurrence of the series", () => {
  const hidden = hideEvent({}, OFFICE_DAY_MON);
  assert.ok(isEventHidden(OFFICE_DAY_MON, hidden));
  assert.ok(isEventHidden(OFFICE_DAY_NEXT_MON, hidden), "a future occurrence must also be hidden");
});

test("hiding does not affect unrelated events", () => {
  const hidden = hideEvent({}, OFFICE_DAY_MON);
  assert.equal(isEventHidden(ONE_ON_ONE, hidden), false);
});

test("records the summary so hidden entries are identifiable", () => {
  assert.deepEqual(hideEvent({}, OFFICE_DAY_MON), { "2o2li14nsebq2l4m4eih0igg0c": "GCH - Office Day" });
  assert.deepEqual(hideEvent({}, { id: "x" }), { x: "Untitled Event" });
});

test("unhiding the series restores every occurrence", () => {
  const hidden = hideEvent({}, OFFICE_DAY_MON);
  const shown = unhideEvent(hidden, OFFICE_DAY_NEXT_MON);
  assert.deepEqual(shown, {});
  assert.equal(isEventHidden(OFFICE_DAY_MON, shown), false);
});

test("returns the same reference when nothing changes", () => {
  const hidden = hideEvent({}, OFFICE_DAY_MON);
  assert.equal(hideEvent(hidden, OFFICE_DAY_MON), hidden, "re-hiding must not churn state");
  assert.equal(unhideEvent(hidden, ONE_ON_ONE), hidden, "unhiding a visible event must not churn state");
});

test("ignores events with no id at all", () => {
  assert.equal(getHideKey({}), undefined);
  assert.deepEqual(hideEvent({}, {}), {});
  assert.equal(isEventHidden({}, { someKey: "x" }), false);
});

test("filters hidden events out of a list, preserving order", () => {
  const hidden = hideEvent({}, OFFICE_DAY_MON);
  const events = [OFFICE_DAY_MON, ONE_ON_ONE, OFFICE_DAY_NEXT_MON];
  assert.deepEqual(visibleEvents(events, hidden), [ONE_ON_ONE]);
  assert.deepEqual(visibleEvents(events, {}), events);
});

test("is not fooled by an inherited object property", () => {
  // "constructor" exists on every object's prototype chain.
  assert.equal(isEventHidden({ id: "constructor" }, {}), false);
});
