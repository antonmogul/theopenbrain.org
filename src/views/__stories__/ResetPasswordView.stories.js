/*
 * Views/Student/ResetPasswordView — where a password reset link ends
 * (/reset-password, OPENBRAIN-67).
 *
 * No props: the page reads the link's result from the route's hash. Saving
 * in the story goes to the Storybook fetch double and is refused, which
 * shows the "didn't save" line.
 */
import ViewStoryShell from "@/stories/ViewStoryShell.vue";
import ResetPasswordView from "../ResetPasswordView.vue";

const story = (path) => ({
  render: () => ({
    components: { ResetPasswordView, ViewStoryShell },
    template: `<ViewStoryShell label="ResetPasswordView" path="${path}"><ResetPasswordView /></ViewStoryShell>`,
  }),
});

export default {
  title: "Views/Student/ResetPasswordView",
  component: ResetPasswordView,
  parameters: { layout: "fullscreen", auth: { authenticated: false } },
};

/** A fresh link: the form for the new password. */
export const Default = story(
  "/reset-password#access_token=story&refresh_token=story&expires_in=3600&type=recovery"
);

/** A link that was used already or is over an hour old. */
export const LinkExpired = story(
  "/reset-password#error=access_denied&error_code=otp_expired"
);

/** The page opened with no link at all. */
export const NoLink = story("/reset-password");
