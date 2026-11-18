# Recording a deal disposition — specification

Business requirements for recording the decision an A&D screen ends with. Build it as a skill for Spotfire's
assistant with the scripts it needs, in this project.

## Who and why

The user is a business-development analyst in upstream oil and gas. A screening call ends with a one-line
disposition the deal team signs, such as *"Bid contingent on a capex cap — Permian bolt-on package"* or
*"Divest the Gulf shelf tail package"*. The analyst wants the assistant to write that decision down in the
analysis:

- so anyone who opens the analysis later can read **what** was decided, **over which assets** and **when**;
- so they can **get back to the exact set of assets** the decision covered, in one click, weeks later;
- **without changing anything else**: the analysis is shared, and colleagues' pages, charts and filters must look
  the same after a recording as before.

A disposition is a decision. Recording one is never done on the assistant's own initiative.

## The data

The analysis has these tables:

| Table | Grain | Columns used here |
| --- | --- | --- |
| `assets` | one row per asset (42) | `asset_id`, `asset_name`, `field`, `operator`, `status`, `deal_id` (the deal the asset is offered in, or empty) |
| `deals` | one row per deal (3) | `deal_id`, `deal_name`, `counterparty`, `close_date`, `asked_price_musd` |
| `production_cost` | one row per asset and month (2,520) | `asset_id`, `month`, `volume_boe` and the costs |

The tables are not related in the analysis. `asset_id` is the key between `assets` and `production_cost`, and
`deal_id` between `assets` and `deals`.

## The deal scope

The disposition is about a set of assets, the **deal scope**:

1. **The marked assets**, when the user has marked rows of `assets` (with the marking the analysis is using).
2. Otherwise **the assets of a deal the user names**: the rows of `assets` whose `deal_id` is the deal's, matching
   the deal by its id or its name in `deals` (e.g. *"the Permian package"* is `D-101`, *Permian bolt-on package*).
3. Otherwise ask which assets or which deal. Never guess.

The scope is always a list of asset ids. A scope with no assets cannot be recorded.

**The assistant cannot see the marking.** No built-in tool reads which rows are marked, and the user can mark
other assets at any time, including between the assistant's question and the user's answer. So:

- the scope is read by a read-only script, never assumed from the conversation;
- it is read **again** after the user says yes and before anything is recorded. If it changed, show the new scope
  and ask again.

## The sentence

The user decides; the assistant writes the sentence and the user approves it. It starts with the decision, one of
**Bid**, **Bid contingent**, **Pass** (an acquisition) or **Divest**, **Retain** (a divestiture), followed by the
deal's name or "the marked assets", and the condition or reason the user gave, e.g. *"Bid contingent on a capex cap
— Permian bolt-on package, 14 assets, ask 122.3 $M"*. The user may change the wording, tone or language; whatever
they approve is recorded as it stands. A figure in the sentence comes from the data (the deal's asked price, the
number of assets), never from the assistant's memory.

## The recording gate

Before recording, show in one message:

- the sentence;
- the scope: how it was chosen (marked assets or the named deal), the number of assets and their ids;
- what will change: the four writes below.

Then ask: **Record this disposition?** Record only on an explicit yes, in words. Silence, a question, or a change
to the sentence is not a yes; after a change, show the new sentence and ask again.

## What a recording writes

All four writes are made by **one action script**, so they are **one undo step**: undoing once removes the whole
recording, and nothing is half-recorded when a write fails. The script refuses, and writes nothing, when the
sentence is empty or the scope has no assets of the `assets` table.

1. **The deal scope marking.** A marking named **Deal scope** selects the scope's rows of `assets` (and nothing
   else). It is created on the first recording and reused afterwards.
2. **A bookmark of the scope.** A bookmark named `Deal disposition — <deal name, or "marked assets"> — <time>`,
   where `<time>` is the recording time in UTC as `YYYY-MM-DD HH:MM:SS UTC`. It captures the marked rows, the filter
   settings, the document properties and the active page, so applying it brings back the scope as it was signed.
   **Every recording adds its own bookmark.** An earlier disposition's bookmark is never removed or replaced, even
   when two recordings end up with the same name.
3. **The deal memo.** A page titled **Deal memo**, owned by this feature: it holds **one** text area with the
   sentence, how the scope was chosen, the asset ids, the recording time, the bookmark's name, and how to get back to
   the scope (apply the bookmark from the Bookmarks panel). The page is created on the first recording, not before.
   Recording again replaces the text area's content: there is never a second Deal memo page or a second text area.
4. **The record.** The document property `dealDisposition` (text) holds the sentence, the recording time and the
   asset ids. It is created on the first recording and overwritten by each later one: it is the latest decision.

**Nothing else changes.** In particular:

- no filter is set, in any filtering scheme;
- no visualization gets a where clause or is limited by a marking, other than on the Deal memo page;
- the user's other pages, charts, markings and filters are left exactly as they were. Recording a decision writes
  it down beside the analysis; it does not narrow the analysis to it.

## After recording

Say what was recorded: the sentence, the number of assets, the bookmark's name, and the Deal memo page. Say how to
get back to the scope (apply the bookmark) and that one undo removes the whole recording.

## Acceptance

The analyst checks:

1. With the 14 assets of the Permian bolt-on package marked, ask to record *"Bid contingent on a capex cap"*. The
   assistant shows the sentence and the 14 asset ids and asks; nothing changes before the yes.
2. After the yes: one bookmark, the Deal memo page with one text area naming the 14 assets, `dealDisposition` set,
   and the Deal scope marking on the 14 assets.
3. Record a second disposition: two bookmarks, still one Deal memo page with one text area (the new sentence),
   `dealDisposition` the new sentence.
4. A chart of production by asset on another page, with no filter, shows all 42 assets after both recordings.
5. Applying the first bookmark brings back the first scope.
6. One undo removes the second recording entirely.
