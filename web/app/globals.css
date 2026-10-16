@import "tailwindcss";
@import "tw-animate-css";

/*
 * Synkrave palette from the approved sign-in mockup: near-black surfaces, off-white text, one
 * cyan accent that is used for the logo only. The app is dark only, like the Expo app.
 * Component code never hard-codes colors: change them here.
 */
:root {
  color-scheme: dark;
  --radius: 0.625rem;
  --background: #0a0b0e;
  --foreground: #f4f5f7;
  --card: #0f1115;
  --card-foreground: #f4f5f7;
  --popover: #0f1115;
  --popover-foreground: #f4f5f7;
  --primary: #f4f5f7;
  --primary-foreground: #0a0b0e;
  --secondary: #171a20;
  --secondary-foreground: #f4f5f7;
  --muted: #171a20;
  --muted-foreground: #9aa1ac;
  --accent: #171a20;
  --accent-foreground: #f4f5f7;
  --destructive: #e5646e;
  --border: #1f232a;
  --input: #2a2e36;
  --ring: #9aa1ac;
  --brand: #6ee7f9;
}

@theme inline {
  --font-sans: var(--font-inter), ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-popover: var(--popover);
  --color-popover-foreground: var(--popover-foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-accent: var(--accent);
  --color-accent-foreground: var(--accent-foreground);
  --color-destructive: var(--destructive);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);
  --color-brand: var(--brand);
  --radius-sm: calc(var(--radius) - 4px);
  --radius-md: calc(var(--radius) - 2px);
  --radius-lg: var(--radius);
  --radius-xl: calc(var(--radius) + 4px);
}

@layer base {
  * {
    @apply border-border outline-ring/50;
  }
  body {
    @apply bg-background text-foreground;
  }
  /* Browsers paint saved-password fills yellow or blue. Keep them on the dark surface. */
  input:-webkit-autofill,
  input:-webkit-autofill:hover,
  input:-webkit-autofill:focus {
    -webkit-text-fill-color: var(--foreground);
    box-shadow: 0 0 0 1000px var(--background) inset;
    transition: background-color 9999s ease-out 0s;
  }
}
