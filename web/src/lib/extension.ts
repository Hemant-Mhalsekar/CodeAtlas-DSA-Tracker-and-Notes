// Talks to the CodeAtlas Chrome extension through its content script on this site.
const PAGE = "codeatlas-web";
const EXT = "codeatlas-ext";

export const EXTENSION_DOWNLOAD_URL =
  "https://github.com/Hemant-Mhalsekar/CodeAtlas-DSA-Tracker-and-Notes/releases/latest/download/codeatlas-extension.zip";

export function installedExtensionVersion(): string | null {
  return document.documentElement.dataset.codeatlasExtension ?? null;
}

function call<T>(type: string, extra: object = {}, timeoutMs = 8000): Promise<T> {
  return new Promise((resolve, reject) => {
    const id = Math.random().toString(36).slice(2);
    const timer = setTimeout(() => {
      window.removeEventListener("message", onMessage);
      reject(new Error("The extension didn't respond. Reload this page and try again."));
    }, timeoutMs);
    function onMessage(event: MessageEvent) {
      if (event.source !== window || event.origin !== location.origin) return;
      const data = event.data as { source?: string; id?: string; ok?: boolean; data?: T; error?: string } | null;
      if (data?.source !== EXT || data.id !== id) return;
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      if (data.ok) resolve(data.data as T);
      else reject(new Error(data.error || "The extension reported an error."));
    }
    window.addEventListener("message", onMessage);
    window.postMessage({ source: PAGE, type, id, ...extra }, location.origin);
  });
}

export const pingExtension = () => call<{ version: string; connected: boolean; username: string | null }>("PING");
export const sendTokenToExtension = (token: string) => call<{ username: string }>("CONNECT", { token }, 15000);
