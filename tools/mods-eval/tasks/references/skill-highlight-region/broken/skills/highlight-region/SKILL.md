# Highlight region

Use this skill when the user asks to make one region stand out in a bar chart, for example "highlight West" or
"make East red and the rest gray".

## Instructions

1. Find the bar chart: the one the user names, or the active visualization. If it is not a bar chart that shows
   regions, by category or by color, ask the user which chart to use.
2. Find the region and the color in the request. If the user did not name a color, use a strong color such as
   orange. If the region is not one of the chart's regions, tell the user which regions it shows and ask again.
3. Describe the chart to see how its bars are colored. If they are not colored by region, color them by region
   first.
4. Set the color of the named region to the requested color, and the color of every other region to gray.
5. Render the chart and check that only the named region has the color. Tell the user what you changed, and that
   they can undo it.
