const controls = {
  arrivalRate: document.getElementById("arrivalRate"),
  cashiers: document.getElementById("cashiers"),
  prepStaff: document.getElementById("prepStaff"),
  prepTime: document.getElementById("prepTime"),
  layout: () => document.querySelector("input[name='layout']:checked").value
};

const outputs = {
  arrivalRate: document.getElementById("arrivalRateOut"),
  cashiers: document.getElementById("cashiersOut"),
  prepStaff: document.getElementById("prepStaffOut"),
  prepTime: document.getElementById("prepTimeOut"),
  scoreWait: document.getElementById("scoreWait"),
  scoreServed: document.getElementById("scoreServed"),
  scoreLost: document.getElementById("scoreLost"),
  avgWait: document.getElementById("avgWait"),
  throughput: document.getElementById("throughput"),
  queueLength: document.getElementById("queueLength"),
  utilization: document.getElementById("utilization"),
  bottleneckText: document.getElementById("bottleneckText"),
  recommendationText: document.getElementById("recommendationText"),
  scenarioLabel: document.getElementById("scenarioLabel"),
  cafeMap: document.getElementById("cafeMap"),
  layoutModeBadge: document.getElementById("layoutModeBadge"),
  layoutNote: document.getElementById("layoutNote"),
  simClock: document.getElementById("simClock"),
  queueCapBadge: document.getElementById("queueCapBadge"),
  orderCapBadge: document.getElementById("orderCapBadge"),
  prepCapBadge: document.getElementById("prepCapBadge"),
  pickupCapBadge: document.getElementById("pickupCapBadge"),
  seatCapBadge: document.getElementById("seatCapBadge"),
  queueMeter: document.getElementById("queueMeter"),
  orderMeter: document.getElementById("orderMeter"),
  prepMeter: document.getElementById("prepMeter"),
  pickupMeter: document.getElementById("pickupMeter"),
  queueCapacityText: document.getElementById("queueCapacityText"),
  orderCapacityText: document.getElementById("orderCapacityText"),
  prepCapacityText: document.getElementById("prepCapacityText"),
  pickupCapacityText: document.getElementById("pickupCapacityText"),
  facilityInsight: document.getElementById("facilityInsight")
};

const customersLayer = document.getElementById("customersLayer");
const playBtn = document.getElementById("playBtn");
const resetBtn = document.getElementById("resetBtn");
const rushBtn = document.getElementById("rushBtn");
const recordBtn = document.getElementById("recordBtn");
const copyScrumBtn = document.getElementById("copyScrumBtn");
const scrumText = document.getElementById("scrumText");
const clearRecordsBtn = document.getElementById("clearRecordsBtn");
const recordsBody = document.getElementById("recordsBody");
const fillBuilderBtn = document.getElementById("fillBuilderBtn");
const copyReportBtn = document.getElementById("copyReportBtn");
const reportPreview = document.getElementById("reportPreview");
const problemInput = document.getElementById("problemInput");
const evidenceInput = document.getElementById("evidenceInput");
const recommendationInput = document.getElementById("recommendationInput");
const impactInput = document.getElementById("impactInput");
const missionProgress = document.getElementById("missionProgress");
const rubricScore = document.getElementById("rubricScore");
const missionChecks = Array.from(document.querySelectorAll(".mission-check"));
const rubricChecks = Array.from(document.querySelectorAll(".rubric-check"));

const SIM_MINUTES_PER_TICK = 0.25;
const TICK_MS = 220;
const MAX_VISIBLE_CUSTOMERS = 44;
const MAX_PATIENCE = 18;
const ZONE_CAPACITY = {
  queue: 10,
  pickup: 6,
  seating: 18
};

let state = createInitialState();
let isRunning = true;
let scenarioRecords = [];

function createInitialState() {
  return {
    minute: 0,
    nextArrival: 0,
    idCounter: 0,
    queue: [],
    ordering: [],
    prepQueue: [],
    preparing: [],
    pickup: [],
    leaving: [],
    served: 0,
    lost: 0,
    totalWait: 0,
    prepBusyMinutes: 0
  };
}

function settings() {
  const layout = controls.layout();
  const layoutBonus = layout === "improved" ? 0.82 : 1;
  const pickupDelay = layout === "improved" ? 0.45 : 1.35;

  return {
    arrivalRate: Number(controls.arrivalRate.value),
    cashiers: Number(controls.cashiers.value),
    prepStaff: Number(controls.prepStaff.value),
    prepTime: Number(controls.prepTime.value) * layoutBonus,
    orderTime: layout === "improved" ? 1.05 : 1.35,
    pickupDelay,
    layout
  };
}

