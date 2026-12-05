const charts = {};
const COLOR_CHARCOAL = 0x6b7280;
const COLOR_DARK = 0x374151;
const COLOR_SLATE_MID = 0x9ca3af;
const COLOR_MUTED_LINE = 0xd1d5db;
const COLOR_ALERT = 0xe55353;

let lowestCategoryName = "All";

function formatCompact(val) {
  if (val >= 1e9) return "$" + (val / 1e9).toFixed(2) + "B";
  if (val >= 1e6) return "$" + (val / 1e6).toFixed(1) + "M";
  if (val >= 1e3) return "$" + (val / 1e3).toFixed(0) + "K";
  return "$" + Number(val).toFixed(0);
}

function createRoot(divId) {
  if (charts[divId]) charts[divId].dispose();
  const root = am5.Root.new(divId);
  root.setThemes([am5themes_Animated.new(root)]);
  charts[divId] = root;
  return root;
}

// 1. Horizontal Alert Bar Chart (Categories)
function renderAlertHorizontalBar(divId, data, categoryField, valueField, thresholdFn) {
  const root = createRoot(divId);
  const chart = root.container.children.push(am5xy.XYChart.new(root, {
    panX: false, panY: false, layout: root.verticalLayout, paddingRight: 52
  }));

  const coloredData = [...data].reverse().map(item => ({
    ...item,
    isAlert: Boolean(thresholdFn(item))
  }));

  const yAxis = chart.yAxes.push(am5xy.CategoryAxis.new(root, {
    categoryField,
    renderer: am5xy.AxisRendererY.new(root, { minGridDistance: 12 })
  }));
  yAxis.get("renderer").grid.template.set("visible", false);
  yAxis.get("renderer").labels.template.setAll({ fontSize: 11, fill: am5.color(COLOR_DARK) });
  yAxis.data.setAll(coloredData);

  const xAxis = chart.xAxes.push(am5xy.ValueAxis.new(root, {
    extraMax: 0.2,
    renderer: am5xy.AxisRendererX.new(root, { visible: false })
  }));
  xAxis.get("renderer").grid.template.set("visible", false);
  xAxis.get("renderer").labels.template.set("visible", false);

  const series = chart.series.push(am5xy.ColumnSeries.new(root, {
    xAxis, yAxis, valueXField: valueField, categoryYField: categoryField,
    tooltip: am5.Tooltip.new(root, { labelText: "{categoryY}: ${valueX.formatNumber('#,###.00')}" })
  }));

  series.columns.template.setAll({
    height: am5.percent(66),
    cornerRadiusTR: 3,
    cornerRadiusBR: 3,
    strokeOpacity: 0
  });

  series.columns.template.adapters.add("fill", (fill, target) => {
    const ctx = target.dataItem?.dataContext;
    return am5.color(ctx && ctx.isAlert ? COLOR_ALERT : COLOR_CHARCOAL);
  });

  series.bullets.push(() => am5.Bullet.new(root, {
    locationX: 1,
    sprite: am5.Label.new(root, {
      text: "${valueX.formatNumber('#,###.0a')}",
      fill: am5.color(COLOR_DARK),
      fontSize: 10.5,
      fontWeight: "600",
      centerY: am5.p50,
      dx: 5,
      populateText: true
    })
  }));

  series.data.setAll(coloredData);
  series.appear(500);
}

