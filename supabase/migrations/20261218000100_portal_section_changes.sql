-- The What's new page (portal changelog) is a visited section, so its nav dot
-- can clear once someone opens it. Nothing else in this file uses the new value:
-- Postgres refuses to use an enum value in the transaction that adds it.
alter type public.portal_section add value if not exists 'changes';
