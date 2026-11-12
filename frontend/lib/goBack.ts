import { router, type Href } from "expo-router";

/**
 * Back-arrow handler shared by every screen.
 *
 * router.back() does nothing when there is no earlier screen to return to. That is exactly what
 * happens when someone opens a deep link (for example synkrave.com/account from a search result
 * or a bookmark): the app starts on that screen, so its history is empty and the arrow looked
 * dead. This goes back when it can, and otherwise replaces the screen with `fallback`
 * (the dashboard by default).
 */
export function goBack(fallback: Href = "/"): void {
  if (router.canGoBack()) {
    router.back();
    return;
  }
  router.replace(fallback);
}
