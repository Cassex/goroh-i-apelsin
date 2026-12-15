-- ==========================================================================
-- Миграция: персональные «Особенности Гороха и Апельсина» (public.pet_facts)
-- ==========================================================================
-- Хранит личные факты и привычки Гороха и Апельсина, которые:
--   - доступны для чтения всем гостям (SELECT);
--   - создаются, редактируются и удаляются только редактором
--     (JWT app_metadata.role = 'editor').

create table if not exists public.pet_facts (
  id uuid primary key default gen_random_uuid(),
  pet_scope text not null check (pet_scope in ('goroh', 'apelsin', 'both')),
  title text not null check (char_length(trim(title)) between 2 and 100),
  text text not null check (char_length(trim(text)) between 4 and 420),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists pet_facts_scope_created_idx
  on public.pet_facts (pet_scope, created_at desc);

create or replace function public.set_pet_facts_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists pet_facts_set_updated_at on public.pet_facts;
create trigger pet_facts_set_updated_at
  before update on public.pet_facts
  for each row
  execute function public.set_pet_facts_updated_at();

alter table public.pet_facts enable row level security;

drop policy if exists "pet_facts_select_public" on public.pet_facts;
create policy "pet_facts_select_public"
  on public.pet_facts
  for select
  to anon, authenticated
  using (true);

drop policy if exists "pet_facts_insert_editor" on public.pet_facts;
create policy "pet_facts_insert_editor"
  on public.pet_facts
  for insert
  to authenticated
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'editor');

drop policy if exists "pet_facts_update_editor" on public.pet_facts;
create policy "pet_facts_update_editor"
  on public.pet_facts
  for update
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'editor')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'editor');

drop policy if exists "pet_facts_delete_editor" on public.pet_facts;
create policy "pet_facts_delete_editor"
  on public.pet_facts
  for delete
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'editor');

-- Стартовая подборка особенностей по мотивам альбома (добавляется только если таблица пуста)
insert into public.pet_facts (pet_scope, title, text)
select v.pet_scope, v.title, v.text
from (
  values
    (
      'goroh',
      'Фирменные рысьи кисточки на ушках',
      'У Гороха на самых кончиках ушек красуются очаровательные острые кисточки — из-за них он выглядит как маленький домашний рысёнок, особенно когда внимательно прислушивается к шорохам.'
    ),
    (
      'goroh',
      'Чемпион по невероятным позам для сна',
      'Горох умеет засыпать так, будто законы физики на него не действуют: кверху пузиком, свесив лапку с края дивана или свернувшись самым уютным рыжим крендельком.'
    ),
    (
      'goroh',
      'Самый выразительный взгляд в доме',
      'Даже когда Горох просто отдыхает, его сосредоточенный взгляд создаёт ощущение, что он обдумывает важный план — а через секунду он уже мягко жмурится и просит погладить за ушком.'
    ),
    (
      'apelsin',
      'Чёрные веснушки на розовом носике',
      'Главная милая примета Апельсина — аккуратные тёмные веснушки на нежном розовом носике. Этот узор абсолютно уникален, как маленькая солнечная подпись.'
    ),
    (
      'apelsin',
      'Обожает держать хозяйку за руку',
      'Самый трогательный ритуал Апельсина — аккуратно положить свою тёплую лапку прямо в ладонь хозяйки и спокойно дремать, чувствуя, что любимый человек рядом.'
    ),
    (
      'apelsin',
      'Нежность в каждом мурлыканье',
      'Апельсин — настоящий мастер тихого уюта: стоит присесть рядом и заговорить с ним мягким голосом, как он тут же включает своё тёплое, убаюкивающее мурчание.'
    ),
    (
      'both',
      'Два рыжих солнышка в одном доме',
      'Горох и Апельсин удивительно дополняют друг друга: один заряжает дом озорством и смешными позами, а другой наполняет каждый вечер тихой лаской и теплом.'
    ),
    (
      'both',
      'Синхронный тихий час',
      'Если в квартире вдруг стало подозрительно тихо, значит, Горох и Апельсин устроили совместный дневной сон — рыжие бочка рядом, лапки переплетены, а вокруг сплошной покой.'
    )
) as v(pet_scope, title, text)
where not exists (select 1 from public.pet_facts limit 1);
