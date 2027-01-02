-- January 2027 calendar: tidy three note wordings for print and screen.
-- Approved by Dwayne January 2, 2027. Only January events loaded on January 1
-- are touched, and only where the old wording is still there, so re-running
-- changes nothing.
begin;

-- Morning prayer with no named leader: "TBC on the January roster" -> "TBC".
update public.events
set notes = replace(notes, 'Leading: TBC on the January roster.', 'Leading: TBC.')
where starts_at >= '2027-01-01' and starts_at < '2027-02-01'
  and title = 'Morning prayer (6 am)'
  and notes like 'Leading: TBC on the January roster.%';

-- Cleaning Ministry: drop the note that the roster gives no time.
update public.events
set notes = 'Saturdays, in person.'
where starts_at >= '2027-01-01' and starts_at < '2027-02-01'
  and title = 'Cleaning Ministry'
  and notes = 'Saturdays, in person. No time given on the January roster.';

-- All-staff meeting, January 31: plain "Location to be confirmed."
update public.events
set notes = '12:30 pm, after the service. Location to be confirmed. End time is approximate.'
where starts_at >= '2027-01-31' and starts_at < '2027-02-01'
  and title = 'All-staff meeting'
  and notes = '12:30 pm, after the service. The roster doesn''t mark it in person, so it''s listed as virtual: confirm the location. End time is approximate.';

commit;
