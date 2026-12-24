import {
  getChildrenDraft,
  getParentDraft,
  resetOnboardingDraft,
  saveChildrenDraft,
  saveParentDraft,
} from '../src/onboarding/draft';

// חזרה אחורה בהגדרה הראשונית לא אמורה למחוק את מה שההורה כבר הקליד.
describe('onboarding draft', () => {
  beforeEach(() => resetOnboardingDraft());

  it('keeps parent name and children count', () => {
    saveParentDraft('נועה', 3);
    expect(getParentDraft()).toEqual({ parentName: 'נועה', childrenCount: 3 });
  });

  it('keeps typed children when coming back with the same count', () => {
    saveChildrenDraft([{ name: 'נועם', age: '4' }, { name: 'מאיה', age: '7' }]);
    expect(getChildrenDraft(2)).toEqual([{ name: 'נועם', age: '4' }, { name: 'מאיה', age: '7' }]);
  });

  it('adds empty children at the end when the count grows', () => {
    saveChildrenDraft([{ name: 'נועם', age: '4' }]);
    expect(getChildrenDraft(3)).toEqual([
      { name: 'נועם', age: '4' },
      { name: '', age: '' },
      { name: '', age: '' },
    ]);
  });

  it('drops children from the end when the count shrinks', () => {
    saveChildrenDraft([{ name: 'נועם', age: '4' }, { name: 'מאיה', age: '7' }]);
    expect(getChildrenDraft(1)).toEqual([{ name: 'נועם', age: '4' }]);
  });

  it('returns copies, so editing the screen does not change the draft by accident', () => {
    saveChildrenDraft([{ name: 'נועם', age: '4' }]);
    const list = getChildrenDraft(1);
    list[0].name = 'שונה';
    expect(getChildrenDraft(1)[0].name).toBe('נועם');
  });
});
