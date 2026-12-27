package com.calorirust.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ReminderReceiverTest {
  private val goal = NutritionValues(
    calories = 2000.0,
    carbsG = 200.0,
    proteinG = 150.0,
    fatG = 65.0,
  )

  @Test
  fun dayRolloverWithoutOpeningAppResetsTotalsToZeroAndComputesFullDeficit() {
    val yesterdayContext = ReminderContext(
      lang = "th",
      scheduledDate = "2026-12-26",
      metrics = listOf("calories", "carbs", "protein", "fat"),
      goal = goal,
      totals = NutritionValues(2000.0, 200.0, 150.0, 65.0),
    )

    val totals = ReminderDeficitCalculator.resolveTotalsForDate(
      fireDate = "2026-12-27",
      dbTotals = null,
      savedContext = yesterdayContext,
    )
    assertEquals(NutritionValues.ZERO, totals)

    val summary = ReminderDeficitCalculator.buildDeficitSummary(
      goal = yesterdayContext.goal,
      totals = totals,
      metrics = yesterdayContext.metrics,
      lang = yesterdayContext.lang,
    )
    assertTrue(summary.hasDeficit)
    assertEquals(
      "วันนี้ยังขาด: แคลอรี่ 2,000 kcal · โปรตีน 150 ก. · คาร์บ 200 ก. · ไขมัน 65 ก.",
      summary.body,
    )
  }

  @Test
  fun liveDbTotalsOverrideStaleScheduledTotalsOnSameDay() {
    val savedContext = ReminderContext(
      lang = "en",
      scheduledDate = "2026-12-27",
      metrics = listOf("calories", "protein"),
      goal = goal,
      totals = NutritionValues(500.0, 50.0, 30.0, 15.0),
    )
    val dbTotals = NutritionValues(1400.0, 140.0, 110.0, 45.0)

    val totals = ReminderDeficitCalculator.resolveTotalsForDate(
      fireDate = "2026-12-27",
      dbTotals = dbTotals,
      savedContext = savedContext,
    )
    assertEquals(dbTotals, totals)

    val summary = ReminderDeficitCalculator.buildDeficitSummary(
      goal = savedContext.goal,
      totals = totals,
      metrics = savedContext.metrics,
      lang = savedContext.lang,
    )
    assertTrue(summary.hasDeficit)
    assertEquals("Still needed today: Calories 600 kcal · Protein 40g", summary.body)
  }

  @Test
  fun goalMetProducesNoDeficitSoEndOfDayCanSkip() {
    val summary = ReminderDeficitCalculator.buildDeficitSummary(
      goal = goal,
      totals = NutritionValues(2100.0, 220.0, 160.0, 70.0),
      metrics = listOf("calories", "carbs", "protein", "fat"),
      lang = "th",
    )
    assertFalse(summary.hasDeficit)
    assertEquals("เยี่ยมมาก! วันนี้คุณกินครบทุกเป้าหมายที่เลือกไว้แล้ว", summary.body)
  }
}
