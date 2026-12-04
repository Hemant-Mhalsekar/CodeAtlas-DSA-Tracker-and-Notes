// Content script on the CodeAtlas website. Lets the site detect the extension and hand it a
// connection token. Only messages from the page's own window and origin are accepted.
import { VERSION, type Message } from "./shared";

const PAGE = "codeatlas-web";
const EXT = "codeatlas-ext";

document.documentElement.dataset.codeatlasExtension = VERSION;

window.addEventListener("message", async (event) => {
  if (event.source !== window || event.origin !== location.origin) return;
  const data = event.data as { source?: string; type?: string; id?: string; token?: string } | null;
  if (data?.source !== PAGE) return;

  const respond = (payload: object) => window.postMessage({ source: EXT, id: data.id, ...payload }, location.origin);
  try {
    if (data.type === "PING") {
      respond(await chrome.runtime.sendMessage({ type: "BRIDGE_PING" } satisfies Message));
    } else if (data.type === "CONNECT" && typeof data.token === "string") {
      respond(await chrome.runtime.sendMessage({ type: "BRIDGE_CONNECT", token: data.token } satisfies Message));
    }
  } catch (e) {
    respond({ ok: false, error: (e as Error).message || "The extension didn't respond. Reload this page and try again." });
  }
});

window.postMessage({ source: EXT, type: "READY", version: VERSION }, location.origin);
