-- Every piece of gear is made again from its profile once more (reroll = 1, as in 0074: server db/reroll.ts, world
-- reroll.ts), the first time its owner comes in after this: so gear re-rolled before every weapon and piece of armor
-- had a trait pool draws a trait from today's pools, an off-hand piece loses its trait (they have none now), and a
-- two-handed weapon spends twice a one-handed weapon's rating. A piece re-rolled twice comes out the same as once.

UPDATE inventory SET reroll = 1;
UPDATE town_gear SET reroll = 1;
