import assert from "node:assert/strict";
import { test } from "node:test";
import { isCalendarResource } from "../packages/apple-calendar/resource.ts";

const caldav = "urn:ietf:params:xml:ns:caldav";

test("recognizes calendar resource types with inherited or local namespace declarations", () => {
  for (const element of [
    "<C:calendar/>",
    "<C:calendar />",
    `<C:calendar xmlns:C="${caldav}" />`,
    "<C:calendar></C:calendar>",
    `<cal-dav:calendar xmlns:cal-dav='${caldav}'>\n</cal-dav:calendar>`,
    `<calendar xmlns="${caldav}"/>`,
  ]) {
    const block = `<D:response xmlns:D="DAV:" xmlns:C="${caldav}">
      <D:propstat><D:prop><D:resourcetype><D:collection/>${element}</D:resourcetype></D:prop></D:propstat>
    </D:response>`;
    assert.equal(isCalendarResource(block), true, element);
  }
});

test("ignores calendar properties and calendar elements outside the resource type", () => {
  const block = `<response xmlns="DAV:" xmlns:C="${caldav}">
    <propstat><prop>
      <resourcetype><collection/><C:calendar-proxy-read/></resourcetype>
      <C:calendar-description>Shared</C:calendar-description>
      <extension xmlns="urn:example"><C:calendar/></extension>
    </prop></propstat>
  </response>`;
  assert.equal(isCalendarResource(block), false);
});
