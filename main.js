import {
  calculateDailyTotals,
  calculateDailyGuidance,
  calculateProfileMetrics,
  calculateRisk,
} from "./data/riskRules.js?v=3";

const mealTypeOptions = [
  { value: "breakfast", label: "아침" },
  { value: "lunch", label: "점심" },
  { value: "dinner", label: "저녁" },
  { value: "other", label: "기타" },
];

const state = {
  foods: [],
  foodIndex: [],
  mealDrafts: {
    breakfast: "",
    lunch: "",
    dinner: "",
    other: "",
  },
  selectedFoods: [],
  profile: {
    gender: "unspecified",
    heightCm: "",
    weightKg: "",
  },
  activeSuggestions: {
    breakfast: [],
    lunch: [],
    dinner: [],
    other: [],
  },
};

const elements = {
  mealInputs: {
    breakfast: document.querySelector("#mealInputBreakfast"),
    lunch: document.querySelector("#mealInputLunch"),
    dinner: document.querySelector("#mealInputDinner"),
    other: document.querySelector("#mealInputOther"),
  },
  genderInput: document.querySelector("#genderInput"),
  heightInput: document.querySelector("#heightInput"),
  weightInput: document.querySelector("#weightInput"),
  mealSuggestions: {
    breakfast: document.querySelector("#mealSuggestionsBreakfast"),
    lunch: document.querySelector("#mealSuggestionsLunch"),
    dinner: document.querySelector("#mealSuggestionsDinner"),
    other: document.querySelector("#mealSuggestionsOther"),
  },
  mealList: document.querySelector("#mealList"),
  qualityList: document.querySelector("#qualityList"),
  riskCard: document.querySelector("#riskCard"),
  riskLevel: document.querySelector("#riskLevel"),
  riskSummary: document.querySelector("#riskSummary"),
  totalSugarHero: document.querySelector("#totalSugarHero"),
  metricKcalComparison: document.querySelector("#metricKcalComparison"),
  metricKcalComparisonSub: document.querySelector("#metricKcalComparisonSub"),
  metricSugarComparison: document.querySelector("#metricSugarComparison"),
  metricSugarComparisonSub: document.querySelector("#metricSugarComparisonSub"),
  metricSugarBar: document.querySelector("#metricSugarBar"),
  metricFiberComparison: document.querySelector("#metricFiberComparison"),
  metricFiberComparisonSub: document.querySelector("#metricFiberComparisonSub"),
  metricFiberBar: document.querySelector("#metricFiberBar"),
  metricSodiumComparison: document.querySelector("#metricSodiumComparison"),
  metricSodiumComparisonSub: document.querySelector("#metricSodiumComparisonSub"),
  metricSodiumBar: document.querySelector("#metricSodiumBar"),
  metricKcalBar: document.querySelector("#metricKcalBar"),
  metricBmi: document.querySelector("#metricBmi"),
  metricProfile: document.querySelector("#metricProfile"),
};

function formatNumber(value) {
  return Number(value).toLocaleString("ko-KR", {
    maximumFractionDigits: value % 1 === 0 ? 0 : 1,
  });
}

function setComparisonBar(element, ratioPercent, invert = false) {
  if (!element) {
    return;
  }

  const safeRatio = Number.isFinite(ratioPercent) ? ratioPercent : 0;
  const cappedWidth = Math.max(0, Math.min(safeRatio, 160));
  element.style.width = `${Math.max(6, Math.min(cappedWidth, 100))}%`;

  let state = "low";
  const compareValue = invert ? 100 - safeRatio : safeRatio;

  if (compareValue >= 120) {
    state = "high";
  } else if (compareValue >= 100 || (invert && safeRatio < 80)) {
    state = "caution";
  }

  element.style.background =
    state === "high"
      ? "var(--high)"
      : state === "caution"
        ? "var(--caution)"
        : "var(--low)";
}

