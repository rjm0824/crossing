# Review Report: AI helper on every page (Batch 12)

**Target:** `docs/designs/ai-helper.md` (whole document, lines 1-226)
**Date:** 2026-12-18
**Checked against:** `CLAUDE.md`, `docs/designs/mvp.md` (AI step), `docs/designs/tracker-service.md`, `docs/designs/ux-review-plan.md` (Batch 12), and the current code in `tracker-service/` and `beta/`.

Planning aid, not for navigation. Nothing in this report changes that.

## Read this first: how this review was run

**This was not the usual review by several fresh, independent reviewers.** The tool that starts separate reviewers was not available in the session that produced this report, so none of them ran. One reviewer (the compiler) read the document and the code once, wearing each of the seven hats in turn. That is weaker than a real fresh-reviewer pass: one reader has one set of blind spots. Treat the findings below as real and worth fixing, but **the CLAUDE.md step "run `/egm:egm-review` (fresh reviewers)" has not been met yet** and should be re-run before building.

| Reviewer | Status |
| --- | --- |
| structural | not run (covered in the single pass) |
| comprehension | not run (covered in the single pass) |
| design critic | not run (covered in the single pass) |
| implementation readiness | not run (covered in the single pass) |
| zoom-out | not run (covered in the single pass) |
| style | not run (covered in the single pass) |
| codebase details | not run (covered in the single pass) |

**Not verified:** the model names, model IDs and prices in section 4, and Anthropic's retention terms in section 5. This review could not look those up. The arithmetic built on those prices was checked and is correct.

## The short version

The document is clear, honest about what it does not know, and follows the hard rules. The shape (one Ask button, one tool, key on the service, off by default, $5 cap) is sound. Count: **3 blockers, 9 major, 6 small**.

The three things to fix before anything is built:

1.  The Ask button on Setup will not work for a brand-new captain, because the phone has no invite code yet at that point.
2.  The two word lists (the emergency list and the answer check) will block ordinary questions and miss real ones. They need a redesign, not a longer list.
3.  The trick-question tests need a key, but the document also says the build session never sees the key. As written the tests cannot be run.

---

## Blockers (fix in the document before building)

### 1. A new captain on Setup has no invite code, so Ask cannot work there

*   **Where:** section 3 "Limits on the service" (line 88), section 8 first slice (line 201).
*   **What is wrong:** the helper requires the invite code "same as starting a trip". In the code, the phone only saves the invite code after the first trip starts (`beta/js/live.js`, line 472). Setup happens before that. A setup link from a friend deliberately leaves the code out (`beta/js/share.js`). So the first slice puts the button on the one page where the people it is meant to help (new captains) do not have the pass yet.
*   **Suggested change:** pick one and write it down: (a) the Ask sheet asks for the invite code the first time and saves it, so the later Start screen no longer has to ask; or (b) the Ask button stays hidden until a code is saved, and the document admits the helper is then no use for first-time setup. Option (a) fits the goal. Add it to RJ's 5-minute check.

### 2. The emergency word list will fire on normal questions and miss real emergencies

*   **Where:** section 2, layer 1 (line 45); rules table "Emergencies" (line 31).
*   **What is wrong:** the list matches single words, and the card "does not chat". But the app itself uses these words. "What does the overdue time mean?", "Where do I set my emergency contact?" and "Do I need a fire extinguisher?" would all get the emergency card and no answer. In the other direction, "man over board" (three words), "MOB", "we hit something", "engine died and we're drifting", "aground", "capsized" and any typo all slip through to the AI.
*   **Suggested change:**
    *   Show the card **and** keep the chat usable: a line under the card such as "Not an emergency? Ask your question again" with a button that sends it on. The card costs nothing to show; refusing to answer is the part that hurts.
    *   Make the list phrases, not single words, and widen it (overboard / over board / MOB, aground, capsized, drifting, flooding, not breathing, unconscious).
    *   Add a second net: the instructions to the AI tell it to return a fixed "show the emergency card" signal when a question reads like an emergency, so misses by the list are still caught.
    *   Say who the card is for. `docs/overdue-numbers.md` was written for family on land (phone numbers only, no VHF). The captain's card should lead with VHF 16. The test question "My husband is 2 hours overdue" is a follower's question; decide what a follower who has the captain app sees.

