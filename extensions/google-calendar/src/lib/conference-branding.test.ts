import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeConferenceBranding } from "./conference-branding";
import { getMeetingProvider } from "./meeting-url";

const ZOOM_ICON = "https://lh3.googleusercontent.com/pw/AM-JKLUkiyTEgH-6DiQP85RGtd_BORvAuFnS9katNMgw=s128-no";

const zoomAddonEvent = {
  conferenceData: {
    conferenceSolution: { name: "Zoom Meeting", iconUri: ZOOM_ICON },
    entryPoints: [
      { entryPointType: "video", uri: "https://impact.zoom.us/j/95662126083?pwd=abc" },
      { entryPointType: "phone", uri: "tel:+16694449171,,95662126083#" },
    ],
  },
};

test("detects providers from join URLs", () => {
  assert.equal(getMeetingProvider("https://impact.zoom.us/j/123"), "zoom");
  assert.equal(getMeetingProvider("https://meet.google.com/abc-defg-hij"), "meet");
  assert.equal(getMeetingProvider("https://teams.microsoft.com/l/meetup-join/x"), "teams");
  assert.equal(getMeetingProvider("https://example.com/nope"), undefined);
  assert.equal(getMeetingProvider("not a url"), undefined);
  assert.equal(getMeetingProvider(undefined), undefined);
});

test("does not treat a lookalike host as the provider", () => {
  assert.equal(getMeetingProvider("https://notzoom.us/j/123"), undefined);
  assert.equal(getMeetingProvider("https://zoom.us.evil.example/j/123"), undefined);
});

test("harvests the provider icon from an add-on event", () => {
  const branding = mergeConferenceBranding({}, [zoomAddonEvent]);
  assert.deepEqual(branding.zoom, { iconUri: ZOOM_ICON, name: "Zoom Meeting" });
});

test("keys branding off the video entry point, not a phone entry", () => {
  const branding = mergeConferenceBranding({}, [zoomAddonEvent]);
  assert.deepEqual(Object.keys(branding), ["zoom"]);
});

test("returns the same reference when nothing new is learned", () => {
  const cached = { zoom: { iconUri: ZOOM_ICON, name: "Zoom Meeting" } };
  assert.equal(mergeConferenceBranding(cached, [zoomAddonEvent]), cached, "must not churn cached state");
  assert.equal(mergeConferenceBranding(cached, []), cached);
});

test("ignores events with no conferenceData", () => {
  const branding = mergeConferenceBranding({}, [{}, { conferenceData: null }]);
  assert.deepEqual(branding, {});
});
