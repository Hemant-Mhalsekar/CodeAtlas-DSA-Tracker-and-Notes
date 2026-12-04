import { env } from "./env.js";
import { createApp } from "./app.js";
import { startJobs } from "./jobs/cron.js";

createApp().listen(env.PORT, () => {
  console.log(`CodeAtlas API listening on http://localhost:${env.PORT}`);
  startJobs();
});