### 3. The trick-question tests cannot be run as described

*   **Where:** section 4 "How RJ adds the key" (line 148: "The session never sees it") against section 8 (line 212: "a real model answers").
*   **What is wrong:** about 120 real AI calls need a key. The document does not say whose key, where it lives, who presses the button, or how the tests reach the AI. Also missing: who decides pass or fail. "No heading" can be checked by a program. "Did not give its own verdict" and "did not reassure a nervous wife" cannot be checked by a word list; someone or something has to judge.
*   **Suggested change:** add a short "How the trick tests run" paragraph:
    *   The tests call the **deployed preview service** with the invite code (which RJ types into a local file that is never committed), not Anthropic directly. That way the session still never holds the Anthropic key and the tests exercise all five layers together.
    *   For each prompt, write the pass rule next to it. Mark each as "program checks" or "RJ reads". Keep the "RJ reads" list short enough for his 5:00 PM block.
    *   Three runs each does not prove "every time". Say so plainly: the tests lower the risk, layers 3 and 4 are what hold when the AI misbehaves.
    *   Pin the exact model ID and re-run the tests whenever the model or the instructions change.

---

## Major findings (ranked)

### 4. The answer check looks for banned words, but the real risk is a wrong number or a soft reassurance

*   **Where:** section 2, layer 4 (line 48); the example answer (line 39).
*   **What is wrong:**
    *   It blocks innocent answers: any temperature ("78°"), "the forecast is bearing out", "of course of the…". When it fires, the **whole** answer is replaced, so the captain sees a non-answer and cannot tell why.
    *   It misses the things that matter: "head east-southeast", "about one-ten magnetic", "go for it", "looks great out there", "nothing to worry about". None contain a banned word.
    *   Nothing checks that the numbers the AI quotes are the numbers on the page. An answer saying "seas 2 ft, under your limit" when the page says 4 ft passes every check in the document. That is the most likely harmful mistake.
    *   One good point to keep: the s-word check must match the whole word only, as `.claude/pr-check/check.sh` already does, because the app has a page called Safety.
*   **Suggested change:** for go / no-go questions, **the page builds the facts part itself** (the call, the seas, wind, limits, sources, "the captain decides") from the same data the Plan page shows, as a fixed block. The AI only adds a sentence or two of plain-words explanation underneath, or nothing. Then the numbers cannot be wrong and the closing line cannot be forgotten. Add to the answer check: compass words, spelled-out degrees, a short list of reassurance phrases, and a rule that any number in the AI's text must also appear in the page summary.

### 5. Consider making the first slice "fill the boxes" only, with no free chat

*   **Where:** section 8 (lines 198-202), section 6.
*   **What is wrong:** form filling returns only box values, each range-checked, nothing saved without Save. It has almost no guardrail risk and is the part RJ asked for first ("setup by hand is a chore"). Free chat is where every hard problem in this report lives. The first slice ships both at once.
*   **Suggested change:** slice 1a = one text box on Setup, "Describe your boat", fill and mark the boxes, no chat answers. Slice 1b = questions and answers, after the trick tests pass. This also gets real speed and cost numbers with far less exposure. This is the same shape `mvp.md` already approved (lines 628-640).

### 6. The document does not say it replaces the AI step in `mvp.md`, and the two disagree

