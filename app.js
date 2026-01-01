import { loadState, saveState, clearState, DEFAULT_STATE } from "./storage.js";
import { computeGuidance } from "./guidance.js";
import { renderCharts } from "./charts.js";

const MIN_DURATION_SECONDS = 5;
const MAX_RECENT = 50;

const elements = {
  liveTimer: document.getElementById("liveTimer"),
  timerStatus: document.getElementById("timerStatus"),
  primaryButton: document.getElementById("primaryButton"),
  cancelButton: document.getElementById("cancelButton"),
  summaryCards: document.getElementById("summaryCards"),
  guidanceStatus: document.getElementById("guidanceStatus"),
  guidanceDetail: document.getElementById("guidanceDetail"),
  guidanceReasons: document.getElementById("guidanceReasons"),
  list: document.getElementById("contractionsList"),
  rangeSelect: document.getElementById("rangeSelect"),
  durationChart: document.getElementById("durationChart"),
  intervalChart: document.getElementById("intervalChart"),
  histogramChart: document.getElementById("histogramChart"),
  guidelineSelect: document.getElementById("guidelineSelect"),
  highRiskToggle: document.getElementById("highRiskToggle"),
  waterBrokeToggle: document.getElementById("waterBrokeToggle"),
  urgentToggle: document.getElementById("urgentToggle"),
  settingsModal: document.getElementById("settingsModal"),
  openSettings: document.getElementById("openSettings"),
  openSettingsInline: document.getElementById("openSettingsInline"),
  closeSettings: document.getElementById("closeSettings"),
  exportJson: document.getElementById("exportJson"),
  exportCsv: document.getElementById("exportCsv"),
  resetSession: document.getElementById("resetSession")
};

let state = loadState();
let timerInterval = null;

function init() {
  bindEvents();
  syncSettingsToForm();
  updateTimerUI();
  updateAll();
  if (state.currentStart) {
    startLiveTimer();
  }
  registerServiceWorker();
}

function bindEvents() {
  elements.primaryButton.addEventListener("click", handlePrimary);
  elements.cancelButton.addEventListener("click", cancelCurrent);
  elements.resetSession.addEventListener("click", resetSession);
  elements.exportJson.addEventListener("click", () => exportSession("json"));
  elements.exportCsv.addEventListener("click", () => exportSession("csv"));
  elements.openSettings.addEventListener("click", openSettings);
  elements.openSettingsInline.addEventListener("click", openSettings);
  elements.closeSettings.addEventListener("click", closeSettings);
  elements.settingsModal.addEventListener("click", (event) => {
    if (event.target === elements.settingsModal) {
      closeSettings();
    }
  });

  elements.guidelineSelect.addEventListener("change", updateSettingsFromForm);
  elements.highRiskToggle.addEventListener("change", updateSettingsFromForm);
  elements.waterBrokeToggle.addEventListener("change", updateSettingsFromForm);
  elements.urgentToggle.addEventListener("change", updateSettingsFromForm);
  elements.rangeSelect.addEventListener("change", updateCharts);

  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => switchTab(tab.dataset.tab));
  });

  elements.list.addEventListener("input", handleListInput);
  elements.list.addEventListener("click", handleListClick);

  window.addEventListener("resize", debounce(updateCharts, 150));
}

function handlePrimary() {
  if (state.currentStart) {
    endContraction();
  } else {
    startContraction();
  }
}

function startContraction() {
  state.currentStart = Date.now();
  saveState(state);
  startLiveTimer();
  updateTimerUI();
}

function endContraction() {
  const endTime = Date.now();
  const durationSeconds = Math.round((endTime - state.currentStart) / 1000);

  if (durationSeconds < MIN_DURATION_SECONDS) {
    const keep = window.confirm(
      `This contraction lasted ${durationSeconds} seconds. Save anyway?`
    );
    if (!keep) {
      state.currentStart = null;
      saveState(state);
      stopLiveTimer();
      updateTimerUI();
      return;
    }
  }

  const contraction = {
    id: createId(),
    startTimestamp: state.currentStart,
    endTimestamp: endTime,
    durationSeconds,
    intensity: null,
    note: ""
  };

  state.contractions.push(contraction);
  state.currentStart = null;
  state.contractions = state.contractions.slice(-MAX_RECENT);
  saveState(state);

  stopLiveTimer();
  updateTimerUI();
  updateAll();
}

function cancelCurrent() {
  const confirmCancel = window.confirm("Cancel the current contraction without saving?");
  if (!confirmCancel) {
    return;
  }
  state.currentStart = null;
  saveState(state);
  stopLiveTimer();
  updateTimerUI();
}

