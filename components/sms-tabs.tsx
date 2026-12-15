"use client";

import { useState, type KeyboardEvent, type ReactNode } from "react";
import { retryFailedSms } from "@/actions/sms";
import { PlainSubmitButton } from "@/components/ui/plain-submit-button";

type Tab = {
  id: string;
  label: string;
  count?: number;
  content: ReactNode;
};

export function SmsTabs({ label, tabs, defaultTab }: { label: string; tabs: Tab[]; defaultTab: string }) {
  const [activeTab, setActiveTab] = useState(defaultTab);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const currentIndex = tabs.findIndex((tab) => tab.id === activeTab);
    const nextIndex = event.key === "ArrowRight"
      ? (currentIndex + 1) % tabs.length
      : (currentIndex - 1 + tabs.length) % tabs.length;
    const nextTab = tabs[nextIndex];
    setActiveTab(nextTab.id);
    document.getElementById(`sms-tab-${nextTab.id}`)?.focus();
  }

  return <div className="space-y-4">
    <div role="tablist" aria-label={label} onKeyDown={handleKeyDown} className="flex max-w-full gap-1 overflow-x-auto rounded-lg border bg-gray-50 p-1">
      {tabs.map((tab) => <button
        key={tab.id}
        id={`sms-tab-${tab.id}`}
        type="button"
        role="tab"
        aria-selected={activeTab === tab.id}
        aria-controls={`sms-panel-${tab.id}`}
        tabIndex={activeTab === tab.id ? 0 : -1}
        onClick={() => setActiveTab(tab.id)}
        className={`shrink-0 rounded-md px-3 py-2 text-sm font-medium transition ${activeTab === tab.id ? "bg-white text-green-900 shadow-sm" : "text-gray-600 hover:bg-white hover:text-gray-900"}`}
      >{tab.label}{typeof tab.count === "number" && <span className="ml-2 rounded-full bg-gray-200 px-2 py-0.5 text-xs">{tab.count}</span>}</button>)}
    </div>
    {tabs.map((tab) => <div
      key={tab.id}
      id={`sms-panel-${tab.id}`}
      role="tabpanel"
      aria-labelledby={`sms-tab-${tab.id}`}
      hidden={activeTab !== tab.id}
      tabIndex={0}
    >{tab.content}</div>)}
  </div>;
}

export type SmsDeliveryMessage = {
  id: string;
  createdAt: string;
  scheduledAt: string;
  type: string;
  recipient: string | null;
  status: string;
  attempts: number;
  body: string;
  lastError: string | null;
  providerId: string | null;
};

function readableType(type: string) {
  const labels: Record<string, string> = {
    WELCOME: "Customer welcome",
    PROGRESS_70: "70% progress",
    MISSED_WEEK: "Missed payment reminder",
    WEEKLY_SUMMARY: "Customer weekly summary",
    WEEKLY_STAFF_PERFORMANCE: "Weekly staff performance",
    SALARY: "Salary payment",
    CUSTOMER_CUSTOM_MESSAGE: "Custom customer message",
    CUSTOMER_ACCOUNT_STATEMENT: "Account statement link",
    CUSTOMER_ACCOUNT_BALANCE_SUMMARY: "Account balance summary",
    CUSTOMER_STAFF_REASSIGNED: "Customer staff reassignment",
    STAFF_CUSTOMER_ASSIGNED: "New customer assigned to staff",
    STAFF_LOGIN_LINK: "Staff login link",
    MANUAL_BROADCAST_CUSTOMER: "Manual customer broadcast",
    MANUAL_BROADCAST_STAFF: "Manual staff broadcast",
  };
  if (labels[type]) return labels[type];
  return type.toLowerCase().replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function SmsDeliveryLogTabs({ messages }: { messages: SmsDeliveryMessage[] }) {
  const types = [...new Set(messages.map((message) => message.type))].sort((a, b) => a.localeCompare(b));
  const typeTabs = [
    { id: "all", label: "All types", count: messages.length, types: null as string[] | null },
    ...types.map((type, index) => ({ id: `type-${index}`, label: readableType(type), count: messages.filter((message) => message.type === type).length, types: [type] })),
  ];

  return <SmsTabs
    label="Filter delivery queue by message type"
    defaultTab="all"
    tabs={typeTabs.map((tab) => {
      const visibleMessages = tab.types
        ? messages.filter((message) => tab.types?.includes(message.type))
        : messages;
      return {
        id: tab.id,
        label: tab.label,
        count: tab.count,
        content: <div className="overflow-x-auto rounded-lg border bg-white">
          <table className="min-w-full text-left text-sm">
            <caption className="p-3 text-left">Latest {visibleMessages.length} notifications</caption>
            <thead><tr>{["Created", "Type", "Phone", "Status", "Message", "Action"].map((heading) => <th key={heading} className="p-3">{heading}</th>)}</tr></thead>
            <tbody>{visibleMessages.map((message) => <tr key={message.id} className="border-t align-top">
              <td className="whitespace-nowrap p-3">{message.createdAt.slice(0, 16).replace("T", " ")} UTC</td>
              <td className="p-3">{readableType(message.type)}</td>
              <td className="p-3">{message.recipient || "Missing"}</td>
              <td className="p-3">{message.status}
                {message.status === "PENDING" && message.attempts === 0 && message.type.startsWith("MANUAL_BROADCAST_") && Date.parse(message.scheduledAt) > Date.parse(message.createdAt)
                  ? <p className="mt-1 text-xs font-medium text-blue-800">Scheduled for {new Intl.DateTimeFormat("en-GH", { timeZone: "Africa/Accra", dateStyle: "medium", timeStyle: "short" }).format(new Date(message.scheduledAt))} Ghana time</p>
                  : null}
                <p className="mt-1 text-xs">Attempts: {message.attempts}</p>
              </td>
              <td className="min-w-64 max-w-lg p-3"><p className="whitespace-pre-wrap">{message.body}</p>
                {message.lastError && <p className="mt-2 text-red-700">{message.lastError}</p>}
                {message.providerId && <p className="mt-2 break-all text-xs">BMS campaign: {message.providerId}</p>}
              </td>
              <td className="p-3">{message.status === "FAILED" && <form action={retryFailedSms}>
                <input type="hidden" name="id" value={message.id} />
                <PlainSubmitButton pendingLabel="Retrying" className="rounded border px-3 py-2 font-medium">Retry</PlainSubmitButton>
              </form>}</td>
            </tr>)}</tbody>
          </table>
          {!visibleMessages.length && <p className="p-4 text-gray-600">No messages of this type in the latest delivery records.</p>}
        </div>,
      };
    })}
  />;
}
