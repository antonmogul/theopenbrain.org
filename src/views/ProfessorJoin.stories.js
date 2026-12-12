import ProfessorJoin from "./ProfessorJoin.vue";
export default {
  title: "Views/Professor invitation",
  component: ProfessorJoin,
  parameters: {
    auth: { authenticated: false },
    api: {
      signup_settings: [{ policy_version: "preview", min_signup_age: null }],
    },
  },
};
export const Signup = {};
export const ExistingSession = {
  parameters: { auth: { authenticated: true, role: "student" } },
};
