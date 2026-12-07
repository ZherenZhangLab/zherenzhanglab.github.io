// Plot only completed per-well results; never derive parameters from mean curves
// or recalculate them when a display, filter, or axis option changes.
export function growthCurveAnnotations(rows, parameters, colors, {
  showMaxGrowth = false, showMaxBiomass = false, showWindow = false,
  valueField = "value_corrected"
} = {}) {
  const traces = [], shapes = [];
  if (!showMaxGrowth && !showMaxBiomass && !showWindow) return { traces, shapes };
  const curves = new Map();
  rows.forEach(row => {
    if (!curves.has(row.well)) curves.set(row.well, []);
    curves.get(row.well).push(row);
  });
  parameters.forEach(parameter => {
    const curve = curves.get(parameter.well);
    if (!curve || parameter.analysis_status === "error") return;
    const first = curve[0];
    if ((first.sample_id || "") !== (parameter.strain || "") ||
        (first.condition || "") !== (parameter.condition || "")) return;
    const groupKey = [parameter.strain || "", parameter.condition || ""].join("\u001f");
    const color = colors.get(groupKey);
    const addPoint = (time, label, symbol) => {
      if (!Number.isFinite(time)) return;
      // R's CSV output rounds hour fractions (for example seconds / 3600).
      const row = curve.find(point => Number.isFinite(point.time_h) &&
        Math.abs(point.time_h - time) <= 1e-12 * Math.max(1, Math.abs(time)));
      if (!row || !Number.isFinite(row[valueField])) return;
      traces.push({
        type: "scatter", mode: "markers", x: [time], y: [row[valueField]],
        name: label, legendgroup: groupKey, showlegend: false,
        marker: { color, symbol, size: 11, line: { color, width: 2 } },
        customdata: [[parameter.strain, parameter.condition, parameter.replicate_id, parameter.well]],
        hovertemplate: label + "<br>Strain: %{customdata[0]}<br>Condition: %{customdata[1]}<br>Replicate: %{customdata[2]}<br>Well: %{customdata[3]}<br>Time: %{x:.3f} h<br>Value: %{y:.4f}<extra></extra>"
      });
    };
    if (showMaxGrowth) addPoint(parameter.max_growth_rate_time_h, "Maximum growth rate", "circle-open");
    if (showMaxBiomass) addPoint(parameter.max_biomass_time_h, "Maximum biomass", "diamond-open");
    if (showWindow && Number.isFinite(parameter.exponential_window_start_h) &&
        Number.isFinite(parameter.exponential_window_end_h) &&
        parameter.exponential_window_end_h > parameter.exponential_window_start_h) {
      shapes.push({
        type: "rect", xref: "x", yref: "paper",
        x0: parameter.exponential_window_start_h, x1: parameter.exponential_window_end_h,
        y0: 0, y1: 1, fillcolor: color, opacity: 0.08, line: { width: 0 }, layer: "below"
      });
    }
  });
  return { traces, shapes };
}
