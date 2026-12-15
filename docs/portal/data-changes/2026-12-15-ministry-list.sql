-- Ministry list from Patrick Taylor's email of December 14, 2026 ("Active
-- Ministries and Operational Departments"), decided by Dwayne on December 15:
--   * The 12 primary groups write a 2027 plan, one each.
--   * KLWA splits into Vocalists and Band, each with its own plan. The existing
--     KLWA group becomes Vocalists, so its members, forum and plan row stay;
--     Band members move over once Patrick's staff roster arrives.
--   * Prison Ministry (a program under Oasis) and Cleaning (a team under
--     Operations and Facilities) stay as groups but no longer write a plan.
--   * Pastor and Presbytery are untouched here; leadership and governance get
--     their own structure in the ministry structure project.
-- Slugs never change, so existing links keep working. Inserting a ministry
-- creates its plan row (trigger from 20261215000200).

update public.ministries set name = 'Men’s Ministry', sort_order = 20 where slug = 'mens-ministry';
update public.ministries set name = 'Women’s Ministry (SOS)', sort_order = 30 where slug = 'sos-ministry';
update public.ministries set name = 'Children’s Ministry (Kings Kidz)', sort_order = 40 where slug = 'kings-kidz';
update public.ministries set name = 'KLWA Worship Team – Vocalists', sort_order = 50 where slug = 'klwa-ministry';
update public.ministries set name = 'CSW Hospitality – Members and Guests', sort_order = 70 where slug = 'csw';
update public.ministries set name = 'Media Production', sort_order = 80 where slug = 'media';
update public.ministries set name = 'Office Administration and Support', sort_order = 90 where slug = 'administrative';
update public.ministries set name = 'Events Team', sort_order = 120 where slug = 'events-ministry';

update public.ministries set writes_plan = false, sort_order = 200 where slug = 'prison-ministry';
update public.ministries set writes_plan = false, sort_order = 210 where slug = 'cleaning-ministry';
update public.ministries set sort_order = 300 where slug = 'presbytery';
update public.ministries set sort_order = 310 where slug = 'pastor';

insert into public.ministries (slug, name, sort_order, writes_plan) values
  ('oasis-ministry', 'Oasis Ministry', 10, true),
  ('klwa-band', 'KLWA Band – Musicians', 60, true),
  ('accounting-finance', 'Accounting and Finance', 100, true),
  ('strategic-operations', 'Strategic and Ministry Operations', 110, true)
on conflict (slug) do nothing;
