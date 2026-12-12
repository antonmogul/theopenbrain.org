import CreatorReaders from "./CreatorReaders.vue";
export default {
  title: "Settings/Creator readers",
  component: CreatorReaders,
  parameters: {
    api: {
      signup_settings: [{ policy_version: "preview", min_signup_age: null }],
      "rpc/reader_report": {
        counts: [{ field: "Role", answer: "Undergraduate", total: 4 }],
        contacts: [],
      },
    },
  },
};
export const Report = {};
