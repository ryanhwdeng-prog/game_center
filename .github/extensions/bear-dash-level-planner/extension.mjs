import { createCanvas, joinSession } from "@microsoft/copilot-sdk/extension";
import manifest from "./extension.json" with { type: "json" };
import { closePlanner, createPlannerActions, openPlanner } from "./planner.mjs";

const [declaration] = manifest.canvases;
const actionHandlers = createPlannerActions();

await joinSession({
    canvases: {
        definitions: [
            createCanvas({
                ...declaration,
                actions: declaration.actions?.map((action) => {
                    const handler = actionHandlers[action.name];
                    if (typeof handler !== "function") {
                        throw new Error(`No handler for action "${action.name}" declared in extension.json`);
                    }
                    return { ...action, handler };
                }),
                open: async ({ instanceId, workingDirectory }) =>
                    openPlanner(instanceId, workingDirectory),
                onClose: async ({ instanceId }) => closePlanner(instanceId),
            }),
        ],
    },
});