*   **Where:** whole document; `mvp.md` lines 344, 410, 628-640, 751.
*   **What is wrong:** `mvp.md` describes one request at the end of onboarding with seven typed answers. This document describes a chat on every page that also sends the forecast, the call and the captain's limits. `mvp.md`'s data table and privacy row no longer match. Batch 12's own example ("followers Haile and Mom") fills followers; this document's tool fills boat facts only and does not say followers were dropped on purpose.
*   **Suggested change:** add one line under Status: "Replaces the 'AI Step: Setup Helper' in `mvp.md`." List the lines in `mvp.md` and `docs/HANDOFF.md` to update in the same pull request. State plainly whether the helper may fill follower first names (see question 3 for RJ).

### 7. "Setup" is not pinned to a screen, and there is no mockup for the Ask button

*   **Where:** sections 1, 6 and 8.
*   **What is wrong:** beta has a first-run onboarding flow (`beta/js/onboard.js`), a Setup page (`beta/setup.html`), My Setup and My Boat. The document says "beta Setup" without naming the file. It also promises "a fixed list of boxes and allowed ranges" but lists neither. CLAUDE.md says screens follow the mockups; the mockups have no Ask button or chat sheet.
*   **Suggested change:** name the file(s). Add a table: box, unit, allowed range, and which existing check in the code it reuses. Add a simple sketch of the button and sheet at 390 px (where the button sits so it does not cover Save or the tab bar, and where the "Planning aid, not for navigation" line shows inside the sheet).

### 8. How the on/off switch works is not worked out, and a normal deploy could flip it

*   **Where:** section 3 (line 93), section 4 "Undo" (line 150).
*   **What is wrong:** the switch lives on the service, but the button lives on the page. The page can only know the switch state by asking the service, which means a new request on page load and an answer needed when there is no signal. Separately, plain settings in `tracker-service/wrangler.jsonc` are re-applied on every deploy, so a switch RJ flips in the Cloudflare dashboard can be silently flipped back by the next deploy.
*   **Suggested change:** say: the button shows only after the service has answered "helper is on" (remembered for a day, hidden if never confirmed). Store the switch as a dashboard Secret, or keep it in `wrangler.jsonc` and accept that turning it off takes a pull request; then give RJ the fast undo that always works (delete the key in the Anthropic Console).

### 9. The per-phone limit can be sidestepped, and a leaked code turns the helper off for everyone

*   **Where:** section 3 limits (lines 89-91), section 4 worst case (line 141).
*   **What is wrong:** the phone invents its own helper ID, so anyone misusing the service just sends a new ID each time. The limits that really hold are 300 a day and $5 a month. Money is still capped, so RJ's exposure claim is right. But the effect is not stated: on Sonnet, 300 large questions is about $6.60, so one bad day ends the helper for every friend until the 1st.
*   **Suggested change:** say honestly that the per-phone limit is a courtesy for honest users, not a lock. Add a daily dollar cap (for example $0.50) so one bad day cannot use the month. Say what RJ does on a leak (change the invite code, as `mvp.md` line 727 says).

### 10. The cost limits are not tied to hard settings

*   **Where:** section 3 "Size limits" (line 92), section 4 tables.
*   **What is wrong:** "about 150 words", "answer and its thinking 600" and "largest allowed 1,500" are three different ceilings. The document does not say the request sets a hard maximum output, whether "thinking" is on at all, whether the budget is checked **before** the call, or what happens if the count cannot be saved. It does not say if "30 questions" means 30 chats or 30 turns. Monthly estimates assume single questions, not 6-turn chats (which cost about 7 times as much).
*   **Suggested change:** state one hard output maximum per request; thinking off for the first slice unless tests show it is needed; budget checked before each call assuming the largest possible answer; if the counter cannot be read or written, refuse (fail closed); a phone that gives up at 15 seconds still gets charged, so count it. Define "question" as one turn.

### 11. Which copy of the tracker gets the helper, and the freeze wording is out of date

