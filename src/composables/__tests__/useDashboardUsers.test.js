import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("@/services/api/client", () => ({ authedRequest: vi.fn() }));
import { authedRequest } from "@/services/api/client";
import {
  searchFilter,
  useDashboardUsers,
} from "@/composables/useDashboardUsers";

describe("useDashboardUsers", () => {
  beforeEach(() => vi.clearAllMocks());

  it("fetchUsers populates users, count, and role breakdown", async () => {
    authedRequest.mockImplementation((endpoint) => {
      if (endpoint.startsWith("profiles?select=*")) {
        return Promise.resolve([{ id: "u1", role: "student" }]);
      }
      if (
        endpoint.startsWith("profiles?select=id,role") &&
        endpoint.endsWith("offset=0")
      ) {
        return Promise.resolve([
          { role: "creator" },
          { role: "student" },
          { role: "student" },
        ]);
      }
      return Promise.resolve([]);
    });
    const { users, usersTotalCount, userRoleBreakdown, fetchUsers } =
      useDashboardUsers();
    await fetchUsers();
    expect(users.value).toHaveLength(1);
    expect(usersTotalCount.value).toBe(3);
    expect(userRoleBreakdown.value).toEqual({
      creators: 1,
      professors: 0,
      students: 2,
    });
  });

  it("cannot replace a newer role search with stale results or counts", async () => {
    let finish;
    const next = [{ id: "s1", role: "student" }];
    authedRequest
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        })
      )
      .mockImplementation(async (endpoint) =>
        endpoint.endsWith("offset=1") ? [] : next
      );
    const {
      fetchUsers,
      usersSearch,
      users,
      usersTotalCount,
      userRoleBreakdown,
    } = useDashboardUsers();
    const first = fetchUsers();
    usersSearch.value = "Alex";
    await fetchUsers();
    finish([{ id: "c1", role: "creator" }]);
    await first;
    expect(users.value).toEqual(next);
    expect(usersTotalCount.value).toBe(1);
    expect(userRoleBreakdown.value).toEqual({
      students: 1,
      creators: 0,
      professors: 0,
    });
  });

  it("pages the role totals without requesting profile details on the overview", async () => {
    authedRequest
      .mockResolvedValueOnce([{ id: "u1", role: "creator" }])
      .mockResolvedValueOnce([{ id: "u2", role: "professor" }])
      .mockResolvedValueOnce([]);
    const { fetchUsers, userRoleBreakdown } = useDashboardUsers();
    await fetchUsers({ totalsOnly: true });
    expect(
      authedRequest.mock.calls.every(([q]) =>
        q.startsWith("profiles?select=id,role&")
      )
    ).toBe(true);
    expect(userRoleBreakdown.value).toEqual({
      students: 0,
      creators: 1,
      professors: 1,
    });
  });

  it("usersTotalPages computes from count / perPage", () => {
    const { usersTotalCount, usersTotalPages } = useDashboardUsers();
    usersTotalCount.value = 45; // perPage 20
    expect(usersTotalPages.value).toBe(3);
  });

  it("nextUsersPage advances only within bounds", () => {
    authedRequest.mockResolvedValue([]);
    const { usersPage, usersTotalCount, nextUsersPage } = useDashboardUsers();
    usersTotalCount.value = 60; // 3 pages
    nextUsersPage();
    expect(usersPage.value).toBe(2);
  });

  it("prevUsersPage does not go below page 1", () => {
    const { usersPage, prevUsersPage } = useDashboardUsers();
    expect(usersPage.value).toBe(1);
    prevUsersPage();
    expect(usersPage.value).toBe(1);
  });

  it("updateUserRole PATCHes role then refetches", async () => {
    authedRequest.mockImplementation((endpoint, opts) =>
      Promise.resolve(
        opts?.method === "PATCH" ? [{ id: "u1", role: "professor" }] : []
      )
    );
    const { selectedUser, updateUserRole } = useDashboardUsers();
    selectedUser.value = { id: "u1", role: "student" };
    await updateUserRole("u1", "professor");
    expect(authedRequest).toHaveBeenCalledWith("profiles?id=eq.u1", {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ role: "professor" }),
    });
    expect(selectedUser.value.role).toBe("professor");
  });

  it("treats a 0-row update (RLS refused it) as a failure", async () => {
    authedRequest.mockResolvedValue([]);
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { selectedUser, usersNotice, updateUserRole } = useDashboardUsers();
    selectedUser.value = { id: "u1", role: "student" };
    await updateUserRole("u1", "creator");
    expect(selectedUser.value.role).toBe("student");
    // Said on the page, not in a browser box (OPENBRAIN-67).
    expect(usersNotice.value).toContain("didn't allow it");
    expect(alert).not.toHaveBeenCalled();
    alert.mockRestore();
    error.mockRestore();
  });

  // OPENBRAIN-67: "Byron, Ada" in the search box broke the list, because a
  // comma or bracket in a bare value is PostgREST syntax.
  it("quotes the search text so punctuation is taken literally", () => {
    expect(searchFilter("")).toBe("");
    expect(searchFilter("   ")).toBe("");
    const filter = searchFilter("Byron, (Ada)");
    expect(decodeURIComponent(filter)).toBe(
      '&or=(full_name.ilike."*Byron, (Ada)*",email.ilike."*Byron, (Ada)*")'
    );
    // The comma is encoded and the brackets sit inside the quotes.
    expect(filter).toContain("%22*Byron%2C%20(Ada)*%22");
    expect(decodeURIComponent(searchFilter('a"b\\c'))).toContain(
      '"*a\\"b\\\\c*"'
    );
  });

  it("searches the list and its page count alike, in plain words on failure", async () => {
    authedRequest.mockResolvedValue([]);
    const { usersSearch, usersError, fetchUsers } = useDashboardUsers();
    usersSearch.value = "ada";
    await fetchUsers();
    const [list, count] = authedRequest.mock.calls.map((c) => c[0]);
    expect(list).toContain(searchFilter("ada"));
    expect(count).toContain(searchFilter("ada"));

    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    authedRequest.mockRejectedValue(
      new Error('API Error 500: {"message":"x"}')
    );
    await fetchUsers();
    expect(usersError.value).toBe(
      "We couldn't load the users. Check your connection and try again."
    );
    error.mockRestore();
  });
});
