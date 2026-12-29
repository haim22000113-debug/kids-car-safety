import {
  currentStepIndex,
  missingSteps,
  displayedStepIndex,
  previousStepIndex,
  nextOverride,
} from '../src/services/permissionSteps';

const steps = (...granted: boolean[]) => granted.map((g, i) => ({ key: `s${i}`, granted: g }));

describe('הגדרת הרשאות מודרכת', () => {
  it('מציגה את השלב הראשון שחסר', () => {
    expect(currentStepIndex(steps(true, false, false), new Set())).toBe(1);
  });

  it('אחרי אישור עוברת לשלב הבא', () => {
    expect(currentStepIndex(steps(true, true, false), new Set())).toBe(2);
  });

  it('שלב שדולג לא חוזר, אבל נשאר ברשימת החסרים', () => {
    const s = steps(true, false, false);
    expect(currentStepIndex(s, new Set(['s1']))).toBe(2);
    expect(missingSteps(s)).toEqual(['s1', 's2']);
  });

  it('כשהכל אושר או דולג - סיימנו', () => {
    expect(currentStepIndex(steps(true, true), new Set())).toBe(-1);
    expect(currentStepIndex(steps(true, false), new Set(['s1']))).toBe(-1);
  });
});

// משוב בודקים (29.12.2026): לא הייתה דרך לחזור שלב באשף ההרשאות.
describe('"הקודם" באשף ההרשאות', () => {
  it('מהשלב הראשון - יוצאים מהאשף למסך הקודם', () => {
    expect(previousStepIndex(0, 3)).toBeNull();
  });

  it('משלב באמצע - לשלב שלפניו, גם אם כבר אושר', () => {
    const s = steps(true, false, false);
    expect(previousStepIndex(1, 3)).toBe(0);
    expect(displayedStepIndex(s, new Set(), 0)).toBe(0);
  });

  it('ממסך הסיכום - לשלב האחרון', () => {
    const s = steps(true, true, true);
    expect(previousStepIndex(-1, 3)).toBe(2);
    expect(displayedStepIndex(s, new Set(), 2)).toBe(2);
  });

  it('אי אפשר לקפוץ קדימה מעבר לשלב שחסר', () => {
    const s = steps(true, false, false);
    // שלב 2 אחרי שלב 1 שחסר: האשף מציג את 1, לא את מה שנבחר.
    expect(displayedStepIndex(s, new Set(), 2)).toBe(1);
  });

  it('"הבא" משלב שנבחר ידנית מתקדם צעד, ובסוף חוזר לזרימה הרגילה', () => {
    const s = steps(true, true, false, false);
    expect(nextOverride(0, s, new Set())).toBe(1);
    // השלב הבא הוא בדיוק השלב שהאשף מציג ממילא - אין צורך ב-override.
    expect(nextOverride(1, s, new Set())).toBeNull();
  });

  it('כשהכל אושר, "הבא" עובר בין השלבים ואז לסיכום', () => {
    const s = steps(true, true, true);
    expect(nextOverride(0, s, new Set())).toBe(1);
    expect(nextOverride(2, s, new Set())).toBeNull();
    expect(displayedStepIndex(s, new Set(), null)).toBe(-1);
  });
});
