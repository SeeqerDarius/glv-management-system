"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import {
  BotIcon,
  Loader2Icon,
  MessageCircleIcon,
  SendIcon,
  UserIcon,
  XIcon,
} from "lucide-react";
import { DraggableFloating } from "@/components/draggable-floating";
import { Button } from "@/components/ui/button";

type SupportMessage = {
  role: "user" | "assistant";
  content: string;
  sources?: { label: string; href: string }[];
  createdAt?: string;
};

type AiSupportChatProps = {
  userName: string;
  roleLabel: string;
};

const starterPrompts = [
  "How do I record a payment?",
  "Why is a product in procurement?",
  "How many new customers do we have this month?",
  "Give me a business snapshot for this month",
];

function safeAssistantHref(href: string) {
  if (!href.startsWith("/") || href.startsWith("//")) return null;
  const path = new URL(href, "https://glv.invalid").pathname;
  const allowedRoots = [
    "/dashboard", "/customers", "/accounts", "/payments", "/products",
    "/inventory", "/staff", "/activity", "/reports", "/settings",
    "/credits", "/business", "/audit-logs", "/profile",
  ];
  return allowedRoots.some((root) => path === root || path.startsWith(`${root}/`)) ? href : null;
}

function renderInlineMarkdown(text: string, keyPrefix: string) {
  const pattern = /(\*\*\*.+?\*\*\*|\*\*.+?\*\*|__.+?__|`.+?`|\*[^*\n]+\*|\[[^\]]+\]\(\/[^)\s]*\))/g;
  return text.split(pattern).filter(Boolean).map((part, index) => {
    const key = `${keyPrefix}-${index}`;
    const link = /^\[([^\]]+)\]\((\/(?!\/)[^\s)]*)\)$/.exec(part);
    const safeHref = link ? safeAssistantHref(link[2]) : null;
    if (link && safeHref) {
      return <a key={key} href={safeHref} className="text-green-800 underline decoration-green-700/40 underline-offset-2 hover:text-green-950">{link[1]}</a>;
    }
    if (part.startsWith("***") && part.endsWith("***")) {
      return <strong key={key}><em>{part.slice(3, -3)}</em></strong>;
    }
    if ((part.startsWith("**") && part.endsWith("**")) || (part.startsWith("__") && part.endsWith("__"))) {
      return <strong key={key}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return <code key={key} className="rounded bg-gray-200 px-1 py-0.5 text-[0.9em]">{part.slice(1, -1)}</code>;
    }
    if (part.startsWith("*") && part.endsWith("*")) {
      return <em key={key}>{part.slice(1, -1)}</em>;
    }
    if (link) return <Fragment key={key}>{link[1]}</Fragment>;
    return <Fragment key={key}>{part}</Fragment>;
  });
}

function renderAssistantMarkdown(content: string) {
  return content.split(/\r?\n/).map((line, index) => {
    const key = `line-${index}`;
    const heading = /^#{1,3}\s+(.+)$/.exec(line);
    if (heading) {
      return <p key={key} className="font-semibold text-gray-900">{renderInlineMarkdown(heading[1], key)}</p>;
    }
    const numbered = /^\s*(\d+)[.)]\s+(.+)$/.exec(line);
    if (numbered) {
      return <p key={key} className="pl-3">{numbered[1]}. {renderInlineMarkdown(numbered[2], key)}</p>;
    }
    const bullet = /^\s*[-*]\s+(.+)$/.exec(line);
    if (bullet) return <p key={key} className="pl-3">• {renderInlineMarkdown(bullet[1], key)}</p>;
    if (!line.trim()) return <div key={key} className="h-2" aria-hidden="true" />;
    return <p key={key}>{renderInlineMarkdown(line, key)}</p>;
  });
}

