-- Migration 039 (Milk Studio / Temple Barbershop)
--
-- Italian as a client notification language: allow 'it' and make it the default
-- for new businesses. Existing businesses still on the old default 'en' become 'it'
-- (this install serves Italian shops only).

ALTER TABLE public.businesses
  DROP CONSTRAINT IF EXISTS businesses_notification_language_check;

ALTER TABLE public.businesses
  ADD CONSTRAINT businesses_notification_language_check
  CHECK (notification_language IN ('en', 'es', 'pt', 'it'));

ALTER TABLE public.businesses
  ALTER COLUMN notification_language SET DEFAULT 'it';

UPDATE public.businesses
  SET notification_language = 'it'
  WHERE notification_language IS NULL OR notification_language = 'en';
