/*
 * Copyright © 2026. Cloud Software Group, Inc.
 * This file is subject to the license terms contained
 * in the license file that is distributed with this file.
 */

import type { AdapterName } from "../types.js";
import { ClaudeCodeAdapter } from "./claudeCode.js";
import { CopilotCliAdapter } from "./copilotCli.js";
import { MockAdapter } from "./mock.js";
import type { AgentAdapter } from "./types.js";

export function createAdapter(name: AdapterName): AgentAdapter {
    switch (name) {
        case "claude-code":
            return new ClaudeCodeAdapter();
        case "copilot-cli":
            return new CopilotCliAdapter();
        case "mock":
            return new MockAdapter();
    }
}
