const STORAGE_KEY = "contractionTrackerState";

const clone = typeof structuredClone === "function"
  ? structuredClone
  : (value) => JSON.parse(JSON.stringify(value));

export const DEFAULT_STATE = {
  contractions: [],
  currentStart: null,
  settings: {
    guideline: "5-1-1",
    highRisk: false,
    waterBroke: false,
    urgentSymptoms: false
  }
};

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return clone(DEFAULT_STATE);
    }
    const parsed = JSON.parse(raw);
    return mergeState(parsed);
  } catch (error) {
    console.warn("Failed to load state", error);
    return clone(DEFAULT_STATE);
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    console.warn("Failed to save state", error);
  }
}

export function clearState() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    console.warn("Failed to clear state", error);
  }
}

function mergeState(saved) {
  const merged = clone(DEFAULT_STATE);
  if (saved && typeof saved === "object") {
    if (Array.isArray(saved.contractions)) {
      merged.contractions = saved.contractions;
    }
    if (typeof saved.currentStart === "number") {
      merged.currentStart = saved.currentStart;
    }
    if (saved.settings && typeof saved.settings === "object") {
      merged.settings = {
        ...merged.settings,
        ...saved.settings
      };
    }
  }
  return merged;
}
