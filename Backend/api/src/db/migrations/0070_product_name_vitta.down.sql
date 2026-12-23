SELECT set_config('app.scope_type', 'platform', true);
UPDATE brands
SET name = 'BooksERP',
    brand = jsonb_set(brand, '{name}', '"BooksERP"'),
    email_sender_name = CASE WHEN email_sender_name = 'Vitta - Finance' THEN 'BooksERP' ELSE email_sender_name END,
    version = version + 1,
    updated_at = now()
WHERE is_platform_default AND name = 'Vitta - Finance';
SELECT set_config('app.scope_type', '', true);
