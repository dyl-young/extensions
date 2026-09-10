import { test } from "node:test";
import assert from "node:assert/strict";
import { getDisplayLocation, getMeetingUrl, isMeetingUrlOnly } from "./meeting-url";

const ZOOM = "https://impact.zoom.us/j/99694872637?pwd=kDU4lmKUId7DVwBpeNZtcXm9fG6WYP.1";

test("prefers the video entry point over phone entries", () => {
  assert.equal(
    getMeetingUrl({
      conferenceData: {
        entryPoints: [
          { entryPointType: "phone", uri: "tel:+16694449171,,95662126083#" },
          { entryPointType: "video", uri: ZOOM },
        ],
      },
    }),
    ZOOM,
  );
});

test("never returns a tel: URI as the meeting link", () => {
  const url = getMeetingUrl({
    conferenceData: { entryPoints: [{ entryPointType: "phone", uri: "tel:+16694449171,,123#" }] },
  });
  assert.ok(url === undefined || !url.startsWith("tel:"));
});

test("falls back to hangoutLink when conferenceData is absent", () => {
  const link = "https://meet.google.com/abc-defg-hij";
  assert.equal(getMeetingUrl({ hangoutLink: link }), link);
});

test("returns undefined when there is no conferencing information", () => {
  assert.equal(getMeetingUrl({}), undefined);
  assert.equal(getMeetingUrl({ conferenceData: null }), undefined);
});

test("recovers a Zoom link pasted into location, query string intact", () => {
  assert.equal(getMeetingUrl({ location: `${ZOOM}&jst=3` }), `${ZOOM}&jst=3`);
});

test("recovers a link from the HTML description without trailing markup", () => {
  assert.equal(getMeetingUrl({ description: `<p>Join Zoom Meeting<br>${ZOOM}<br><br>Meeting ID: 996</p>` }), ZOOM);
});

test("decodes &amp; in the description query string", () => {
  assert.equal(getMeetingUrl({ description: `<p>${ZOOM}&amp;jst=3<br></p>` }), `${ZOOM}&jst=3`);
});

test("ignores a physical room whose name merely mentions Zoom", () => {
  assert.equal(getMeetingUrl({ location: "Cape Town-2nd FL-St James Beach (6) [Zoom Room]" }), undefined);
});

test("returns undefined for an event with no meeting anywhere", () => {
  assert.equal(getMeetingUrl({ location: "Cape Town Office", description: "Bring coffee" }), undefined);
});

test("prefers location over description when both carry a link", () => {
  assert.equal(
    getMeetingUrl({ location: `${ZOOM}&jst=3`, description: "https://impact.zoom.us/j/000?pwd=other" }),
    `${ZOOM}&jst=3`,
  );
});

test("treats a bare join link as a location worth hiding", () => {
  assert.equal(isMeetingUrlOnly(`${ZOOM}&jst=3`), true);
  assert.equal(isMeetingUrlOnly(`  ${ZOOM}  `), true);
});

test("keeps a location that carries real detail alongside a link", () => {
  assert.equal(isMeetingUrlOnly(`Room B, ${ZOOM}`), false);
  assert.equal(isMeetingUrlOnly("Cape Town-2nd FL-St James Beach (6) [Zoom Room]"), false);
  assert.equal(isMeetingUrlOnly("Cape Town Office"), false);
  assert.equal(isMeetingUrlOnly(undefined), false);
  assert.equal(isMeetingUrlOnly(""), false);
});

test("displays only the room from a comma-separated location containing a meeting link", () => {
  const room = "Cape Town-2nd FL-Clifton Beach (7) [Zoom Room]";
  assert.equal(getDisplayLocation(`${ZOOM}&jst=3, ${room}`), room);
  assert.equal(getDisplayLocation(`${room}, ${ZOOM}&jst=3`), room);
});

test("hides a location containing only a meeting link", () => {
  assert.equal(getDisplayLocation(ZOOM), undefined);
});

test("preserves physical comma-separated locations", () => {
  assert.equal(getDisplayLocation("Building A, Room 2"), "Building A, Room 2");
});

test("hides a location that is only a generic conferencing label", () => {
  assert.equal(getDisplayLocation("Google Meet"), undefined);
  assert.equal(getDisplayLocation("  google meet  "), undefined);
  assert.equal(getDisplayLocation("Zoom Meeting"), undefined);
});

test("strips a generic label from a comma-separated location", () => {
  const room = "Cape Town-2nd FL-Table Mountain (4) [Zoom Room]";
  assert.equal(getDisplayLocation(`Google Meet, ${room}`), room);
});
