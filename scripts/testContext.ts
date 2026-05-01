import { Context } from "../src/core/context.js";

const ctx = new Context();
ctx.set("submissionId", "12345");
ctx.has("submissionId");
ctx.dump();
