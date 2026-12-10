import { beforePhoneReview } from "./retina-phone-review.mjs";
// One opt-in for the shared legacy site template; no figure-specific colours.
// Kept in each authored upload, where widget presentation belongs.
export const PANE_GROUND_STYLE = `
<!-- Open Brain book (OPENBRAIN-106): the site theme shares its host pane ground. -->
<style>
html[data-ob-pane-ground].tob-site { --tob-stage: var(--ob-pane-ground) !important; }
html[data-ob-pane-ground].tob-site .tob-canvas { background: var(--ob-pane-ground) !important; }
</style>
`;
export const beforePaneGround = (html) =>
  beforePhoneReview(html).replace(PANE_GROUND_STYLE, "");
export const withPaneGround = (html) =>
  html.includes(PANE_GROUND_STYLE)
    ? html
    : html.replace("</head>", PANE_GROUND_STYLE + "</head>");
