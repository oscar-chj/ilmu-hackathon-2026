# CR-03: quiet companion, Claude-style look, radial Alt+T, better cards

Owner feedback after checkpoint B (2026-12-03): the real task worked well. This CR changes how Tuntun looks and when it shows up. Read tuntun/BRIEF.md, tuntun/docs/ux-spec.md (CR-02) and this file. Everything not changed here stays as CR-02 built it (grounding, C8, streaming, latency logging).

## Owner decisions
1. **Hidden until asked.** Nothing of Tuntun is on the page until the user acts, except one small docked button (decision 7). After an answer is done, everything leaves again.
2. **Alt+T press = talk. Alt+T hold = radial menu.**
   - Press (released within about 300 ms): start listening, as now.
   - Hold: a ring of options appears around the cursor, like the ping wheel in League of Legends. The user moves the mouse toward an option and releases to pick it. Right-click, Esc, or releasing in the centre cancels.
   - Options (UX may refine, 4 at most): speak, type, "what's next?" (point at the next step on this page), explain this page.
   - Platform: `chrome.commands` has only onCommand, with no key-up (BRIEF.md). Detect the hold in the content script: after onCommand (or the page's own keydown of Alt+T, if the page receives it), treat it as a hold if no keyup of T or Alt arrives within about 300 ms. Log which path fired. A real keyboard in branded Chrome must confirm it, because headless can't send a browser shortcut (P7 NOTES.md section 2).
3. **Speaking bar.** While the user speaks, a small floating pill shows a live waveform, like Wispr Flow's bar. It sits bottom-centre, away from agency chatbots (usually bottom-right). This replaces the 👂 bubble by the cursor.
4. **Thinking.** Three dots bouncing up and down, plus one status word streamed from the real pipeline stages, all lowercase: "hearing you…", "reading the page…", "checking official pages…" (only when it actually fetches), "answering…". Malay is lowercase too. Each word stays for at least 400 ms. The words must come from real events, never from a timer.
5. **The buddy appears only when there is something to point at.** It flies from the pill to the target, then turns into camera-frame corner marks around the target (four small L-shaped corners, no full ring). No glow anywhere. The arrow exists only in flight, which fixes its odd angle at the target. With nothing to point at, no buddy appears.
6. **Look: copy Claude's colour scheme and UX feel.** Anthropic's published brand colours are dark `#141413`, light `#faf9f5`, mid gray `#b0aea5`, light gray `#e8e6dc`, orange accent `#d97757`, blue `#6a9bcc` and green `#788c5d`. Its fonts are Poppins for headings and Lora for body (https://github.com/anthropics/skills/blob/main/skills/brand-guidelines/SKILL.md). Aim for calm cream surfaces, thin borders, restrained motion, and no glows, gradients or coloured side stripes. Put every colour, font, radius and shadow in one tokens file, so the Tuntun brand (being made separately, tuntun/brand/) can replace them later. Bundle open-licence fonts in the extension, and load nothing from a CDN.
7. **Docked button.** A small button docked at the left edge, mid-height, away from agency chatbots. Hovering it shows 2 small circles: speak, type.
8. **Cards, Apple-style.** They should feel impactful, not like a generic AI card. Use one big clear fact or title, generous space, strong type hierarchy, and no orange side tint. A card is a checklist the user keeps beside them while they work: they can tick items, shrink the card into a small pill and reopen it, and the source is a quiet line at the bottom. A card can carry an "open the official page" button. That button opens only a URL from the page's links or the knowledge pack, on the `*.gov.my` allowlist, and only when the user clicks it (BRIEF.md navigation rule).

## Not in this CR (design only, no build)
- **Cross-portal journeys.** Tuntun would know which stage of a multi-portal task the user is on and guide them across portals after a redirect, asking for confirmation before each hop. UX writes a 1-page proposal in tuntun/docs/journeys.md and the owner decides later.
- Still parked: the full sitemap index and cursor emotions.

## Order
1. tuntun-ux revises tuntun/docs/ux-spec.md for these decisions and writes HTML mocks: the radial menu, speaking bar, thinking pill, landed corner marks, checklist card (open and shrunk), and the docked button with its hover circles. The orchestrator renders and checks them.
2. tuntun-builder implements in this order: tokens and look, hidden-until-asked visibility, speaking bar and thinking words, corner marks, cards, docked button, radial menu. Update tests and tests/screens.mjs.
3. tuntun-qa, then tuntun-ux review; at most 3 rounds. tuntun-latency runs after the last round.
4. Owner checkpoint: real Alt+T press and hold in branded Chrome, plus screenshots.
