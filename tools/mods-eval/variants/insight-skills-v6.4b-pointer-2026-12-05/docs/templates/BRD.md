# BRD: <what the user wants, in a few words>

The business requirements, in the words of the people who asked. No code, no Spotfire API, no table or column names
of one analysis: describe the data by what it holds ("weekly sales per store"). Keep it to about a page.

## Goal

<One or two sentences: the business problem, who has it, what changes for them when this is done.>

## What users will ask

<The requests users will put to Spotfire's assistant, in their words. One line each.>

- "<…>"

## Requirements

<Numbered, one per line, each one testable: someone could check it is met. Include what the user said in passing,
e.g. a constraint in a side remark ("and keep the old ones"), or that it must also work where the data is named or
shaped differently.>

- **R1** <…>
- **R2** <…>

## Business rules and definitions

<Every term with a business meaning and every rule a figure depends on: thresholds, periods, units, how a total is
formed, which rows count, a closed list of wordings. Write the definition the user gave, or mark it as an assumption.>

| Term or rule | Definition | Source |
| --- | --- | --- |
| <…> | <…> | the user / assumption A1 |

## Out of scope

- <What was considered and left out, so nobody builds it.>

## Assumptions and open questions

<An assumption you made because the request and the analysis didn't say; the user can correct it. An open question is
one only the user can answer and that changes what is built or a figure: ask it before writing code.>

- **A1** <assumption>
- **Q1** <open question> (asked <date>; answer: <…>)
