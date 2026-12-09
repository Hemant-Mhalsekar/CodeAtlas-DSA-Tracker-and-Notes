// Must load before Prism: stops it from auto-highlighting code blocks on the pages we run on
// (LeetCode's own code samples), so it only touches what we pass it.
(globalThis as unknown as { Prism?: object }).Prism = { manual: true, disableWorkerMessageHandler: true };
export {};
