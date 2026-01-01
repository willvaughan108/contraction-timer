const GUIDELINES = {
  "5-1-1": { intervalMin: 5, durationSec: 60, windowMin: 60 },
  "4-1-1": { intervalMin: 4, durationSec: 60, windowMin: 60 },
  "3-1-1": { intervalMin: 3, durationSec: 60, windowMin: 60 }
};

export function computeGuidance(contractions, settings) {
  const now = Date.now();
  const guideline = GUIDELINES[settings.guideline] || GUIDELINES["5-1-1"];
  // High-risk mode uses a shorter window and slightly wider thresholds for earlier prompts.
  const windowMin = settings.highRisk ? Math.max(30, guideline.windowMin - 15) : guideline.windowMin;
  const intervalThreshold = guideline.intervalMin + (settings.highRisk ? 1 : 0);
  const durationThreshold = settings.highRisk ? 45 : guideline.durationSec;
  const windowStart = now - windowMin * 60 * 1000;

  const sorted = [...contractions].sort((a, b) => a.startTimestamp - b.startTimestamp);
  const inWindow = sorted.filter((c) => c.startTimestamp >= windowStart);

  const durations = inWindow.map((c) => c.durationSeconds);
  const intervals = [];
  for (let i = 1; i < inWindow.length; i += 1) {
    const deltaMin = (inWindow[i].startTimestamp - inWindow[i - 1].startTimestamp) / 60000;
    intervals.push(deltaMin);
  }

  const medianDuration = median(durations);
  const medianInterval = median(intervals);
  const count = inWindow.length;

  const reasons = [];
  let status = "Keep monitoring";
  let detail = "Patterns can change. Follow your provider's instructions.";
  let level = "neutral";

  if (settings.urgentSymptoms) {
    status = "Seek urgent care now";
    detail = "Urgent symptoms are selected. This overrides pattern tracking.";
    reasons.push("Urgent symptoms toggle is on.");
    level = "alert";
  } else if (settings.waterBroke) {
    status = "Call provider now";
    detail = "Water broke is selected. This overrides pattern tracking.";
    reasons.push("Water broke toggle is on.");
    level = "alert";
  } else if (count === 0) {
    detail = "Log contractions to see guidance based on your selected guideline.";
  } else {
    const expectedCount = Math.floor(windowMin / intervalThreshold);
    const minCount = Math.max(3, Math.round(expectedCount * 0.6));
    const meetsFrequency = medianInterval !== null && medianInterval <= intervalThreshold;
    const meetsDuration = medianDuration !== null && medianDuration >= durationThreshold;
    const meetsCount = count >= minCount;

    if (meetsFrequency && meetsDuration && meetsCount) {
      status = "Likely time to go / call provider";
      detail = "Pattern consistent with the chosen guideline (not a diagnosis). Follow your provider's instructions.";
      level = "good";
    } else {
      detail = "Not yet matching the selected guideline. Keep monitoring and follow your provider.";
    }

    if (settings.highRisk) {
      reasons.push("High-risk mode uses a shorter window and slightly wider thresholds.");
    }

    reasons.push(
      `Last ${windowMin} minutes: median interval ${formatMinutes(medianInterval)}, median duration ${formatSeconds(
        medianDuration
      )}, ${count} contractions logged.`
    );

    if (medianInterval !== null && !meetsFrequency) {
      reasons.push(
        `Median interval is above ${intervalThreshold.toFixed(1)} min for ${settings.guideline}.`
      );
    }
    if (medianDuration !== null && !meetsDuration) {
      reasons.push(`Median duration is below ${durationThreshold} sec.`);
    }
    if (!meetsCount) {
      reasons.push(`Not enough contractions in the last ${windowMin} minutes.`);
    }
  }

  return {
    status,
    detail,
    reasons,
    level,
    windowMin
  };
}

function median(values) {
  if (!values || values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

function formatMinutes(value) {
  if (value === null) {
    return "--";
  }
  return `${value.toFixed(1)} min`;
}

function formatSeconds(value) {
  if (value === null) {
    return "--";
  }
  return `${Math.round(value)} sec`;
}
