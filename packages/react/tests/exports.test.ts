import { describe, expect, it } from "vitest";
import * as promptbridgeReact from "../src/index.js";

describe("promptbridge-react public exports", () => {
  it("exposes the hook, component, and version constants", () => {
    expect(typeof promptbridgeReact.useAIChat).toBe("function");
    expect(promptbridgeReact.AIChat).toBeTruthy();
    expect(promptbridgeReact.PROMPTBRIDGE_REACT_VERSION).toBe("0.1.0");
    expect(promptbridgeReact.PROMPTBRIDGE_VERSION).toBe("0.1.0");
  });
});
