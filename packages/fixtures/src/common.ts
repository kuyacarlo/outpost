import type { CommonInfo } from "./types.js";

// Node identity shared by every console surface. [BRACKET] placeholders from
// the design stay visible until the owner fills them.
export const common: CommonInfo = {
  nodeName: "field-station-01",
  version: "0.4.2",
  kernelStatus: "idle",
  productName: "Outpost",
};

export const appName = "Outpost"; // working name — keep in one constant