// 2. Semi-Circle Donut Chart (Store Format Channel Share)
function renderStoreDonutChart(divId, data) {
  const root = createRoot(divId);
  const chart = root.container.children.push(am5percent.PieChart.new(root, {
    startAngle: 180,
    endAngle: 360,
    radius: am5.percent(76),
    innerRadius: am5.percent(54),
    centerY: am5.percent(62),
    y: am5.percent(62),
    layout: root.verticalLayout
  }));

  const avg = data.reduce((s, d) => s + d.revenue, 0) / (data.length || 1);

  const series = chart.series.push(am5percent.PieSeries.new(root, {
    valueField: "revenue",
    categoryField: "store_type",
    startAngle: 180,
    endAngle: 360,
    alignLabels: true
  }));

  series.get("colors").set("colors", [
    am5.color(COLOR_DARK),
    am5.color(COLOR_SLATE_MID),
    am5.color(COLOR_ALERT),
    am5.color(COLOR_CHARCOAL)
  ]);

  series.slices.template.setAll({
    cornerRadius: 4,
    stroke: am5.color(0xffffff),
    strokeWidth: 2,
    tooltipText: "{category}: ${value.formatNumber('#,###')} ({valuePercentTotal.formatNumber('0.0')}%)"
  });

  series.slices.template.adapters.add("fill", (fill, target) => {
    const ctx = target.dataItem?.dataContext;
    if (ctx && ctx.revenue < avg) return am5.color(COLOR_ALERT);
    return fill;
  });

  series.labels.template.setAll({
    text: "{category}\n{valuePercentTotal.formatNumber('0.0')}%",
    fontSize: 10,
    fill: am5.color(COLOR_DARK),
    maxWidth: 95,
    oversizedBehavior: "wrap",
    textAlign: "center"
  });

  series.ticks.template.setAll({
    length: 8
  });

  series.data.setAll(data);
  series.appear(500, 80);
}

// 3. Dual-Axis Combo Chart: Campaign Revenue Bars + ROAS Efficiency Line
function renderCampaignComboChart(divId, data) {
  const root = createRoot(divId);
  const chart = root.container.children.push(am5xy.XYChart.new(root, {
    panX: false, panY: false, layout: root.verticalLayout
  }));

  const avgRev = data.reduce((s, d) => s + d.revenue, 0) / (data.length || 1);
  const enriched = data.map(d => ({
    ...d,
    shortName: d.campaign_name.split(" ").slice(0, 2).join(" "),
    isAlert: d.roas < 1 || d.revenue < avgRev
  }));

  const xAxis = chart.xAxes.push(am5xy.CategoryAxis.new(root, {
    categoryField: "shortName",
    renderer: am5xy.AxisRendererX.new(root, { minGridDistance: 20 })
  }));
  xAxis.get("renderer").grid.template.set("visible", false);
  xAxis.get("renderer").labels.template.setAll({
    rotation: -22, centerY: am5.p50, centerX: am5.p100, fontSize: 10, fill: am5.color(COLOR_DARK)
  });
  xAxis.data.setAll(enriched);

  const yAxisRev = chart.yAxes.push(am5xy.ValueAxis.new(root, {
    numberFormat: "$#,###a",
    renderer: am5xy.AxisRendererY.new(root, {})
  }));
  yAxisRev.get("renderer").labels.template.setAll({ fontSize: 10, fill: am5.color(COLOR_CHARCOAL) });

  const yAxisRoas = chart.yAxes.push(am5xy.ValueAxis.new(root, {
    renderer: am5xy.AxisRendererY.new(root, { opposite: true })
  }));
  yAxisRoas.get("renderer").grid.template.set("visible", false);
  yAxisRoas.get("renderer").labels.template.setAll({ fontSize: 10, fill: am5.color(COLOR_DARK) });

  const revSeries = chart.series.push(am5xy.ColumnSeries.new(root, {
    xAxis, yAxis: yAxisRev, valueYField: "revenue", categoryXField: "shortName",
    tooltip: am5.Tooltip.new(root, {
      labelText: "{campaign_name}\nRevenue: ${valueY.formatNumber('#,###')}\nROAS: {roas}x"
    })
  }));
  revSeries.columns.template.setAll({ width: am5.percent(55), cornerRadiusTL: 3, cornerRadiusTR: 3, strokeOpacity: 0 });
  revSeries.columns.template.adapters.add("fill", (fill, target) => {
    const ctx = target.dataItem?.dataContext;
    return am5.color(ctx && ctx.isAlert ? COLOR_ALERT : COLOR_SLATE_MID);
  });
  revSeries.data.setAll(enriched);

  const roasSeries = chart.series.push(am5xy.LineSeries.new(root, {
    xAxis, yAxis: yAxisRoas, valueYField: "roas", categoryXField: "shortName",
    stroke: am5.color(COLOR_DARK),
    tooltip: am5.Tooltip.new(root, { labelText: "ROAS: {valueY}x" })
  }));
  roasSeries.strokes.template.setAll({ strokeWidth: 2.2 });
  roasSeries.bullets.push(() => am5.Bullet.new(root, {
    sprite: am5.Circle.new(root, { radius: 4, fill: am5.color(COLOR_DARK) })
  }));
  roasSeries.data.setAll(enriched);

  chart.set("cursor", am5xy.XYCursor.new(root, {}));
  revSeries.appear(500);
}

