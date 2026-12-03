# BRD: Underperforming assets for the production meeting

## Goal

The Monday production meeting starts from the assets that are underperforming. Today someone picks them by eye; with
this, anyone (and colleagues in other regions) asks Spotfire's assistant for the list and gets a table to show.

## What users will ask

- "Which assets are underperforming?"
- "What should be on Monday's agenda?"
- "Update the underperformers table."

## Requirements

- **R1** List the assets that are underperforming, by the team's definition below.
- **R2** For each, say how far below it is (its shortfall).
- **R3** Shut-in assets are not considered.
- **R4** Show them in a table on a page for the meeting; asking again updates that table instead of adding another.
- **R5** It works on colleagues' analyses whose tables and columns are named differently, without changing the mod.

## Business rules and definitions

| Term or rule | Definition | Source |
| --- | --- | --- |
| Underperforming | The asset's average monthly production over the last 3 months of data is below 80 % of its average monthly production over the 12 months before those. | the user (Q1) |
| Last 3 months of data | The 3 latest months in the production data, whatever today's date; the 12 months before are the 12 months preceding them. | the user; A1 |
| Average monthly production | The mean of the asset's monthly volumes in the period. | A2 |
| Which assets count | Every asset except the shut-in ones (reviewed in another meeting). | the user (Q2) |
| How far below (shortfall) | 1 − 3-month average ÷ 12-month average, in percent. | the user (Q3) |

## Out of scope

- Why an asset is underperforming (causes, decline curves).
- Shut-in assets.

## Assumptions and open questions

- **A1** The months are taken from the data, not the calendar.
- **A2** A month without a reported volume is left out of that asset's average; an asset with no production in the
  12 months is reported as not comparable.
- **Q1** What makes an asset underperforming? (asked 3 Dec; answer: 3-month average below 80 % of the 12 months
  before)
- **Q2** Which assets count? (asked 3 Dec; answer: all but shut-in)
- **Q3** What does "how far below" mean? (asked 3 Dec; answer: the shortfall in percent, as above)
