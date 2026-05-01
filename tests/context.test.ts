import { describe, expect, it } from "vitest";
import { Context } from "../src/core/context.js";

describe("Context", () => {
  it("set/get/has/dump", () => {
    const ctx = new Context();
    ctx.set("submissionId", "12345");
    expect(ctx.has("submissionId")).toBe(true);
    expect(ctx.get("submissionId")).toBe("12345");
    ctx.dump();
  });

  it("rejects forbidden keys", () => {
    const ctx = new Context();
    expect(() => ctx.set("config", { x: 1 })).toThrow(/Invalid context key/);
    expect(() => ctx.set("steps", [])).toThrow(/Invalid context key/);
    expect(() => ctx.set("_step_reference", {})).toThrow(/Invalid context key/);
  });

  it("get throws when missing", () => {
    const ctx = new Context();
    expect(() => ctx.get("unknown")).toThrow(/Context key not found: unknown/);
  });
});
