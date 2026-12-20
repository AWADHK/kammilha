# كمّلها! — Finish the sentence

لعبة جماعية للأصدقاء من الجوال، بالعربي. تطلع للكل بداية جملة فيها فراغ، كل واحد يكمّلها بأطرف نهاية، وبعدها الكل يصوّت على أضحك نهاية بدون ما يعرف مين كتبها. بعد التصويت تنكشف الأسماء ومين صوّت لمين.

A real-time party game for 3–12 friends on their phones (Arabic, RTL): everyone completes the same sentence start, then votes anonymously for the funniest ending.

**Play:** https://awadhk.github.io/kammilha/

## طريقة اللعب / How it works

| المرحلة | وش يصير | الوقت |
|---|---|---|
| الانتظار | رمز الغرفة ورابط الدعوة، اللاعبين، الإعدادات، الدردشة | – |
| الكتابة | كل واحد يكتب نهاية (لين 80 حرف) ويقدر يعدّلها قبل الوقت | 45 / 60 / 90 ث |
| التصويت | النهايات بدون أسماء وبترتيب عشوائي، صوت واحد، ما تصوّت لنفسك | 20 / 30 / 45 ث |
| النتيجة | تنكشف الأسماء ومين صوّت لمين، والترتيب | 12–30 ث (المضيف يقدر يتخطى) |
| النهاية | الفايز، الترتيب، وأضحك نهاية في كل جولة | – |

- **النقاط:** كل صوت = نقطة، وأضحك نهاية في الجولة (أو كل المتعادلين) تاخذ نقطة زيادة.
- **الإعدادات (للمضيف):** 5 / 8 / 10 جولات، وقت الكتابة والتصويت، أقصى عدد لاعبين، والمواضيع.
- **الجمل:** 340 بداية جملة في 10 مواضيع (يوميات، العائلة، الدراسة، الدوام، الأكل، السفر والبر، الجوال والسوشل، الشلة، الكورة والجيم، لو وتخيّل) في `supabase/prompts/prompts.json`.

## Setup

1. Supabase project (free tier is fine). Everything is prefixed `km_` (private data in schema `km_private`), so it can share a project with other games.
2. Authentication → Sign In / Providers → **Allow anonymous sign-ins** → Save.
3. Run `supabase/migrations/*.sql` in order (SQL Editor or `npx supabase db push`).
4. `cp .env.example .env` and fill in the project URL + publishable key.
5. `npm install && npm run dev`

Deploy: `npm run build` and upload `dist/` (plus an empty `.nojekyll`) to any static host. The build uses relative paths and hash links (`#/r/ABC234`). `scripts/legacy-css.mjs` runs after the build so the CSS also works on older phone browsers.

## Tests

- `npm test` — unit tests (helpers + the prompt file)
- `DATABASE_URL=postgres://postgres@localhost:5432/postgres npm run test:db` — plays whole games through the real database functions on a throwaway local Postgres (set `OTHER_MIGRATIONS` to other games' migration folders to load them first)
- `npm run gen:seed` — rebuilds the seed migration from `prompts.json`

Stack: React 19, TypeScript, Tailwind CSS 4, Vite, Supabase (Postgres functions + RLS + Realtime).
