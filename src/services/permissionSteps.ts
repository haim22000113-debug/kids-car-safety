/**
 * ההגדרה המודרכת של ההרשאות: איזה שלב מציגים עכשיו.
 *
 * סקירת מוצר (24.11): שמונה פריטים ברצף במסך אחד מפחידים הורה חדש, והוא
 * לוחץ "המשך בינתיים" בלי לאשר כלום. בהגדרה הראשונית מציגים שלב אחד בכל
 * פעם. מסך ההרשאות מההגדרות נשאר רשימה, כי שם ההורה בא לתקן דבר מסוים.
 */
export interface StepState {
  key: string;
  granted: boolean;
}

/** האינדקס של השלב הראשון שעוד לא אושר ולא דולג, או -1 כשסיימנו. */
export function currentStepIndex(steps: StepState[], skipped: ReadonlySet<string>): number {
  return steps.findIndex((s) => !s.granted && !skipped.has(s.key));
}

/** כמה שלבים עוד חסרים בסוף (דולגו או נדחו). */
export function missingSteps(steps: StepState[]): string[] {
  return steps.filter((s) => !s.granted).map((s) => s.key);
}

/**
 * "הקודם" באשף ההרשאות (משוב בודקים, 29.12.2026: לא הייתה דרך לחזור שלב).
 *
 * האשף מציג תמיד את השלב הראשון שעוד חסר. כדי לחזור לשלב קודם - גם כזה
 * שכבר אושר - שומרים "שלב שנבחר ידנית" (override). הוא מוצג רק כל עוד הוא
 * לפני השלב שהאשף היה מציג ממילא, או כשהאשף כבר הגיע לסוף. כך אי אפשר
 * לדלג קדימה מעבר לשלב שחסר בלי ללחוץ "דלג".
 */
export function displayedStepIndex(
  steps: StepState[],
  skipped: ReadonlySet<string>,
  override: number | null
): number {
  const natural = currentStepIndex(steps, skipped);
  if (override !== null && override >= 0 && override < steps.length) {
    if (natural === -1 || override < natural) return override;
  }
  return natural;
}

/**
 * לאן "הקודם" מוביל מהשלב המוצג. null = לצאת מהאשף (למסך הקודם בהגדרה,
 * איש הקשר). ממסך הסיכום (-1) חוזרים לשלב האחרון.
 */
export function previousStepIndex(displayed: number, total: number): number | null {
  if (total === 0) return null;
  if (displayed === -1) return total - 1;
  if (displayed <= 0) return null;
  return displayed - 1;
}

/**
 * ה-override אחרי "הבא" או "דלג" על שלב שנבחר ידנית: השלב הבא, כל עוד הוא
 * עדיין לפני השלב שהאשף היה מציג ממילא. אחרת null, והאשף ממשיך כרגיל.
 */
export function nextOverride(
  displayed: number,
  steps: StepState[],
  skipped: ReadonlySet<string>
): number | null {
  const natural = currentStepIndex(steps, skipped);
  const next = displayed + 1;
  if (next >= steps.length) return null;
  if (natural !== -1 && next >= natural) return null;
  return next;
}
