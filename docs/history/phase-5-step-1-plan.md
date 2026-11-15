# Phase 5, step 1: plan and phone mockups for the mobile app

Phase 5, step 1: plan, screen by screen, with phone mockups.
Status: Done. The owner approved the plan and the three mockups on 2026-11-14 and confirmed the goal: the mobile app matches the website in features. The website is not redesigned.
Phase 4 is finished: steps 1 to 5 done and green (backend-tests #121 and #122, web-tests #420). Only step 6 (one real generation per kind) is left, it needs Anthropic credit. See docs/history/phase-4-schema-upgrade.md.
Not reported yet by the owner: how the Vercel preview of next-migration looks (the home screen should show the new Web Platform tab).

## Where the mobile app stands today (read from the file list and the Phase 5 audit, nothing was run)
Mobile has: sign in, home (promptWorkbench, CategoryTabs, BlueprintCatalog, ModelPicker), result view (outputWorkspace), chat edit (EditPanel, no preview), Git and Vercel sheets (partly), account, plans, admin, helper chat, feedback.
Mobile lacks (audit): the kinds website_app and web_platform, auto-detect of the kind, edit preview with Accept and Reject, fix preview, reading images, async generate (start then poll status), the full Git push and Vercel preview flows. It also uses TypeScript 6.0, the rest uses 5.9.

## Screen plan (what web has, the gap, the phone layout)
| Screen | Web has | Gap on mobile | Phone layout |
|---|---|---|---|
| Home | 6 kind chips, auto-detect line, templates, prompt box with camera, gallery and microphone, model picker, async generate | 2 new kinds, auto-detect, images, async generate | Chips wrap on two rows, one prompt box, action row under it, templates as a list |
| Project | tabs Diagram, Details, Chat, Check, History, Git, Vercel | History, preview in Chat, diagram per kind, 4 chips per kind | Header with kind badge, 4 tabs and More |
| Chat edit | preview card, "Preview only. Not saved yet", Accept (costs credits) or Reject | the whole preview flow | Preview card inside the chat, two equal buttons |
| Check and fix | local check plus fix preview | fix preview and the web_platform checks | List of issues, "Check again" and "Fix with preview" |
| Git, Vercel | push sheet, preview deploy | full flows | Bottom sheets |
| Account, plans, admin | parity with web | parity check only | Unchanged layout |
Mockups for Home, Project (chat preview) and Check and fix were shown in chat on 2026-11-14.

## Proposed order (the ROADMAP steps)
2 shared API layer (types for 6 kinds, async generate, preview endpoints, error handling), 3 Home, 4 Project and chat preview, 5 Check, Git, Vercel, 6 account, plans, admin parity, 7 TypeScript alignment, 8 verify on a real phone.
Each code step comes with the mobile CI (typecheck) and I say plainly what was not run. Mobile CI only type checks today: no audit, no build. A real `expo export` check is added in step 8.

## Verified
- Read only. No code was written in this step.
