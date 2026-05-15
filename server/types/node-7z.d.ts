declare module "node-7z" {
  import { EventEmitter } from "node:events";

  export function extractFull(
    archive: string,
    output: string,
    options?: Record<string, string | boolean>,
  ): EventEmitter;
}