function updateTimerUI() {
  const running = Boolean(state.currentStart);
  elements.primaryButton.textContent = running ? "End Contraction" : "Start Contraction";
  elements.primaryButton.setAttribute("aria-pressed", running ? "true" : "false");
  elements.cancelButton.classList.toggle("hidden", !running);
  elements.timerStatus.textContent = running ? "Timing..." : "Not timing";

  if (!running) {
    updateLiveTimer(0);
  }
}

function startLiveTimer() {
  stopLiveTimer();
  timerInterval = window.setInterval(() => {
    if (!state.currentStart) {
      return;
    }
    const elapsed = Math.floor((Date.now() - state.currentStart) / 1000);
    updateLiveTimer(elapsed);
  }, 250);
}

function stopLiveTimer() {
  if (timerInterval) {
    window.clearInterval(timerInterval);
    timerInterval = null;
  }
}

function updateLiveTimer(elapsedSeconds) {
  elements.liveTimer.textContent = formatDuration(elapsedSeconds);
}

function updateAll() {
  renderSummary();
  renderGuidance();
  renderContractions();
  updateCharts();
}

function renderSummary() {
  const sorted = getSortedContractions(state.contractions);
  const durations = sorted.map((c) => c.durationSeconds);
  const intervals = getIntervals(sorted);

  const lastDuration = durations[durations.length - 1];
  const cards = [
    { title: "Last Duration", value: formatSeconds(lastDuration) },
    { title: "Avg Duration (3)", value: formatSeconds(averageTail(durations, 3)) },
    { title: "Avg Duration (5)", value: formatSeconds(averageTail(durations, 5)) },
    { title: "Avg Duration (10)", value: formatSeconds(averageTail(durations, 10)) },
    { title: "Avg Frequency (3)", value: formatMinutes(averageTail(intervals, 3)) },
    { title: "Avg Frequency (5)", value: formatMinutes(averageTail(intervals, 5)) },
    { title: "Avg Frequency (10)", value: formatMinutes(averageTail(intervals, 10)) },
    { title: "Duration Trend", value: durationTrend(durations) },
    { title: "Frequency Trend", value: frequencyTrend(intervals) }
  ];

  elements.summaryCards.innerHTML = cards
    .map(
      (card) => `
        <div class="card">
          <h3>${card.title}</h3>
          <div class="value">${card.value}</div>
        </div>
      `
    )
    .join("");
}

function renderGuidance() {
  const guidance = computeGuidance(state.contractions, state.settings);
  elements.guidanceStatus.textContent = guidance.status;
  elements.guidanceDetail.textContent = guidance.detail;
  elements.guidanceStatus.classList.remove("good", "alert");
  if (guidance.level === "good") {
    elements.guidanceStatus.classList.add("good");
  }
  if (guidance.level === "alert") {
    elements.guidanceStatus.classList.add("alert");
  }

  elements.guidanceReasons.innerHTML = guidance.reasons
    .map((reason) => `<li>${reason}</li>`)
    .join("");
}

function renderContractions() {
  const sortedDesc = [...state.contractions].sort(
    (a, b) => b.startTimestamp - a.startTimestamp
  );
  const intervalLookup = buildIntervalLookup(state.contractions);

  if (sortedDesc.length === 0) {
    elements.list.innerHTML = `<div class="card">No contractions logged yet.</div>`;
    return;
  }

  elements.list.innerHTML = sortedDesc
    .map((contraction) => {
      const interval = intervalLookup.get(contraction.id);
      const intensityText =
        contraction.intensity === null ? "Not set" : `Level ${contraction.intensity}`;
      const intensityValue = contraction.intensity === null ? 3 : contraction.intensity;
      return `
      <div class="list-item" data-id="${contraction.id}">
        <div class="item-header">
          <div>
            <div class="item-time">${formatDateTime(contraction.startTimestamp)}</div>
            <div class="item-sub">
              Duration ${formatSecondsRaw(contraction.durationSeconds)}
              <span> | Interval ${formatMinutesRaw(interval)}</span>
            </div>
          </div>
          <button class="ghost danger" type="button" data-action="delete" data-id="${contraction.id}">
            Delete
          </button>
        </div>
        <div class="item-controls">
          <label for="intensity-${contraction.id}">Intensity (1-5, optional)</label>
          <input
            type="range"
            id="intensity-${contraction.id}"
            min="1"
            max="5"
            step="1"
            value="${intensityValue}"
            data-field="intensity"
            data-id="${contraction.id}"
          />
          <div class="item-sub" data-role="intensity-value" data-id="${contraction.id}">${intensityText}</div>
          <button class="link-button" type="button" data-action="clear-intensity" data-id="${contraction.id}">
            Clear intensity
          </button>
        </div>
        <label class="note-label">
          Notes
          <textarea
            rows="2"
            placeholder="Add note..."
            data-field="note"
            data-id="${contraction.id}"
          >${escapeHtml(contraction.note)}</textarea>
        </label>
      </div>
      `;
    })
    .join("");
}

