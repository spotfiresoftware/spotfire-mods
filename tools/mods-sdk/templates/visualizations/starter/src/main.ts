import { readModel } from "./read-model";
import { renderVisual } from "./render-visual";

/**
 * The read loop: everything that should cause a render, then check for errors, read the model, draw it and signal
 * that the render is complete. The reading is in read-model.ts and the drawing in render-visual.ts, which never
 * touches the Spotfire API and so can be tested without Spotfire.
 */
Spotfire.initialize(async (mod: Spotfire.Mod) => {
    const reader = mod.createReader(mod.visualization.data(), mod.windowSize(), mod.property("myProperty"));
    const context = mod.getRenderContext();

    reader.subscribe(render);

    async function render(dataView: Spotfire.DataView, windowSize: Spotfire.Size, prop: Spotfire.ModProperty<string>) {
        const container = document.querySelector<HTMLElement>("#mod-container");
        if (!container) {
            showError("Failed to find the DOM node with id #mod-container which should contain the visualization.");
            return;
        }

        const errors = await dataView.getErrors();
        if (errors.length > 0) {
            // The error overlay hides the mod. Clear the content so an old configuration doesn't flicker when the
            // next valid data view arrives.
            container.textContent = "";
            showError(errors);
            return;
        }

        const model = await readModel(dataView, prop);
        if (model === "expired") {
            // Newer data is on its way and will render; keep what is shown and don't signal.
            return;
        }
        if (typeof model === "string") {
            showError(model);
            return;
        }
        mod.controls.errorOverlay.hide();

        renderVisual(container, model, { width: windowSize.width, height: windowSize.height });

        // Export and preview wait for this.
        context.signalRenderComplete();
    }

    /** Shows the error over the mod and signals that the render is complete: export and preview wait for it too. */
    function showError(message: string | string[]) {
        mod.controls.errorOverlay.show(typeof message === "string" ? [message] : message);
        context.signalRenderComplete();
    }
});
