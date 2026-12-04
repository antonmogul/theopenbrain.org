import { describe, it, expect, beforeEach, vi } from "vitest";

// Mock the API client boundary so the composable's network calls are
// deterministic. authedRequest is the single function all dashboard composables
// use; we control its resolved value per test.
vi.mock("@/services/api/client", () => ({
  authedRequest: vi.fn(),
}));

import { authedRequest } from "@/services/api/client";
import {
  addedToCourseMessage,
  useProfessorLibrary,
} from "@/composables/useProfessorLibrary";

describe("useProfessorLibrary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("fetchModules loads the published module catalog", async () => {
    authedRequest.mockResolvedValueOnce([{ id: "m1", title: "Module A" }]);
    const { modules, modulesLoading, fetchModules } = useProfessorLibrary();
    expect(modulesLoading.value).toBe(false);

    await fetchModules();

    expect(modules.value).toHaveLength(1);
    expect(modules.value[0].title).toBe("Module A");
    expect(modulesLoading.value).toBe(false);
    expect(authedRequest.mock.calls[0][0]).toContain("status=eq.published");
  });

  it("fetchModules sets modulesError on failure and resets loading", async () => {
    authedRequest.mockRejectedValueOnce(new Error("boom"));
    const { modulesError, modulesLoading, fetchModules } =
      useProfessorLibrary();

    await fetchModules();

    expect(modulesError.value).toMatch(/^We couldn't load /);
    expect(modulesLoading.value).toBe(false);
  });

  it("fetchModuleSections loads sections for a module", async () => {
    authedRequest.mockResolvedValueOnce([{ id: "s1", title: "Sec" }]);
    const { moduleSections, fetchModuleSections } = useProfessorLibrary();

    await fetchModuleSections("m1");

    expect(moduleSections.value).toHaveLength(1);
    expect(authedRequest.mock.calls[0][0]).toBe(
      "sections?module_id=eq.m1&select=id,title,slug,order_index&order=order_index.asc"
    );
  });

  it("toggleModuleExpand expands+fetches, then collapses+clears", async () => {
    authedRequest.mockResolvedValue([{ id: "s1" }]);
    const { expandedModuleId, moduleSections, toggleModuleExpand } =
      useProfessorLibrary();

    toggleModuleExpand("m1");
    expect(expandedModuleId.value).toBe("m1");
    // wait for the fetch kicked off inside toggle
    await Promise.resolve();
    await Promise.resolve();

    toggleModuleExpand("m1");
    expect(expandedModuleId.value).toBe(null);
    expect(moduleSections.value).toEqual([]);
  });

  it("toggleModuleSelection adds then removes a module id", () => {
    const { selectedModules, toggleModuleSelection } = useProfessorLibrary();

    toggleModuleSelection("m1");
    expect(selectedModules.value).toEqual(["m1"]);

    toggleModuleSelection("m1");
    expect(selectedModules.value).toEqual([]);
  });

  describe("addModulesToCourse (OPENBRAIN-73)", () => {
    const conflict = () =>
      Object.assign(new Error("API Error 409"), {
        status: 409,
        response:
          '{"code":"23505","message":"duplicate key value violates unique constraint \\"course_modules_course_id_module_id_key\\""}',
      });
    const posts = () =>
      authedRequest.mock.calls.filter(
        (c) => c[0] === "course_modules" && c[1]?.method === "POST"
      );
    const library = (refetch) => {
      const lib = useProfessorLibrary(refetch);
      lib.modules.value = [
        { id: "mA", title: "History" },
        { id: "mB", title: "The Retina" },
        { id: "mC", title: "Attention" },
      ];
      return lib;
    };
    let alert;
    beforeEach(() => {
      alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    });

    it("asks for a chapter, in the page, when nothing is ticked", async () => {
      const { addModulesToCourse, libraryNotice } = library();

      expect(await addModulesToCourse("c1", "NEUR 101")).toBe(false);

      expect(libraryNotice.value).toBe("Tick at least one chapter to add.");
      expect(authedRequest).not.toHaveBeenCalled();
      expect(alert).not.toHaveBeenCalled();
    });

    it("asks for a course when there is none to add to", async () => {
      const { selectedModules, addModulesToCourse, libraryNotice } = library();
      selectedModules.value = ["mA"];

      expect(await addModulesToCourse(undefined)).toBe(false);

      expect(libraryNotice.value).toBe("Choose the course to add them to.");
      expect(authedRequest).not.toHaveBeenCalled();
    });

    it("POSTs each ticked chapter with incrementing order, refetches courses and says what it added", async () => {
      authedRequest.mockImplementation((endpoint) => {
        if (endpoint.startsWith("course_modules?course_id=eq.c1")) {
          // existing chapters: highest order_index is 2 → next starts at 3
          return Promise.resolve([{ module_id: "mZ", order_index: 2 }]);
        }
        return Promise.resolve([]);
      });
      const refetchCourses = vi.fn().mockResolvedValue();
      const { selectedModules, addModulesToCourse, libraryDone } =
        library(refetchCourses);
      selectedModules.value = ["mA", "mB"];

      expect(await addModulesToCourse("c1", "NEUR 101")).toBe(true);

      expect(posts()).toHaveLength(2);
      expect(JSON.parse(posts()[0][1].body).order_index).toBe(3);
      expect(JSON.parse(posts()[1][1].body).order_index).toBe(4);
      expect(JSON.parse(posts()[0][1].body).module_id).toBe("mA");
      // selection cleared and courses refreshed
      expect(selectedModules.value).toEqual([]);
      expect(refetchCourses).toHaveBeenCalledOnce();
      expect(libraryDone.value).toBe(
        "Added “History” and “The Retina” to “NEUR 101”."
      );
      expect(alert).not.toHaveBeenCalled();
    });

    it("skips a chapter that is already in the course and names it, with no 409", async () => {
      authedRequest.mockImplementation((endpoint) =>
        Promise.resolve(
          endpoint.startsWith("course_modules?course_id=eq.c1")
            ? [{ module_id: "mB", order_index: 0 }]
            : []
        )
      );
      const {
        selectedModules,
        addModulesToCourse,
        libraryDone,
        libraryNotice,
      } = library();
      selectedModules.value = ["mA", "mB"];

      expect(await addModulesToCourse("c1", "NEUR 101")).toBe(true);

      // Only the new chapter is sent.
      expect(posts().map((c) => JSON.parse(c[1].body).module_id)).toEqual([
        "mA",
      ]);
      expect(libraryDone.value).toBe(
        "Added “History” to “NEUR 101”. “The Retina” was already in it."
      );
      expect(libraryNotice.value).toBe("");
    });

    it("says so, and sends nothing, when every ticked chapter is already there", async () => {
      authedRequest.mockResolvedValue([
        { module_id: "mA", order_index: 1 },
        { module_id: "mB", order_index: 0 },
      ]);
      const refetchCourses = vi.fn().mockResolvedValue();
      const { selectedModules, addModulesToCourse, libraryDone } =
        library(refetchCourses);
      selectedModules.value = ["mB"];

      expect(await addModulesToCourse("c1", "NEUR 101")).toBe(true);

      expect(posts()).toHaveLength(0);
      expect(libraryDone.value).toBe("“The Retina” was already in “NEUR 101”.");
      expect(refetchCourses).not.toHaveBeenCalled();
    });

    it("reads a 409 from the database as already there, and carries on with the rest", async () => {
      authedRequest.mockImplementation((endpoint, options) => {
        if (options?.method === "POST")
          return JSON.parse(options.body).module_id === "mA"
            ? Promise.reject(conflict())
            : Promise.resolve([]);
        return Promise.resolve([]);
      });
      const {
        selectedModules,
        addModulesToCourse,
        libraryDone,
        libraryNotice,
      } = library();
      selectedModules.value = ["mA", "mB"];

      expect(await addModulesToCourse("c1", "NEUR 101")).toBe(true);

      expect(libraryDone.value).toBe(
        "Added “The Retina” to “NEUR 101”. “History” was already in it."
      );
      expect(libraryNotice.value).not.toMatch(/409/);
      // The chapter after the refused one keeps the order it would have had.
      expect(JSON.parse(posts()[1][1].body).order_index).toBe(0);
      expect(alert).not.toHaveBeenCalled();
    });

    it("stops on a real failure, keeps what was not added ticked, and says how far it got", async () => {
      authedRequest.mockImplementation((endpoint, options) => {
        if (options?.method === "POST")
          return JSON.parse(options.body).module_id === "mB"
            ? Promise.reject(
                Object.assign(new Error('API Error 500: {"message":"x"}'), {
                  status: 500,
                  response: '{"message":"x"}',
                })
              )
            : Promise.resolve([]);
        return Promise.resolve([]);
      });
      const refetchCourses = vi.fn().mockResolvedValue();
      const {
        selectedModules,
        addModulesToCourse,
        libraryNotice,
        libraryDone,
      } = library(refetchCourses);
      selectedModules.value = ["mA", "mB", "mC"];

      expect(await addModulesToCourse("c1", "NEUR 101")).toBe(false);

      expect(libraryNotice.value).toBe(
        "1 chapter added, then it stopped. The rest are still ticked. Try again."
      );
      expect(libraryNotice.value).not.toMatch(/API Error|500/);
      expect(libraryDone.value).toBe("");
      expect(selectedModules.value).toEqual(["mB", "mC"]);
      expect(refetchCourses).toHaveBeenCalledOnce();
    });

    it("says the database didn't allow it when the write is refused", async () => {
      authedRequest.mockImplementation((endpoint, options) =>
        options?.method === "POST"
          ? Promise.reject(
              Object.assign(new Error("API Error 403"), {
                status: 403,
                response:
                  '{"code":"42501","message":"new row violates row-level security policy"}',
              })
            )
          : Promise.resolve([])
      );
      const { selectedModules, addModulesToCourse, libraryNotice } = library();
      selectedModules.value = ["mA"];

      await addModulesToCourse("c1", "NEUR 101");

      expect(libraryNotice.value).toBe(
        "The chapters weren't added. The database didn't allow it. Check you are still signed in as this course's professor."
      );
      expect(selectedModules.value).toEqual(["mA"]);
    });
  });

  describe("what the library says after adding", () => {
    it("names one or two chapters and counts more", () => {
      expect(addedToCourseMessage(["History"], [], "NEUR 101")).toBe(
        "Added “History” to “NEUR 101”."
      );
      expect(addedToCourseMessage(["A", "B", "C"], [], "NEUR 101")).toBe(
        "Added 3 chapters to “NEUR 101”."
      );
      expect(addedToCourseMessage([], ["A", "B"], "NEUR 101")).toBe(
        "“A” and “B” were already in “NEUR 101”."
      );
      expect(addedToCourseMessage(["A"], ["B", "C", "D"], "")).toBe(
        "Added “A” to the course. 3 chapters were already in it."
      );
    });
  });
});
