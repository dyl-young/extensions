import { test } from "node:test";
import assert from "node:assert/strict";
import { getMeetingUrl, isMeetingUrlOnly } from "./meeting-url";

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