function updateControlLabels() {
  const s = settings();
  outputs.arrivalRate.textContent = s.arrivalRate;
  outputs.cashiers.textContent = `${s.cashiers} ${s.cashiers === 1 ? "station" : "stations"}`;
  outputs.prepStaff.textContent = `${s.prepStaff} people`;
  outputs.prepTime.textContent = `${Number(controls.prepTime.value).toFixed(1)} min/order`;

  if (s.layout === "current") {
    outputs.scenarioLabel.textContent = "Current layout: limited queue space, one ordering station, shared pickup area, and crowded counter flow.";
    outputs.layoutModeBadge.textContent = "Current layout";
    outputs.layoutNote.textContent = "Issue: pickup crowds the ordering line and slows employee movement.";
    outputs.cafeMap.classList.remove("improved-layout");
  } else {
    outputs.scenarioLabel.textContent = "Improved layout: larger usable queue path, separate pickup flow, clearer counter access, and reduced movement waste.";
    outputs.layoutModeBadge.textContent = "Improved layout";
    outputs.layoutNote.textContent = "Improvement: pickup is separated from the line, reducing confusion and blocking.";
    outputs.cafeMap.classList.add("improved-layout");
  }
}

function resetSimulation() {
  state = createInitialState();
  customersLayer.innerHTML = "";
  render();
}

function intervalBetweenArrivals(ratePerHour) {
  return 60 / ratePerHour;
}

function spawnCustomer() {
  const customer = {
    id: state.idCounter++,
    stage: "queue",
    enteredAt: state.minute,
    stageStartedAt: state.minute,
    remaining: 0,
    element: document.createElement("div")
  };

  customer.element.className = "customer";
  customer.element.title = "Waiting customer";
  customersLayer.appendChild(customer.element);
  state.queue.push(customer);
}

function advanceQueue(s) {
  while (state.queue.length > 0 && state.ordering.length < s.cashiers) {
    const customer = state.queue.shift();
    customer.stage = "ordering";
    customer.stageStartedAt = state.minute;
    customer.remaining = s.orderTime;
    customer.element.className = "customer ordering";
    customer.element.title = "Customer ordering";
    state.ordering.push(customer);
  }

  state.queue = state.queue.filter((customer) => {
    const waited = state.minute - customer.enteredAt;
    if (waited <= MAX_PATIENCE) return true;

    customer.stage = "leaving";
    customer.element.className = "customer leaving";
    customer.element.title = "Customer leaving";
    state.leaving.push(customer);
    state.lost += 1;
    return false;
  });
}

function advanceOrdering(s) {
  state.ordering.forEach((customer) => {
    customer.remaining -= SIM_MINUTES_PER_TICK;
  });

  const stillOrdering = [];
  state.ordering.forEach((customer) => {
    if (customer.remaining <= 0) {
      customer.stage = "prepQueue";
      customer.stageStartedAt = state.minute;
      customer.element.className = "customer prep";
      customer.element.title = "Order waiting for prep";
      state.prepQueue.push(customer);
    } else {
      stillOrdering.push(customer);
    }
  });
  state.ordering = stillOrdering;
}

function advancePrep(s) {
  while (state.prepQueue.length > 0 && state.preparing.length < s.prepStaff) {
    const customer = state.prepQueue.shift();
    const drinkComplexity = 0.75 + Math.random() * 0.55;
    customer.stage = "preparing";
    customer.stageStartedAt = state.minute;
    customer.remaining = s.prepTime * drinkComplexity;
    customer.element.className = "customer prep";
    customer.element.title = "Order in prep";
    state.preparing.push(customer);
  }

  state.prepBusyMinutes += state.preparing.length * SIM_MINUTES_PER_TICK;
  state.preparing.forEach((customer) => {
    customer.remaining -= SIM_MINUTES_PER_TICK;
  });

  const stillPreparing = [];
  state.preparing.forEach((customer) => {
    if (customer.remaining <= 0) {
      customer.stage = "pickup";
      customer.stageStartedAt = state.minute;
      customer.remaining = s.pickupDelay;
      customer.element.className = "customer pickup";
      customer.element.title = "Order ready for pickup";
      state.pickup.push(customer);
    } else {
      stillPreparing.push(customer);
    }
  });
  state.preparing = stillPreparing;
}

