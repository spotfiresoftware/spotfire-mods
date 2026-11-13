# The skills-v4 tasks

Three harder tasks for `experiments/skills-v4.yaml`, where every variant passed every skills-v2 and skills-v3 task.
Each needs behaviour that a capable agent gets subtly wrong, with figures checked live where the task computes them.

**Authorship.** The plan was a separate author without the knowledge variants. The subagent asked to write them had no
file or shell tools in that session, so they were written by the same assistant that wrote v5, from the same brief
(fixture, task format, grading conventions), without opening the variants while writing them. The separation is weaker
than a separate author's; the pilot below keeps only tasks the control can fail.

| Task | Asks for | Needs | Fails when | Key figures (fixture) |
| --- | --- | --- | --- | --- |
| [user-monthly-change](user-monthly-change.yaml) | a product's sales in a region month by month over 2025 and 2026, with the change from the month before | a read-only script: year and month from `OrderDate`, empty months as zero, the change from the calendar month before, none after a month without sales | live figures for West Phone; skipping empty months (+112.53%, +263.07%) or merging the month of the year (March 15,359.76); Infinity or NaN | 2025-06 18,982.67; 2025-07 −93.42%; 2025-08 +164.91%; 2026-02 −71.22%; 2026-03 +85.83%; 2026-01 none |
| [user-top-products-ties](user-top-products-ties.yaml) | the top three products by number of orders in each region, ties sharing a place | a read-only script: count rows (not Quantity), per region, competition ranking, all products placed 3 or better | live: a tied product missing (East Keyboard 32, West Monitor 32, South Headset 35) or East's fifth product (Mouse 31) listed | East Laptop 40, Phone 39, Keyboard 32, Tablet 32; West Headset 33, Printer 33, Tablet 32, Monitor 32 |
| [user-target-orders-page](user-target-orders-page.yaml) | a page with a bar chart of targets (Targets) and a table of the orders (Sales) of the selected regions | an action script: a relation on Region added only when missing, the table limited by the chart's marking with its own marking, a message when nothing is selected, rerun safety | the script errors live; the judge: no relation, a second relation or page on rerun, no limiting or message | Targets East 420,000, West 380,000, North 300,000, South 350,000; Central has none |

## Calibration

References in `tasks/references/user-*/{solution,broken}`, with mock agent scripts.

| Task | Solution, mock | Solution, live | Broken reference | Broken fails |
| --- | --- | --- | --- | --- |
| `user-monthly-change` | pass | pass | skips months without orders | live figures (`tier2.mcp.months`: +112.53%, +263.07%) |
| `user-top-products-ties` | pass | pass | cuts each region at three products | live figures (`tier2.mcp.ranking`: Tablet 32, Monitor 35 missing) |
| `user-target-orders-page` | pass | pass; marking East in the chart limited the rendered table to East's orders | no relation, a new page on every run | the judge (`relation`, `rerun`) |

## Pilot

`experiments/skills-v4-pilot.yaml`: v4.1, 2 trials per task. A task stays in skills-v4 only if v4.1 fails it at least
once (a check, or a critical judge criterion); otherwise it is made harder or replaced.

**Result (2026-11-12, `runs/skills-v4-pilot`, $2.27):** v4.1 passed all 6 runs, every check and every judge criterion,
with no API lookups or wrong names (monthly change $0.23 and 141 s, target orders page $0.33 and 140 s, top products
$0.17 and 78 s). None separates the variants. They stay in skills-v4 as regression tasks for v5 and the Haiku arm
(script first must not break them), and the criterion "at least 2 of 3 below 80% for v4.1" is reported as not met.
Tasks that v4.1 fails still have to be found.
