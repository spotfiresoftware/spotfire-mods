import { Host, Model } from "./model";

/**
 * The drawing: draws the model from scratch into the container. It never touches the Spotfire API, so it can be
 * tested without Spotfire. Text from the data is set as text, never parsed as HTML.
 */
export function renderVisual(container: HTMLElement, model: Model, host: Host) {
    container.textContent =
        `windowSize: ${host.width}x${host.height}\r\n` +
        `should render: ${model.rowCount} rows\r\n` +
        `${model.propertyName}: ${model.propertyValue}`;
}