function normalizeText(value) {
  return value.replace(/\s+/g, "").toLowerCase();
}

function parseMealTokens(value) {
  return value
    .split(/[,\n\s]+/)
    .map((token) => token.trim())
    .filter(Boolean);
}

function getCurrentToken(value) {
  const parts = value.split(/[,\n\s]+/);
  return (parts.at(-1) || "").trim();
}

async function loadJson(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to load ${url}: ${response.status}`);
  }
  return response.json();
}

async function loadFoods() {
  try {
    const [foods, foodIndex] = await Promise.all([
      loadJson("./data/foods.json"),
      loadJson("./data/food-index.json"),
    ]);

    if (Array.isArray(foods) && foods.length > 0) {
      state.foods = foods;
      state.foodIndex = Array.isArray(foodIndex) ? foodIndex : foods;
      return;
    }
  } catch (error) {
    console.warn("JSON food data load failed, falling back to foods.js", error);
  }

  const fallbackModule = await import("./data/foods.js");
  state.foods = fallbackModule.foods || [];
  state.foodIndex = state.foods.map((food) => ({
    id: food.id,
    nameKo: food.nameKo,
    nameEn: food.nameEn,
    aliases: food.aliases || [],
    cuisine: food.cuisine,
    category: food.category,
    subcategory: food.subcategory,
    dataQuality: food.dataQuality,
    riskTag: food.riskTag,
  }));
}

function getBestFoodMatch(rawToken) {
  const token = normalizeText(rawToken);
  if (!token) {
    return null;
  }

  const exactMatch = state.foodIndex.find(
    (food) =>
      normalizeText(food.nameKo) === token ||
      normalizeText(food.nameEn) === token ||
      (food.aliases || []).some((alias) => normalizeText(alias) === token),
  );
  if (exactMatch) {
    return state.foods.find((food) => food.id === exactMatch.id) || null;
  }

  const partialMatch = state.foodIndex.find(
    (food) =>
      normalizeText(food.nameKo).includes(token) ||
      token.includes(normalizeText(food.nameKo)) ||
      normalizeText(food.nameEn).includes(token) ||
      token.includes(normalizeText(food.nameEn)) ||
      (food.aliases || []).some(
        (alias) =>
          normalizeText(alias).includes(token) || token.includes(normalizeText(alias)),
      ),
  );

  if (!partialMatch) {
    return null;
  }

  return state.foods.find((food) => food.id === partialMatch.id) || null;
}

function getSuggestions(rawToken) {
  const token = normalizeText(rawToken);
  if (!token || token.length < 1) {
    return [];
  }

  const scored = state.foodIndex
    .map((food) => {
      const names = [food.nameKo, food.nameEn, ...(food.aliases || [])].filter(Boolean);
      let score = 0;

      names.forEach((name) => {
        const normalized = normalizeText(name);
        if (normalized === token) {
          score = Math.max(score, 100);
        } else if (normalized.startsWith(token)) {
          score = Math.max(score, 80);
        } else if (normalized.includes(token) || token.includes(normalized)) {
          score = Math.max(score, 60);
        }
      });

      return { food, score };
    })
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score || left.food.nameKo.localeCompare(right.food.nameKo, "ko"))
    .slice(0, 8);

  return scored.map(({ food }) => food);
}

function updateSuggestions(mealType, value) {
  const currentToken = getCurrentToken(value);
  state.activeSuggestions[mealType] = getSuggestions(currentToken);
}

function applySuggestion(mealType, foodId) {
  const food = state.foods.find((entry) => entry.id === foodId);
  const input = elements.mealInputs[mealType];
  if (!food || !input) {
    return;
  }

  const currentValue = input.value;
  const match = currentValue.match(/^(.*?)(?:[,\n\s]+)?[^\s,\n]*$/s);
  const prefix = match?.[1]?.trim() || "";
  input.value = prefix ? `${prefix} ${food.nameKo} ` : `${food.nameKo} `;

  state.mealDrafts[mealType] = input.value;
  state.activeSuggestions[mealType] = [];
  rebuildSelectedFoods();
  renderAll();
  input.focus();
}

function rebuildSelectedFoods() {
  const nextSelectedFoods = [];

  mealTypeOptions.forEach((mealType) => {
    const tokens = parseMealTokens(state.mealDrafts[mealType.value]);

    tokens.forEach((token) => {
      const food = getBestFoodMatch(token);
      if (food) {
        nextSelectedFoods.push({
          foodId: food.id,
          mealType: mealType.value,
          multiplier: 1,
          inputLabel: token,
        });
      }
    });
  });

  state.selectedFoods = nextSelectedFoods;
}

function updateMultiplier(foodId, mealType, nextValue) {
  const parsed = Number(nextValue);
  const safeValue = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;

  state.selectedFoods = state.selectedFoods.map((item) =>
    item.foodId === foodId && item.mealType === mealType
      ? { ...item, multiplier: safeValue }
      : item,
  );

  renderAll();
}

function getSelectedFoodData() {
  return state.selectedFoods
    .map((item) => {
      const foodFromState = state.foods.find((entry) => entry.id === item.foodId);
      if (!foodFromState) {
        return null;
      }

      return {
        food: foodFromState,
        multiplier: item.multiplier,
        mealType: item.mealType,
        inputLabel: item.inputLabel,
      };
    })
    .filter(Boolean);
}

function renderMealList() {
  const selectedData = getSelectedFoodData();

  if (selectedData.length === 0) {
    elements.mealList.className = "meal-list empty-state";
    elements.mealList.textContent = "선택된 음식이 없습니다.";
    return;
  }

  elements.mealList.className = "meal-list";
  elements.mealList.innerHTML = mealTypeOptions
    .map((mealType) => {
      const items = selectedData.filter(({ mealType: selectedMealType }) => selectedMealType === mealType.value);
      const totalMealGL = items.reduce((sum, { food, multiplier }) => sum + food.gl * multiplier, 0);

      return `
        <section class="meal-group">
          <div class="meal-group-header">
            <h3>${mealType.label}</h3>
            <span>${items.length}개 음식 / 탄수화물 부담 ${formatNumber(totalMealGL)}</span>
          </div>
          ${
            items.length === 0
              ? `<div class="empty-state">아직 추가된 음식이 없습니다.</div>`
              : items
                  .map(
                    ({ food, multiplier, mealType: itemMealType }) => `
                      <div class="meal-item">
                        <div>
                          <strong>${food.nameKo}</strong>
                          <span class="food-meta">${food.nameEn}</span>
                        </div>
                        <div>
                          <strong>${formatNumber(food.kcal * multiplier)} kcal</strong>
                          <span class="food-meta">입력된 섭취량 기준</span>
                        </div>
                        <label>
                          <span class="food-meta">배수</span>
                          <input
                            class="multiplier-input"
                            type="number"
                            min="0.5"
                            step="0.5"
                            value="${multiplier}"
                            data-multiplier-food="${food.id}"
                            data-multiplier-meal="${itemMealType}"
                          />
                        </label>
                        <div class="food-meta">입력 반영됨</div>
                      </div>
                    `,
                  )
                  .join("")
          }
        </section>
      `;
    })
    .join("");
}

function renderQualityList(selectedData) {
  if (selectedData.length === 0) {
    elements.qualityList.className = "quality-list empty-state";
    elements.qualityList.textContent =
      "선택된 음식이 없으면 데이터 품질 정보가 여기에 표시됩니다.";
    return;
  }

  elements.qualityList.className = "quality-list";
  elements.qualityList.innerHTML = selectedData
    .map(
      ({ food }) => `
        <div class="quality-item">
          <div>
            <strong>${food.nameKo}</strong>
            <span class="food-meta">${food.nutritionSource || "nutrition source unavailable"}</span>
          </div>
          <div>
            <span class="badge ${food.dataQuality}">${food.dataQuality}</span>
          </div>
          <div>
            <strong>탄수화물 ${formatNumber(food.carbohydrate)}g</strong>
            <span class="food-meta">당류 ${formatNumber(food.sugar)}g / 식이섬유 ${formatNumber(food.fiber)}g</span>
          </div>
          <div class="food-meta">${food.note}</div>
        </div>
      `,
    )
    .join("");
}

function renderSuggestions() {
  mealTypeOptions.forEach((mealType) => {
    const container = elements.mealSuggestions[mealType.value];
    const suggestions = state.activeSuggestions[mealType.value] || [];

    if (!container) {
      return;
    }

    if (suggestions.length === 0) {
      container.className = "meal-suggestions";
      container.innerHTML = "";
      return;
    }

    container.className = "meal-suggestions has-items";
    container.innerHTML = `
      <div class="meal-suggestion-list">
        ${suggestions
          .map(
            (food) => `
              <button
                type="button"
                class="meal-suggestion-item"
                data-suggestion-meal="${mealType.value}"
                data-suggestion-food="${food.id}"
              >
                <span class="meal-suggestion-top">${food.nameKo}</span>
              </button>
            `,
          )
          .join("")}
      </div>
    `;
  });
}

function renderResults() {
  const selectedData = getSelectedFoodData();
  // Totals are recalculated every render so the UI stays fully static and client-side.
  const totals = calculateDailyTotals(selectedData);
  const profileMetrics = calculateProfileMetrics(state.profile);
  const guidance = calculateDailyGuidance(profileMetrics);
  const risk = calculateRisk(totals, profileMetrics);
  const calorieDifference = Math.round((totals.totalCalories - guidance.recommendedCalories) * 10) / 10;
  const calorieRatio = guidance.recommendedCalories
    ? Math.round((totals.totalCalories / guidance.recommendedCalories) * 100)
    : 0;
  const sugarDifference = Math.round((totals.totalSugar - guidance.recommendedSugar) * 10) / 10;
  const sugarRatio = guidance.recommendedSugar
    ? Math.round((totals.totalSugar / guidance.recommendedSugar) * 100)
    : 0;
  const fiberDifference = Math.round((guidance.recommendedFiber - totals.totalFiber) * 10) / 10;
  const fiberRatio = guidance.recommendedFiber
    ? Math.round((totals.totalFiber / guidance.recommendedFiber) * 100)
    : 0;
  const sodiumDifference = Math.round((totals.totalSodium - guidance.recommendedSodium) * 10) / 10;
  const sodiumRatio = guidance.recommendedSodium
    ? Math.round((totals.totalSodium / guidance.recommendedSodium) * 100)
    : 0;

  const riskClassMap = {
    Low: "risk-low",
    Caution: "risk-caution",
    High: "risk-high",
  };

  elements.riskCard.className = `risk-card ${riskClassMap[risk.level]}`;
  elements.riskLevel.textContent = risk.level;
  elements.riskSummary.textContent = risk.summary;
  elements.totalSugarHero.textContent = `${formatNumber(totals.totalSugar)} g`;

  elements.metricKcalComparison.textContent = `오늘 먹은 칼로리: ${formatNumber(totals.totalCalories)} kcal`;
  elements.metricKcalComparisonSub.textContent =
    `권장 칼로리: ${formatNumber(guidance.recommendedCalories)} kcal / ` +
    `${calorieDifference >= 0 ? "초과량" : "부족량"}: ${formatNumber(Math.abs(calorieDifference))} kcal / ` +
    `섭취 비율: ${formatNumber(calorieRatio)}%`;
  elements.metricSugarComparison.textContent = `오늘 먹은 당류: ${formatNumber(totals.totalSugar)} g`;
  elements.metricSugarComparisonSub.textContent =
    `권장 당류 상한: ${formatNumber(guidance.recommendedSugar)} g / ` +
    `${sugarDifference >= 0 ? "초과량" : "부족량"}: ${formatNumber(Math.abs(sugarDifference))} g / ` +
    `섭취 비율: ${formatNumber(sugarRatio)}%`;
  elements.metricFiberComparison.textContent = `오늘 먹은 식이섬유: ${formatNumber(totals.totalFiber)} g`;
  elements.metricFiberComparisonSub.textContent =
    `권장 식이섬유: ${formatNumber(guidance.recommendedFiber)} g / ` +
    `${fiberDifference >= 0 ? "부족량" : "초과량"}: ${formatNumber(Math.abs(fiberDifference))} g / ` +
    `섭취 비율: ${formatNumber(fiberRatio)}%`;
  elements.metricSodiumComparison.textContent = `오늘 먹은 나트륨: ${formatNumber(totals.totalSodium)} mg`;
  elements.metricSodiumComparisonSub.textContent =
    `권장 나트륨 상한: ${formatNumber(guidance.recommendedSodium)} mg / ` +
    `${sodiumDifference >= 0 ? "초과량" : "부족량"}: ${formatNumber(Math.abs(sodiumDifference))} mg / ` +
    `섭취 비율: ${formatNumber(sodiumRatio)}%`;
  elements.metricBmi.textContent = profileMetrics.bmi ? formatNumber(profileMetrics.bmi) : "-";
  elements.metricProfile.textContent =
    profileMetrics.profileAdjustment > 0
      ? `+${formatNumber(profileMetrics.profileAdjustment)}`
      : profileMetrics.profileAdjustment < 0
        ? formatNumber(profileMetrics.profileAdjustment)
        : "없음";

  setComparisonBar(elements.metricKcalBar, calorieRatio);
  setComparisonBar(elements.metricSugarBar, sugarRatio);
  setComparisonBar(elements.metricFiberBar, fiberRatio, true);
  setComparisonBar(elements.metricSodiumBar, sodiumRatio);

  renderQualityList(selectedData);
}

function renderAll() {
  renderSuggestions();
  renderMealList();
  renderResults();
}

document.addEventListener("click", (event) => {
  const suggestionFoodId = event.target.closest("[data-suggestion-food]")?.dataset.suggestionFood;
  const suggestionMealType = event.target.closest("[data-suggestion-meal]")?.dataset.suggestionMeal;

  if (suggestionFoodId && suggestionMealType) {
    applySuggestion(suggestionMealType, suggestionFoodId);
  }
});

document.addEventListener("change", (event) => {
  const foodId = event.target.dataset.multiplierFood;
  const mealType = event.target.dataset.multiplierMeal;
  if (foodId) {
    updateMultiplier(foodId, mealType, event.target.value);
  }
});

async function init() {
  await loadFoods();

  elements.genderInput.addEventListener("change", (event) => {
    state.profile.gender = event.target.value;
    renderAll();
  });

  elements.heightInput.addEventListener("input", (event) => {
    state.profile.heightCm = event.target.value;
    renderAll();
  });

  elements.weightInput.addEventListener("input", (event) => {
    state.profile.weightKg = event.target.value;
    renderAll();
  });

  Object.entries(elements.mealInputs).forEach(([mealType, input]) => {
    input.addEventListener("input", (event) => {
      state.mealDrafts[mealType] = event.target.value;
      updateSuggestions(mealType, event.target.value);
      rebuildSelectedFoods();
      renderAll();
    });

    input.addEventListener("blur", () => {
      window.setTimeout(() => {
        state.activeSuggestions[mealType] = [];
        renderSuggestions();
      }, 120);
    });

    input.addEventListener("focus", (event) => {
      updateSuggestions(mealType, event.target.value);
      renderSuggestions();
    });
  });

  rebuildSelectedFoods();
  renderAll();
}

init().catch((error) => {
  console.error(error);
});
