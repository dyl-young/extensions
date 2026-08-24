import { test } from "node:test";
import assert from "node:assert/strict";
import { getMeetingUrl } from "./meeting-url";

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
