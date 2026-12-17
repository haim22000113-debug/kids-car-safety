import { I18nManager, Platform } from 'react-native';
import { isRTLLanguage } from './language';

/**
 * יישור טקסט וכיוונים לפי השפה (עברית/ערבית מימין, אנגלית/רוסית משמאל).
 *
 * למה לא פשוט textAlign: 'right': כשהאפליקציה במצב RTL, React Native הופך
 * את 'left' ו-'right' של רכיב Text (באנדרואיד ובאייפון), ו-'right' נוחת
 * בצד **שמאל**. זה בדיוק הבאג שגרם לעברית להיראות "הפוכה". הקבועים כאן
 * מחשבים את הצד הנכון בפועל, בין אם ההיפוך של ריאקט דלוק ובין אם לא.
 */
type Align = 'left' | 'right';
const flip = (a: Align): Align => (a === 'left' ? 'right' : 'left');

/** הצד שבו השפה מתחילה, כפי שהוא נראה על המסך. */
const START_VISUAL: Align = isRTLLanguage() ? 'right' : 'left';

/** יישור לתחילת השורה: ימין בעברית ובערבית, שמאל באנגלית וברוסית. */
export const TEXT_START: Align = I18nManager.isRTL ? flip(START_VISUAL) : START_VISUAL;

/**
 * אותו דבר עבור שדה הקלדה (TextInput). באנדרואיד שדה הקלדה **לא** הופך
 * את הכיוון, ולכן שם הערך הוא הצד בפועל. באייפון הוא כן הופך.
 */
export const INPUT_START: Align = Platform.OS === 'ios' ? TEXT_START : START_VISUAL;

/**
 * יישור לצד שמאל בפועל, בכל שפה - לטקסט שתמיד באנגלית (למשל נוסח רישיון).
 */
export const TEXT_LEFT: Align = I18nManager.isRTL ? 'right' : 'left';

/**
 * אייקונים לא מתהפכים לבד. "חזור" מצביע לתחילת השורה, "קדימה" לסופה.
 */
export const ICON_BACK: 'chevron-forward' | 'chevron-back' = isRTLLanguage() ? 'chevron-forward' : 'chevron-back';
export const ICON_FORWARD: 'chevron-forward' | 'chevron-back' = isRTLLanguage() ? 'chevron-back' : 'chevron-forward';