// 4. Lollipop Dot-Plot Chart (Top Products SKU Leaderboard)
function renderLollipopChart(divId, data) {
  const root = createRoot(divId);
  const chart = root.container.children.push(am5xy.XYChart.new(root, {
    panX: false, panY: false, layout: root.verticalLayout, paddingRight: 52
  }));

  const avg = data.reduce((s, d) => s + d.revenue, 0) / (data.length || 1);
  const formatted = [...data].reverse().map(d => ({
    ...d,
    isAlert: d.revenue < avg
  }));

  const yAxis = chart.yAxes.push(am5xy.CategoryAxis.new(root, {
    categoryField: "product_name",
    renderer: am5xy.AxisRendererY.new(root, { minGridDistance: 12 })
  }));
  yAxis.get("renderer").grid.template.set("visible", false);
  yAxis.get("renderer").labels.template.setAll({
    fontSize: 11, fill: am5.color(COLOR_DARK), maxWidth: 145, oversizedBehavior: "truncate"
  });
  yAxis.data.setAll(formatted);

  const xAxis = chart.xAxes.push(am5xy.ValueAxis.new(root, {
    extraMax: 0.22,
    renderer: am5xy.AxisRendererX.new(root, { visible: false })
  }));
  xAxis.get("renderer").grid.template.set("visible", false);
  xAxis.get("renderer").labels.template.set("visible", false);

  const series = chart.series.push(am5xy.ColumnSeries.new(root, {
    xAxis, yAxis, valueXField: "revenue", categoryYField: "product_name",
    tooltip: am5.Tooltip.new(root, { labelText: "{categoryY}: ${valueX.formatNumber('#,###.00')}" })
  }));

  series.columns.template.setAll({
    height: 3,
    fill: am5.color(COLOR_MUTED_LINE),
    strokeOpacity: 0
  });

  series.bullets.push((root, series, dataItem) => {
    const isAlert = dataItem.dataContext.isAlert;
    const container = am5.Container.new(root, {});
    container.children.push(am5.Circle.new(root, {
      radius: 6,
      fill: am5.color(isAlert ? COLOR_ALERT : COLOR_DARK),
      centerX: am5.p50,
      centerY: am5.p50
    }));
    container.children.push(am5.Label.new(root, {
      text: "${valueX.formatNumber('#,###.0a')}",
      fill: am5.color(COLOR_DARK),
      fontSize: 10.5,
      fontWeight: "600",
      centerY: am5.p50,
      dx: 10,
      populateText: true
    }));
    return am5.Bullet.new(root, { locationX: 1, sprite: container });
  });

  series.data.setAll(formatted);
  series.appear(500);
}

// 5. Monthly Revenue Trend Line Chart
function renderTrendLine(divId, data, valueField) {
  const root = createRoot(divId);
  const chart = root.container.children.push(am5xy.XYChart.new(root, {
    panX: false, panY: false, layout: root.verticalLayout
  }));

  const avg = data.length ? data.reduce((s, d) => s + d[valueField], 0) / data.length : 0;
  const enriched = data.map(d => ({ ...d, benchmark: Math.round(avg) }));

  const xAxis = chart.xAxes.push(am5xy.CategoryAxis.new(root, {
    categoryField: "period",
    renderer: am5xy.AxisRendererX.new(root, { minGridDistance: 55 })
  }));
  xAxis.get("renderer").grid.template.set("visible", false);
  xAxis.get("renderer").labels.template.setAll({ fontSize: 10.5, fill: am5.color(COLOR_CHARCOAL) });
  xAxis.data.setAll(enriched);

  const yAxis = chart.yAxes.push(am5xy.ValueAxis.new(root, {
    extraMax: 0.15,
    renderer: am5xy.AxisRendererY.new(root, {})
  }));
  yAxis.get("renderer").grid.template.setAll({ strokeOpacity: 0.06 });
  yAxis.get("renderer").labels.template.set("visible", false);

  const benchSeries = chart.series.push(am5xy.LineSeries.new(root, {
    xAxis, yAxis, valueYField: "benchmark", categoryXField: "period",
    stroke: am5.color(COLOR_MUTED_LINE)
  }));
  benchSeries.strokes.template.setAll({ strokeWidth: 1.5, strokeDasharray: [3, 3] });
  benchSeries.data.setAll(enriched);

  const mainSeries = chart.series.push(am5xy.LineSeries.new(root, {
    xAxis, yAxis, valueYField: valueField, categoryXField: "period",
    stroke: am5.color(COLOR_DARK),
    tooltip: am5.Tooltip.new(root, { labelText: "{categoryX}: ${valueY.formatNumber('#,###')}" })
  }));
  mainSeries.strokes.template.setAll({ strokeWidth: 2.2 });
  mainSeries.bullets.push(() => am5.Bullet.new(root, {
    sprite: am5.Circle.new(root, { radius: 3.5, fill: am5.color(COLOR_DARK) })
  }));
  mainSeries.data.setAll(enriched);

  chart.set("cursor", am5xy.XYCursor.new(root, {}));
  mainSeries.appear(500);
}

