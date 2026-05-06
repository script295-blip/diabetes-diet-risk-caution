const round = (value) => Math.round(value * 10) / 10;

export function calculateGL(food) {
  // GL is derived from GI and available carbohydrate for one serving.
  return round((food.gi * food.carbohydrate) / 100);
}

export function calculateDailyTotals(selectedFoods) {
  const totals = {
    totalCalories: 0,
    totalCarbohydrate: 0,
    totalSugar: 0,
    totalFiber: 0,
    totalProtein: 0,
    totalFat: 0,
    totalSodium: 0,
    totalGL: 0,
    weightedGiNumerator: 0,
    weightedGiDenominator: 0,
    highGIFoodCount: 0,
    sugaryDrinkCount: 0,
    items: [],
  };

  selectedFoods.forEach(({ food, multiplier }) => {
    const safeMultiplier = Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 1;
    const itemGL = round(calculateGL(food) * safeMultiplier);
    const itemCarb = food.carbohydrate * safeMultiplier;
    const itemSugar = food.sugar * safeMultiplier;
    const itemFiber = food.fiber * safeMultiplier;

    totals.totalCalories += food.kcal * safeMultiplier;
    totals.totalCarbohydrate += itemCarb;
    totals.totalSugar += itemSugar;
    totals.totalFiber += itemFiber;
    totals.totalProtein += food.protein * safeMultiplier;
    totals.totalFat += food.fat * safeMultiplier;
    totals.totalSodium += food.sodium * safeMultiplier;
    totals.totalGL += itemGL;
    totals.weightedGiNumerator += food.gi * itemCarb;
    totals.weightedGiDenominator += itemCarb;

    if (food.gi >= 70) {
      totals.highGIFoodCount += 1;
    }

    const isSugaryDrink =
      food.subcategory === "음료" &&
      (food.sugar >= 10 || /juice|cola|soda|ade|latte|smoothie/i.test(food.nameEn));

    if (isSugaryDrink) {
      totals.sugaryDrinkCount += 1;
    }

    totals.items.push({
      ...food,
      multiplier: safeMultiplier,
      itemGL,
    });
  });

  const averageGI =
    totals.weightedGiDenominator > 0
      ? round(totals.weightedGiNumerator / totals.weightedGiDenominator)
      : 0;

  return {
    ...totals,
    totalCalories: round(totals.totalCalories),
    totalCarbohydrate: round(totals.totalCarbohydrate),
    totalSugar: round(totals.totalSugar),
    totalFiber: round(totals.totalFiber),
    totalProtein: round(totals.totalProtein),
    totalFat: round(totals.totalFat),
    totalSodium: round(totals.totalSodium),
    totalGL: round(totals.totalGL),
    averageGI,
  };
}

export function calculateProfileMetrics(profile = {}) {
  const heightCm = Number(profile.heightCm) || 0;
  const weightKg = Number(profile.weightKg) || 0;
  const gender = profile.gender || "unspecified";

  if (!heightCm || !weightKg) {
    return {
      gender,
      bmi: null,
      profileAdjustment: 0,
      notes: ["신장과 몸무게를 입력하면 체격 기반 보정이 적용됩니다."],
    };
  }

  const heightM = heightCm / 100;
  const bmi = round(weightKg / (heightM * heightM));
  let profileAdjustment = 0;
  const notes = [`추정 BMI는 ${bmi}입니다.`];

  if (bmi >= 30) {
    profileAdjustment += 18;
    notes.push("BMI가 높아 식단 부담 해석을 더 엄격하게 적용했습니다.");
  } else if (bmi >= 25) {
    profileAdjustment += 10;
    notes.push("과체중 범위여서 식단 경고를 소폭 강화했습니다.");
  } else if (bmi < 18.5) {
    profileAdjustment -= 4;
    notes.push("저체중 범위여서 체격 보정은 낮게 적용했습니다.");
  }

  if (gender === "male") {
    notes.push("성별은 설명 문구 보조용으로만 사용됩니다.");
  }

  return {
    gender,
    bmi,
    profileAdjustment,
    notes,
  };
}

export function calculateDailyGuidance(profileMetrics = {}) {
  const gender = profileMetrics.gender || "unspecified";
  const recommendedCalories =
    gender === "male" ? 2200 : gender === "female" ? 1800 : 2000;
  const recommendedSugar = 50;
  const recommendedFiber = gender === "male" ? 30 : 25;
  const recommendedSodium = 2000;

  return {
    recommendedCalories,
    recommendedSugar,
    recommendedFiber,
    recommendedSodium,
  };
}

