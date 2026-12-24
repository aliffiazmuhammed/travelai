# waytowalk traveller design system

**Web reference through Phase 54** · [Product requirements](product-requirements.md) · [Logo, artwork and identity](../brand/waytowalk-brand-guidelines.md) · [Review archive](ui-review/README.md)

## Design intent

Make the next human decision obvious. On discovery that decision is “Could I travel with these people?” On the invitation it is “What should I tell the host?” Inside the group it is “What do we need to agree on next?” Give each screen one clear primary action. Leave generous space around it. Reveal planning tools when they become useful.

This guide documents the personal web experience. Native, administration, legacy agency themes and print have separate constraints. Values below describe current styles. The interaction and review rules are acceptance criteria for changes.

## Colour and surfaces

Use the [identity palette](../brand/waytowalk-brand-guidelines.md#3-colour-palette) for supplied artwork. Forest `#173F35`, Trail Coral `#E87656`, Warm Ivory `#F7F3EA` and Soft Sage `#9DBCB4` carry the brand. In the product UI, Lichen `#EFF2E8` (`78 28% 93%`) is the light canvas; Warm Ivory stays for reversed logo text and type on Forest. Preserve the winding W and coral waypoint. Use approved reversed artwork on dark surfaces.

The traveller web theme uses related shades for different jobs. Keep these layers separate when implementing a new screen.

| Layer | Values | Use |
| --- | --- | --- |
| [Traveller variables](../frontend/src/styles/partners.css) | `--walk-ink #112f2a`, `--walk-green #17604f`, `--walk-paper #eff2e8`, `--walk-rust #96401c` | Headlines, emphasis, canvas and warm details |
| Inner page glow | `#ffffffa6` fading to transparent | One soft radial wash near the top of the page |
| [Homepage](../frontend/src/pages/landing.css) | `#fafcf5` glow, `#455954` supporting text, `#ab411c` focus | Static editorial surface. Keep text readable independently of the scene. |
| [Empty state artwork](../frontend/src/components/fellowship/JourneyEmpty.tsx) | Ink `#183f38`, cream `#fff3d4`, gold `#f5b857`, rust `#c25330`, teal `#4d9788` | Decorative fills and strokes. Never infer status from illustration colours. |

### Semantic tokens

Values are HSL channels. Use semantic utilities such as `bg-card` and `text-muted-foreground` in shared components. The light override follows the personal navigation or authentication wrapper. Other roles and dark mode inherit their own [base definitions](../frontend/src/index.css).

| Token | Personal light | Base dark |
| --- | --- | --- |
| background | 78 28% 93% | 165.5 47.5% 12% |
| card | 0 0% 100% | 164 34% 16% |
| foreground | 166 47% 13% | 41.5 44.8% 94.3% |
| primary | 166 47% 16% | 41.5 44.8% 94.3% |
| muted-foreground | 166 14% 34% | 164.5 18.8% 72% |
| border | 79 24% 82% | 162 22% 26% |
| ring | 165 46.5% 16.9% | 41.5 44.8% 94.3% |
| success | 163 94% 24% | 160 84% 39% |
| warning | 32 95% 44% | 38 92% 50% |
| destructive | 0 65% 48% | 0 70% 65% |

Light input outlines use 145 14% 75%. Pair primary and status backgrounds with their matching foreground tokens. Label outcomes in words. Coral and sage work best as accents. Check explicit landing and illustration colours independently when reviewing dark mode.

## Typography

[Typography variables](../frontend/src/styles/typography.css) map to Tailwind families. [App entry](../frontend/src/main.tsx) loads local variable fonts. Recursive loads with its weight, Casual and slant axes (`@fontsource-variable/recursive/standard.css`). Keep the logo as artwork.

| Role | Treatment |
| --- | --- |
| UI and body | Manrope Variable, ui-sans-serif, system-ui, sans-serif. Use 14–16 px for forms and reading, 12 px for supporting metadata. |
| Display | Recursive Variable with `"CASL" 1` (brush-drawn casual), ui-rounded, system-ui, sans-serif. Page titles, section titles and card titles. Any element using `font-display` gets the Casual axis automatically; give it a weight of 600 or more. |
| Homepage hero | Recursive Casual 800, tracking −0.05em, with slanted (15°) emphasis. Size `clamp(4rem, 7.45vw, 7.75rem)`, changing to `clamp(3.2rem, 14vw, 5rem)` at 760 px and below. Emphasis scales to 0.98em. |
| Homepage introduction | `clamp(1rem, 1.32vw, 1.23rem)`. Eyebrows use 0.72rem, weight 800, uppercase and 0.16em tracking. |
| Traveller page title | `--walk-title` uses `clamp(2.35rem, 5vw, 4.5rem)`, stepping to `--walk-title-compact` (`clamp(2rem, 7vw, 3rem)`) at 760 px and below. Recursive Casual 800, line height 1.05, tracking −0.035em. A short green phrase leans 15° (Recursive slant axis). |
| Technical text | `--font-mono` uses the system monospace stack. Reserve for codes and technical values. |

Use sentence case. Allow long names, currencies and translated labels to wrap. Keep body copy short enough to scan, with full details available when needed.

### Type roles

Pick a role, not a size. The [role classes](../frontend/src/styles/typography.css) sit in Tailwind's components layer, so colour, margin and alignment utilities still apply on top.

| Class | Use | Treatment |
| --- | --- | --- |
| `type-page-title` | The one h1 on a traveller page, including auth and error pages | Page-title row above; `em` gives the slanted phrase. Add `type-page-title--card` (`--walk-title-card`, `clamp(1.75rem, 3vw, 2.25rem)`) when the title sits inside a narrow card, such as sign-in and password reset |
| `type-section-title` | Major sections of a page, and titles of state cards (not found, unavailable) | Recursive Casual 700, 1.5rem (1.25rem below 640 px), line height 1.2, tracking −0.02em |
| `type-card-title` | Titles of cards and panels inside a section | Recursive Casual 700, 1.25rem |
| `type-subhead` | A Manrope label that heads a figure or small group | Manrope 700, 1rem |
| `type-eyebrow` | Short uppercase line above a title | 0.72rem, 800, uppercase, 0.16em tracking, rust (peach in dark) |
| `type-lead` / `type-body` / `type-meta` | Intro paragraph / reading copy / supporting metadata | 16 px / 14 px / 12 px |

`text-overline` shares the eyebrow's size and tracking for small uppercase labels such as table headers; weight and colour stay with the caller. Use the shadcn `Label` and `Button` sizes as they are, without text-size or weight overrides.

[PageHeader](../frontend/src/components/layout/PageHeader.tsx) renders eyebrow, title, lead and actions with these roles. Its ref reaches the heading, so a page can move focus there after a step change. Use the role classes directly when a header layout is bespoke (auth cards, the trip hero). Admin and agency consoles and the homepage keep their own type.

`npm run ui:check` fails when an h1 or h2 in traveller UI sets `font-display` or a raw `text-xl`…`text-7xl` size instead of a role.

## Layout and components

| Primitive | Current reference | Application |
| --- | --- | --- |
| Content frame | 80rem maximum plus gutters of `clamp(1.25rem, 5vw, 5rem)` | Align navigation, headings and result grids. Keep forms narrower. |
| Section spacing | `clamp(3rem, 5vw, 5rem)` | Separate major decisions. Avoid a panel around every paragraph. |
| Grid gap and panel inset | `clamp(1.25rem, 2.2vw, 2rem)` | Group a title, essential facts and an action together. |
| Corners | 1.5rem panels, roughly 14 px fields, pill actions | Use subtle boundaries. Reserve pills for controls and compact states. |
| Controls | 3.125rem prominent actions, 44 px form control target | Keep a visible label and accessible name. Give icon buttons a generous hit area. |
| Navigation | Landing header 90 px, compact at 960 px. Inner header 72 px desktop and 64 px mobile. Below 900 px reserve 72 px plus safe area for bottom navigation. | Keep focused controls, chat composer and final actions clear of fixed bars and the software keyboard. |

### Screen patterns

- **Homepage** — Lead with the value of company, show the journey from solo to group and offer six static interest links. Keep the site usable before the scene loads. No remote counts or live traveller cards.
- **Discovery** — Start with destination. Keep filters secondary. Show the host handle, dates or flexibility, fit and remaining places before the invitation action. Empty results should offer a helpful change to the search.
- **Creation and authentication** — Separate journey, group and review. Keep private save and public invitation visually distinct. Explain visibility beside the action. Restore context after sign-in. Welcome offers a clear skip path.
- **Invitation and My journeys** — Keep public facts separate from the private introduction. Replace a submitted action with its pending state and withdrawal option. Bring decisions awaiting the host forward. Group past journeys away from active work.
- **Member space** — Prioritise conversation and the next decision. Keep itinerary and expenses reachable without displaying every tool at once. Show who can confirm a date. Label expense balances and distinguish a recorded settlement from a payment.
- **Profile and settings** — Separate identity, travel preferences and account controls. Show the audience beside each sharing choice. Isolate destructive actions and explain consequences before confirmation.

### Interaction states

Use a filled primary action, a quieter secondary action and text links for navigation. Use Lucide line icons consistently. Pair unfamiliar symbols with words. Show keyboard focus and selected state separately. While saving, prevent repeat submissions and announce progress. Preserve entered data on errors. Offer retry when safe. For a partial save, explain what succeeded before offering another action. On lost access, remove private content and provide a safe route back.

For a genuine empty state use one decorative 240 × 128 SVG from JourneyEmpty (tent, map, letter, fire, wallet, compass or photo), a short explanation and a useful next action. Loading, failed access and empty data need distinct messages.

## Motion and imagery

[Trail](../frontend/src/components/Trail.tsx), [scene](../frontend/src/components/trailScene.ts), [camp](../frontend/src/components/trailCamp.ts) and [story progression](../frontend/src/lib/trailStory.ts) tell one scroll-driven story. A lone walker gains companions and reaches camp. Keep the copy and links in HTML. Avoid scroll capture. Cap rendering pixel ratio at two and pause unnecessary rendering when out of view. With reduced motion show the settled group. Use the photo fallback when WebGL is unavailable. Check preference changes during a session.

Use real landscapes and small groups with room for copy. Avoid implying that an editorial image represents a listed person. Give meaningful images descriptive alternatives and hide decorative scenes from assistive technology.

## Review before merging

1. Run `npm run build --workspace frontend` then `npm run ui:travellers --workspace frontend` with Chrome available. The Phase 54 suite uses mocked responses at 320, 390, 768, 1024 and 1360 px. It includes axe checks at the smallest and largest widths.
2. Inspect light and dark surfaces, long content, 200% zoom, empty and error states. Target WCAG AA contrast of 4.5:1 for normal text and 3:1 for large text and meaningful control boundaries. The landing focus outline is 3 px with 4 px offset.
3. Tab from the skip link through navigation, dialogs and forms. Verify Escape, focus return, status announcements and screen reader labels. Test touch, keyboard overlays, reduced motion and unavailable WebGL.
4. Record screenshots and actual multi-user results against [Phase 55](fellowship-pr-plan.md). Automated checks alone cannot sign off visual quality or real account permissions.