function advancePickup() {
  state.pickup.forEach((customer) => {
    customer.remaining -= SIM_MINUTES_PER_TICK;
  });

  const stillPickup = [];
  state.pickup.forEach((customer) => {
    if (customer.remaining <= 0) {
      state.served += 1;
      state.totalWait += state.minute - customer.enteredAt;
      customer.stage = "leaving";
      customer.element.className = "customer leaving";
      customer.element.title = "Customer leaving";
      state.leaving.push(customer);
    } else {
      stillPickup.push(customer);
    }
  });
  state.pickup = stillPickup;

  state.leaving = state.leaving.filter((customer) => {
    if (state.minute - customer.stageStartedAt < 1.5) return true;
    customer.element.remove();
    return false;
  });
}

function tick() {
  const s = settings();
  state.minute += SIM_MINUTES_PER_TICK;

  if (state.minute >= state.nextArrival) {
    spawnCustomer();
    const naturalVariation = 0.72 + Math.random() * 0.66;
    state.nextArrival = state.minute + intervalBetweenArrivals(s.arrivalRate) * naturalVariation;
  }

  advanceQueue(s);
  advanceOrdering(s);
  advancePrep(s);
  advancePickup();

  trimVisibleCustomers();
  render();
}

function trimVisibleCustomers() {
  const all = [
    ...state.queue,
    ...state.ordering,
    ...state.prepQueue,
    ...state.preparing,
    ...state.pickup,
    ...state.leaving
  ];

  if (all.length <= MAX_VISIBLE_CUSTOMERS) return;

  const overflow = all.length - MAX_VISIBLE_CUSTOMERS;
  for (let i = 0; i < overflow && state.queue.length > 0; i += 1) {
    const customer = state.queue.shift();
    customer.element.remove();
    state.lost += 1;
  }
}

function positionCustomer(customer, index, groupSize) {
  const jitter = ((customer.id % 5) - 2) * 3;
  const s = settings();
  const improved = s.layout === "improved";

  if (customer.stage === "queue") {
    const row = index % 7;
    const column = Math.floor(index / 7);
    return { x: 25 + column * 4.5, y: 68 - row * 5.7 + jitter * 0.12 };
  }

  if (customer.stage === "ordering") {
    return { x: 46 + index * 4.5, y: 43 + jitter * 0.1 };
  }

  if (customer.stage === "prepQueue") {
    return { x: 58 + index * 3.2, y: 35 + jitter * 0.1 };
  }

  if (customer.stage === "preparing") {
    return { x: 75 + (index % 3) * 5, y: 31 + Math.floor(index / 3) * 7 + jitter * 0.1 };
  }

  if (customer.stage === "pickup") {
    return improved
      ? { x: 83 + index * 2.8, y: 69 + jitter * 0.1 }
      : { x: 76 + index * 2.8, y: 57 + jitter * 0.1 };
  }

  return { x: 92 + index * 2.6, y: 77 + jitter * 0.1 };
}

function renderCustomers() {
  const groups = [
    state.queue,
    state.ordering,
    state.prepQueue,
    state.preparing,
    state.pickup,
    state.leaving
  ];

  groups.forEach((group) => {
    group.forEach((customer, index) => {
      const point = positionCustomer(customer, index, group.length);
      customer.element.style.left = `${Math.max(3, Math.min(96, point.x))}%`;
      customer.element.style.top = `${Math.max(8, Math.min(92, point.y))}%`;
    });
  });
}

function render() {
  const s = settings();
  const metrics = currentMetrics();
  const avgWait = metrics.avgWait;
  const throughput = metrics.throughput;
  const utilization = metrics.utilization;
  const queuePressure = state.queue.length + state.prepQueue.length;

  outputs.scoreWait.textContent = avgWait.toFixed(1);
  outputs.scoreServed.textContent = state.served;
  outputs.scoreLost.textContent = state.lost;
  outputs.avgWait.textContent = `${avgWait.toFixed(1)}m`;
  outputs.throughput.textContent = throughput;
  outputs.queueLength.textContent = state.queue.length;
  outputs.utilization.textContent = `${utilization}%`;
  outputs.simClock.textContent = formatClock(state.minute);

  outputs.bottleneckText.textContent = bottleneckCopy(s, queuePressure, utilization, avgWait);
  outputs.recommendationText.textContent = recommendationCopy(s, avgWait, utilization);

  updateControlLabels();
  renderFacilityCapacity(s, metrics);
  renderCustomers();
}

