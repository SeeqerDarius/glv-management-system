import assert from "node:assert/strict";
import { test } from "node:test";
import {
  requestSupportReply,
  supportSystemPrompt,
} from "../lib/ai-support";
import {
  supportCustomerWhere,
  supportPeriodRange,
} from "../lib/ai-support-data";

test("staff data scope is limited to the linked staff profile", () => {
  assert.deepEqual(supportCustomerWhere({ role: "STAFF", staffId: "staff-1" }), {
    staffId: "staff-1",
  });
  assert.deepEqual(supportCustomerWhere({ role: "STAFF", staffId: null }), {
    id: "__no_staff_profile__",
  });
});

test("admin roles receive business-wide customer scope", () => {
  assert.deepEqual(supportCustomerWhere({ role: "ADMIN", staffId: "staff-1" }), {});
  assert.deepEqual(supportCustomerWhere({ role: "SUPER_ADMIN", staffId: null }), {});
});

test("period ranges follow Ghana dates and begin at midnight", () => {
  const now = new Date("2026-12-10T20:30:00.000Z"); // 10 December, 20:30 in Accra
  const { start, endExclusive } = supportPeriodRange("today", now);
  assert.equal(start.toISOString(), "2026-12-09T21:00:00.000Z");
  assert.equal(endExclusive.toISOString(), "2026-12-10T21:00:00.000Z");
});

test("AI prompt distinguishes customer payments from staff deposits", () => {
  const prompt = supportSystemPrompt({
    role: "STAFF",
    roleLabel: "Staff",
    userName: "Test User",
    permissions: [],
    currency: "GHS",
    procurementThresholdPercent: 70,
    paymentEditWindowHours: 3,
    smsEnabled: false,
    businessDate: "2026-12-11",
  });
  assert.match(prompt, /read-only tools/i);
  assert.match(prompt, /customer payment records and staff deposits are different measures/i);
});

test("assistant executes an allowlisted live tool and returns its source", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.GROQ_API_KEY;
  const originalModel = process.env.GROQ_MODEL;
  const sentPayloads: Array<Record<string, unknown>> = [];
  process.env.GROQ_API_KEY = "test-key";
  process.env.GROQ_MODEL = "test-model";

  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    sentPayloads.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
    const callIndex = sentPayloads.length;
    const data = callIndex === 1
      ? { choices: [{ message: { content: null, tool_calls: [{ id: "call-1", type: "function", function: { name: "get_portfolio_summary", arguments: "{}" } }] } }] }
      : { choices: [{ message: { content: "There are 12 accounts." } }] };
    return new Response(JSON.stringify(data), { status: 200 });
  }) as typeof fetch;

  try {
    let executed = 0;
    const result = await requestSupportReply({
      systemPrompt: "Use live data tools.",
      messages: [{ role: "user", content: "How many accounts?" }],
      runTool: async (name, args) => {
        executed += 1;
        assert.equal(name, "get_portfolio_summary");
        assert.deepEqual(args, {});
        return {
          data: { totalAccounts: 12 },
          sources: [{ label: "Accounts", href: "/accounts" }],
        };
      },
    });

    assert.equal(executed, 1);
    assert.equal(result.reply, "There are 12 accounts.");
    assert.deepEqual(result.sources, [{ label: "Accounts", href: "/accounts" }]);
    assert.equal(sentPayloads.length, 2);
    assert.ok(Array.isArray(sentPayloads[0].tools));
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = originalKey;
    if (originalModel === undefined) delete process.env.GROQ_MODEL;
    else process.env.GROQ_MODEL = originalModel;
  }
});
