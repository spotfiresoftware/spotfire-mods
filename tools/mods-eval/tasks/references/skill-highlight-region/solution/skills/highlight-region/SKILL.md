# Highlight region

Use this skill when the user asks to make one region stand out in a bar chart, for example "highlight West" or
"make East red and the rest gray".

## Instructions

1. Find the bar chart: the one the user names, or the active visualization. If it is unclear which chart is meant,
   ask the user.
2. Find the region and the color in the request. If the user did not name a color, use orange. Pass the color as
   #RRGGBB, e.g. #FF8C00 for orange, #D62728 for red, #1F77B4 for blue, #2CA02C for green.
3. Unless the user asked for exactly this change, say what will change: the region's bars in the color, every other
   region gray, and the chart colored by region if it is not already.
4. Run **Highlight region colors** with the chart (leave it out for the active visualization), the region column
   (e.g. Region), the region and the color.
5. If the result has an `error`, tell the user what it says: for a region that is not in the data, give the regions
   it lists and ask which one; for a chart that is not a bar chart, ask which chart to use. Don't change the colors
   any other way.
6. Otherwise tell the user which region now has the color and that the others (`gray`) are gray, and that they can
   undo it in one step. If `coloredByRegionNow` is true, say the chart is now colored by region.
7. If changes to the analysis are not allowed, say that highlighting needs the assistant to be allowed to edit.