function handleListInput(event) {
  const target = event.target;
  const id = target.dataset.id;
  const field = target.dataset.field;
  if (!id || !field) {
    return;
  }

  const entry = state.contractions.find((c) => c.id === id);
  if (!entry) {
    return;
  }

  if (field === "note") {
    entry.note = target.value;
  }

  if (field === "intensity") {
    const value = Number(target.value);
    entry.intensity = value;
    const label = elements.list.querySelector(`[data-role="intensity-value"][data-id="${id}"]`);
    if (label) {
      label.textContent = `Level ${value}`;
    }
  }

  saveState(state);
}

function handleListClick(event) {
  const action = event.target.dataset.action;
  const id = event.target.dataset.id;
  if (!action || !id) {
    return;
  }

  if (action === "delete") {
    const confirmDelete = window.confirm("Delete this contraction?");
    if (!confirmDelete) {
      return;
    }
    state.contractions = state.contractions.filter((c) => c.id !== id);
    saveState(state);
    updateAll();
  }

  if (action === "clear-intensity") {
    const entry = state.contractions.find((c) => c.id === id);
    if (!entry) {
      return;
    }
    entry.intensity = null;
    const slider = elements.list.querySelector(`input[data-field="intensity"][data-id="${id}"]`);
    if (slider) {
      slider.value = "3";
    }
    const label = elements.list.querySelector(`[data-role="intensity-value"][data-id="${id}"]`);
    if (label) {
      label.textContent = "Not set";
    }
    saveState(state);
  }
}

function resetSession() {
  const confirmReset = window.confirm("Reset the session and delete all saved contractions?");
  if (!confirmReset) {
    return;
  }
  clearState();
  state = freshState();
  stopLiveTimer();
  updateTimerUI();
  updateAll();
}

function updateSettingsFromForm() {
  state.settings = {
    guideline: elements.guidelineSelect.value,
    highRisk: elements.highRiskToggle.checked,
    waterBroke: elements.waterBrokeToggle.checked,
    urgentSymptoms: elements.urgentToggle.checked
  };
  saveState(state);
  renderGuidance();
}

function syncSettingsToForm() {
  elements.guidelineSelect.value = state.settings.guideline;
  elements.highRiskToggle.checked = Boolean(state.settings.highRisk);
  elements.waterBrokeToggle.checked = Boolean(state.settings.waterBroke);
  elements.urgentToggle.checked = Boolean(state.settings.urgentSymptoms);
}

function openSettings() {
  syncSettingsToForm();
  elements.settingsModal.classList.remove("hidden");
  elements.settingsModal.setAttribute("aria-hidden", "false");
}

function closeSettings() {
  elements.settingsModal.classList.add("hidden");
  elements.settingsModal.setAttribute("aria-hidden", "true");
}

function updateCharts() {
  renderCharts({
    contractions: state.contractions,
    rangeMinutes: elements.rangeSelect.value,
    durationCanvas: elements.durationChart,
    intervalCanvas: elements.intervalChart,
    histogramCanvas: elements.histogramChart
  });
}

function switchTab(tabName) {
  document.querySelectorAll(".tab").forEach((tab) => {
    const isActive = tab.dataset.tab === tabName;
    tab.classList.toggle("active", isActive);
    tab.setAttribute("aria-selected", isActive ? "true" : "false");
  });
  document.querySelectorAll(".tab-panel").forEach((panel) => {
    panel.classList.toggle("active", panel.id === `${tabName}Panel`);
  });
  updateCharts();
}

function exportSession(format) {
  if (state.contractions.length === 0) {
    window.alert("No contractions to export.");
    return;
  }

  if (format === "json") {
    const payload = {
      exportedAt: new Date().toISOString(),
      settings: state.settings,
      contractions: state.contractions
    };
    downloadFile("contraction-session.json", JSON.stringify(payload, null, 2), "application/json");
    return;
  }

  if (format === "csv") {
    const header = [
      "id",
      "startTimestamp",
      "endTimestamp",
      "durationSeconds",
      "intensity",
      "note"
    ];
    const rows = state.contractions.map((c) => [
      c.id,
      new Date(c.startTimestamp).toISOString(),
      new Date(c.endTimestamp).toISOString(),
      c.durationSeconds,
      c.intensity ?? "",
      sanitizeCsv(c.note)
    ]);
    const csv = [header, ...rows].map((row) => row.join(",")).join("\n");
    downloadFile("contraction-session.csv", csv, "text/csv");
  }
}

