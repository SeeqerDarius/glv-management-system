import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SmsBroadcastMessageField } from "../components/sms-broadcast-message-field";

test("review keeps the message field eligible for form submission", () => {
  const html = renderToStaticMarkup(createElement(SmsBroadcastMessageField, {
    value: "Holiday reminder",
    onChange: () => {},
    readOnly: true,
  }));
  assert.match(html, /name="message"/);
  assert.match(html, /readOnly/i);
  assert.doesNotMatch(html, /\sdisabled(?:[\s=>])/i);
  assert.match(html, />Holiday reminder<\/textarea>/);
});
