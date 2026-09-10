import { test } from "node:test";
import assert from "node:assert/strict";
import { getGuests } from "./attendees";

// The real attendee list of a 1:1 booked into a meeting room. Google's UI
// reports "3 guests" for this event; the raw array has four entries.
const ONE_ON_ONE = [
  { email: "c_188dtk1i0hdg0i0nm3dogok6r1fjc@resource.calendar.google.com", responseStatus: "accepted" },
  { email: "frank.pepe@impact.com", responseStatus: "accepted" },
  { email: "dylan.young@impact.com", responseStatus: "accepted" },
  { email: "minju.park@impact.com", responseStatus: "needsAction" },
];

test("excludes a room resource identified by its email domain", () => {
  const guests = getGuests(ONE_ON_ONE);
  assert.equal(guests.length, 3);
  assert.deepEqual(
    guests.map((guest) => guest.email),
    ["frank.pepe@impact.com", "dylan.young@impact.com", "minju.park@impact.com"],
  );
});

test("excludes a resource flagged by the resource field", () => {
  const guests = getGuests([{ email: "boardroom@example.com", resource: true }, { email: "a@example.com" }]);
  assert.deepEqual(
    guests.map((guest) => guest.email),
    ["a@example.com"],
  );
});

test("preserves order and keeps every human attendee", () => {
  const people = [{ email: "c@example.com" }, { email: "a@example.com" }, { email: "b@example.com" }];
  assert.deepEqual(getGuests(people), people);
});

test("handles missing, empty and resource-only attendee lists", () => {
  assert.deepEqual(getGuests(undefined), []);
  assert.deepEqual(getGuests(null), []);
  assert.deepEqual(getGuests([]), []);
  assert.deepEqual(getGuests([{ email: "room@resource.calendar.google.com" }]), []);
});

test("is not confused by a personal address that merely mentions resource", () => {
  const guests = getGuests([{ email: "resource.calendar.google.com@example.com" }]);
  assert.equal(guests.length, 1);
});
