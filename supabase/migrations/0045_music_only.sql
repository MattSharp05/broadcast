-- ADR 0015: a video with music and no voiceover. "None" is an entry of the voice library, so a
-- video still says what its voice is (an empty voice_key keeps meaning "not chosen yet"). It is
-- opt-in: a routine only uses it when its voices name it (src/lib/domain/factory/voice.ts).

insert into public.factory_voices (key, label, description, provider, kind, licence, credit, sort) values
  ('none', 'No voiceover (music only)',
   'The story is told by the picture and the on-screen text, over the music track. Nothing is spoken.',
   'none', 'preset', 'None', '', 1000)
on conflict (key) do nothing;
