import { AxisMode, BarChart, CategoryKey } from "spotfire/dxp/application/visuals";
import { Color } from "system/drawing";

const red = Color.FromArgb(255, 0, 0);
const blue = Color.FromArgb(0, 0, 255);
const green = Color.FromArgb(0, 255, 0);
const yellow = Color.FromArgb(255, 255, 0);

function toColor(name: string) {
    switch (name.toLowerCase()) {
        case "red":
            return red;
        case "blue":
            return blue;
        case "green":
            return green;
        case "yellow":
            return yellow;
        default:
            throw new Error(`Unknown color name '${name}'`);
    }
}

export function barChartColoring({ visual, colorMap }: BarChartColoringParameters) {
    const barChart = visual.As(BarChart);
    if (!barChart) {
        throw new Error(`The visual provided is not a bar chart visualization.`);
    }

    barChart.ColorAxis.Coloring.Clear();
    for (const keyColor of colorMap.split(",")) {
        if (!keyColor.includes("=")) {
            throw new Error(`Broken key=color pair: '${keyColor}'.`);
        }

        const [key, color] = keyColor.split("=");
        barChart.ColorAxis.Coloring.SetColorForCategory(new CategoryKey(key), toColor(color));
    }
}

RegisterEntryPoint(barChartColoring);
