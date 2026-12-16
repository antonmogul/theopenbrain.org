import ReaderSetup from "./ReaderSetup.vue";
export default {
  title: "Settings/Reader setup",
  component: ReaderSetup,
  parameters: {
    api: {
      signup_settings: [{ policy_version: "preview", min_signup_age: null }],
    },
  },
};
export const Studies = { args: { start: true } };
export const Settings = { args: { settings: true } };
