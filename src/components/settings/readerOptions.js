export const roles = [
  "Secondary-school student",
  "Undergraduate",
  "Graduate student",
  "Medical or health-professions student",
  "Teacher or professor",
  "Researcher",
  "Clinician",
  "Just curious",
];
export const contact = {
  chapters: "Email me when a new chapter is published",
  feedback:
    "I’m willing to give feedback on new chapters and features (short surveys)",
  interview: "I’d take part in a 20-minute interview or test session",
  news: "Occasional news about The Open Brain",
};
const regions = new Intl.DisplayNames(["en"], { type: "region" });
const countries =
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW"
    .split(" ")
    .map((code) => regions.of(code))
    .sort((a, b) => a.localeCompare(b));
export const fields = {
  programme: [
    "Programme or field (optional)",
    ["Neuroscience", "Psychology", "Medicine", "Biology", "CS/AI", "Other"],
  ],
  country: ["Country", countries],
  why: [
    "Why you’re here",
    [
      "A course set it",
      "Studying on my own",
      "Teaching with it",
      "Research",
      "Curiosity",
    ],
  ],
  source: [
    "How you heard of the book (optional)",
    ["A teacher", "McGill/MNI", "A colleague", "Search", "Social", "Other"],
  ],
};
