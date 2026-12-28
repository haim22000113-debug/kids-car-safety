# ערכת חנות Google Play: Little Shield

כל מה שצריך להדביק ב-Play Console, לפי הסדר שבו הוא מופיע שם.
התמונות נמצאות בתיקייה `store/graphics` (נוצרות מחדש עם `scripts/generate-store-graphics.py`).

> **כלל ברזל בכל טקסט:** לעולם לא לטעון שהאפליקציה "יודעת" שילד ברכב.
> הניסוח תמיד "בדקת שכל הילדים יצאו מהרכב?".

---

## 1. דף החנות (Main store listing)

**שם האפליקציה** (עד 30 תווים):
```
Little Shield – ילדים ברכב
```

**תיאור קצר** (עד 80 תווים):
```
תזכורת לבדוק שכל הילדים יצאו מהרכב, גם ביום עמוס. בלי שרת - הכל נשאר בטלפון.
```

**תיאור מלא:**
```
Little Shield עוזרת להורים לעצור לרגע ולבדוק שכל הילדים יצאו מהרכב.

רוב ההורים בטוחים שזה לא יקרה להם. אבל ביום עמוס, עם שינוי בשגרה, עייפות או לחץ, גם הורים מסורים עלולים לשכוח. Little Shield היא שכבת ביטחון נוספת בדיוק לרגעים האלה.

איך זה עובד
• מזהה לבד שהנסיעה הסתיימה, בלי שתצטרכו ללחוץ על כלום.
• שואלת בעדינות: "בדקת שכל הילדים יצאו מהרכב?"
• אין תשובה? אחרי דקה מגיעה אזעקה חזקה, שנשמעת גם כשהטלפון על שקט.
• עדיין אין תשובה? ספירה לאחור על מסך מלא, ואז שיחה לאיש קשר שבחרתם.
• לחיצה אחת על "ראיתי, אני מטפל" עוצרת הכל.

עוד ביכולות
• רשות: בחרו את הרכב בבלוטות', והאזהרה תגיע תוך שניות מכיבוי המנוע.
• "הילדים לא איתי" - לנסיעה הבאה או עד סוף היום.
• "בדוק את ההגנה" - שומעים את האזעקה האמיתית ומוודאים ששום הגדרה בטלפון לא חוסמת אותה.
• בדיקה יומית שההגנה פועלת, והתראה אם משהו נכבה.
• מצב ידני: "התחל נסיעה" ו"סיים נסיעה", גם בלי הרשאות מיקום.

פרטיות
כל המידע נשמר בטלפון שלכם בלבד. אין שרת, אין חשבון, אין פרסומות ואין אנליטיקס. המיקום משמש רק לזיהוי סוף הנסיעה, ולא נשלח לשום מקום.

חשוב לדעת
האפליקציה אינה יודעת אם ילד נמצא ברכב, והיא אינה תחליף לבדיקה של ההורה. הזיהוי תלוי בטלפון: בסוללה, בהרשאות ובהגדרות החיסכון. אם ילד נמצא לבד ברכב - התקשרו מיד ל-101 (מד"א).
```

**גרפיקה:**
- אייקון: `store/graphics/icon-512.png`
- באנר (Feature graphic): `store/graphics/feature-graphic-1024x500.png`
- צילומי מסך לטלפון: `store/graphics/screenshot-1.png` עד `screenshot-4.png`

**קטגוריה:** Parenting (הורות). **אימייל ליצירת קשר:** hashivapkoha2027@gmail.com

---

## 2. תוכן האפליקציה (App content)

**מדיניות פרטיות:** https://docs.google.com/document/d/1p3qr7fUTkYcL2jsR5aPZaHIFnaJVS3USzI-My6djvGk/edit?usp=drivesdk

**גישה לאפליקציה (App access):** All functionality is available without special access.
(אין התחברות או חשבון.)

**פרסומות:** No, my app does not contain ads.

**דירוג תוכן (Content rating):** קטגוריה "All Other App Types". לכל שאלה על אלימות,
מין, שפה, הימורים, סמים ותוכן משתמשים: **No**. התוצאה הצפויה: מתאים לכל הגילים.

**קהל יעד (Target audience):** **18 ומעלה בלבד.** לשאלה אם האפליקציה מושכת ילדים: No.
(האפליקציה מיועדת להורים, לא לשימוש של ילדים.)

**בטיחות נתונים (Data safety):**
- Does your app collect or share any of the required user data types? **No.**
  - הסבר לעצמך: לפי ההגדרה של גוגל, מידע שמעובד רק בטלפון ולא יוצא ממנו לא נחשב "נאסף".
    שיחה לאיש קשר ו"שלח דיווח על תקלה" הן פעולות שההורה יזם, ולכן לא נחשבות "שיתוף".
- אם שואלים על מחיקה: הסרת האפליקציה מוחקת את כל המידע.
- **לבדוק שוב לפני שמעלים גרסה עם מנוי:** ספריית התשלומים של גוגל מדברת עם Google Play.
  לקרוא מה גוגל כותבת על Play Billing בטופס הזה, ולענות לפי זה.

