// Historical SQL tests replay the upload before the separate phone review.
export const beforePhoneReview = (html) =>
  html.replace(
    /\n<!-- Open Brain book \(OPENBRAIN-209\):[\s\S]*?<!-- End OPENBRAIN-209 -->\n/,
    ""
  );
