# UI reference: what the owner's real screens look like today

Written 2026-12-06 from five screenshots the owner sent (synkrave.com in a phone browser, dark). The owner likes these screens and will improve them himself. Rule 19 of the brief: Mode A must fit into them. Nothing here may be redrawn or restructured by an assistant.

## Look
- Pure black background, white text, grey secondary text, thin grey outlines with large rounded corners, pill buttons and pill chips. Near-black wash only for selected or hover states.
- Cyan (logo and links such as "Manage plan"), amber (warnings, the "PRO" chip, credit counts), red only for danger (Delete account). The logo is the cyan chevron mark.
- Primary action is a full-width white pill button with black text. Secondary actions are outlined.
- Inter-style sans font, large headings, generous spacing.

## Screens seen
1. **Create** (home, bottom tab "Create"): top bar with the logo, the word Synkrave and a small BETA chip, a pill showing credits left (for example "4 left", amber), and a round menu button. A rounded warning banner when credits are low ("Your credits are running low ... Upgrade before they run out", tappable). Centre: the logo, a greeting ("Good morning") and the line "Describe an idea and get a blueprint." Below: one big rounded input box ("Describe what you want to build") with, inside its bottom row, a model chip ("Claude Fable 5.1" with a chevron), a camera button (photo reading) and a round microphone button. Then the white "Generate Blueprint" button and a plain link row "Start from a template" with a chevron.
2. **Projects** (bottom tab "Projects"): back arrow, title "My projects", two tab pills "Active" and "Archived", empty text "No projects yet. Generate a blueprint and it shows up here."
3. **Account** (bottom tab "Account"): back arrow, centred title, the person's avatar, name and email, a cyan "ADMIN" label, a "Current plan" card (amber "PRO" chip, "$29 per month", "1,200 credits per month", a "Manage plan" outlined button), then one rounded list card: Admin panel, Contact support (support@synkrave.com), Send feedback, Terms of Service, Privacy Policy, Log out, Log out of all devices. Below: "Danger zone" with an outlined red "Delete account" button and a grey explanation.
4. **Side menu** (round menu button): slides over from the right with a close X. An account card (avatar, name, "Pro" and amber "4 of 1,200 credits", chevron), a search box "Search projects", a "Recent" list (empty text "No projects yet."), then rows: Plans, Help, Voice language (value "English (US)"), Admin panel, Log out.
- Bottom tab bar on every main screen: Create, Projects, Account (icon above label, the active one in white, others grey).

## What this means for Mode A (proposals only, nothing decided)
- The Create screen already has the description box, the model chip, the camera and the microphone. Mode A would reuse all of them. The smallest possible change is the label and behaviour of the one white button, for allowlisted testers only. The owner decides if and how.
- Builds would appear in "Projects" like blueprints do, not in a new place.
- No new tab, no new menu section, no new colours.
- The Synkrave Mobile App (Expo) mirrors these screens, so the same rule holds there.

## Not seen yet
The project page (a blueprint's detail), the plans page, the template picker, the sign-in page, the admin pages. They must be looked at before any UI phase, from the owner's screenshots or from the code.
