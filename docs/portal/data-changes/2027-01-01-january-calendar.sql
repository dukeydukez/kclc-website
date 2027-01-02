-- January 2027 portal calendar ("Consecration Month") from the church roster
-- "KCLC - Calendar - 2027 01.docx", received by Dwayne January 1, 2027.
-- Built by 10_Active_Clients/kclc/campaigns/january-2027-calendar/build.py
-- (50 events). Same conventions as the December load: confirmed, created
-- and approved as Dwayne, times in America/Toronto, events virtual unless the
-- roster says in person. Already in the portal and not repeated here: Dwayne's
-- birthday (January 1) and the Consecration Fast (January 4 to 10).
-- Re-running is safe: a row with the same title and start is skipped.
begin;
with me as (select id from public.profiles where email = 'dholness@kclcministries.org'),
src(title, notes, starts_at, ends_at, all_day, recurrence, recurrence_until, loc, ministry, visibility) as (values
  ('Morning prayer (6 am): Elder Oakley', 'Leading: Elder Oakley. The roster marks this TBC. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-01 06:00' at time zone 'America/Toronto'), (timestamp '2027-01-01 07:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Morning prayer (6 am): Pastor Brown', 'Leading: Pastor Brown. Consecration Fast, day 1 of 7. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-04 06:00' at time zone 'America/Toronto'), (timestamp '2027-01-04 07:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Midday prayer (12 pm): Nyasha', 'Leading: Nyasha. Consecration Fast, day 1 of 7. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-04 12:00' at time zone 'America/Toronto'), (timestamp '2027-01-04 13:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Evening prayer (6 pm): Marsha', 'Leading: Marsha. Consecration Fast, day 1 of 7. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-04 18:00' at time zone 'America/Toronto'), (timestamp '2027-01-04 19:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Morning prayer (6 am): Elder Carole', 'Leading: Elder Carole. Consecration Fast, day 2 of 7. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-05 06:00' at time zone 'America/Toronto'), (timestamp '2027-01-05 07:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Midday prayer (12 pm): Monique G', 'Leading: Monique G. Consecration Fast, day 2 of 7. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-05 12:00' at time zone 'America/Toronto'), (timestamp '2027-01-05 13:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Evening prayer (6 pm): Monique P', 'Leading: Monique P. Consecration Fast, day 2 of 7. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-05 18:00' at time zone 'America/Toronto'), (timestamp '2027-01-05 19:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Morning prayer (6 am): Pastor Dennis', 'Leading: Pastor Dennis. Consecration Fast, day 3 of 7. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-06 06:00' at time zone 'America/Toronto'), (timestamp '2027-01-06 07:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Midday prayer (12 pm): Lady Toya', 'Leading: Lady Toya. Consecration Fast, day 3 of 7. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-06 12:00' at time zone 'America/Toronto'), (timestamp '2027-01-06 13:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Evening prayer (6 pm): Ian', 'Leading: Ian. Consecration Fast, day 3 of 7. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-06 18:00' at time zone 'America/Toronto'), (timestamp '2027-01-06 19:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Morning prayer (6 am): Elder Oakley', 'Leading: Elder Oakley. Consecration Fast, day 4 of 7. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-07 06:00' at time zone 'America/Toronto'), (timestamp '2027-01-07 07:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Midday prayer (12 pm): Shaneroy', 'Leading: Shaneroy. Consecration Fast, day 4 of 7. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-07 12:00' at time zone 'America/Toronto'), (timestamp '2027-01-07 13:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Evening prayer (6 pm): Gavin', 'Leading: Gavin. Consecration Fast, day 4 of 7. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-07 18:00' at time zone 'America/Toronto'), (timestamp '2027-01-07 19:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Morning prayer (6 am): Pastor Bevin', 'Leading: Pastor Bevin. Consecration Fast, day 5 of 7. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-08 06:00' at time zone 'America/Toronto'), (timestamp '2027-01-08 07:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Midday prayer (12 pm): Sara', 'Leading: Sara. Consecration Fast, day 5 of 7. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-08 12:00' at time zone 'America/Toronto'), (timestamp '2027-01-08 13:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Evening prayer (6 pm): Raman', 'Leading: Raman. Consecration Fast, day 5 of 7. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-08 18:00' at time zone 'America/Toronto'), (timestamp '2027-01-08 19:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Morning prayer (6 am): Elder Kyle', 'Leading: Elder Kyle. Consecration Fast, day 6 of 7. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-09 06:00' at time zone 'America/Toronto'), (timestamp '2027-01-09 07:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Midday prayer (12 pm): Lucia', 'Leading: Lucia. Consecration Fast, day 6 of 7. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-09 12:00' at time zone 'America/Toronto'), (timestamp '2027-01-09 13:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Evening prayer (6 pm): Deborah', 'Leading: Deborah. Consecration Fast, day 6 of 7. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-09 18:00' at time zone 'America/Toronto'), (timestamp '2027-01-09 19:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Evening prayer (6 pm): Queenie', 'Leading: Queenie. Consecration Fast, day 7 of 7. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-10 18:00' at time zone 'America/Toronto'), (timestamp '2027-01-10 19:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Morning prayer (6 am): Pastor Dennis', 'Leading: Pastor Dennis. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-11 06:00' at time zone 'America/Toronto'), (timestamp '2027-01-11 07:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Morning prayer (6 am)', 'Leading: TBC on the January roster. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-13 06:00' at time zone 'America/Toronto'), (timestamp '2027-01-13 07:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Morning prayer (6 am)', 'Leading: no leader listed on the January roster. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-14 06:00' at time zone 'America/Toronto'), (timestamp '2027-01-14 07:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Morning prayer (6 am)', 'Leading: TBC on the January roster. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-15 06:00' at time zone 'America/Toronto'), (timestamp '2027-01-15 07:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Morning prayer (6 am): Pastor Dennis', 'Leading: Pastor Dennis. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-18 06:00' at time zone 'America/Toronto'), (timestamp '2027-01-18 07:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Morning prayer (6 am)', 'Leading: TBC on the January roster. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-20 06:00' at time zone 'America/Toronto'), (timestamp '2027-01-20 07:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Morning prayer (6 am)', 'Leading: TBC on the January roster. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-22 06:00' at time zone 'America/Toronto'), (timestamp '2027-01-22 07:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Morning prayer (6 am): Pastor Dennis', 'Leading: Pastor Dennis. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-25 06:00' at time zone 'America/Toronto'), (timestamp '2027-01-25 07:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Morning prayer (6 am)', 'Leading: TBC on the January roster. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-27 06:00' at time zone 'America/Toronto'), (timestamp '2027-01-27 07:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Morning prayer (6 am)', 'Leading: TBC on the January roster. Prayer by phone. Email admin@kclcministries.org for the link.', (timestamp '2027-01-29 06:00' at time zone 'America/Toronto'), (timestamp '2027-01-29 07:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff'),
  ('Presbytery and prayer teams', 'Saturdays, 7 to 8 am. Virtual (the roster marks in-person events only).', (timestamp '2027-01-02 07:00' at time zone 'America/Toronto'), (timestamp '2027-01-02 08:00' at time zone 'America/Toronto'), false, 'weekly', '2027-01-30'::date, 'Online', null, 'staff'),
  ('Presbytery and prayer teams', 'Thursdays, listed as 12 to 1 am on the January roster, as in December. Confirm the time.', (timestamp '2027-01-07 00:00' at time zone 'America/Toronto'), (timestamp '2027-01-07 01:00' at time zone 'America/Toronto'), false, 'weekly', '2027-01-28'::date, 'Online', null, 'staff'),
  ('Cleaning Ministry', 'Saturdays, in person. No time given on the January roster.', (timestamp '2027-01-02 00:00' at time zone 'America/Toronto'), (timestamp '2027-01-03 00:00' at time zone 'America/Toronto'), true, 'weekly', '2027-01-30'::date, 'Main church area', 'cleaning-ministry', 'staff'),
  ('KLWA rehearsal (Kingsway Levitical Worship Arts)', 'Tuesdays, 7:30 to 9 pm, in person.', (timestamp '2027-01-05 19:30' at time zone 'America/Toronto'), (timestamp '2027-01-05 21:00' at time zone 'America/Toronto'), false, 'weekly', '2027-01-26'::date, 'Main church area', 'klwa-ministry', 'staff'),
  ('Council meeting', 'Virtual. From the January roster.', (timestamp '2027-01-06 19:00' at time zone 'America/Toronto'), (timestamp '2027-01-06 20:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'leadership'),
  ('Council meeting', 'Virtual. From the January roster.', (timestamp '2027-01-27 19:00' at time zone 'America/Toronto'), (timestamp '2027-01-27 20:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'leadership'),
  ('Sunday Service: Baby Dedication', 'In-person prayer 9:45 am: Pastor Dennis. Service 10 am.
Service moderator: Pastor Dennis
Preaching: Pastor Brown
CSWs: Sara
Worship leader: Dale
Vocalists: Lady Toya, Monique P, Arlene, Mark
Kings Kidz teachers: Younger TBD, older TBD
End time is approximate.', (timestamp '2027-01-03 09:45' at time zone 'America/Toronto'), (timestamp '2027-01-03 12:15' at time zone 'America/Toronto'), false, 'none', null::date, 'Main church area', null, 'staff'),
  ('Sunday Service', 'In-person prayer 9:45 am: Pastor Dennis. Service 10 am.
Service moderator: Pastor Dennis
Preaching: Pastor Brown
CSWs: Sara
Worship leader: Monique P
Vocalists: Lady Toya, Arlene, Mark, Aleah
Kings Kidz teachers: Younger TBD, older TBD
Last day of the Consecration Fast.
End time is approximate.', (timestamp '2027-01-10 09:45' at time zone 'America/Toronto'), (timestamp '2027-01-10 12:15' at time zone 'America/Toronto'), false, 'none', null::date, 'Main church area', null, 'staff'),
  ('Sunday Service', 'In-person prayer 9:45 am: Marsha. Service 10 am.
Service moderator: Marsha
Preaching: Pastor Pierre Thompson
CSWs: Sara
Worship leader: Dale
Vocalists: Arlene, Queenie, Grace, Aleah
Kings Kidz teachers: Younger TBD, older TBD
End time is approximate.', (timestamp '2027-01-17 09:45' at time zone 'America/Toronto'), (timestamp '2027-01-17 12:15' at time zone 'America/Toronto'), false, 'none', null::date, 'Main church area', null, 'staff'),
  ('Sunday Service', 'In-person prayer 9:45 am: Pastor Dennis. Service 10 am.
Service moderator: Pastor Dennis
Preaching: Pastor Brown
CSWs: Sara
Worship leader: Aleah
Vocalists: Monique P, Arlene, Grace, Mark
Kings Kidz teachers: Younger TBD, older TBD
End time is approximate.', (timestamp '2027-01-24 09:45' at time zone 'America/Toronto'), (timestamp '2027-01-24 12:15' at time zone 'America/Toronto'), false, 'none', null::date, 'Main church area', null, 'staff'),
  ('Sunday Service', 'In-person prayer 9:45 am: Ian. Service 10 am.
Service moderator: Ian
Preaching: Pastor Brown
CSWs: Sara
Worship leader: Mark
Vocalists: Lady Toya, Grace, Monique P, Queenie
Kings Kidz teachers: Ron
End time is approximate.', (timestamp '2027-01-31 09:45' at time zone 'America/Toronto'), (timestamp '2027-01-31 12:15' at time zone 'America/Toronto'), false, 'none', null::date, 'Main church area', null, 'staff'),
  ('Prison Ministry', 'From the January roster.', (timestamp '2027-01-03 00:00' at time zone 'America/Toronto'), (timestamp '2027-01-04 00:00' at time zone 'America/Toronto'), true, 'none', null::date, 'Off-site', 'prison-ministry', 'staff'),
  ('Prison Ministry', 'From the January roster.', (timestamp '2027-01-31 00:00' at time zone 'America/Toronto'), (timestamp '2027-02-01 00:00' at time zone 'America/Toronto'), true, 'none', null::date, 'Off-site', 'prison-ministry', 'staff'),
  ('Pastor Brown away', 'From the January roster.', (timestamp '2027-01-05 00:00' at time zone 'America/Toronto'), (timestamp '2027-01-10 00:00' at time zone 'America/Toronto'), true, 'none', null::date, 'Off-site', null, 'staff'),
  ('Pastor Brown away', 'From the January roster.', (timestamp '2027-01-13 00:00' at time zone 'America/Toronto'), (timestamp '2027-01-14 00:00' at time zone 'America/Toronto'), true, 'none', null::date, 'Off-site', null, 'staff'),
  ('Pastors Brown and Dennis away', 'From the January roster.', (timestamp '2027-01-14 00:00' at time zone 'America/Toronto'), (timestamp '2027-01-21 00:00' at time zone 'America/Toronto'), true, 'none', null::date, 'Off-site', null, 'staff'),
  ('Pastor Dennis away', 'From the January roster.', (timestamp '2027-01-21 00:00' at time zone 'America/Toronto'), (timestamp '2027-01-23 00:00' at time zone 'America/Toronto'), true, 'none', null::date, 'Off-site', null, 'staff'),
  ('Birthday: Olando Vinton', 'From the January roster.', (timestamp '2027-01-07 00:00' at time zone 'America/Toronto'), (timestamp '2027-01-08 00:00' at time zone 'America/Toronto'), true, 'none', null::date, 'Off-site', null, 'staff'),
  ('Encounter Night', 'In-person prayer night, 7:30 pm.
Vocalists: TBC
End time is approximate: the roster gives a start time only.', (timestamp '2027-01-29 19:30' at time zone 'America/Toronto'), (timestamp '2027-01-29 21:00' at time zone 'America/Toronto'), false, 'none', null::date, 'Main church area', null, 'staff'),
  ('All-staff meeting', '12:30 pm, after the service. The roster doesn''t mark it in person, so it''s listed as virtual: confirm the location. End time is approximate.', (timestamp '2027-01-31 12:30' at time zone 'America/Toronto'), (timestamp '2027-01-31 13:30' at time zone 'America/Toronto'), false, 'none', null::date, 'Online', null, 'staff')
)
insert into public.events (title, notes, starts_at, ends_at, all_day, recurrence, recurrence_until, location_id,
  ministry_id, visibility, status, created_by, owner_id, approved_by, approved_at)
select s.title, s.notes, s.starts_at, s.ends_at, s.all_day, s.recurrence::public.event_recurrence, s.recurrence_until,
  l.id, m.id, s.visibility::public.event_visibility, 'confirmed', me.id, me.id, me.id, now()
from src s
cross join me
join public.locations l on l.name = s.loc
left join public.ministries m on m.slug = s.ministry
where not exists (select 1 from public.events e where e.title = s.title and e.starts_at = s.starts_at);
commit;