function downloadFile(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 500);
}

function createId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `c_${Date.now()}_${Math.floor(Math.random() * 100000)}`;
}

function formatDuration(seconds) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes.toString().padStart(2, "0")}:${remainder.toString().padStart(2, "0")}`;
}

function formatSeconds(value) {
  if (value === null || value === undefined) {
    return "--";
  }
  return `${Math.round(value)} sec`;
}

function formatSecondsRaw(value) {
  if (value === null || value === undefined) {
    return "--";
  }
  return `${Math.round(value)} sec`;
}

function formatMinutes(value) {
  if (value === null || value === undefined) {
    return "--";
  }
  return `${value.toFixed(1)} min`;
}

function formatMinutesRaw(value) {
  if (value === null || value === undefined) {
    return "--";
  }
  return `${value.toFixed(1)} min`;
}

function formatDateTime(timestamp) {
  const date = new Date(timestamp);
  const datePart = date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const timePart = date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `${datePart} ${timePart}`;
}

function getSortedContractions(contractions) {
  return [...contractions].sort((a, b) => a.startTimestamp - b.startTimestamp);
}

function getIntervals(sortedContractions) {
  const intervals = [];
  for (let i = 1; i < sortedContractions.length; i += 1) {
    intervals.push(
      (sortedContractions[i].startTimestamp - sortedContractions[i - 1].startTimestamp) / 60000
    );
  }
  return intervals;
}

function buildIntervalLookup(contractions) {
  const sorted = getSortedContractions(contractions);
  const lookup = new Map();
  for (let i = 1; i < sorted.length; i += 1) {
    lookup.set(
      sorted[i].id,
      (sorted[i].startTimestamp - sorted[i - 1].startTimestamp) / 60000
    );
  }
  return lookup;
}

function averageTail(values, count) {
  if (!values || values.length === 0) {
    return null;
  }
  const slice = values.slice(-count);
  const sum = slice.reduce((total, value) => total + value, 0);
  return sum / slice.length;
}

function durationTrend(durations) {
  const slice = durations.slice(-6);
  if (slice.length < 3) {
    return "Not enough data";
  }
  // Simple slope over recent points for a quick trend indicator.
  const slope = linearSlope(slice);
  const average = slice.reduce((total, value) => total + value, 0) / slice.length;
  const normalized = slope / Math.max(average, 1);
  if (Math.abs(normalized) < 0.05) {
    return "Stable";
  }
  return normalized > 0 ? "Increasing" : "Decreasing";
}

function frequencyTrend(intervals) {
  const slice = intervals.slice(-6);
  if (slice.length < 3) {
    return "Not enough data";
  }
  const slope = linearSlope(slice);
  const average = slice.reduce((total, value) => total + value, 0) / slice.length;
  const normalized = slope / Math.max(average, 0.1);
  if (Math.abs(normalized) < 0.05) {
    return "Stable";
  }
  return normalized < 0 ? "Getting closer together" : "Spreading apart";
}

function linearSlope(values) {
  const n = values.length;
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (let i = 0; i < n; i += 1) {
    const x = i;
    const y = values[i];
    sumX += x;
    sumY += y;
    sumXY += x * y;
    sumXX += x * x;
  }
  const denominator = n * sumXX - sumX * sumX;
  if (denominator === 0) {
    return 0;
  }
  return (n * sumXY - sumX * sumY) / denominator;
}

function debounce(fn, delay) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

function freshState() {
  return JSON.parse(JSON.stringify(DEFAULT_STATE));
}

function sanitizeCsv(value) {
  if (!value) {
    return "";
  }
  const escaped = value.replace(/\"/g, '\"\"');
  return `"${escaped}"`;
}

function escapeHtml(value) {
  if (!value) {
    return "";
  }
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function registerServiceWorker() {
  const supports = "serviceWorker" in navigator;
  const secureContext =
    location.protocol === "https:" ||
    location.hostname === "localhost" ||
    location.hostname === "127.0.0.1";
  if (!supports || !secureContext) {
    return;
  }

  navigator.serviceWorker.register("./sw.js").catch((error) => {
    console.warn("Service worker registration failed", error);
  });
}

init();