// 6. Vertical Column Chart (Sales Representatives Leaderboard)
function renderSalespersonColumnChart(divId, data) {
  const root = createRoot(divId);
  const chart = root.container.children.push(am5xy.XYChart.new(root, {
    panX: false, panY: false, layout: root.verticalLayout
  }));

  const avg = data.reduce((s, d) => s + d.revenue, 0) / (data.length || 1);
  const enriched = data.map(d => ({
    ...d,
    firstName: d.salesperson_name.split(" ")[0],
    isAlert: d.revenue < avg
  }));

  const xAxis = chart.xAxes.push(am5xy.CategoryAxis.new(root, {
    categoryField: "firstName",
    renderer: am5xy.AxisRendererX.new(root, { minGridDistance: 15 })
  }));
  xAxis.get("renderer").grid.template.set("visible", false);
  xAxis.get("renderer").labels.template.setAll({ fontSize: 10.5, fill: am5.color(COLOR_DARK) });
  xAxis.data.setAll(enriched);

  const yAxis = chart.yAxes.push(am5xy.ValueAxis.new(root, {
    extraMax: 0.16,
    renderer: am5xy.AxisRendererY.new(root, { visible: false })
  }));
  yAxis.get("renderer").grid.template.set("visible", false);
  yAxis.get("renderer").labels.template.set("visible", false);

  const series = chart.series.push(am5xy.ColumnSeries.new(root, {
    xAxis, yAxis, valueYField: "revenue", categoryXField: "firstName",
    tooltip: am5.Tooltip.new(root, {
      labelText: "{salesperson_name} ({role})\nRevenue: ${valueY.formatNumber('#,###.00')}"
    })
  }));

  series.columns.template.setAll({
    width: am5.percent(52),
    cornerRadiusTL: 4,
    cornerRadiusTR: 4,
    strokeOpacity: 0
  });

  series.columns.template.adapters.add("fill", (fill, target) => {
    const ctx = target.dataItem?.dataContext;
    return am5.color(ctx && ctx.isAlert ? COLOR_ALERT : COLOR_CHARCOAL);
  });

  series.bullets.push(() => am5.Bullet.new(root, {
    locationY: 1,
    sprite: am5.Label.new(root, {
      text: "${valueY.formatNumber('#,###.0a')}",
      fill: am5.color(COLOR_DARK),
      fontSize: 10,
      fontWeight: "600",
      centerX: am5.p50,
      centerY: am5.p100,
      dy: -4,
      populateText: true
    })
  }));

  series.data.setAll(enriched);
  series.appear(500);
}

// Dynamic Prescriptive Call-to-Action Generator
function updateCallToAction(data) {
  const sortedCats = [...(data.categories || [])].sort((a, b) => a.revenue - b.revenue);
  const lowestCat = sortedCats[0];
  const sortedCamps = [...(data.campaigns || [])].sort((a, b) => a.roas - b.roas);
  const lowestCamp = sortedCamps[0];
  const highestCamp = [...(data.campaigns || [])].sort((a, b) => b.roas - a.roas)[0];

  lowestCategoryName = lowestCat ? lowestCat.category : "All";

  const headline = document.getElementById("ctaHeadline");
  const focusBtn = document.getElementById("ctaFilterWorstBtn");

  if (lowestCat && lowestCamp && highestCamp) {
    headline.innerHTML =
      `<strong>${lowestCat.category}</strong> trails category peers (${formatCompact(lowestCat.revenue)}). ` +
      `Reallocate ad spend from <strong>${lowestCamp.campaign_name}</strong> (${lowestCamp.roas}x ROAS) ` +
      `to <strong>${highestCamp.campaign_name}</strong> (${highestCamp.roas}x ROAS).`;
    focusBtn.textContent = `Focus ${lowestCat.category}`;
  } else {
    headline.textContent = "All visible segments are performing within expected thresholds.";
  }
}

