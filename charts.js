const AXIS_COLOR = "rgba(90, 90, 106, 0.6)";
const GRID_COLOR = "rgba(90, 90, 106, 0.15)";
const LINE_COLOR = "#e65c4f";

export function renderCharts({
  contractions,
  rangeMinutes,
  durationCanvas,
  intervalCanvas,
  histogramCanvas
}) {
  renderDurationChart(durationCanvas, contractions, rangeMinutes);
  renderIntervalChart(intervalCanvas, contractions, rangeMinutes);
  renderHistogramChart(histogramCanvas, contractions);
}

function renderDurationChart(canvas, contractions, rangeMinutes) {
  const points = getDurationPoints(contractions, rangeMinutes);
  drawLineChart(canvas, points, {
    yLabel: "Duration (sec)",
    xLabel: "Start time",
    valueFormat: (value) => `${Math.round(value)}`
  });
}

function renderIntervalChart(canvas, contractions, rangeMinutes) {
  const points = getIntervalPoints(contractions, rangeMinutes);
  drawLineChart(canvas, points, {
    yLabel: "Interval (min)",
    xLabel: "Start time",
    valueFormat: (value) => value.toFixed(1)
  });
}

function renderHistogramChart(canvas, contractions) {
  const bins = buildHistogram(contractions);
  drawBarChart(canvas, bins, {
    yLabel: "Count",
    xLabel: "Last 60 minutes"
  });
}

function getDurationPoints(contractions, rangeMinutes) {
  const filtered = filterByRange(contractions, rangeMinutes);
  return filtered.map((c) => ({ x: c.startTimestamp, y: c.durationSeconds }));
}

function getIntervalPoints(contractions, rangeMinutes) {
  const sorted = [...contractions].sort((a, b) => a.startTimestamp - b.startTimestamp);
  const points = [];
  for (let i = 1; i < sorted.length; i += 1) {
    const intervalMin = (sorted[i].startTimestamp - sorted[i - 1].startTimestamp) / 60000;
    points.push({ x: sorted[i].startTimestamp, y: intervalMin });
  }
  return filterByRange(points, rangeMinutes, true);
}

function filterByRange(items, rangeMinutes, isPointArray = false) {
  if (rangeMinutes === "all") {
    return [...items].sort((a, b) => (isPointArray ? a.x - b.x : a.startTimestamp - b.startTimestamp));
  }
  const rangeMs = Number(rangeMinutes) * 60 * 1000;
  const cutoff = Date.now() - rangeMs;
  const filtered = items.filter((item) => {
    const time = isPointArray ? item.x : item.startTimestamp;
    return time >= cutoff;
  });
  return filtered.sort((a, b) => (isPointArray ? a.x - b.x : a.startTimestamp - b.startTimestamp));
}

function buildHistogram(contractions) {
  const now = Date.now();
  const bins = Array.from({ length: 6 }, (_, index) => ({
    label: `${60 - index * 10}m`,
    count: 0
  }));

  contractions.forEach((c) => {
    const minutesAgo = (now - c.startTimestamp) / 60000;
    if (minutesAgo >= 0 && minutesAgo < 60) {
      const binIndex = Math.floor(minutesAgo / 10);
      const flippedIndex = 5 - binIndex;
      bins[flippedIndex].count += 1;
    }
  });

  return bins;
}

function drawLineChart(canvas, points, { xLabel, yLabel, valueFormat }) {
  const ctx = setupCanvas(canvas);
  if (!ctx) {
    return;
  }
  const { width, height, margin } = ctx.__chartMeta;

  ctx.clearRect(0, 0, width, height);

  if (points.length === 0) {
    drawNoData(ctx, width, height);
    return;
  }

  const xValues = points.map((p) => p.x);
  const yValues = points.map((p) => p.y);
  const xMin = Math.min(...xValues);
  const xMax = Math.max(...xValues);
  const yMin = 0;
  const yMax = Math.max(...yValues, 1) * 1.1;
  const safeXMax = xMax === xMin ? xMin + 1 : xMax;
  const safeYMax = yMax === yMin ? yMin + 1 : yMax;

  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;

  ctx.strokeStyle = GRID_COLOR;
  ctx.fillStyle = AXIS_COLOR;
  ctx.lineWidth = 1;

  const yTicks = 4;
  for (let i = 0; i <= yTicks; i += 1) {
    const y = margin.top + (plotHeight * i) / yTicks;
    ctx.beginPath();
    ctx.moveTo(margin.left, y);
    ctx.lineTo(width - margin.right, y);
    ctx.stroke();

    const value = safeYMax - ((safeYMax - yMin) * i) / yTicks;
    ctx.fillText(valueFormat(value), 4, y + 4);
  }

  const xTicks = 3;
  for (let i = 0; i <= xTicks; i += 1) {
    const x = margin.left + (plotWidth * i) / xTicks;
    ctx.beginPath();
    ctx.moveTo(x, margin.top);
    ctx.lineTo(x, height - margin.bottom);
    ctx.stroke();

    const value = xMin + ((safeXMax - xMin) * i) / xTicks;
    ctx.fillText(formatTime(value), x - 18, height - margin.bottom + 16);
  }

  ctx.strokeStyle = AXIS_COLOR;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(margin.left, margin.top);
  ctx.lineTo(margin.left, height - margin.bottom);
  ctx.lineTo(width - margin.right, height - margin.bottom);
  ctx.stroke();

  ctx.strokeStyle = LINE_COLOR;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  points.forEach((point, index) => {
    const x = margin.left + ((point.x - xMin) / (safeXMax - xMin)) * plotWidth;
    const y = margin.top + (1 - (point.y - yMin) / (safeYMax - yMin)) * plotHeight;
    if (index === 0) {
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
    }
  });
  ctx.stroke();

  ctx.fillStyle = LINE_COLOR;
  points.forEach((point) => {
    const x = margin.left + ((point.x - xMin) / (safeXMax - xMin)) * plotWidth;
    const y = margin.top + (1 - (point.y - yMin) / (safeYMax - yMin)) * plotHeight;
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
  });

  drawAxisLabels(ctx, width, height, margin, xLabel, yLabel);
}

