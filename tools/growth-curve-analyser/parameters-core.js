import { tCritical95 } from "./summary.js";
import { GCPLYR_VERSION } from "./webr-gcplyr-config.js";

export const PARAMETER_SETTINGS = Object.freeze({
  engine: "gcplyr", version: GCPLYR_VERSION,
  input: "processed_measurements.value_corrected", timeUnit: "hours",
  smoothing: "No pre-smoothing of OD values",
  derivative: 'calc_deriv(percapita = TRUE, trans_y = "log", blank = 0, window_width_n = 5)',
  lagTime: 'lag_time(deriv = same 5-point log-scale derivative, trans_y = "log", blank = 0)',
  maximum: "max_gc(value_corrected)", auc: "auc(time_h, value_corrected)",
  exponentialThreshold: 0.8,
  windowWidthN: 5, minOdEnabled: false, minOdThreshold: 0.01
});
export const GROWTH_WINDOW_SIZES = Object.freeze([3, 5, 7, 9, 11]);
export const ANALYSIS_SETTING_FIELDS = [
  "analysis_window_width_n", "analysis_min_od_enabled", "analysis_min_od_threshold",
  "analysis_exponential_threshold_percent"
];
export const ADDITIONAL_PARAMETER_DEFINITIONS = [
  { key: "max_growth_rate_time_h", label: "Time of maximum growth rate", unit: "h" },
  { key: "od_at_max_growth_rate", label: "OD at maximum growth rate", unit: "OD" },
  { key: "max_biomass_time_h", label: "Time of maximum biomass", unit: "h" },
  { key: "exponential_window_start_h", label: "Exponential growth window start", unit: "h" },
  { key: "exponential_window_end_h", label: "Exponential growth window end", unit: "h" },
  { key: "exponential_window_duration_h", label: "Exponential growth window duration", unit: "h" }
];
export const REPLICATE_PARAMETER_FIELDS = [
  "well", "strain", "condition", "replicate_id", "role",
  "max_growth_rate_per_h", "doubling_time_h", "lag_time_h",
  "max_od", "auc_od_h", "n_time_points", "analysis_status", "analysis_message",
  ...ADDITIONAL_PARAMETER_DEFINITIONS.map(parameter => parameter.key),
  ...ANALYSIS_SETTING_FIELDS
];
export const SUMMARY_PARAMETER_FIELDS = [
  "strain", "condition", "parameter", "unit",
  "mean", "sd", "sem", "ci95_lower", "ci95_upper", "n", ...ANALYSIS_SETTING_FIELDS
];
export const PARAMETER_DEFINITIONS = [
  { key: "max_growth_rate_per_h", label: "Maximum growth rate", unit: "h^-1" },
  { key: "doubling_time_h", label: "Doubling time", unit: "h" },
  { key: "lag_time_h", label: "Lag time", unit: "h" },
  { key: "max_od", label: "Maximum OD", unit: "OD" },
  { key: "auc_od_h", label: "Area under curve", unit: "OD·h" },
  ...ADDITIONAL_PARAMETER_DEFINITIONS
];

export function eligibleParameterMeasurements(rows) {
  return rows.filter(row =>
    (row.role === "sample" || row.role === "control") &&
    Number.isFinite(Number(row.time_h)) &&
    Number.isFinite(Number(row.value_corrected))
  );
}
function csvEscape(value) {
  const text = value == null ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
export function rowsToCsv(rows, fields) {
  const additionalFields = new Set(ADDITIONAL_PARAMETER_DEFINITIONS.map(parameter => parameter.key));
  return [fields.join(","), ...rows.map(row => fields.map(field =>
    csvEscape(additionalFields.has(field) && !Number.isFinite(row[field]) ? "NA" : row[field])
  ).join(","))].join("\n");
}
export function parameterInputToCsv(rows, sourceRows = rows) {
  // Keep gaps in the original per-well series visible to the new window calculation,
  // even when the existing eligibility filter omits a non-finite measurement.
  const curves = new Map();
  sourceRows.forEach(row => {
    if (!curves.has(row.well)) curves.set(row.well, []);
    curves.get(row.well).push(row);
  });
  const indices = new Map();
  curves.forEach(curve => curve.slice().sort((a, b) => a.time_h - b.time_h)
    .forEach((row, index) => indices.set(row, index + 1)));
  const fields = ["time_h", "elapsed_seconds", "well", "sample_id", "condition", "replicate_id", "role", "value_corrected", "curve_point_index"];
  return rowsToCsv(rows.map(row => ({ ...row, curve_point_index: indices.get(row) })), fields);
}

export function validateExponentialThreshold(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 1) {
    throw new RangeError("The exponential growth threshold must be greater than 0 and at most 100%.");
  }
  return value;
}

