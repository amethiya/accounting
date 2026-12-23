-- The platform's product name becomes "Vitta - Finance". The seed only inserts a missing brand row, so an existing
-- database keeps the old name without this. A name someone already changed in the admin portal is left alone.
SELECT set_config('app.scope_type', 'platform', true);
--> statement-breakpoint
UPDATE brands
SET name = 'Vitta - Finance',
    brand = jsonb_set(brand, '{name}', '"Vitta - Finance"'),
    email_sender_name = CASE WHEN email_sender_name = 'BooksERP' THEN 'Vitta - Finance' ELSE email_sender_name END,
    version = version + 1,
    updated_at = now()
WHERE is_platform_default AND name = 'BooksERP';
--> statement-breakpoint
SELECT set_config('app.scope_type', '', true);