function percentUsed(current, capacity) {
  if (capacity <= 0) return 0;
  return Math.round((current / capacity) * 100);
}

function capLabel(current, capacity, noun) {
  return `${current} / ${capacity} ${noun}`;
}

function renderFacilityCapacity(s, metrics) {
  const queueCapacity = s.layout === "improved" ? 14 : ZONE_CAPACITY.queue;
  const pickupCapacity = s.layout === "improved" ? 10 : ZONE_CAPACITY.pickup;
  const orderCapacity = s.cashiers;
  const prepCapacity = s.prepStaff;
  const seatingUsed = Math.min(ZONE_CAPACITY.seating, Math.round(state.served * 0.28) % (ZONE_CAPACITY.seating + 1));

  const values = {
    queue: {
      current: state.queue.length,
      capacity: queueCapacity,
      percent: percentUsed(state.queue.length, queueCapacity)
    },
    order: {
      current: state.ordering.length,
      capacity: orderCapacity,
      percent: percentUsed(state.ordering.length, orderCapacity)
    },
    prep: {
      current: state.preparing.length + state.prepQueue.length,
      capacity: prepCapacity,
      percent: percentUsed(state.preparing.length + state.prepQueue.length, prepCapacity)
    },
    pickup: {
      current: state.pickup.length,
      capacity: pickupCapacity,
      percent: percentUsed(state.pickup.length, pickupCapacity)
    },
    seating: {
      current: seatingUsed,
      capacity: ZONE_CAPACITY.seating,
      percent: percentUsed(seatingUsed, ZONE_CAPACITY.seating)
    }
  };

  outputs.queueCapBadge.textContent = capLabel(values.queue.current, values.queue.capacity, "capacity");
  outputs.orderCapBadge.textContent = capLabel(values.order.current, values.order.capacity, values.order.capacity === 1 ? "station" : "stations");
  outputs.prepCapBadge.textContent = capLabel(values.prep.current, values.prep.capacity, values.prep.capacity === 1 ? "station" : "stations");
  outputs.pickupCapBadge.textContent = capLabel(values.pickup.current, values.pickup.capacity, "capacity");
  outputs.seatCapBadge.textContent = capLabel(values.seating.current, values.seating.capacity, "seats");

  outputs.queueMeter.value = Math.min(100, values.queue.percent);
  outputs.orderMeter.value = Math.min(100, values.order.percent);
  outputs.prepMeter.value = Math.min(100, values.prep.percent);
  outputs.pickupMeter.value = Math.min(100, values.pickup.percent);
  outputs.queueCapacityText.textContent = `${values.queue.percent}% used`;
  outputs.orderCapacityText.textContent = `${values.order.percent}% used`;
  outputs.prepCapacityText.textContent = `${values.prep.percent}% used`;
  outputs.pickupCapacityText.textContent = `${values.pickup.percent}% used`;

  setZoneWarning(".queue", values.queue.percent > 100);
  setZoneWarning(".cashier", values.order.percent > 100);
  setZoneWarning(".prep", values.prep.percent > 100);
  setZoneWarning(".pickup", values.pickup.percent > 100);
  setZoneWarning(".seating", values.seating.percent > 100);

  outputs.facilityInsight.textContent = facilityInsightCopy(values, s, metrics);
}

function setZoneWarning(selector, isOverCapacity) {
  const zone = document.querySelector(selector);
  if (zone) zone.classList.toggle("over-capacity", isOverCapacity);
}

function facilityInsightCopy(values, s, metrics) {
  if (values.queue.percent > 100) {
    return "Space issue: the queue area is over capacity. This means the facility layout cannot hold current demand comfortably.";
  }

  if (values.prep.percent > 100) {
    return "Capacity issue: the prep area has more work than available prep stations. The facility may need better counter layout, pre-rush prep, or a floater.";
  }

  if (values.pickup.percent > 100) {
    return "Layout issue: the pickup area is over capacity. Separating pickup from ordering should reduce crowding.";
  }

  if (s.layout === "improved" && metrics.avgWait < 6) {
    return "Improved facility fit: demand is using the space more smoothly, with lower pressure on queue and pickup areas.";
  }

  return "Facility capacity shows how much each physical area or station is being used during the rush.";
}