export function validateGrowthOptions({
  windowWidthN = PARAMETER_SETTINGS.windowWidthN,
  minOdEnabled = PARAMETER_SETTINGS.minOdEnabled,
  minOdThreshold = PARAMETER_SETTINGS.minOdThreshold
} = {}) {
  if (!GROWTH_WINDOW_SIZES.includes(windowWidthN)) throw new RangeError("Choose a regression window of 3, 5, 7, 9 or 11 measurement points.");
  if (typeof minOdEnabled !== "boolean") throw new TypeError("Minimum OD eligibility must be enabled or disabled.");
  const validThreshold = typeof minOdThreshold === "number" && Number.isFinite(minOdThreshold) && minOdThreshold >= 0;
  if (minOdEnabled && !validThreshold) throw new RangeError("Minimum OD must be a finite number greater than or equal to zero.");
  return { windowWidthN, minOdEnabled, minOdThreshold: validThreshold ? minOdThreshold : PARAMETER_SETTINGS.minOdThreshold };
}

export function analysisSettingsMetadata(options = {}) {
  const growth = validateGrowthOptions(options);
  const exponentialThreshold = options.exponentialThreshold ?? PARAMETER_SETTINGS.exponentialThreshold;
  validateExponentialThreshold(exponentialThreshold);
  return {
    analysis_window_width_n: growth.windowWidthN,
    analysis_min_od_enabled: growth.minOdEnabled,
    analysis_min_od_threshold: growth.minOdThreshold,
    analysis_exponential_threshold_percent: exponentialThreshold * 100
  };
}

export function gcplyrAnnotationScript() {
  return `
empty_curve_annotations <- function() {
  data.frame(
    max_growth_rate_time_h = NA_real_, od_at_max_growth_rate = NA_real_,
    max_biomass_time_h = NA_real_, exponential_window_start_h = NA_real_,
    exponential_window_end_h = NA_real_, exponential_window_duration_h = NA_real_
  )
}
curve_annotations <- function(x, y, deriv, max_rate, point_index, threshold) {
  result <- empty_curve_annotations()
  rate_index <- which_max_gc(deriv)
  biomass_index <- which_max_gc(y)
  finite_value <- function(values, index) {
    value <- extr_val(values, index)
    if (length(value) == 1L && is.finite(value)) value else NA_real_
  }
  if (length(max_rate) == 1L && is.finite(max_rate)) {
    result$max_growth_rate_time_h <- finite_value(x, rate_index)
    result$od_at_max_growth_rate <- finite_value(y, rate_index)
  }
  result$max_biomass_time_h <- finite_value(x, biomass_index)
  if (length(max_rate) != 1L || !is.finite(max_rate) || max_rate <= 0 ||
      is.na(rate_index) || !is.finite(threshold) || threshold <= 0 || threshold > 1 ||
      length(point_index) != length(x)) return(result)
  above <- is.finite(x) & is.finite(y) & is.finite(deriv) & deriv >= threshold * max_rate
  if (!above[rate_index]) return(result)
  adjacent <- function(left, right) {
    is.finite(point_index[left]) && is.finite(point_index[right]) &&
      point_index[right] == point_index[left] + 1 && x[right] > x[left]
  }
  start <- end <- rate_index
  while (start > 1L && above[start - 1L] && adjacent(start - 1L, start)) start <- start - 1L
  while (end < length(x) && above[end + 1L] && adjacent(end, end + 1L)) end <- end + 1L
  result$exponential_window_start_h <- x[start]
  result$exponential_window_end_h <- x[end]
  result$exponential_window_duration_h <- x[end] - x[start]
  result
}
`;
}

