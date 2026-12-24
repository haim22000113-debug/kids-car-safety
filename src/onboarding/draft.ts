/**
 * טיוטה של ההגדרה הראשונית, בזיכרון בלבד.
 *
 * למה זה קיים: בודקים ביקשו לחזור אחורה בהגדרה הראשונית (24.12.2026).
 * מסך "הוספת ילדים" נבנה מחדש בכל פעם שנכנסים אליו, ולכן מי שחזר למסך
 * הקודם (למשל כדי לתקן את מספר הילדים) והמשיך שוב - איבד את כל השמות
 * והגילאים שכבר הקליד. הטיוטה שומרת אותם בין המסכים.
 *
 * בזיכרון ולא בדיסק בכוונה: זה רק לרצף ההגדרה. מה שנשמר באמת נשמר
 * ב-UserStorage כשלוחצים "המשך" במסך הילדים, כמו קודם.
 */

export interface ChildDraft {
  name: string;
  age: string;
}

interface OnboardingDraft {
  parentName: string;
  childrenCount: number;
  children: ChildDraft[];
}

const draft: OnboardingDraft = {
  parentName: '',
  childrenCount: 1,
  children: [],
};

export function getParentDraft(): { parentName: string; childrenCount: number } {
  return { parentName: draft.parentName, childrenCount: draft.childrenCount };
}

export function saveParentDraft(parentName: string, childrenCount: number): void {
  draft.parentName = parentName;
  draft.childrenCount = childrenCount;
}

/**
 * מחזיר רשימה באורך המבוקש: ילדים שכבר הוקלדו נשמרים, ואם מספר הילדים
 * גדל - נוספים ריקים בסוף. אם קטן - חותכים מהסוף.
 */
export function getChildrenDraft(count: number): ChildDraft[] {
  return resizeChildren(draft.children, count);
}

export function saveChildrenDraft(children: ChildDraft[]): void {
  draft.children = children.map((c) => ({ ...c }));
}

export function resizeChildren(children: ChildDraft[], count: number): ChildDraft[] {
  return Array.from({ length: count }, (_, i) =>
    children[i] ? { ...children[i] } : { name: '', age: '' }
  );
}

/** לבדיקות בלבד. */
export function resetOnboardingDraft(): void {
  draft.parentName = '';
  draft.childrenCount = 1;
  draft.children = [];
}
