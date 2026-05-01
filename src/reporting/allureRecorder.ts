import * as fs from "node:fs";
import * as path from "node:path";

export class AllureRecorder {
  readonly enabled: boolean;
  readonly testName: string;
  readonly root: string;
  readonly testDir: string;

  constructor(enabled: boolean, resultsDir: string, testName: string) {
    this.enabled = enabled;
    this.testName = testName;
    const safeName = Array.from(testName)
      .map((ch) => (/[A-Za-z0-9\-_.]/.test(ch) ? ch : "_"))
      .join("");
    this.root = path.resolve(resultsDir);
    this.testDir = path.join(this.root, safeName);
    if (this.enabled) {
      fs.mkdirSync(this.testDir, { recursive: true });
    }
  }

  async stepCtx<T>(_title: string, fn: () => Promise<T> | T): Promise<T> {
    return await fn();
  }

  attachJson(name: string, payload: unknown): void {
    if (!this.enabled) return;
    let text: string;
    try {
      text = JSON.stringify(payload, replacer, 2);
    } catch {
      text = String(payload);
    }
    fs.writeFileSync(path.join(this.testDir, `${name}.json`), text, { encoding: "utf-8" });
  }

  attachText(name: string, text: string): void {
    if (!this.enabled) return;
    fs.writeFileSync(path.join(this.testDir, `${name}.txt`), text, { encoding: "utf-8" });
  }
}

function replacer(_key: string, value: unknown): unknown {
  if (value instanceof Set) return Array.from(value);
  if (value instanceof Map) return Object.fromEntries(value);
  return value;
}
