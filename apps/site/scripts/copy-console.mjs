import { copyFile, cp, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const consoleDist = fileURLToPath(new URL("../../console/dist/", import.meta.url));
const siteDist = fileURLToPath(new URL("../dist/", import.meta.url));
const appDist = fileURLToPath(new URL("../dist/app/", import.meta.url));

await rm(appDist, { recursive: true, force: true });
await cp(consoleDist, appDist, { recursive: true });
await copyFile(`${appDist}/mockServiceWorker.js`, `${siteDist}/mockServiceWorker.js`);