export function AiSupportChat({ userName, roleLabel }: AiSupportChatProps) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<SupportMessage[]>([
    {
      role: "assistant",
      content:
        "Hi. I can help with GLV workflows, navigation, permissions, payments, products, procurement, reports, and settings.",
    },
  ]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const messageListRef = useRef<HTMLDivElement | null>(null);

  const canSend = input.trim().length > 0 && !pending;

  useEffect(() => {
    const messageList = messageListRef.current;
    if (!open || !messageList) return;

    messageList.scrollTo({
      top: messageList.scrollHeight,
      behavior: "smooth",
    });
  }, [open, messages, pending]);

  useEffect(() => {
    if (!open || historyLoaded) return;
    let cancelled = false;
    void fetch("/api/support/assistant", { method: "GET" })
      .then(async (response) => {
        if (!response.ok) return null;
        return await response.json() as { messages?: SupportMessage[] };
      })
      .then((data) => {
        if (!cancelled && data?.messages?.length) setMessages(data.messages);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setHistoryLoaded(true);
      });
    return () => { cancelled = true; };
  }, [open, historyLoaded]);

  async function submitMessage(messageText: string) {
    const cleanMessage = messageText.trim();
    if (!cleanMessage || pending) return;

    const nextMessages: SupportMessage[] = [
      ...messages,
      { role: "user", content: cleanMessage },
    ];

    setMessages(nextMessages);
    setInput("");
    setError(null);
    setPending(true);
    setOpen(true);
    setHistoryLoaded(true);

    try {
      const response = await fetch("/api/support/assistant", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: cleanMessage,
        }),
      });

      const data = (await response.json()) as {
        reply?: string;
        error?: string;
        sources?: { label: string; href: string }[];
        asOf?: string;
      };

      if (!response.ok) {
        throw new Error(data.error || "Unable to contact AI Support.");
      }

      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          content: data.reply || "I could not prepare a response.",
          sources: data.sources ?? [],
          createdAt: data.asOf,
        },
      ]);
      setHistoryLoaded(true);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to contact AI Support.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <DraggableFloating
      storageKey="glv-ai-support-position"
      defaultPlacement="bottom-right"
      className="fixed z-50 touch-none"
    >
      {({ dragHandleProps, isDragging }) => (
      <>
      {open ? (
        <section className="mb-3 flex h-[min(38rem,calc(100vh-7rem))] w-[calc(100vw-2rem)] max-w-md flex-col overflow-hidden rounded-lg border bg-white shadow-2xl ring-1 ring-gray-950/5">
          <div className="flex items-center justify-between gap-3 border-b bg-green-950 px-4 py-3 text-white">
            <div
              {...dragHandleProps}
              className="flex min-w-0 cursor-move touch-none select-none items-center gap-3"
            >
              <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-lime-400 text-green-950">
                <BotIcon className="size-5" />
              </span>
              <div className="min-w-0">
                <h2 className="truncate text-sm font-semibold">
                  GLV AI Support
                </h2>
                <p className="truncate text-xs text-lime-100">
                  {userName} · {roleLabel}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-white/75 hover:bg-white/10 hover:text-white"
              aria-label="Close AI Support"
              title="Close"
            >
              <XIcon className="size-4" />
            </button>
          </div>

          <div
            ref={messageListRef}
            className="flex-1 space-y-3 overflow-y-auto p-4 [overscroll-behavior:contain]"
          >
            {messages.map((message, index) => (
              <div
                key={`${message.role}-${index}`}
                className={`flex gap-2 ${
                  message.role === "user" ? "justify-end" : "justify-start"
                }`}
              >
                {message.role === "assistant" ? (
                  <span className="mt-1 inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-gray-100 text-gray-700">
                    <BotIcon className="size-4" />
                  </span>
                ) : null}
                <div
                  className={`max-w-[82%] rounded-lg px-3 py-2 text-sm leading-6 ${
                    message.role === "user"
                      ? "bg-green-900 text-white"
                      : "bg-gray-50 text-gray-800"
                  }`}
                >
                  <div className="space-y-1 whitespace-pre-wrap">
                    {message.role === "assistant" ? renderAssistantMarkdown(message.content) : message.content}
                  </div>
                  {message.sources?.length ? (
                    <div className="mt-2 border-t border-gray-200 pt-2 text-xs text-gray-500">
                      <span className="font-medium">Sources:</span>{" "}
                      {message.sources.map((source, sourceIndex) => (
                        <span key={`${source.href}-${sourceIndex}`}>
                          {sourceIndex > 0 ? ", " : null}
                          <a href={source.href} className="underline decoration-gray-400 underline-offset-2 hover:text-green-800">
                            {source.label}
                          </a>
                        </span>
                      ))}
                      {message.createdAt ? (
                        <div className="mt-1">
                          Data checked {new Intl.DateTimeFormat("en-GH", {
                            dateStyle: "medium",
                            timeStyle: "short",
                            timeZone: "Africa/Accra",
                          }).format(new Date(message.createdAt))} Ghana time
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
                {message.role === "user" ? (
                  <span className="mt-1 inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-lime-100 text-green-800">
                    <UserIcon className="size-4" />
                  </span>
                ) : null}
              </div>
            ))}

            {pending ? (
              <div className="flex items-center gap-2 text-sm text-gray-500">
                <Loader2Icon className="size-4 animate-spin" />
                AI Support is thinking...
              </div>
            ) : null}
          </div>

          {messages.length === 1 ? (
            <div className="border-t bg-gray-50 p-3">
              <div className="flex flex-wrap gap-2">
                {starterPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void submitMessage(prompt)}
                    disabled={pending}
                    className="rounded-full border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-700 transition hover:border-green-700 hover:text-green-900 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {error ? (
            <div className="border-t border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              {error}
            </div>
          ) : null}

          <form
            className="flex items-end gap-2 border-t p-3"
            onSubmit={(event) => {
              event.preventDefault();
              void submitMessage(input);
            }}
          >
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Ask GLV Support..."
              className="min-h-11 flex-1 resize-none rounded border bg-white p-2 text-sm outline-none focus:border-green-700 focus:ring-2 focus:ring-green-700/20"
            />
            <Button type="submit" size="icon" disabled={!canSend}>
              {pending ? (
                <Loader2Icon className="size-4 animate-spin" />
              ) : (
                <SendIcon className="size-4" />
              )}
              <span className="sr-only">Send</span>
            </Button>
          </form>
        </section>
      ) : null}

      <button
        type="button"
        {...dragHandleProps}
        onClick={() => setOpen((current) => !current)}
        className={`group/support ml-auto flex size-14 touch-none items-center justify-center rounded-full bg-green-950 text-lime-300 shadow-xl ring-1 ring-green-900/20 transition hover:-translate-y-0.5 hover:bg-green-900 focus:outline-none focus:ring-4 focus:ring-lime-300/40 ${
          isDragging ? "cursor-grabbing" : ""
        }`}
        aria-label="Open AI Support"
        title="AI Support"
      >
        <MessageCircleIcon className="size-6 transition-transform group-hover/support:scale-110" />
      </button>
      </>
      )}
    </DraggableFloating>
  );
}