export function gcplyrParameterScript(expectedVersion = GCPLYR_VERSION, exponentialThreshold = PARAMETER_SETTINGS.exponentialThreshold, growthOptions = {}) {
  validateExponentialThreshold(exponentialThreshold);
  const { windowWidthN, minOdEnabled, minOdThreshold } = validateGrowthOptions(growthOptions);
  return `
library(gcplyr)
actual_version <- as.character(packageVersion("gcplyr"))
if (!identical(actual_version, "${expectedVersion}")) {
  stop(sprintf("Pinned gcplyr version mismatch: expected ${expectedVersion}, received %s", actual_version))
}
measurements <- read.csv("/tmp/processed_measurements.csv", stringsAsFactors = FALSE, check.names = FALSE)
measurements <- measurements[measurements$role %in% c("sample", "control"), ]
curves <- split(measurements, measurements$well)
${gcplyrAnnotationScript()}
analyze_curve <- function(curve) {
  curve <- curve[order(curve$time_h), ]
  curve <- curve[is.finite(curve$time_h) & is.finite(curve$value_corrected), ]
  base <- data.frame(
    well = curve$well[1], strain = curve$sample_id[1], condition = curve$condition[1],
    replicate_id = curve$replicate_id[1], role = curve$role[1], stringsAsFactors = FALSE
  )
  qc_warnings <- character()
  tryCatch(withCallingHandlers({
    # Retain the original default-setting validation and numerical behaviour.
    if (${windowWidthN} == 5 && !${minOdEnabled ? "TRUE" : "FALSE"} && nrow(curve) < 5) stop("At least five finite time points are required for window_width_n = 5.")
    if (anyDuplicated(curve$time_h)) stop("Duplicate time points are not supported.")
    if (any(diff(curve$time_h) <= 0)) stop("Time points must be strictly increasing.")
    x <- curve$time_h
    y <- curve$value_corrected
    if (nrow(curve) < ${windowWidthN}) {
      warning("Fewer finite time points than the selected ${windowWidthN}-point regression window; growth-rate-dependent results are NA.")
      deriv <- rep(NA_real_, length(x))
    } else {
      deriv <- calc_deriv(
        y = y, x = x, percapita = TRUE, blank = 0, trans_y = "log",
        window_width_n = ${windowWidthN}, warn_ungrouped = FALSE
      )
    }
    # Calculate derivatives on the complete processed curve BEFORE OD eligibility.
    # Mask in place to retain row alignment and break windows at excluded samples.
    growth_deriv <- deriv
    if (${minOdEnabled ? "TRUE" : "FALSE"}) {
      growth_deriv[!is.finite(deriv) | !is.finite(y) | y <= ${minOdThreshold}] <- NA_real_
    }
    modified_growth_settings <- ${windowWidthN} != 5 || ${minOdEnabled ? "TRUE" : "FALSE"}
    if (modified_growth_settings && sum(is.finite(growth_deriv)) < 2L) {
      warning("Fewer than two valid derivative estimates meet the selected OD eligibility and regression settings; growth-rate-dependent results are NA. Maximum OD and AUC still use the full processed curve.")
      growth_deriv[] <- NA_real_
    }
    max_rate <- max_gc(growth_deriv)
    if (modified_growth_settings && (!is.finite(max_rate) || max_rate <= 0)) {
      if (any(is.finite(growth_deriv))) warning("No positive eligible maximum growth rate; lag time and exponential growth window are NA.")
      lag <- NA_real_
    } else {
      lag <- lag_time(
        x = x, y = y, deriv = growth_deriv, blank = 0, trans_y = "log"
      )
    }
    result <- data.frame(
      base, max_growth_rate_per_h = max_rate,
      doubling_time_h = doubling_time(max_rate), lag_time_h = lag,
      max_od = max_gc(y), auc_od_h = auc(x = x, y = y),
      n_time_points = nrow(curve),
      analysis_status = if (length(qc_warnings)) "warning" else "ok",
      analysis_message = paste(unique(qc_warnings), collapse = " | "),
      stringsAsFactors = FALSE
    )
    # Additional outputs must not affect the original metrics or their QC status.
    annotations <- tryCatch(suppressWarnings(curve_annotations(
      x, y, growth_deriv, max_rate, curve$curve_point_index, ${exponentialThreshold}
    )), error = function(e) empty_curve_annotations())
    cbind(result, annotations)
  }, warning = function(w) {
    qc_warnings <<- c(qc_warnings, conditionMessage(w))
    invokeRestart("muffleWarning")
  }), error = function(e) {
    cbind(data.frame(
      base, max_growth_rate_per_h = NA_real_, doubling_time_h = NA_real_,
      lag_time_h = NA_real_, max_od = NA_real_, auc_od_h = NA_real_,
      n_time_points = nrow(curve), analysis_status = "error",
      analysis_message = paste(c(unique(qc_warnings), conditionMessage(e)), collapse = " | "),
      stringsAsFactors = FALSE
    ), empty_curve_annotations())
  })
}
results <- do.call(rbind, lapply(curves, analyze_curve))
write.csv(results, "/tmp/gcplyr_parameter_results.csv", row.names = FALSE, na = "")
`;
}

