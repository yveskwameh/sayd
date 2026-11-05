# Sayd website design rules

Every section of getsayd.xyz follows these rules. Read this before building or changing any section.
The same rules live in the Project doc claude/sayd-decisions.md and in web/src/sections/motion/typeset.ts.

## Look
- Very white background, no gradients anywhere. Geist and Geist Serif only. No eyebrow labels above headings.
- Real logo files only (web/public/apps), never redrawn.
- Repeated cards share one style. Every app window in a demo uses the same card (header, then a bordered message box with 12px corners); only the logo, title and app-specific fields change.
- A section's one supporting line sits beside its heading on desktop (heading left, line right, aligned to the heading's baseline) and under it on phones and tablets. By default it does not float on its own below the demo. Exception chosen by Yves: section 4 (Private and free) puts its line under the two cards, because there it explains what the switch just showed.
- Copy: no em dashes, every sentence starts with a capital letter, standard English (Pidgin only as a product example).

## Animation first
- Almost every component moves, so visitors understand a section from what they see, with as little reading as possible.
- One story per section, told in a short loop that starts when the demo is half in view and pauses when it leaves.
- One heading of a few words per section and at most one short line. No paragraphs.
- Test on a real phone too: the dev server is shared on the WiFi (server.host in astro.config.mjs), so the Network address it prints opens on a phone on the same network.
- Motion always means something (a word removed, a style applied, a key pressed). No decorative floating, parallax or scroll-jacking.
- One motion language across the site, from the hero: words as blocks that drop in, filler that falls out, lines that set and re-set. Use web/src/sections/motion/typeset.ts.
- Visitors can always take over: a click or tap stops the auto-play and lets them drive.
- Reduced motion shows the finished state, still and readable.
- Text that search engines and AI assistants need (app names, feature names, FAQ answers) stays as real text, small and quiet.
- Everything works without a keyboard.

## Sections and scrolling
- Every section owns its screen: at least one full viewport tall (min-height: 100svh), so the next section never peeks in and pulls attention away.
- Each section's content sits in the middle of its screen, with equal space above and below (flex column, justify-content: center). The hero centres in the space under the nav. Where a card's size changes a lot (section 2's window), reserve its slot at the tallest state so the block never moves; where it changes a little (the hero card), let the block glide to its new centre with the card's height animation.
- In a centred flex column, give .wrap width: 100% (auto side margins otherwise shrink it to fit its text).
- Smooth scrolling across the site (Lenis, set up once in src/scripts/smooth-scroll.ts and loaded by Base.astro). Wheel and trackpad scrolling glide; touch scrolling stays native; links to #sections glide. Off for reduced motion.
- Headline word tiles sit inside each line's height with a gap between rows, so they never overlap.

## Cards that change size
- A card or container whose content changes is only as tall as its content needs. It never runs past the screen and never leaves a big empty area.
- Every change in its height animates smoothly (smoothHeight in typeset.ts), so it grows and shrinks seamlessly, never abruptly. This applies on phones and desktop, in every section.
- Keep the text's width the same when a card changes shape, so text never re-wraps mid-animation.
- The measured content wrapper uses display: flow-root, so the last child's margin is counted and the card never clips its own bottom edge.

## Before showing anything
- Review every build at 320x568, 360x740, 390x844, 768x1024, 1024x768, 1280x800 and 1440x900, in light and dark.
- Check: no sideways scrolling, no text past its card or clipped edges (measure the gap between a card's content and its border), no overlapping words or strokes, no abrupt height jumps (frame-to-frame change stays small), no card taller than the screen, no next section peeking into the screen, smooth wheel scrolling.
- Fix every problem first, then show the result as a video or screenshots, not a description.
