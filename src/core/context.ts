const FORBIDDEN_CONTEXT_KEYS: ReadonlySet<string> = new Set([
  "_step_reference",
  "steps",
  "config",
]);

export class Context {
  private store: Record<string, any> = {};

  set(key: string, value: any): void {
    if (FORBIDDEN_CONTEXT_KEYS.has(key)) {
      throw new Error("Invalid context key: system metadata cannot be stored");
    }
    this.store[key] = value;
    console.log(`[CONTEXT SET] ${key}=${formatValue(value)}`);
  }

  update(data: Record<string, any>): void {
    for (const [k, v] of Object.entries(data)) this.set(k, v);
  }

  get(key: string): any {
    if (!(key in this.store)) {
      throw new Error(`Context key not found: ${key}`);
    }
    const value = this.store[key];
    console.log(`[CONTEXT GET] ${key}=${formatValue(value)}`);
    return value;
  }

  has(key: string): boolean {
    const result = key in this.store;
    console.log(`[CONTEXT HAS] ${key}=${result}`);
    return result;
  }

  dump(): void {
    console.log("[CONTEXT DUMP]");
    console.log(JSON.stringify(this.store, null, 2));
  }

  snapshot(): Record<string, any> {
    return { ...this.store };
  }
}

function formatValue(value: any): string {
  if (value === null || value === undefined) return String(value);
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}
