/* ============================================================
   MEDICAL INSURANCE COST EXPLORER — main.js
   Dataset: insurance.csv (1,338 rows, 7 columns)
   
   7 Interaction Types:
   1. SELECT     — click dot / brush drag to select records
   2. FILTER     — age/bmi sliders, smoker/sex/region buttons
   3. ENCODE     — swap X, Y axes, color, bubble size
   4. CONNECT    — histogram highlights bins of selected dots
   5. RECONFIGURE— linear/log scale toggle, sort bar chart
   6. ELABORATE  — hover tooltip + detail panel with mini bars
   7. ABSTRACT   — toggle between individual & grouped averages
   ============================================================ */

// ── COLOR HELPERS ───────────────────────────────────────────
const COLORS = {
  smoker: { yes: "#f07080", no: "#60c8f0" },
  sex:    { male: "#80aaff", female: "#f0a0c0" },
  region: { northeast:"#f0c060", northwest:"#80f0b0", southeast:"#f07880", southwest:"#c080f0" }
};

function getColor(d, field) {
  return (COLORS[field] && COLORS[field][d[field]]) || "#aaa";
}

const LABELS = {
  age:      "Age (years)",
  bmi:      "BMI",
  charges:  "Charges (USD)",
  children: "Number of Children"
};

function fmt(val, field) {
  if (val == null || isNaN(val)) return "N/A";
  if (field === "charges") return "$" + d3.format(",.0f")(val);
  if (field === "bmi")     return d3.format(".1f")(val);
  if (field === "age" || field === "children") return Math.round(val);
  return d3.format(".2f")(val);
}

// ── STATE ───────────────────────────────────────────────────
const state = {
  xField:     "age",
  yField:     "charges",
  colorField: "smoker",
  sizeField:  "bmi",
  scaleType:  "linear",
  sortBy:     "value",
  ageMin: 18, ageMax: 64,
  bmiMin: 15, bmiMax: 54,
  smokerFilter: "all",
  sexFilter:    "all",
  regionFilter: "all",
  selectedIds:  new Set(),
  brushedIds:   new Set(),
  viewMode:     "scatter",
  abstractMode: "individual",
  tableSort:    { col: "charges", dir: "desc" }
};

// ── LOAD DATA ───────────────────────────────────────────────
let ALL_DATA = [];

d3.csv("insurance.csv", d => ({
  id:       +d.age * 10000 + Math.random(), // unique id
  age:      +d.age,
  sex:       d.sex,
  bmi:      +d.bmi,
  children: +d.children,
  smoker:    d.smoker,
  region:    d.region,
  charges:  +d.charges
})).then(data => {
  // assign stable integer ids
  data.forEach((d, i) => d.id = i);
  ALL_DATA = data;
  document.getElementById("row-count").textContent = data.length.toLocaleString();
  render();
});

// ── FILTER LOGIC ────────────────────────────────────────────
function getFiltered() {
  return ALL_DATA.filter(d => {
    if (d.age < state.ageMin || d.age > state.ageMax) return false;
    if (d.bmi < state.bmiMin || d.bmi > state.bmiMax) return false;
    if (state.smokerFilter !== "all" && d.smoker !== state.smokerFilter) return false;
    if (state.sexFilter    !== "all" && d.sex    !== state.sexFilter)    return false;
    if (state.regionFilter !== "all" && d.region !== state.regionFilter) return false;
    return true;
  });
}

// ── SCATTER PLOT ────────────────────────────────────────────
const M = { top: 18, right: 20, bottom: 48, left: 68 };
let SW, SH;

