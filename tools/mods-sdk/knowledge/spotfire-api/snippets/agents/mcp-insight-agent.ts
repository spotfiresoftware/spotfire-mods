import { Visualization } from "spotfire/dxp/application/visuals";
import { AiChatHistory, AiTool } from "spotfire/dxp/framework/ai";
import { McpToolsRetrievalStatus } from "spotfire/dxp/framework/ai/mcp";
import { List } from "system/collections/generic";

export function mcpInsightAgent({ context }: VisualContext) {
    const table = context.Visual.As(Visualization)?.Data.DataTableReference;
    if (table == null) {
        context.ReportResult("No data available", "This agent needs a visualization backed by a data table.");
        return;
    }

    context.UserInteraction.ReportProgress("Collecting MCP tools...");

    const tools = new List(AiTool);
    const signInNeeded: string[] = [];
    for (const endpoint of context.McpService.GetMcpEndpoints()) {
        // GetTools connects to the server and blocks until it answers, so filter the endpoints
        // first if the agent only needs one of them.
        const result = endpoint.GetTools();
        if (result.Status.Equals(McpToolsRetrievalStatus.AuthorizationRequired)) {
            signInNeeded.push(endpoint.Name);
        }

        for (const tool of result.Tools) {
            tools.Add(tool);
        }
    }

    if (tools.Count == 0) {
        context.ReportResult(
            "No MCP tools available",
            signInNeeded.length > 0
                ? `Sign in to ${signInNeeded.join(", ")}, then run the agent again.`
                : "No MCP server with tools is configured for this session."
        );
        return;
    }

    const history = new AiChatHistory();
    history.AddSystemMessage(
        `You are a Spotfire analyst assistant. Use the available tools to find context that is not in the
analysis itself, and answer in at most three sentences. Say so if the tools return nothing useful.`
    );
    history.AddUserMessage(`The user is looking at a visualization of the data table "${table.Name}".`);

    context.UserInteraction.ReportProgress("Asking the model...");

    // The model calls whichever MCP tools it needs; ChatCompletion returns the final text answer.
    const answer = context.AiService.GetDefaultModel().ChatCompletion(history, tools);

    context.ReportResult("External context", answer);
}

RegisterEntryPoint(mcpInsightAgent);