**אפליקציה ממשלתית / פיננסית / בריאות / חדשות:** No.

---

## 3. הצהרות על הרשאות (מופיעות כשמעלים את הגרסה הראשונה)

**מיקום ברקע (ACCESS_BACKGROUND_LOCATION):**
```
Little Shield is a child-safety reminder for parents. It uses location in the background to detect when a drive has ended and the parent is walking away from the parked car, even when the app is closed, so it can ask "Did you check that all the children got out of the car?". This is the app's core feature and cannot work without background location. Location is processed only on the device, is never sent to any server, and is not used for ads or analytics.
```
**סרטון:** הקלטת מסך קצרה (30 עד 60 שניות) שמראה: מסך ההרשאות עם ההסבר על מיקום ←
אישור ההרשאה ← מסך הבית "ההגנה האוטומטית פעילה" ← התראת אזהרה. להעלות ליוטיוב כ"לא
רשום" ולהדביק את הקישור. אכין לך תסריט מדויק כשנגיע לזה.

**שירות חזית (Foreground service), שני סוגים:**
- location:
```
Continuous location while protection is on, to detect the end of a drive and that the parent left the car, so the safety reminder arrives even if the app is closed.
```
- mediaPlayback:
```
Plays the safety alarm sound in a loop until the parent taps "I saw it", so it cannot be silenced by accident by opening the notification shade. It runs only during an active warning and stops after a few minutes at most.
```

**מסך מלא (USE_FULL_SCREEN_INTENT):** סוג: **Alarm**.
```
When the parent does not respond to the safety warning, a full-screen countdown appears (like an alarm clock) before calling the emergency contact, with a large button to cancel.
```

**פטור מחיסכון סוללה (REQUEST_IGNORE_BATTERY_OPTIMIZATIONS):**
```
Little Shield is a safety alert app. Battery optimization delays the activity-recognition events that tell the app the parent left the car, sometimes by tens of minutes, which makes the warning arrive too late to be useful. The exemption is requested once, with an explanation, and the app works (with delays) without it.
```

---

## 4. בדיקה סגורה (Closed testing): 12 בודקים ל-14 יום

**הודעה לשלוח בוואטסאפ:**
```
היי! 😊
פיתחתי אפליקציה בשם Little Shield - תזכורת לבדוק שכל הילדים יצאו מהרכב, גם ביום עמוס.
לפני שהיא עולה לחנות, גוגל דורשת ש-12 אנשים ישתמשו בה במשך שבועיים. תוכל/י לעזור?

מה צריך:
1. לשלוח לי את כתובת הג'ימייל שאיתה את/ה מחובר/ת לחנות Google Play (אנדרואיד בלבד).
2. ללחוץ על קישור שאשלח, ולהתקין את האפליקציה מהחנות.
3. להשאיר אותה מותקנת 14 יום ולנסוע כרגיל. זהו.

אם משהו לא עובד, בהגדרות יש "שלח דיווח על תקלה" - זה שולח לי יומן (בלי מיקומים).
תודה ענקית! 🙏
```

---

## 5. אחרי 14 יום
ב-Play Console: **Apply for production** ← עונים על כמה שאלות על הבדיקה ← גוגל בודקת
(בדרך כלל כמה ימים) ← האפליקציה בחנות.

---

## המנוי (מגרסה עם המסך "מנוי", ענף `feature/subscription`)

הסדר חשוב: **קודם להעלות את הגרסה למסלול הבדיקה, ורק אז ליצור ולהפעיל את המנוי.**
כל עוד המנוי לא קיים ב-Play Console, האפליקציה פתוחה לכולם ולא מזכירה אותו.

1. פרופיל תשלומים (Payments profile) וחשבון בנק. שים לב: הכתובת תוצג לציבור ב-Google Play.
2. License testing: להוסיף את כל הבודקים. **בלי זה בודק שנרשם יחויב בכסף אמיתי.**
3. Monetize ← Subscriptions ← Create subscription. **מנוי אחד, עם שני מסלולים (base plans) בתוכו:**
   - Product ID: `little_shield_monthly` (בדיוק כך, אי אפשר לשנות אחר כך. זה שם פנימי שהורים לא
     רואים, והוא נכון גם למסלול השנתי). Name: `Little Shield`.
   - Base plan ראשון: ID `monthly`, Auto-renewing, Monthly, **29.90 ₪**.
   - Base plan שני: ID `yearly`, Auto-renewing, Yearly, **200 ₪**.
   - **לכל אחד** מהשניים Offer: New customer acquisition ← Never had this subscription ← שלב אחד,
     Free trial, חודש אחד. בלי זה במסלול השנתי, מי שבוחר שנתי משלם 200 ₪ מיד.
4. Activate לשני ה-base plans **וגם** לשני ה-offers (ארבע הפעלות).
5. בדף החנות לכתוב שהאפליקציה דורשת מנוי אחרי חודש ניסיון.