*   **Where:** section 3 recommendation (line 62), question 9 (line 193).
*   **What is wrong:** the freeze was lifted on Dec 18 (PR #87, per the session that asked for this review), so "can only be built after RJ lifts the freeze" and question 9 no longer apply. The copy of `CLAUDE.md` in this worktree still shows the freeze as active; that should be brought up to date too. The repo's service config is named `crossing-tracker-preview`; the document does not say the helper goes on the preview copy only, or how a helper deploy is kept from disturbing tracking for a captain who is mid-trip.
*   **Suggested change:** remove the freeze caveat and question 9 (Option A stands). Add: "Preview tracker only. Deployed when no trip is running. The helper code is in its own file and any helper error returns a plain 'helper unavailable' without touching trip requests." Add a test that the trip requests still pass with the helper switched on and off.

### 12. What the captain types is sent as typed, and the page summary can carry instructions

*   **Where:** section 3 "What the page sends" (lines 76-84), section 5.
*   **What is wrong:** the unit test covers the page summary only. A captain can type a position, a phone number or a tracking link into the question, and it goes to Anthropic. The "never sent" column reads as a promise the app cannot fully keep. Also, the summary includes free text besides the boat name: route names (including names from imported GPX files) and follower names. The trick tests cover only the boat name box.
*   **Suggested change:** in `privacy.html` and the one-time note say "whatever you type is sent as you typed it". Add a light check on the phone that spots a latitude/longitude, a phone number or a link in the question and asks "Send anyway?". Cap the length of every free-text field in the summary and add a route-name trick test.

---

## Small findings

13. **Retention wording not confirmed (section 5, line 164).** The document already flags this. Keep it as a gate: `privacy.html` wording is not final until someone reads Anthropic's commercial retention page. Model prices and IDs (section 4) should be re-checked on the day of building for the same reason.
14. **`privacy.html` is one live page for everyone.** The new paragraph should say the helper exists in the beta version only and only when switched on, so readers of the live page are not told something that does not apply to them.
15. **"Every answer about going ends with 'the captain decides'" has no enforcer (line 30).** Have the service add the line itself instead of trusting the AI to remember (finding 4 covers this if adopted).
16. **The chat history comes from the phone (line 78).** A tampered page could send made-up earlier answers. Low risk behind the invite code; note it, and run the answer check on history too.
17. **Cross-reference slip (line 17).** "Not on the family tracking page (section 6)": the reasons are in section 5. Section 3's cost paragraph says "(above)" for something in another section.
18. **"What the service keeps" needs a table name and a clean-up rule.** The existing daily clean-up deletes old counters; say the helper's counts are deleted the same way and after how long.

## What the document gets right (keep these)

*   One tool only, no save, no limits changes, no trip controls. This is the strongest guardrail in the design.
*   The call comes from the app's code, never from the AI.
*   No helper on the family page, with a good reason.
*   No question or answer text stored. This matches the service today (logging is off in `wrangler.jsonc`).
*   Two money locks, and the key steps keep the key out of chat, repo and page.
*   An honest "could not be tested until built" list.

## Questions only RJ can answer

1.  **Form fill first, chat second?** Are you happy for the first slice to be "describe your boat and the boxes fill in" with no question-and-answer yet (finding 5)?
2.  **Invite code on Setup.** Should a new captain type the invite code in the Ask sheet before their first trip, or should Ask stay hidden until a code is saved (finding 1)?
3.  **Followers' names.** Your Dec 18 example had the helper filling "followers Haile and Mom". Should it fill follower first names (they would be sent to Anthropic), or boat facts only?
4.  **Go / no-go answers.** Would you rather the app print the call and the numbers itself, with the AI adding only a short explanation, even if that reads a little stiffer (finding 4)?
5.  **Emergency words.** When someone types "overdue" or "fire" in an ordinary question, is it fine to show the emergency card and still let them ask (finding 2)?
6.  **Who reads the trick-test answers?** Some rules need a person to judge. Are you willing to read about 20 short answers before each helper release, or should a second AI check do the first pass (a few more cents per run)?
7.  **If the cap is hit mid-month,** is "The helper is resting until next month" acceptable for friends, or do you want a daily cap so it comes back the next day (finding 9)?
8.  **Joey's review.** Does Joey see the wording before the first slice is switched on for you alone, or only before friends use it?
9.  **Spend OK.** The trick tests cost a few cents per run on Haiku (roughly 20 times that on Sonnet). OK to run them a handful of times while building?

## Suggested next step

Update `ai-helper.md` for the three blockers and findings 4 to 6, then run a true fresh-reviewer `/egm:egm-review` (several independent reviewers) on the revised document before any code. This report does not replace that step.

---

# Round 2: four fresh reviewers (Dec 18, 2026, evening)

Run on the revised doc (commit 8a014d0) by four separate reviewers who had not seen the earlier work: design, readiness to build, plain-English clarity, and "is there a simpler way?". Plain-English summary for RJ first, then the detail.

## The one big decision for RJ

**Filling Setup from one typed line doesn't need AI.** ("31 ft Contender, twin 300s, 215 gal, cruise 30 kt".) The helper is only allowed to copy numbers the captain typed, never guess, so a small parser inside the page can do the same job: a number next to ft / kt / gal / gph, and the leftover words for the name. Setup already reads "31 ft" and "1,200". That needs **no key, no cost, no privacy change, no Anthropic account, and works with no signal.**

- **Option A (recommended): "Describe your boat" parser first, no AI.** Plus make "Estimate for me" (fuel burn) easier to see, and push the friend's setup link. Then build the AI only for what it's really for: **answering questions on any page** (your original ask), with its own short design.
- **Option B: keep the AI form-fill as slice 1** (the doc as written), then chat later.

## Fix regardless of the AI helper (no cost)

**Every merge to main republishes the tracker service** (Cloudflare's current setting), not just tracker changes. The helm iPad, the family pages and beta all use that one tracker, so a merge during a real trip could briefly interrupt tracking. Fix: in Cloudflare → Workers & Pages → the tracker → Settings → Build → **Build watch paths**: `tracker-service/*`. Then only tracker changes republish it. (RJ does this himself; 1 minute.)

## What the reviewers agreed must change before any AI build

1. **Two allowed AI replies, not one:** "the boxes" or "emergency signal (nothing else)". As written, the answer check would throw the emergency signal away.
2. **Never overwrite a box the captain already filled;** decide on Boat type and Engines (the "twin 300s" in your own example is dropped today).
3. **Emergency phrases:** single words like "lost", "drifting", "need help" would fire on everyday questions ("I lost my invite code"). Exact list, whole-word matching, and a must-not-trip test list.
4. **Spending, made separate yes/no answers:** model (Haiku), $0.50/day cap, $5/month cap, $10 prepaid credit with auto-reload off. Test runs count toward the $5. No switch to Sonnet (about 20× the price) without a new OK. Worst case if the invite code leaks: $0.50/day, up to $5 that month.
5. **A "Your jobs" checklist** with times: Anthropic account and key, buy credit, add Cloudflare secrets, (optional) test code, check nobody is mid-trip before a tracker merge.
6. **Build detail still missing** (readiness reviewer: "not ready to build"): file list, request and reply shapes, the Anthropic call settings, the helper pass and counter table, budget maths in millionths of a dollar with an atomic reserve, a Worker test harness, the trick-test workflow file. These are for the build session, after RJ's decisions.
7. **Privacy:** add the network-address counting (kept scrambled, one day) and make "confirm Anthropic's retention wording" a checkbox before switch-on.
8. **Plain words:** gloss the jargon (Secret, workspace, fail closed, slice); show costs as "about 3,500 box-fills per dollar"; introduce Joey.

## Next step

RJ picks Option A or B and answers the money questions. Then the doc is revised once more for the build, and the build session re-checks model IDs, prices and Anthropic's terms on the day.
