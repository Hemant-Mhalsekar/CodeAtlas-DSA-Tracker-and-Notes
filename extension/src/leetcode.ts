// Content script for leetcode.com: runs history imports on request and captures new Accepted solves.
import type { Message } from "./shared";
import { startCapture } from "./leetcode/capture";
import { runImport } from "./leetcode/importer";

let importing = false;

chrome.runtime.onMessage.addListener((msg: Message, _sender, reply) => {
  if (msg.type === "LC_RUN_IMPORT") {
    if (!importing) {
      importing = true;
      void runImport(msg.relink).finally(() => {
        importing = false;
      });
    }
    reply({ ok: true, data: { started: true } });
  }
  return false;
});

void chrome.runtime.sendMessage({ type: "LC_READY" } satisfies Message).catch(() => undefined);
startCapture();
