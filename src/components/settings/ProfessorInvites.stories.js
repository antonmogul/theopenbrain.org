import ProfessorInvites from "./ProfessorInvites.vue";
export default {
  title: "Settings/Professor invitations",
  component: ProfessorInvites,
  parameters: {
    auth: { authenticated: true, role: "creator" },
    api: {
      "rpc/make_professor_invite": "fixture",
      "rpc/pending_professors": [
        {
          invite_id: "fixture",
          full_name: "Alex",
          email: "alex@example.test",
          institution: "Example University",
          note: "Faculty",
        },
      ],
    },
  },
};
export const Pending = {
  play: ({ canvasElement }) => canvasElement.querySelector("summary").click(),
};