function buildScales(data) {
  const xExt = d3.extent(data, d => d[state.xField]);
  const yExt = d3.extent(data, d => d[state.yField]);
  const pad  = 0.05;

  const xScale = state.scaleType === "log"
    ? d3.scaleLog()
        .domain([Math.max(1, xExt[0] * (1 - pad)), xExt[1] * (1 + pad)])
        .range([0, SW]).nice()
    : d3.scaleLinear()
        .domain([xExt[0] - (xExt[1] - xExt[0]) * pad, xExt[1] * (1 + pad)])
        .range([0, SW]).nice();

  const yScale = state.scaleType === "log"
    ? d3.scaleLog()
        .domain([Math.max(1, yExt[0] * (1 - pad)), yExt[1] * (1 + pad)])
        .range([SH, 0]).nice()
    : d3.scaleLinear()
        .domain([yExt[0] - (yExt[1] - yExt[0]) * pad, yExt[1] * (1 + pad)])
        .range([SH, 0]).nice();

  const maxS = d3.max(data, d => d[state.sizeField]) || 1;
  const sizeScale = state.sizeField === "fixed"
    ? () => 5
    : d3.scaleSqrt().domain([0, maxS]).range([2.5, 14]);

  return { xScale, yScale, sizeScale };
}

function renderScatter() {
  const container = document.getElementById("scatter-container");
  const svgEl     = document.getElementById("scatter-svg");
  const rect       = container.getBoundingClientRect();
  SW = rect.width  - M.left - M.right;
  SH = rect.height - M.top  - M.bottom;
  if (SW <= 0 || SH <= 0) return;

  const rawData = getFiltered();
  const data    = state.abstractMode === "aggregate" ? aggregateData(rawData) : rawData;
  const { xScale, yScale, sizeScale } = buildScales(data);

  const svg = d3.select(svgEl);
  svg.selectAll("*").remove();
  svg.attr("width", rect.width).attr("height", rect.height);

  const g = svg.append("g").attr("transform", `translate(${M.left},${M.top})`);

  // Grid lines
  g.append("g").attr("class","grid")
    .attr("transform",`translate(0,${SH})`)
    .call(d3.axisBottom(xScale).ticks(6).tickSize(-SH).tickFormat(""));
  g.append("g").attr("class","grid")
    .call(d3.axisLeft(yScale).ticks(6).tickSize(-SW).tickFormat(""));

  // Axes
  const xAxisFn = state.scaleType === "log"
    ? d3.axisBottom(xScale).ticks(5,"~s")
    : d3.axisBottom(xScale).ticks(6,"~s");
  const yAxisFn = state.scaleType === "log"
    ? d3.axisLeft(yScale).ticks(5,"~s")
    : d3.axisLeft(yScale).ticks(6,"~s");

  g.append("g").attr("class","axis")
    .attr("transform",`translate(0,${SH})`)
    .call(xAxisFn);
  g.append("g").attr("class","axis").call(yAxisFn);

  // Axis labels
  g.append("text").attr("class","axis-label")
    .attr("x", SW/2).attr("y", SH + 40)
    .attr("text-anchor","middle")
    .text(LABELS[state.xField] || state.xField);
  g.append("text").attr("class","axis-label")
    .attr("transform","rotate(-90)")
    .attr("x",-SH/2).attr("y",-58)
    .attr("text-anchor","middle")
    .text(LABELS[state.yField] || state.yField);

  // Determine opacity based on selection
  function dotOpacity(d) {
    const key = d.id ?? d._key;
    if (state.brushedIds.size > 0)
      return state.brushedIds.has(key) ? 0.9 : 0.08;
    if (state.selectedIds.size > 0)
      return state.selectedIds.has(key) ? 0.92 : 0.15;
    return 0.72;
  }
  function dotStroke(d) {
    const key = d.id ?? d._key;
    return state.selectedIds.has(key) ? "#fff" : "transparent";
  }

  // Draw dots
  const dots = g.selectAll(".dot")
    .data(data, d => d.id ?? d._key)
    .join("circle")
    .attr("class","dot")
    .attr("cx", d => xScale(Math.max(1, d[state.xField])))
    .attr("cy", d => yScale(Math.max(1, d[state.yField])))
    .attr("r",  d => sizeScale(d[state.sizeField] ?? 1))
    .attr("fill", d => getColor(d, state.colorField))
    .attr("fill-opacity", d => dotOpacity(d))
    .attr("stroke", d => dotStroke(d))
    .attr("stroke-width", 1.5)
    .style("cursor","pointer")
    .on("mouseover", (event, d) => onHover(event, d, rawData))
    .on("mouseout",  () => onHoverOut())
    .on("click",     (event, d) => { event.stopPropagation(); onSelectDot(d); });

  // Animate
  dots.attr("r", 0)
    .transition().duration(400).delay((d,i) => Math.min(i*1.5, 300))
    .attr("r", d => sizeScale(d[state.sizeField] ?? 1));

  // BRUSH (SELECT) ───────────────────────────────────────────
  const brush = d3.brush()
    .extent([[0,0],[SW,SH]])
    .on("brush end", ({ selection }) => {
      if (!selection) {
        state.brushedIds.clear();
        updateSelectionPanel([]);
        renderScatter();
        return;
      }
      const [[x0,y0],[x1,y1]] = selection;
      const brushed = data.filter(d => {
        const cx = xScale(Math.max(1, d[state.xField]));
        const cy = yScale(Math.max(1, d[state.yField]));
        return cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1;
      });
      state.brushedIds = new Set(brushed.map(d => d.id ?? d._key));
      updateSelectionPanel(brushed);
      renderScatter();
    });

  g.append("g").attr("class","brush").call(brush);

  // Update active count
  document.getElementById("active-count").textContent =
    `${data.length.toLocaleString()} records shown`;

  // Render companion charts
  renderHistogram(rawData);
  renderBarChart(rawData);
}

