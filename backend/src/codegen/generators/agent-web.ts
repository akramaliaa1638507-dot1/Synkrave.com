/**
 * The route, page and chat component of a generated agent project (phase 15). Same rules as agent-runtime.ts: written by Synkrave, never by the
 * model, identical for every agent, String.raw with no backticks or dollar braces.
 *
 * The chat component receives only the name and summary as props. The guardrails and the system prompt
 * stay on the server (lib/agent-config.ts is imported by server code only).
 */

export const AGENT_ROUTE_FILE = String.raw`import { NextResponse } from "next/server";
import { AgentError, LIMITS, runAgent } from "@/lib/agent-loop";
import type { ChatTurn } from "@/lib/agent-types";

export const maxDuration = 60;

/**
 * POST /api/chat with { messages: [{ role, content }] } answers { reply }.
 * Anyone who can open your site can call this and it spends YOUR model credit. The limits here
 * (message size, number of messages, a small rate limit) only slow abuse down. The rate limit lives in
 * the memory of one server instance, so it is a best effort. Add your own sign-in or a spending limit
 * at your model provider before you share the link widely.
 */

const WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 20;
const hits = new Map<string, number[]>();

function tooMany(key: string): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((time) => now - time < WINDOW_MS);
  if (recent.length >= MAX_REQUESTS_PER_WINDOW) {
    hits.set(key, recent);
    return true;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.clear();
  return false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseTurns(body: unknown): ChatTurn[] | string {
  if (!isRecord(body) || !Array.isArray(body.messages)) return "Send a list of messages.";
  if (body.messages.length === 0 || body.messages.length > LIMITS.maxTurns) {
    return "Send between 1 and " + LIMITS.maxTurns + " messages.";
  }
  const turns: ChatTurn[] = [];
  for (const item of body.messages) {
    if (!isRecord(item) || (item.role !== "user" && item.role !== "assistant") || typeof item.content !== "string") {
      return "Each message needs a role and some text.";
    }
    const content = item.content.trim();
    if (content === "" || content.length > LIMITS.maxMessageChars) {
      return "Each message must have text and be shorter than " + LIMITS.maxMessageChars + " characters.";
    }
    turns.push({ role: item.role, content });
  }
  while (turns.length > 0 && turns[0]?.role === "assistant") turns.shift();
  if (turns.length === 0 || turns[turns.length - 1]?.role !== "user") return "The last message must come from the user.";
  return turns;
}

export async function POST(request: Request) {
  const client = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (tooMany(client)) {
    return NextResponse.json({ error: "Too many messages. Please wait a few minutes." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "The request was not valid JSON." }, { status: 400 });
  }
  const turns = parseTurns(body);
  if (typeof turns === "string") {
    return NextResponse.json({ error: turns }, { status: 400 });
  }

  try {
    const reply = await runAgent(turns);
    return NextResponse.json({ reply });
  } catch (error) {
    if (error instanceof AgentError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Unexpected agent error");
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
`;

export const AGENT_CHAT_FILE = String.raw`"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";

interface Message {
  role: "user" | "assistant";
  content: string;
}

function field(data: unknown, key: string): string | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const value = (data as Record<string, unknown>)[key];
  return typeof value === "string" ? value : undefined;
}

export default function Chat({ name, summary }: { name: string; summary: string }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = input.trim();
    if (text === "" || busy) return;
    const next: Message[] = [...messages, { role: "user", content: text }];
    setMessages(next);
    setInput("");
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next.slice(-19) }),
      });
      const data: unknown = await response.json();
      const reply = field(data, "reply");
      if (response.ok && reply !== undefined) {
        setMessages([...next, { role: "assistant", content: reply }]);
      } else {
        setError(field(data, "error") ?? "Something went wrong. Please try again.");
      }
    } catch {
      setError("Could not reach the agent. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="chat">
      <header className="chat-header">
        <h1>{name}</h1>
        <p>{summary}</p>
        <p className="chat-note">Demo version. This assistant uses sample data and can make mistakes.</p>
      </header>
      <section className="chat-log" aria-live="polite" aria-label="Conversation">
        {messages.length === 0 ? <p className="chat-empty">Say hello to start.</p> : null}
        {messages.map((message, index) => (
          <div key={index} className={message.role === "user" ? "bubble bubble-user" : "bubble bubble-agent"}>
            {message.content}
          </div>
        ))}
        {busy ? <div className="bubble bubble-agent">Thinking...</div> : null}
        {error !== "" ? <p className="chat-error" role="alert">{error}</p> : null}
        <div ref={endRef} />
      </section>
      <form className="chat-form" onSubmit={send}>
        <label htmlFor="chat-input" className="sr-only">Your message</label>
        <input
          id="chat-input"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Type your message"
          maxLength={4000}
          autoComplete="off"
        />
        <button type="submit" disabled={busy || input.trim() === ""}>Send</button>
      </form>
    </main>
  );
}
`;

export const AGENT_PAGE_FILE = String.raw`import Chat from "@/components/Chat";
import { agentName, agentSummary } from "@/lib/agent-config";

export default function Page() {
  return <Chat name={agentName} summary={agentSummary} />;
}
`;