function drawBarChart(canvas, bins, { xLabel, yLabel }) {
  const ctx = setupCanvas(canvas);
  if (!ctx) {
    return;
  }
  const { width, height, margin } = ctx.__chartMeta;
  ctx.clearRect(0, 0, width, height);

  if (bins.length === 0) {
    drawNoData(ctx, width, height);
    return;
  }

  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const maxCount = Math.max(...bins.map((b) => b.count), 1);
  const barWidth = plotWidth / bins.length;

  ctx.strokeStyle = GRID_COLOR;
  ctx.fillStyle = AXIS_COLOR;
  ctx.lineWidth = 1;

  const yTicks = 4;
  for (let i = 0; i <= yTicks; i += 1) {
    const y = margin.top + (plotHeight * i) / yTicks;
    ctx.beginPath();
    ctx.moveTo(margin.left, y);
    ctx.lineTo(width - margin.right, y);
    ctx.stroke();
    const value = Math.round(maxCount - (maxCount * i) / yTicks);
    ctx.fillText(value.toString(), 4, y + 4);
  }

  ctx.fillStyle = LINE_COLOR;
  bins.forEach((bin, index) => {
    const barHeight = (bin.count / maxCount) * plotHeight;
    const x = margin.left + index * barWidth + 6;
    const y = margin.top + plotHeight - barHeight;
    ctx.fillRect(x, y, barWidth - 12, barHeight);
    ctx.fillText(bin.label, x, height - margin.bottom + 16);
  });

  ctx.strokeStyle = AXIS_COLOR;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(margin.left, margin.top);
  ctx.lineTo(margin.left, height - margin.bottom);
  ctx.lineTo(width - margin.right, height - margin.bottom);
  ctx.stroke();

  drawAxisLabels(ctx, width, height, margin, xLabel, yLabel);
}

function setupCanvas(canvas) {
  if (!canvas) {
    return null;
  }
  const rect = canvas.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  const width = Math.max(rect.width, 280);
  const height = Math.max(rect.height, 220);

  canvas.width = width * ratio;
  canvas.height = height * ratio;

  const ctx = canvas.getContext("2d");
  // Match CSS size with device pixels for crisp rendering.
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.font = "12px Trebuchet MS";

  ctx.__chartMeta = {
    width,
    height,
    margin: { top: 24, right: 22, bottom: 34, left: 42 }
  };

  return ctx;
}

function drawAxisLabels(ctx, width, height, margin, xLabel, yLabel) {
  ctx.fillStyle = AXIS_COLOR;
  ctx.font = "12px Trebuchet MS";
  ctx.fillText(xLabel, width / 2 - 30, height - 8);

  ctx.save();
  ctx.translate(12, height / 2 + 20);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(yLabel, 0, 0);
  ctx.restore();
}

function drawNoData(ctx, width, height) {
  ctx.fillStyle = AXIS_COLOR;
  ctx.font = "14px Trebuchet MS";
  ctx.fillText("No data yet", width / 2 - 35, height / 2);
}

function formatTime(timestamp) {
  const date = new Date(timestamp);
  let hours = date.getHours();
  const minutes = date.getMinutes().toString().padStart(2, "0");
  const suffix = hours >= 12 ? "p" : "a";
  hours = hours % 12 || 12;
  return `${hours}:${minutes}${suffix}`;
}
