-- Gemini Flash (free) answered in 20-43 s on 2026-12-17, even for a one-line prompt, so every
-- quality call waited for the 25 s timeout before falling back. Groq gpt-oss-120b answers in
-- 2-3 s and handled all drafts and the command test set, so it goes first; Gemini Flash stays
-- as the backup. Swap the ranks back here if Gemini gets fast again.
update public.ai_models set quality_rank = 1 where id = 'groq-oss-120b';
update public.ai_models set quality_rank = 2 where id = 'gemini-flash';
