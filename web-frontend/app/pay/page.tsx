"use client";

import Script from "next/script";

/**
 * Paddle's "default payment link". Checkout URLs point here with ?_ptxn=..., and Paddle.js
 * opens the payment window by itself once initialized. The client token is public by design.
 */
type PaddleJs = {
  Environment: { set: (name: string) => void };
  Initialize: (options: object) => void;
};

export default function PayPage() {
  const start = () => {
    const paddle = (window as unknown as { Paddle?: PaddleJs }).Paddle;
    const token = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN;
    if (!paddle || !token) return;
    if (process.env.NEXT_PUBLIC_PADDLE_ENV !== "production") paddle.Environment.set("sandbox");
    paddle.Initialize({ token, checkout: { settings: { successUrl: `${window.location.origin}/account` } } });
  };

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 p-6 text-center">
      <h1 className="text-xl font-bold">Secure checkout</h1>
      <p className="text-sm text-muted-foreground">
        The payment window opens here. If it doesn&apos;t, go back to Plans and try again.
      </p>
      <a href="/plans" className="text-brand hover:underline">Back to Plans</a>
      <Script src="https://cdn.paddle.com/paddle/v2/paddle.js" onReady={start} />
    </main>
  );
}