async function initFilters() {
  const res = await fetch("/api/filters");
  const filters = await res.json();
  const fill = (id, list) => {
    const el = document.getElementById(id);
    list.forEach(v => {
      const o = document.createElement("option");
      o.value = v;
      o.textContent = v;
      el.appendChild(o);
    });
  };
  fill("filterYear", filters.years);
  fill("filterCategory", filters.categories);
  fill("filterStore", filters.store_types);
  fill("filterSegment", filters.segments);
}

async function updateDashboard() {
  const params = new URLSearchParams({
    year: document.getElementById("filterYear").value,
    category: document.getElementById("filterCategory").value,
    store_type: document.getElementById("filterStore").value,
    segment: document.getElementById("filterSegment").value
  });

  const res = await fetch(`/api/dashboard?${params.toString()}`);
  const data = await res.json();

  document.getElementById("kpiRevenue").textContent = formatCompact(data.kpis.total_revenue);
  document.getElementById("kpiOrders").textContent = data.kpis.total_orders.toLocaleString();
  document.getElementById("kpiAov").textContent = formatCompact(data.kpis.aov);
  document.getElementById("kpiCustomers").textContent = data.kpis.active_customers.toLocaleString();

  const avgOf = (arr) => arr.reduce((s, d) => s + d.revenue, 0) / (arr.length || 1);

  renderAlertHorizontalBar("categoryChart", data.categories, "category", "revenue", d => d.revenue < avgOf(data.categories));
  renderStoreDonutChart("storeDonutChart", data.stores);
  renderCampaignComboChart("campaignComboChart", data.campaigns);
  renderLollipopChart("productLollipopChart", (data.top_products || []).slice(0, 8));
  renderTrendLine("revenueTrendChart", data.trend, "revenue");
  renderSalespersonColumnChart("salespersonColumnChart", (data.salespersons || []).slice(0, 8));

  updateCallToAction(data);
}

document.addEventListener("DOMContentLoaded", async () => {
  await initFilters();
  await updateDashboard();

  ["filterYear", "filterCategory", "filterStore", "filterSegment"].forEach(id => {
    document.getElementById(id).addEventListener("change", updateDashboard);
  });

  document.getElementById("resetBtn").addEventListener("click", () => {
    ["filterYear", "filterCategory", "filterStore", "filterSegment"].forEach(id => {
      document.getElementById(id).value = "All";
    });
    updateDashboard();
  });

  document.getElementById("ctaFilterWorstBtn").addEventListener("click", () => {
    const catSelect = document.getElementById("filterCategory");
    if (lowestCategoryName && [...catSelect.options].some(o => o.value === lowestCategoryName)) {
      catSelect.value = lowestCategoryName;
      updateDashboard();
    }
  });

  document.getElementById("ctaExportBtn").addEventListener("click", () => {
    const summary = [
      "EXECUTIVE RETAIL SCORECARD — ACTION BRIEF",
      `Generated: ${new Date().toLocaleString()}`,
      `Filters: Year=${document.getElementById("filterYear").value}, Category=${document.getElementById("filterCategory").value}, Channel=${document.getElementById("filterStore").value}, Segment=${document.getElementById("filterSegment").value}`,
      `Gross Revenue: ${document.getElementById("kpiRevenue").textContent} | Orders: ${document.getElementById("kpiOrders").textContent} | AOV: ${document.getElementById("kpiAov").textContent} | Active Customers: ${document.getElementById("kpiCustomers").textContent}`,
      `Priority Action: ${document.getElementById("ctaHeadline").textContent}`
    ].join("\n");

    const blob = new Blob([summary], { type: "text/plain" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "Executive_Action_Brief.txt";
    link.click();
  });
});