// ── AGGREGATE (ABSTRACT) ────────────────────────────────────
function aggregateData(data) {
  const groups = d3.group(data, d => d[state.colorField]);
  return Array.from(groups, ([key, rows], i) => {
    const obj = { _key: key, [state.colorField]: key, _isAggregate: true };
    ["age","bmi","children","charges"].forEach(f => {
      obj[f] = d3.mean(rows, r => r[f]);
    });
    obj.id = "agg_" + key;
    return obj;
  });
}

// ── HOVER / TOOLTIP (ELABORATE) ─────────────────────────────
const tooltipEl = document.getElementById("tooltip");

function onHover(event, d, rawData) {
  const container = document.getElementById("scatter-container");
  const rect = container.getBoundingClientRect();
  let x = event.clientX - rect.left + 14;
  let y = event.clientY - rect.top  - 14;
  if (x + 220 > rect.width)  x -= 230;
  if (y + 160 > rect.height) y -= 160;

  const label = d._isAggregate
    ? `Group: ${d[state.colorField]}`
    : `Record #${d.id + 1}`;

  tooltipEl.style.display = "block";
  tooltipEl.style.left = x + "px";
  tooltipEl.style.top  = y + "px";
  tooltipEl.innerHTML = `
    <div class="tt-name">${label}</div>
    ${d._isAggregate ? "<div class='tt-row' style='color:var(--accent2);font-size:0.62rem'>AGGREGATE AVERAGE</div>" : ""}
    <div class="tt-row">Age: <span>${fmt(d.age,"age")}</span></div>
    <div class="tt-row">Sex: <span>${d.sex || "—"}</span></div>
    <div class="tt-row">BMI: <span>${fmt(d.bmi,"bmi")}</span></div>
    <div class="tt-row">Children: <span>${fmt(d.children,"children")}</span></div>
    <div class="tt-row">Smoker: <span>${d.smoker || "—"}</span></div>
    <div class="tt-row">Region: <span>${d.region || "—"}</span></div>
    <div class="tt-row">Charges: <span style="color:var(--accent)">${fmt(d.charges,"charges")}</span></div>
  `;

  renderDetailPanel(d, getFiltered());
}

