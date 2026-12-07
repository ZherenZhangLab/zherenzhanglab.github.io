# Growth Curve Analyser public integration package

This directory is the complete static package intended for integration into a
public website. Serve it over HTTP(S); no backend or build service is required.

The website masthead uses Commissioner and the shared `../../tokens.css` file.
The analysis workspace retains its own typography, palette and runtime.

Included:

- browser runtime files for import, plate mapping, correction, plotting and parameter analysis;
- fully artificial demonstration workbooks in `synthetic-data/`;
- the proprietary copyright notice.

All demonstration data are synthetic and do not represent real experiments.

Parameter results append time and OD at maximum per-capita growth rate, time at
maximum OD (observed maximum biomass), and exponential growth window start,
end and duration. The existing corrected OD and default derivative settings
are retained. Native `gcplyr::which_max_gc()` and `gcplyr::extr_val()` select the
first occurrence of tied maxima in time order.

The window threshold defaults to 80% and can be changed before rerunning
analysis. Only the contiguous run around the selected maximum is included;
missing measurements/derivatives and below-threshold points break the run.
Boundaries are sampled times in hours, without interpolation. A single sample
has duration zero; no finite positive maximum rate means no window. This is an
operational estimate, not a definitive biological phase, and may reach an
observation boundary without stationary phase being observed. Missing new
outputs appear as `NA` in the replicate table and CSV.

Specific growth rate estimation uses local linear regression of log-transformed
OD with a selectable window of 3, 5, 7, 9 or 11 measurement points (default 5).
Larger windows reduce short fluctuations but can blur brief changes. No separate
OD pre-smoothing is applied.

An optional minimum corrected OD cutoff starts disabled, with an editable value
of 0.01. Derivatives are calculated first on the full processed curve; when
enabled, only finite derivative estimates whose corresponding corrected OD is
strictly greater than the cutoff can define the maximum and growth window.
Low-OD observations remain in the regression fits, original data and plots.
With no blank correction, the cutoff uses raw-equivalent OD. The cutoff can
also exclude genuine early growth and does not identify biological log phase.

Maximum rate, its time/OD, doubling time and lag time use the same eligible
derivative maximum. Lag time keeps the original minimum-density reference.
Excluded observations break the exponential growth window. Maximum OD, its
time and AUC use the full processed curve. With changed growth settings, fewer
than two eligible finite derivative estimates produce a warning and missing
growth-dependent results; insufficient observations for the selected window
also warn. Existing default-setting validation is retained for compatibility.

Replicate and summary parameter CSVs append the selected window size, OD cutoff
enabled state/value, and relative growth-window threshold as analysis metadata.
Changing any setting invalidates results and annotations until analysis is rerun.

The plot has three independent annotation toggles, all off by default. Run
parameter analysis first. Annotations remain per well even in mean-only mode;
raw-data plots use the same corrected-data analysis times and place markers on
the displayed raw OD. Zero-duration windows have no visible shaded width.

Regression tests, fixtures and development preview utilities are maintained
privately and are excluded from this public static package.

See the [gcplyr analysis documentation](https://mikeblazanin.github.io/gcplyr/articles/analyze.html)
for the native maximum and value extraction workflow.
The [noise-handling documentation](https://mikeblazanin.github.io/gcplyr/articles/gc07_noise.html)
describes restricting derivative summaries by density after regression.

© 2026 Zheren Zhang Lab. All rights reserved.
