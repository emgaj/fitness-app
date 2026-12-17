-- Seeds the curated catalogue from context/changes/curated-video-catalogue/catalogue-worksheet.md.
-- Tagged by context/foundation/video-catalogue-rubric.md. Retire a video with is_active = false; never delete or reuse an id.

insert into public.videos (id, trainer_id, title, url, duration_minutes, type, intensity, high_impact)
values
  ('cf-cardio-starter', 'codziennie_fit', 'CARDIO STARTER - trening dla POCZĄTKUJĄCYCH bez kondycji. BEZ OBCIĄŻANIA KOLAN | Codziennie Fit', 'https://www.youtube.com/watch?v=WWUtcDnBuWA', 29, 'cardio', 'light', false),
  ('cf-super-start', 'codziennie_fit', 'SUPER START 💕 | TRENING DLA MEGA POCZĄTKUJĄCYCH | ĆWICZ BEZ FRUSTRACJI | BEZ SKAKANIA! | 30 MIN.', 'https://www.youtube.com/watch?v=YlEYm0Q4zHk', 31, 'cardio', 'light', false),
  ('cg-liss-cardio-30', 'caroline_girvan', '30 Min CARDIO WORKOUT at Home [LOW IMPACT STEADY STATE] LISS', 'https://www.youtube.com/watch?v=ImI63BUUPwU', 38, 'cardio', 'light', false),
  ('cf-cardio-starter-2', 'codziennie_fit', 'CARDIO DLA POCZĄTKUJĄCYCH, BEZ KONDYCJI | BEZ SKAKANIA! | CARDIO STARTER #2 | Codziennie Fit', 'https://www.youtube.com/watch?v=IRthzVGfXg8', 36, 'cardio', 'light', false),
  ('cf-starter-5', 'codziennie_fit', 'STARTER 5 - łatwy trening dla POCZĄTKUJĄCYCH, BEZ KONDYCJI. Bez skakania! | Codziennie Fit', 'https://www.youtube.com/watch?v=D-U5EMR4-m8', 27, 'cardio', 'light', false),
  ('cf-starter-6', 'codziennie_fit', 'STARTER 6 - ŁATWY TRENING DLA POCZĄTKUJĄCYCH, BEZ KONDYCJI | BEZ SKAKANIA | 30 MIN. | CODZIENNIE FIT', 'https://www.youtube.com/watch?v=5xC1O4ULA08', 32, 'cardio', 'light', false),
  ('cg-chilled-cardio', 'caroline_girvan', 'CHILLED CARDIO WORKOUT | No Equipment, No Repeat, No Jumping', 'https://www.youtube.com/watch?v=a-V4Or5xyis', 21, 'cardio', 'moderate', false),
  ('cf-quiet-cardio-20', 'codziennie_fit', 'CICHE CARDIO W 20 MINUT 🔥 | BEZ SKAKANIA | szybki trening na stojąco bez maty | low impact', 'https://www.youtube.com/watch?v=loD92GzBMtI', 24, 'cardio', 'moderate', false),
  ('cg-constant-cardio-30', 'caroline_girvan', '30 Min CONSTANT CARDIO Workout at Home - No Repeat / No Jumping / Low Impact', 'https://www.youtube.com/watch?v=p9GPq3g5IDQ', 33, 'cardio', 'moderate', false),
  ('cf-no-jumping-full-body-30', 'codziennie_fit', 'TRENING BEZ SKAKANIA 🧘‍♀️ 30 MIN. FULL BODY | low impact | bez tupania, przyjazny dla stawów', 'https://www.youtube.com/watch?v=WsGLZ-wLbGQ', 36, 'cardio', 'moderate', false),
  ('cf-no-stomp-cardio', 'codziennie_fit', 'CARDIO BEZ TUPANIA - ciche cardio BEZ SKAKANIA w domu! | Codziennie Fit', 'https://www.youtube.com/watch?v=0tfWTvgfA98', 42, 'cardio', 'moderate', false),
  ('cg-tabata-hiit-no-jumping', 'caroline_girvan', '30 Min FULL BODY HIIT WORKOUT | Tabata Style No Jumping & No Equipment', 'https://www.youtube.com/watch?v=VL8K0XNwRk0', 33, 'cardio', 'intense', false),
  ('cg-epic2-day21-swift-hiit', 'caroline_girvan', '30 Min SWIFT HIIT Workout / No Equipment / No Jumping | EPIC II - Day 21', 'https://www.youtube.com/watch?v=BSd1dWbv9F4', 34, 'cardio', 'intense', false),
  ('cg-epic-day30-emom-hiit', 'caroline_girvan', 'Day 30 of EPIC | Intense No Jumping EMOM Full Body HIIT Workout', 'https://www.youtube.com/watch?v=qp15Z64Wf90', 36, 'cardio', 'intense', false),
  ('cf-quiet-hiit', 'codziennie_fit', 'TRENING HIIT BEZ HAŁASU | BEZ SKAKANIA/TUPANIA | #FITWIOSNA Z PUMA I MARTES SPORT', 'https://www.youtube.com/watch?v=fR2hEGrcNX8', 36, 'cardio', 'intense', false),
  ('cf-starter-shape', 'codziennie_fit', 'Trening ujędrniający dla POCZĄTKUJĄCYCH 💗 | STARTER SHAPE | 30 MIN. | wzmacniający na całe ciało 👌', 'https://www.youtube.com/watch?v=p4gO-CubhRs', 30, 'strength', 'light', false),
  ('cg-beginner-epic-day4', 'caroline_girvan', 'Day 4 of Beginner EPIC | 30 Min Dumbbell Full Body Workout', 'https://www.youtube.com/watch?v=nKzZLE6s1cs', 34, 'strength', 'light', false),
  ('cf-start-shape', 'codziennie_fit', 'TRENING START SHAPE DLA POCZĄTKUJĄCYCH 🦵 | 38 MIN. | UJĘDRNIJ I WZMOCNIJ CIAŁO 🔥', 'https://www.youtube.com/watch?v=WozvG1AOF5Q', 44, 'strength', 'light', false),
  ('cg-dumbbell-full-body-20', 'caroline_girvan', '20 Minute Dumbbell Full Body Workout - No Repeat | Caroline Girvan', 'https://www.youtube.com/watch?v=l9_SoClAO5g', 25, 'strength', 'moderate', false),
  ('cg-compound-full-body-20', 'caroline_girvan', '20 MIN Dumbbell Full Body Workout - Compound Movements | NO REPEAT', 'https://www.youtube.com/watch?v=icoe6C2E-aY', 27, 'strength', 'moderate', false),
  ('cf-calisthenics-full-body-35', 'codziennie_fit', 'Trening siłowy BEZ sprzętu | 35 min full body | kalistenika w domu', 'https://www.youtube.com/watch?v=5LiwemETQGY', 35, 'strength', 'moderate', false),
  ('cf-dumbbell-full-body-30', 'codziennie_fit', 'Wyrzeźbij CAŁE CIAŁO w 30 minut | Szybki trening z hantlami | siłowy w domu', 'https://www.youtube.com/watch?v=2SZ4C5PtSy0', 36, 'strength', 'moderate', false),
  ('cg-muscle-building-full-body-30', 'caroline_girvan', '30 Min FULL BODY DUMBBELL WORKOUT at Home | Muscle Building', 'https://www.youtube.com/watch?v=GViX8riaHX4', 37, 'strength', 'intense', false),
  ('cf-strong-body-45', 'codziennie_fit', 'STRONG BODY: TRENING SIŁOWY Z HANTLAMI | FULL BODY | 45 MIN. | Codziennie Fit', 'https://www.youtube.com/watch?v=PFoHGFP3ekE', 47, 'strength', 'intense', false),
  ('cg-epic-day24-full-body', 'caroline_girvan', 'Day 24 of EPIC | Full Body Dumbbell Workout [NO JUMPING / SUPERSET]', 'https://www.youtube.com/watch?v=4cp-yo6cxlg', 64, 'strength', 'intense', false);