function onHoverOut() {
  tooltipEl.style.display = "none";
}

// ── SELECT (click) ───────────────────────────────────────────
function onSelectDot(d) {
  const key = d.id ?? d._key;
  if (state.selectedIds.has(key)) state.selectedIds.delete(key);
  else state.selectedIds.add(key);
  const sel = getFiltered().filter(r => state.selectedIds.has(r.id));
  updateSelectionPanel(sel);
  renderScatter();
}

function updateSelectionPanel(items) {
  const panel = document.getElementById("selection-panel");
  if (!items || items.length === 0) {
    panel.innerHTML = '<div class="hint-text">Click any dot to select.<br>Drag on chart to brush-select multiple.</div>';
    return;
  }
  const show = items.slice(0, 10);
  panel.innerHTML = show.map(d => `
    <div class="sel-card" onclick="window._selectCard(${d.id ?? '"' + d._key + '"'})">
      <div class="sel-dot" style="background:${getColor(d, state.colorField)}"></div>
      <div class="sel-info">
        <div>${d._isAggregate ? d[state.colorField] : `#${d.id+1} · Age ${d.age}`}</div>
        <div style="color:var(--text-dim);font-size:0.6rem">${d.smoker ? (d.smoker==="yes"?"🚬 Smoker":"Non-smoker") : ""} · ${d.region || ""}</div>
      </div>
      <div class="sel-charge">${fmt(d.charges,"charges")}</div>
    </div>`).join("") +
    (items.length > 10 ? `<div class="hint-text">+${items.length-10} more…</div>` : "") +
    `<button class="sel-clear" onclick="window._clearSelection()">✕ Clear Selection</button>`;
}

window._selectCard = function(id) {
  if (state.selectedIds.has(id)) state.selectedIds.delete(id);
  else state.selectedIds.add(id);
  const sel = getFiltered().filter(r => state.selectedIds.has(r.id));
  updateSelectionPanel(sel);
  renderScatter();
};
window._clearSelection = function() {
  state.selectedIds.clear();
  state.brushedIds.clear();
  updateSelectionPanel([]);
  renderScatter();
};

// ── DETAIL PANEL (ELABORATE) ─────────────────────────────────
function renderDetailPanel(d, allFiltered) {
  const panel = document.getElementById("detail-panel");
  const maxCharge = d3.max(allFiltered, r => r.charges) || 1;
  const maxBmi    = d3.max(allFiltered, r => r.bmi)     || 1;
  const maxAge    = d3.max(allFiltered, r => r.age)      || 1;

  const color = getColor(d, state.colorField);

  panel.innerHTML = `
    <div class="det-badge" style="color:${color};border-color:${color}">
      ${d._isAggregate ? "Group: " + d[state.colorField] : "Record #" + (d.id+1)}
    </div>
    <div class="stat-row"><span class="k">Age</span><span class="v">${fmt(d.age,"age")}</span></div>
    <div class="stat-row"><span class="k">Sex</span><span class="v">${d.sex || "—"}</span></div>
    <div class="stat-row"><span class="k">BMI</span><span class="v">${fmt(d.bmi,"bmi")}</span></div>
    <div class="stat-row"><span class="k">Children</span><span class="v">${fmt(d.children,"children")}</span></div>
    <div class="stat-row"><span class="k">Smoker</span><span class="v">${d.smoker || "—"}</span></div>
    <div class="stat-row"><span class="k">Region</span><span class="v">${d.region || "—"}</span></div>
    <div class="stat-row"><span class="k">Charges</span><span class="v" style="color:var(--accent)">${fmt(d.charges,"charges")}</span></div>
    <div class="mini-bar-section">
      ${miniBar("Charges vs Max",  d.charges, maxCharge, "#f0c060")}
      ${miniBar("BMI vs Max",      d.bmi,     maxBmi,    "#60c8f0")}
      ${miniBar("Age vs Max",      d.age,     maxAge,    "#80f0b0")}
    </div>
  `;
}

function miniBar(label, val, max, color) {
  const pct = val != null ? Math.min(100, (val / max) * 100) : 0;
  return `
    <div class="mini-bar-row">
      <div class="mini-bar-label">
        <span>${label}</span><span>${Math.round(pct)}%</span>
      </div>
      <div class="mini-bar-bg">
        <div class="mini-bar-fill" style="width:${pct}%;background:${color}"></div>
      </div>
    </div>`;
}

// ── HISTOGRAM (CONNECT) ──────────────────────────────────────
function renderHistogram(data) {
  const el   = document.getElementById("hist-svg");
  const rect = el.getBoundingClientRect();
  const W = rect.width, H = rect.height;
  if (W <= 0 || H <= 0) return;
  const mL=36, mB=22, mT=4, mR=8;

  const vals = data.map(d => d[state.xField]).filter(v => v != null);
  if (!vals.length) return;

  const xScale = state.scaleType === "log"
    ? d3.scaleLog().domain(d3.extent(vals)).range([mL, W-mR]).nice()
    : d3.scaleLinear().domain(d3.extent(vals)).range([mL, W-mR]).nice();

  const bins = d3.bin()
    .value(d => d[state.xField])
    .domain(xScale.domain())
    .thresholds(14)
    (data.filter(d => d[state.xField] != null));

  const yScale = d3.scaleLinear()
    .domain([0, d3.max(bins, b => b.length)])
    .range([H-mB, mT]);

  const svg = d3.select(el);
  svg.selectAll("*").remove();
  svg.attr("width", W).attr("height", H);

  svg.append("g").attr("class","axis")
    .attr("transform",`translate(0,${H-mB})`)
    .call(state.scaleType === "log"
      ? d3.axisBottom(xScale).ticks(4,"~s")
      : d3.axisBottom(xScale).ticks(5,"~s"));

  svg.append("g").attr("class","axis")
    .attr("transform",`translate(${mL},0)`)
    .call(d3.axisLeft(yScale).ticks(4));

  // CONNECT: highlight bins that contain selected/brushed points
  const activeIds = state.brushedIds.size > 0 ? state.brushedIds : state.selectedIds;

  svg.selectAll(".hbar").data(bins).join("rect")
    .attr("class","hbar")
    .attr("x",      d => xScale(d.x0) + 1)
    .attr("width",  d => Math.max(0, xScale(d.x1) - xScale(d.x0) - 2))
    .attr("y",      d => yScale(d.length))
    .attr("height", d => yScale(0) - yScale(d.length))
    .attr("fill", d => {
      if (activeIds.size > 0) {
        return d.some(r => activeIds.has(r.id)) ? "#f0c060" : "#262a3a";
      }
      return "#f0c060";
    })
    .attr("fill-opacity", d => {
      if (activeIds.size > 0) {
        return d.some(r => activeIds.has(r.id)) ? 0.85 : 0.3;
      }
      return 0.65;
    })
    .attr("rx", 1);
}

// ── BAR CHART (ABSTRACT) ─────────────────────────────────────
function renderBarChart(data) {
  const el   = document.getElementById("bar-svg");
  const rect = el.getBoundingClientRect();
  const W = rect.width, H = rect.height;
  if (W <= 0 || H <= 0) return;
  const mL=52, mB=28, mT=4, mR=8;

  // Group by colorField and average charges
  const groups = d3.group(data, d => d[state.colorField]);
  let barData = Array.from(groups, ([key, rows]) => ({
    key,
    value: d3.mean(rows, r => r.charges),
    color: getColor({ [state.colorField]: key }, state.colorField)
  })).filter(d => d.value != null);

  // RECONFIGURE: sort
  if (state.sortBy === "value")     barData.sort((a,b) => b.value - a.value);
  if (state.sortBy === "value-asc") barData.sort((a,b) => a.value - b.value);
  if (state.sortBy === "alpha")     barData.sort((a,b) => a.key.localeCompare(b.key));

  const xScale = d3.scaleBand()
    .domain(barData.map(d => d.key))
    .range([mL, W-mR]).padding(0.3);

  const yScale = d3.scaleLinear()
    .domain([0, d3.max(barData, d => d.value) * 1.12])
    .range([H-mB, mT]);

  const svg = d3.select(el);
  svg.selectAll("*").remove();
  svg.attr("width", W).attr("height", H);

  svg.append("g").attr("class","axis")
    .attr("transform",`translate(0,${H-mB})`)
    .call(d3.axisBottom(xScale).tickSize(0))
    .selectAll("text")
    .attr("font-size",9).attr("dy","1.1em");

  svg.append("g").attr("class","axis")
    .attr("transform",`translate(${mL},0)`)
    .call(d3.axisLeft(yScale).ticks(4,"~s").tickSize(2));

  svg.selectAll(".bbar").data(barData).join("rect")
    .attr("class","bbar")
    .attr("x",      d => xScale(d.key))
    .attr("width",  xScale.bandwidth())
    .attr("y",      d => yScale(d.value))
    .attr("height", d => yScale(0) - yScale(d.value))
    .attr("fill",   d => d.color)
    .attr("fill-opacity", 0.8)
    .attr("rx", 1);

  // Value labels on bars
  svg.selectAll(".blabel").data(barData).join("text")
    .attr("class","blabel")
    .attr("x", d => xScale(d.key) + xScale.bandwidth()/2)
    .attr("y", d => yScale(d.value) - 3)
    .attr("text-anchor","middle")
    .attr("font-size", 8)
    .attr("fill","var(--text-dim)")
    .text(d => "$" + d3.format(",.0f")(d.value));
}

// ── TABLE VIEW ───────────────────────────────────────────────
let tableData = [];

function renderTable() {
  const filtered = getFiltered();
  let sorted = [...filtered];
  const { col, dir } = state.tableSort;
  sorted.sort((a,b) => {
    const av = a[col], bv = b[col];
    if (typeof av === "number") return dir === "asc" ? av-bv : bv-av;
    return dir === "asc" ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
  });
  tableData = sorted;

  const body = document.getElementById("table-body");
  body.innerHTML = sorted.map(d => `
    <tr class="${state.selectedIds.has(d.id) ? "row-selected" : ""}"
        onclick="window._tableRowClick(${d.id})" style="cursor:pointer">
      <td>${d.age}</td>
      <td>${d.sex}</td>
      <td>${fmt(d.bmi,"bmi")}</td>
      <td>${d.children}</td>
      <td style="color:${d.smoker==="yes"?"var(--accent3)":"var(--accent2)"}">${d.smoker}</td>
      <td>${d.region}</td>
      <td style="color:var(--accent)">${fmt(d.charges,"charges")}</td>
    </tr>`).join("");
}

window._tableRowClick = function(id) {
  const d = ALL_DATA.find(r => r.id === id);
  if (d) { onSelectDot(d); renderDetailPanel(d, getFiltered()); }
};

// Table sort on column header click
document.querySelectorAll("#data-table th").forEach(th => {
  th.addEventListener("click", () => {
    const col = th.dataset.col;
    if (!col) return;
    if (state.tableSort.col === col)
      state.tableSort.dir = state.tableSort.dir === "asc" ? "desc" : "asc";
    else { state.tableSort.col = col; state.tableSort.dir = "desc"; }
    renderTable();
  });
});

// ── EVENT WIRING ─────────────────────────────────────────────

// ENCODE controls
document.getElementById("sel-x").addEventListener("change", e => { state.xField = e.target.value; render(); });
document.getElementById("sel-y").addEventListener("change", e => { state.yField = e.target.value; render(); });
document.getElementById("sel-color").addEventListener("change", e => { state.colorField = e.target.value; render(); });
document.getElementById("sel-size").addEventListener("change", e => { state.sizeField = e.target.value; render(); });

// RECONFIGURE
document.getElementById("scale-linear").addEventListener("click", () => {
  state.scaleType = "linear";
  document.getElementById("scale-linear").classList.add("active");
  document.getElementById("scale-log").classList.remove("active");
  render();
});
document.getElementById("scale-log").addEventListener("click", () => {
  state.scaleType = "log";
  document.getElementById("scale-log").classList.add("active");
  document.getElementById("scale-linear").classList.remove("active");
  render();
});
document.getElementById("sel-sort").addEventListener("change", e => { state.sortBy = e.target.value; render(); });

// FILTER: age range
const ageMin = document.getElementById("age-min");
const ageMax = document.getElementById("age-max");
function updateAge() {
  let lo = +ageMin.value, hi = +ageMax.value;
  if (lo > hi) { const t=lo; lo=hi; hi=t; }
  state.ageMin = lo; state.ageMax = hi;
  document.getElementById("age-label").textContent = `${lo} – ${hi}`;
  render();
}
ageMin.addEventListener("input", updateAge);
ageMax.addEventListener("input", updateAge);

// FILTER: bmi range
const bmiMin = document.getElementById("bmi-min");
const bmiMax = document.getElementById("bmi-max");
function updateBmi() {
  let lo = +bmiMin.value, hi = +bmiMax.value;
  if (lo > hi) { const t=lo; lo=hi; hi=t; }
  state.bmiMin = lo; state.bmiMax = hi;
  document.getElementById("bmi-label").textContent = `${lo} – ${hi}`;
  render();
}
bmiMin.addEventListener("input", updateBmi);
bmiMax.addEventListener("input", updateBmi);

// FILTER: smoker buttons
document.querySelectorAll("#smoker-filter .flt-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#smoker-filter .flt-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    state.smokerFilter = btn.dataset.val;
    render();
  });
});

// FILTER: sex buttons
document.querySelectorAll("#sex-filter .flt-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#sex-filter .flt-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    state.sexFilter = btn.dataset.val;
    render();
  });
});

// FILTER: region buttons
document.querySelectorAll("#region-filter .flt-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#region-filter .flt-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    state.regionFilter = btn.dataset.val;
    render();
  });
});

// VIEW toggle: scatter / table
document.getElementById("btn-scatter").addEventListener("click", () => {
  state.viewMode = "scatter";
  document.getElementById("btn-scatter").classList.add("active");
  document.getElementById("btn-table").classList.remove("active");
  document.getElementById("scatter-view").style.display = "flex";
  document.getElementById("table-view").style.display   = "none";
  render();
});
document.getElementById("btn-table").addEventListener("click", () => {
  state.viewMode = "table";
  document.getElementById("btn-table").classList.add("active");
  document.getElementById("btn-scatter").classList.remove("active");
  document.getElementById("scatter-view").style.display = "none";
  document.getElementById("table-view").style.display   = "block";
  renderTable();
});

// ABSTRACT toggle
document.getElementById("btn-individual").addEventListener("click", () => {
  state.abstractMode = "individual";
  document.getElementById("btn-individual").classList.add("active");
  document.getElementById("btn-aggregate").classList.remove("active");
  render();
});
document.getElementById("btn-aggregate").addEventListener("click", () => {
  state.abstractMode = "aggregate";
  document.getElementById("btn-aggregate").classList.add("active");
  document.getElementById("btn-individual").classList.remove("active");
  render();
});

// Resize
window.addEventListener("resize", () => render());

// ── MAIN RENDER ──────────────────────────────────────────────
function render() {
  renderScatter();
  if (state.viewMode === "table") renderTable();
}
