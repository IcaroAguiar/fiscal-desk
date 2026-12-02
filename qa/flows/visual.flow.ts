import type { E2eStep } from "../../scripts/e2e-all";

export default [
  {
    name: "visual-ui-responsive-states",
    command: "pnpm",
    args: ["smoke:visual"],
    validates: [
      "responsive renderer states",
      "desktop/tablet/mobile overflow checks",
      "button clipping and overlap checks",
    ],
  },
] satisfies E2eStep[];
