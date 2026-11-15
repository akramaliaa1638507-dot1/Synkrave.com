# Phase 5, step 3: mobile Home

Phase 5, step 3: the mobile Home screen now has auto-detect, photos and background generation.
Status: Delivered 2026-11-15. NOT run anywhere: no CI has seen this code. Mobile CI only type checks (no tests, no build). The sandbox has no node_modules, so I could not run the typecheck either.
Step 4 (Project screen: tabs, chat edit with preview Accept/Reject) came next, see docs/LATEST-STEP.md.

## What changed (mobile-app only)
- lib/generationController.ts (rewritten): a run now calls `api.startGeneration` and then polls `api.generationStatus` (same rules as the website: poll every 1 to 10 s, 3 failed polls in a row stop it, give up after 6 minutes). A failed run was already refunded by the server. Cancel only stops the waiting, because the server has no cancel route. I ran this logic in a small Node script with stubs (success after a network blip, failed, upgrade required, cancel, empty template): all 5 cases behaved as expected.
- hooks/useBlueprintGeneration.ts: types now use `StartGenerationInput` (templateId, prompt, kind, model).
- hooks/useKindDetection.ts (new): asks `api.detectKind` 700 ms after typing stops. Free, no AI. A failed request means "not sure".
- components/KindLine.tsx (new): the line under the box: "Checking what this is...", "Looks like X . Change", or the kind buttons ("Not sure what this is. What are you building?").
- lib/photoPicker.ts and hooks/usePhotoAttachments.ts (new): camera and gallery through expo-image-picker (already in package.json), at most 3 photos, JPG/PNG/WebP, compressed at pick time (quality 0.5), not saved anywhere.
- components/PhotoStrip.tsx (new): camera and gallery buttons for the box footer, thumbnails with a remove button, and the short notes.
- components/promptWorkbench.tsx: four new optional props (footerSlot, belowBoxSlot, busyLabel, allowEmptySubmit). Nothing else changed. The file is still about 800 lines. I did not split it, because it holds state shared by the voice code and the box, and a split risks broken links.
- app/index.tsx: the Home logic. The kind of the person's own prompt is the tab they chose, else the detected one, else the server is asked when Generate is pressed, else they are asked. No credit is spent before the kind is known. With photos attached, Generate first has the AI read them into the box ("From your photos: ..."), removes the photos and stops, so the person checks the text and presses Generate again. The camera is off on the free plan and for a model that cannot read photos (`supportsImages`).
- lib/api.ts: `ModelDefinition.supportsImages` added.
- app.json: camera text updated (it still mentioned "Scan & Clone"), photo library text added, expo-image-picker plugin added. This only matters for a native build.

## Differences from the website (on purpose)
- The six kind tabs stay on Home (approved mockup). The tab follows the detected kind while the person has not chosen one.
- Photos are NOT scaled down to 1500 px. expo-image-manipulator is not installed, and adding a package needs a lockfile push. Instead the phone compresses at pick time, and a picture still above the server limit (960,000 base64 characters) is refused with a message. If this refuses too many real photos, the fix is adding expo-image-manipulator in a later step.
- After a run finishes, the result still shows on Home (as before). Opening the project page is step 4.
- While photos are being read or the kind is being checked, the Cancel link does nothing (it only cancels a generation).

## Verified
- Read only for all screens and hooks. Syntax parse of every changed file: OK. Generation controller logic: ran with stubs, 5 cases OK.
- NOT run: install, typecheck, app, tests, build, any real photo read. Most likely first CI problem: a typing detail in app/index.tsx or lib/photoPicker.ts (expo-image-picker option types).

## Owner steps
1. Upload the ZIP with `repo-update`. No lockfile is involved.
2. Check mobile-tests and web-tests. If red, send the log: I name the file first, then you send that file.
3. Open the mobile web preview on Vercel: Home should show the box with a camera and a gallery button, and "Looks like ... . Change" after you type a sentence. Generation will fail until Anthropic credit is added (expected).
