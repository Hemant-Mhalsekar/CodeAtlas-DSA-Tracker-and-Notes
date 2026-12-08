// Content script for leetcode.com: runs history imports on request and captures new Accepted solves.
import type { Message } from "./shared";
import { startCapture } from "./leetcode/capture";
import { runCodeImport, runImport } from "./leetcode/importer";
import { openPanel, startPage } from "./leetcode/page";

let importing = false;

chrome.runtime.onMessage.addListener((msg: Message, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return false;
  if (msg.type === "PANEL_OPEN") {
    void openPanel();
    reply({ ok: true, data: null });
  } else if (msg.type === "LC_RUN_IMPORT") {
    if (!importing) {
      importing = true;
      void (msg.mode === "code" ? runCodeImport() : runImport(msg.relink)).finally(() => {
        importing = false;
      });
    }
    reply({ ok: true, data: { started: true } });
  }
  return false;
});

void chrome.runtime.sendMessage({ type: "LC_READY" } satisfies Message).catch(() => undefined);
void startPage();
startCapture();
