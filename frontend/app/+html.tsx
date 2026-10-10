import { ScrollViewStyleReset } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

/**
 * The web document shell. The app keeps one dark product surface in both appearance modes
 * (constants/colors.ts: light and dark both use darkPalette), so the page itself must be dark
 * too. Without this, the browser's default light background shows behind the screens and the
 * near-white headings (foreground #F4F7FF) become unreadable on it.
 *
 * Keep APP_BACKGROUND equal to darkPalette.background in constants/colors.ts.
 */
const APP_BACKGROUND = '#080A0F';

const PAGE_STYLE = `
html, body {
  background-color: ${APP_BACKGROUND};
  color-scheme: dark;
}
#root {
  background-color: ${APP_BACKGROUND};
}
`;

export default function RootHtml({ children }: PropsWithChildren) {
  return (
    <html lang="en" style={{ backgroundColor: APP_BACKGROUND }}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        <meta name="theme-color" content={APP_BACKGROUND} />
        <meta name="color-scheme" content="dark" />

        <link rel="icon" type="image/png" href="/favicon.png" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />

        <meta property="og:title" content="Synkrave" />
        <meta property="og:description" content="Building and developing Synkrave, a SaaS platform designed for system design." />
        <meta property="og:image" content="https://www.synkrave.com/og-image.png" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta property="og:url" content="https://www.synkrave.com" />
        <meta property="og:type" content="website" />

        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: PAGE_STYLE }} />
      </head>
      <body style={{ backgroundColor: APP_BACKGROUND }}>{children}</body>
    </html>
  );
}