export function calculateRisk(totals, profileMetrics = {}) {
  let level = "Low";
  const reasons = [];
  const warnings = [];
  const adjustedGL = round(totals.totalGL + (profileMetrics.profileAdjustment || 0));

  // Base warning level is driven by total daily GL.
  if (adjustedGL >= 120) {
    level = "High";
  } else if (adjustedGL >= 80) {
    level = "Caution";
  }

  reasons.push(`오늘 식단의 전체 탄수화물 부담과 당류 섭취를 함께 반영했습니다.`);

  if (adjustedGL < 80) {
    reasons.push("오늘 식단의 혈당 부담이 비교적 낮은 편으로 추정됩니다.");
  }

  if (adjustedGL >= 80 && adjustedGL < 120) {
    reasons.push("이 식사 패턴이 반복되면 혈당 관리가 점점 어려워질 수 있습니다.");
  }

  if (adjustedGL >= 120) {
    reasons.push("오늘 식단은 정제 탄수화물과 당류 비중이 높아 식후 혈당 부담이 큰 편으로 추정됩니다.");
  }

  if (totals.totalSugar > 50) {
    warnings.push(`당류가 ${totals.totalSugar}g으로 높습니다. 이런 식사가 반복되면 혈당 관리 실패 위험이 커질 수 있습니다.`);
  }

  if (totals.sugaryDrinkCount >= 1) {
    warnings.push("당류가 많은 음료가 포함되어 있습니다. 액상 당류는 짧은 시간에 혈당 부담을 키울 수 있습니다.");
  }

  if (totals.totalFiber < 15) {
    warnings.push(`식이섬유가 ${totals.totalFiber}g으로 낮습니다. 포만감과 혈당 완충 효과가 부족할 수 있습니다.`);
  }

  if (totals.highGIFoodCount >= 2) {
    warnings.push(`빵, 면, 흰쌀밥처럼 빠르게 흡수될 수 있는 음식이 여러 개 포함되어 있습니다. 같은 패턴이 이어지면 혈당 변동폭이 커질 수 있습니다.`);
  }

  warnings.forEach((warning) => reasons.push(warning));

  (profileMetrics.notes || []).forEach((note) => reasons.push(note));

  if (warnings.length === 0) {
    reasons.push("추가 경고 조건은 감지되지 않았습니다.");
  }

  const summaryMap = {
    Low: "이대로 유지하시면 당신의 오줌을 맑게 유지됩니다.",
    Caution: "당신의 오줌에 설탕 농도가 높아집니다.",
    High: "당신의 오줌은 오렌지 주스와 다를 게 없게 될 수 있습니다.",
  };

  return {
    level,
    reasons,
    warnings,
    summary: summaryMap[level],
    adjustedGL,
  };
}

export function getReplacementSuggestions(selectedFoods) {
  const suggestions = new Set();
  const replacements = [
    {
      match: (food) => food.nameKo.includes("흰쌀밥"),
      text: "흰쌀밥 대신 현미밥 또는 잡곡밥을 선택해 보세요.",
    },
    {
      match: (food) => food.nameKo.includes("식빵") || food.nameKo.includes("흰빵"),
      text: "흰빵 대신 통밀빵이나 단백질이 곁들여진 빵을 선택해 보세요.",
    },
    {
      match: (food) => food.nameKo.includes("콜라"),
      text: "콜라 대신 물이나 무가당 차를 선택해 보세요.",
    },
    {
      match: (food) => food.nameKo.includes("주스"),
      text: "주스 대신 생과일 소량이나 무가당 음료를 고려해 보세요.",
    },
    {
      match: (food) => food.nameKo.includes("라면") || food.nameKo.includes("컵라면"),
      text: "라면은 양을 줄이고 단백질과 채소를 추가하거나 저염/저탄수 대안을 선택해 보세요.",
    },
    {
      match: (food) => food.nameKo.includes("크림파스타"),
      text: "크림파스타 대신 토마토 파스타 소량과 샐러드 조합이 더 낮은 부담일 수 있습니다.",
    },
    {
      match: (food) => food.nameKo.includes("떡볶이"),
      text: "떡볶이는 양을 줄이고 달걀, 두부, 채소를 추가해 혈당 부담을 낮춰 보세요.",
    },
  ];

  selectedFoods.forEach(({ food }) => {
    replacements.forEach((rule) => {
      if (rule.match(food)) {
        suggestions.add(rule.text);
      }
    });

    if (food.gi >= 70 && food.subcategory === "밥류") {
      suggestions.add("고GI 밥류는 현미밥, 잡곡밥, 채소 반찬과 함께 조합해 보세요.");
    }

    if (food.subcategory === "디저트") {
      suggestions.add("디저트는 양을 줄이거나 견과류, 플레인 요거트 같은 대체 간식을 고려해 보세요.");
    }
  });

  if (suggestions.size === 0) {
    suggestions.add("단백질과 채소를 함께 구성해 식사 전체의 혈당 부담을 완화해 보세요.");
  }

  return [...suggestions];
}