function parseCsvLine(line) {
  const cells = []; let current = ""; let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"' && quoted && line[index + 1] === '"') { current += '"'; index += 1; }
    else if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) { cells.push(current); current = ""; }
    else current += char;
  }
  cells.push(current); return cells;
}
export function parseParameterCsv(text) {
  // gcplyr warnings may contain newlines inside a quoted analysis_message.
  // Split records only outside quotes so appended outputs stay on their curve.
  const source = String(text).trim();
  const lines = []; let quoted = false; let start = 0;
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === '"') {
      if (quoted && source[index + 1] === '"') index += 1;
      else quoted = !quoted;
    } else if (source[index] === "\n" && !quoted) {
      lines.push(source.slice(start, index).replace(/\r$/, "")); start = index + 1;
    }
  }
  lines.push(source.slice(start));
  const headers = parseCsvLine(lines.shift() || "");
  const numeric = new Set(["max_growth_rate_per_h", "doubling_time_h", "lag_time_h", "max_od", "auc_od_h", "n_time_points", ...ADDITIONAL_PARAMETER_DEFINITIONS.map(parameter => parameter.key), "analysis_window_width_n", "analysis_min_od_threshold", "analysis_exponential_threshold_percent"]);
  return lines.filter(Boolean).map(line => Object.fromEntries(parseCsvLine(line).map((value, index) => {
    const field = headers[index];
    return [field, field === "analysis_min_od_enabled" ? value.toLowerCase() === "true" : numeric.has(field) ? (value === "" || !Number.isFinite(Number(value)) ? null : Number(value)) : value];
  })));
}
function stats(values) {
  const clean = values.filter(value => typeof value === "number" && Number.isFinite(value));
  const n = clean.length;
  if (!n) return { mean: null, sd: null, sem: null, ci95_lower: null, ci95_upper: null, n: 0 };
  const mean = clean.reduce((sum, value) => sum + value, 0) / n;
  const sd = n > 1 ? Math.sqrt(clean.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (n - 1)) : null;
  const sem = n > 1 ? sd / Math.sqrt(n) : null;
  const critical = n > 1 ? tCritical95(n - 1) : null;
  const margin = critical == null ? null : critical * sem;
  return { mean, sd, sem, ci95_lower: margin == null ? null : mean - margin, ci95_upper: margin == null ? null : mean + margin, n };
}
export function summarizeParameters(rows) {
  const groups = new Map();
  rows.filter(row => row.analysis_status !== "error").forEach(row => {
    const key = [row.strain || "", row.condition || ""].join("\u001f");
    if (!groups.has(key)) groups.set(key, { strain: row.strain || "", condition: row.condition || "", rows: [] });
    groups.get(key).rows.push(row);
  });
  return [...groups.values()].flatMap(group => PARAMETER_DEFINITIONS.map(parameter => ({
    strain: group.strain, condition: group.condition,
    parameter: parameter.label, unit: parameter.unit,
    ...stats(group.rows.map(row => row[parameter.key])),
    ...Object.fromEntries(ANALYSIS_SETTING_FIELDS.map(field => [field, group.rows[0][field]]))
  }))).sort((a, b) => a.strain.localeCompare(b.strain) || a.condition.localeCompare(b.condition) || a.parameter.localeCompare(b.parameter));
}
export function parameterMethodsSentences(version = GCPLYR_VERSION, exponentialThreshold = PARAMETER_SETTINGS.exponentialThreshold, growthOptions = {}) {
  validateExponentialThreshold(exponentialThreshold);
  const { windowWidthN, minOdEnabled, minOdThreshold } = validateGrowthOptions(growthOptions);
  return [
    `Growth parameters were estimated independently for each eligible sample and control well from processed_measurements using a SHA-256-verified gcplyr version ${version} binary artifact in browser-side webR 0.6.0.`,
    'The analysis used value_corrected, representing blank-corrected measurements when blank correction was selected and raw-equivalent measurements when “No blank correction” was selected, with time expressed in hours.',
    `No pre-smoothing was applied to OD values; the per-capita derivative curve was calculated with gcplyr::calc_deriv(percapita = TRUE, trans_y = "log", blank = 0, window_width_n = ${windowWidthN}), using local linear regression of log-transformed density over ${windowWidthN} measurement points.`,
    minOdEnabled
      ? `After derivative calculation on the full processed curve, only finite derivative estimates at corrected OD strictly greater than ${minOdThreshold} were eligible for maximum growth rate and exponential-window detection. Low-OD observations remained in regression fits, plotted curves, maximum OD and AUC calculations. At least two eligible derivative estimates were required.`
      : 'Minimum OD eligibility was disabled; no positive OD cutoff was applied when selecting the maximum growth rate.',
    'Maximum growth rate was obtained with gcplyr::max_gc() on the eligible derivative vector, and doubling time was calculated from that same maximum rate with gcplyr::doubling_time().',
    `Lag time was estimated with gcplyr::lag_time() using the same eligible ${windowWidthN}-point log-scale derivative and its selected maximum, trans_y = "log", and blank = 0; the original minimum-density reference was retained. Maximum OD was calculated with gcplyr::max_gc(value_corrected), and AUC with gcplyr::auc(x = time_h, y = value_corrected).`,
    "Parameters were summarized across wells sharing strain and condition; SD was the sample standard deviation, SEM was SD/√n, and 95% confidence intervals used Student's t distribution with df = n - 1, with SD, SEM, and confidence intervals left undefined when n < 2.",
    'These summaries assume that wells treated as replicates are independent; replicate_id does not distinguish biological from technical replicates in V1.',
    'Time and corrected OD at maximum growth rate, and time at maximum OD (observed maximum biomass), were extracted using gcplyr::which_max_gc() and gcplyr::extr_val(); tied maxima use the first occurrence in time order.',
    `The exponential growth window is the contiguous run of eligible sampled time points containing that growth-rate maximum with finite per-capita rates at least ${exponentialThreshold * 100}% of the maximum. Missing measurements or derivatives, OD-excluded observations and below-rate-threshold points break the window; boundaries are observed times without interpolation. Duration is end minus start (zero for a single qualifying point). No window is reported without a finite positive maximum rate. This is an operational estimate, not a definitive biological phase; it may reach the observation boundary without stationary phase being observed.`
  ];
}
export function parameterMethodsText(version = GCPLYR_VERSION, exponentialThreshold = PARAMETER_SETTINGS.exponentialThreshold, growthOptions = {}) {
  return parameterMethodsSentences(version, exponentialThreshold, growthOptions).map(sentence => `• ${sentence}`).join("\n");
}