function currentMetrics() {
  const s = settings();
  const avgWait = state.served > 0 ? state.totalWait / state.served : 0;
  const elapsedHours = Math.max(state.minute / 60, 0.02);
  const throughput = Math.round(state.served / elapsedHours);
  const prepCapacity = s.prepStaff * Math.max(state.minute, 1);
  const utilization = Math.min(100, Math.round((state.prepBusyMinutes / prepCapacity) * 100));

  return {
    avgWait,
    throughput,
    utilization,
    queueLength: state.queue.length,
    served: state.served,
    lost: state.lost
  };
}

function formatClock(minutesFromStart) {
  const start = 11 * 60 + 30;
  const total = start + Math.floor(minutesFromStart);
  const hours24 = Math.floor(total / 60) % 24;
  const minutes = total % 60;
  return `${String(hours24).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function bottleneckCopy(s, queuePressure, utilization, avgWait) {
  if (state.served < 4 && state.queue.length < 5) {
    return "The rush is still forming. Watch where customers start to pile up.";
  }

  if (state.queue.length > s.cashiers * 7) {
    return "Ordering is the bottleneck. Customer arrivals are faster than the cashier station can process orders.";
  }

  if (state.prepQueue.length > s.prepStaff * 4 || utilization > 88) {
    return "Drink and food prep is the bottleneck. Prep staff are near full utilization, so small delays create a longer queue.";
  }

  if (s.layout === "current" && avgWait > 7) {
    return "Facility layout is contributing to delay. Pickup traffic uses the same space as the ordering line and adds movement waste behind the counter.";
  }

  if (queuePressure < 5 && avgWait < 6) {
    return "No major bottleneck yet. Current capacity is close to matching demand.";
  }

  return "The process has moderate pressure. Keep watching the line, prep queue, and pickup crowding.";
}

function recommendationCopy(s, avgWait, utilization) {
  if (state.lost > 3) {
    return "Customers are walking away. Test one more cashier or the improved layout before recommending a costly expansion.";
  }

  if (state.queue.length > s.cashiers * 7) {
    return "Short-term fix: add a rush-hour cashier or use a tablet order station from 11:30 AM to 1:30 PM.";
  }

  if (utilization > 88) {
    return "Short-term fix: pre-batch popular items, move ingredients closer, and assign a floater to support drink prep.";
  }

  if (s.layout === "current" && avgWait > 6) {
    return "Facility fix: separate pickup from ordering, increase usable queue space, add clear signs, and make a direct path from prep to pickup.";
  }

  if (s.layout === "improved" && avgWait < 6) {
    return "This is a strong recommendation scenario: simple layout changes and clearer flow improve service without major spending.";
  }

  return "Collect evidence with arrival counts, wait times, staff schedules, and a process map before finalizing recommendations.";
}

function setRushPreset() {
  controls.arrivalRate.value = 60;
  controls.cashiers.value = 1;
  controls.prepStaff.value = 2;
  controls.prepTime.value = 5.5;
  document.querySelector("input[name='layout'][value='current']").checked = true;
  resetSimulation();
}

function recordScenario() {
  const s = settings();
  const metrics = currentMetrics();
  const label = scenarioRecords.length === 0
    ? "Baseline"
    : `Test ${scenarioRecords.length}`;

  scenarioRecords.push({
    label,
    layout: s.layout === "current" ? "Current" : "Improved",
    demand: s.arrivalRate,
    staff: `${s.cashiers} cashier, ${s.prepStaff} prep`,
    wait: metrics.avgWait,
    served: metrics.served,
    lost: metrics.lost,
    throughput: metrics.throughput,
    utilization: metrics.utilization
  });

  renderRecords();
  updateBuilderFromLatest(false);
  markSuggestedMissionSteps();
}

function renderRecords() {
  if (scenarioRecords.length === 0) {
    recordsBody.innerHTML = '<tr><td colspan="7">Use Record Scenario after running current and improved setups.</td></tr>';
    return;
  }

  recordsBody.innerHTML = scenarioRecords.map((record) => `
    <tr>
      <td>${record.label}</td>
      <td>${record.layout}</td>
      <td>${record.demand}/hr</td>
      <td>${record.staff}</td>
      <td>${record.wait.toFixed(1)}m</td>
      <td>${record.served}</td>
      <td>${record.lost}</td>
    </tr>
  `).join("");
}

function updateBuilderFromLatest(force) {
  if (scenarioRecords.length === 0 && !force) {
    updateReportPreview();
    return;
  }

  const latest = scenarioRecords[scenarioRecords.length - 1] || {
    label: "Current",
    layout: settings().layout === "current" ? "Current" : "Improved",
    demand: settings().arrivalRate,
    wait: currentMetrics().avgWait,
    served: currentMetrics().served,
    lost: currentMetrics().lost,
    throughput: currentMetrics().throughput,
    utilization: currentMetrics().utilization
  };

  const baseline = scenarioRecords[0];
  const comparison = baseline && latest !== baseline
    ? ` Compared with the baseline wait time of ${baseline.wait.toFixed(1)} minutes, this scenario shows ${latest.wait.toFixed(1)} minutes.`
    : "";

  evidenceInput.value = `In the ${latest.label.toLowerCase()} scenario, the layout was ${latest.layout.toLowerCase()}, demand was ${latest.demand} customers per hour, average wait was ${latest.wait.toFixed(1)} minutes, ${latest.served} customers were served, and ${latest.lost} customers walked away.${comparison}`;

  if (latest.layout === "Current") {
    recommendationInput.value = "Test an improved layout with a separate pickup area, clearer signs, one rush-hour floater, and better pre-rush preparation for popular items.";
  } else {
    recommendationInput.value = "Recommend the improved layout if it lowers wait time or lost customers compared with the baseline. Keep the change low-cost and focused on queue, pickup, and prep flow.";
  }

  updateReportPreview();
}

function updateReportPreview() {
  reportPreview.textContent = `${problemInput.value.trim()} Evidence: ${evidenceInput.value.trim()} Recommendation: ${recommendationInput.value.trim()} Expected impact: ${impactInput.value.trim()}`;
}

function updateMissionProgress() {
  const completed = missionChecks.filter((checkbox) => checkbox.checked).length;
  missionProgress.textContent = `${completed}/${missionChecks.length}`;
}

function updateRubricScore() {
  const completed = rubricChecks.filter((checkbox) => checkbox.checked).length;
  const score = Math.round((completed / rubricChecks.length) * 100);
  rubricScore.textContent = `${score}%`;
}

function markSuggestedMissionSteps() {
  if (scenarioRecords.length >= 1) {
    missionChecks[4].checked = true;
  }
  if (scenarioRecords.some((record) => record.layout === "Improved")) {
    missionChecks[5].checked = true;
  }
  updateMissionProgress();
}

async function copyText(text, button, doneText) {
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = doneText;
  } catch (error) {
    button.textContent = "Select Text";
  }

  setTimeout(() => {
    if (button === copyReportBtn) button.textContent = "Copy Summary";
    if (button === copyScrumBtn) button.textContent = "Copy Scrum Example";
  }, 1500);
}

Object.values(controls).forEach((control) => {
  if (typeof control !== "function") {
    control.addEventListener("input", updateControlLabels);
  }
});

document.querySelectorAll("input[name='layout']").forEach((radio) => {
  radio.addEventListener("change", updateControlLabels);
});

playBtn.addEventListener("click", () => {
  isRunning = !isRunning;
  playBtn.textContent = isRunning ? "Pause" : "Play";
});

resetBtn.addEventListener("click", resetSimulation);
rushBtn.addEventListener("click", setRushPreset);
recordBtn.addEventListener("click", recordScenario);
clearRecordsBtn.addEventListener("click", () => {
  scenarioRecords = [];
  renderRecords();
  updateBuilderFromLatest(false);
});

fillBuilderBtn.addEventListener("click", () => {
  updateBuilderFromLatest(true);
});

copyScrumBtn.addEventListener("click", async () => {
  copyText(scrumText.textContent, copyScrumBtn, "Copied");
});

copyReportBtn.addEventListener("click", () => {
  copyText(reportPreview.textContent, copyReportBtn, "Copied");
});

[problemInput, evidenceInput, recommendationInput, impactInput].forEach((input) => {
  input.addEventListener("input", updateReportPreview);
});

missionChecks.forEach((checkbox) => {
  checkbox.addEventListener("change", updateMissionProgress);
});

rubricChecks.forEach((checkbox) => {
  checkbox.addEventListener("change", updateRubricScore);
});

updateControlLabels();
updateReportPreview();
updateMissionProgress();
updateRubricScore();
render();
setInterval(() => {
  if (isRunning) tick();
}, TICK_MS);
