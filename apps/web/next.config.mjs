import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

initOpenNextCloudflareForDev();

export default {
  allowedDevOrigins: ["10.100.0.105"],
  transpilePackages: ["@threadtracker/core", "@threadtracker/db"],
};
