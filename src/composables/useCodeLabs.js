/**
 * Code Labs Composable - Manages Python code lab state and execution
 * Phase 7: Interactive Python Code Labs
 */

import { ref, computed } from "vue";
import { useAuth } from "./useAuth";
import { authedRequest as supabaseRest } from "@/services/api/client";
import { couldntLoad } from "./withAsyncState";

// What the lab page and the reader's lab panel say when a lab doesn't open
// (OPENBRAIN-73). The server's reply is for the console.
export const LAB_MISSING_MESSAGE =
  "This lab isn't available. It may have been removed, or it isn't open to students yet.";
export const LAB_LOAD_MESSAGE = couldntLoad("this lab");

export function useCodeLabs() {
  const labs = ref([]);
  const currentLab = ref(null);
  const userCode = ref("");
  const executionResult = ref(null);
  const loading = ref(false);
  const executing = ref(false);
  const error = ref(null);
  // Why loadLab() failed: "missing" | "network" | null.
  const loadFailure = ref(null);
  const submissions = ref([]);

  const { user } = useAuth();

  /**
   * Fetch all labs for a module
   */
  async function fetchLabs(moduleId) {
    if (!moduleId) {
      labs.value = [];
      return;
    }

    try {
      loading.value = true;
      error.value = null;

      const data = await supabaseRest(
        `code_labs?module_id=eq.${moduleId}&select=*&order=order_index.asc`
      );

      labs.value = data || [];
    } catch (e) {
      console.error("useCodeLabs: Error fetching labs:", e);
      error.value = couldntLoad("the labs");
      labs.value = [];
    } finally {
      loading.value = false;
    }
  }

  /**
   * Load a specific lab by ID
   */
  async function loadLab(labId) {
    if (!labId) {
      currentLab.value = null;
      return;
    }

    try {
      loading.value = true;
      error.value = null;
      loadFailure.value = null;

      const data = await supabaseRest(`code_labs?id=eq.${labId}&select=*`);

      if (!data || data.length === 0) {
        loadFailure.value = "missing";
        throw new Error("Lab not found");
      }

      currentLab.value = data[0];
      userCode.value = currentLab.value.starter_code || "";
      executionResult.value = null;

      // Load latest submission if user is logged in
      if (user.value) {
        await loadLatestSubmission(labId);
      }
    } catch (e) {
      console.error("useCodeLabs: Error loading lab:", e);
      // "missing": no such lab for this reader. "network": the request
      // failed, so the page offers to try again.
      loadFailure.value = loadFailure.value || "network";
      error.value =
        loadFailure.value === "missing"
          ? LAB_MISSING_MESSAGE
          : LAB_LOAD_MESSAGE;
    } finally {
      loading.value = false;
    }
  }

  /**
   * Load the user's most recent submission for a lab
   */
  async function loadLatestSubmission(labId) {
    if (!user.value || !labId) return;

    try {
      const data = await supabaseRest(
        `code_submissions?lab_id=eq.${labId}&user_id=eq.${user.value.id}&select=*&order=created_at.desc&limit=1`
      );

      if (data && data.length > 0) {
        // Restore user's saved code
        userCode.value = data[0].code;
      }
    } catch (e) {
      console.error("useCodeLabs: Error loading latest submission:", e);
      // Don't set error - this is a non-critical failure
    }
  }

  /**
   * Execute the current user code
   */
  async function executeCode() {
    if (!currentLab.value || !userCode.value.trim()) {
      return;
    }

    try {
      executing.value = true;
      error.value = null;

      // Dynamic import to avoid loading Pyodide until needed
      const { runPython } = await import("@/services/pythonRunner");

      const testCases = currentLab.value.test_cases || [];
      const result = await runPython(userCode.value, testCases);

      executionResult.value = result;

      // Save submission if user is logged in
      if (user.value) {
        await saveSubmission(result);
      }
    } catch (e) {
      console.error("useCodeLabs: Error executing code:", e);
      executionResult.value = {
        output: "",
        error: e.message,
        plots: [],
        testResults: [],
        passed: false,
      };
    } finally {
      executing.value = false;
    }
  }

  /**
   * Save a code submission to the database
   */
  async function saveSubmission(result) {
    if (!user.value || !currentLab.value) return;

    try {
      const score = calculateScore(result.testResults);

      const submissionData = await supabaseRest("code_submissions", {
        method: "POST",
        headers: {
          Prefer: "return=representation",
        },
        body: JSON.stringify({
          lab_id: currentLab.value.id,
          user_id: user.value.id,
          code: userCode.value,
          output: result.output || null,
          error_message: result.error || null,
          test_results: result.testResults || [],
          passed: result.passed,
          score: score,
        }),
      });

      const newSubmission = Array.isArray(submissionData)
        ? submissionData[0]
        : submissionData;

      submissions.value.unshift(newSubmission);
    } catch (e) {
      console.error("useCodeLabs: Error saving submission:", e);
      // Don't set error - this is a non-critical failure
    }
  }

  /**
   * Calculate score based on test results
   */
  function calculateScore(testResults) {
    if (!testResults || testResults.length === 0) {
      return 100; // No tests = full score
    }

    const passedCount = testResults.filter((t) => t.passed).length;
    return Math.round((passedCount / testResults.length) * 100);
  }

  /**
   * Fetch submission history for a lab
   */
  async function fetchSubmissions(labId) {
    if (!user.value || !labId) {
      submissions.value = [];
      return;
    }

    try {
      const data = await supabaseRest(
        `code_submissions?lab_id=eq.${labId}&user_id=eq.${user.value.id}&select=*&order=created_at.desc&limit=10`
      );

      submissions.value = data || [];
    } catch (e) {
      console.error("useCodeLabs: Error fetching submissions:", e);
      submissions.value = [];
    }
  }

  /**
   * Reset code to starter code
   */
  async function resetCode() {
    if (!currentLab.value) return;

    userCode.value = currentLab.value.starter_code || "";
    executionResult.value = null;

    // Reset Pyodide environment
    try {
      const { resetPyodide } = await import("@/services/pythonRunner");
      await resetPyodide();
    } catch (e) {
      console.error("useCodeLabs: Error resetting Pyodide:", e);
    }
  }

  /**
   * Get the solution code if allowed
   */
  function showSolution() {
    if (!currentLab.value) return null;
    if (currentLab.value.show_solution) {
      return currentLab.value.solution_code;
    }
    return null;
  }

  // Computed properties
  const hasTestCases = computed(() => currentLab.value?.test_cases?.length > 0);

  const passedAllTests = computed(() => executionResult.value?.passed === true);

  const bestScore = computed(() => {
    if (!submissions.value || submissions.value.length === 0) {
      return null;
    }
    return Math.max(...submissions.value.map((s) => s.score || 0));
  });

  return {
    // State
    labs,
    currentLab,
    userCode,
    executionResult,
    loading,
    executing,
    error,
    loadFailure,
    submissions,

    // Computed
    hasTestCases,
    passedAllTests,
    bestScore,

    // Methods
    fetchLabs,
    loadLab,
    loadLatestSubmission,
    executeCode,
    saveSubmission,
    fetchSubmissions,
    resetCode,
    showSolution,
    calculateScore,
  };
}
