"use client";

import Link from "next/link";
import Script from "next/script";
import { useState } from "react";

interface PaddleJs {
  Environment: { set: (name: "sandbox") => void };
  Initialize: (options: { token: string; eventCallback?: (event: { name?: string }) => void }) => void;
}

const TOKEN = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN?.trim() ?? "";
const PRODUCTION = process.env.NEXT_PUBLIC_PADDLE_ENV === "production";

/** Loads Paddle.js, which opens the checkout for the transaction in the address by itself. */
export function PayScreen() {
  const [failed, setFailed] = useState(false);
  const [paid, setPaid] = useState(false);

  const start = () => {
    const paddle = (window as Window & { Paddle?: PaddleJs }).Paddle;
    if (paddle === undefined) {
      setFailed(true);
      return;
    }
    if (!PRODUCTION) paddle.Environment.set("sandbox");
    paddle.Initialize({
      token: TOKEN,
      eventCallback: (event) => {
        if (event.name === "checkout.completed") setPaid(true);
      },
    });
  };

  return (
    <main className="mx-auto flex w-full max-w-[480px] flex-col items-center gap-4 px-5 py-16 text-center">
      {TOKEN !== "" && <Script src="https://cdn.paddle.com/paddle/v2/paddle.js" onReady={start} onError={() => setFailed(true)} />}
      <h1 className="text-2xl font-bold">{paid ? "Payment received" : "Checkout"}</h1>
      <p role="status" className="text-muted-foreground">
        {paid
          ? "Your plan and credits appear within a minute."
          : TOKEN === "" || failed
            ? "Checkout isn't available right now. Please try again later."
            : "The payment window opens here."}
      </p>
      <Link href="/plans" className="text-brand hover:underline">
        Back to plans
      </Link>
    </main>
  );
}
