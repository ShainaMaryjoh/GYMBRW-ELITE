with ranks(old_tier, new_tier) as (
  values ('Foundation', 'E'), ('Active', 'D'), ('Consistent', 'C'),
         ('Advanced', 'B'), ('Peak', 'A'), ('Elite', 'S')
)
update tier_milestones as milestone
set tier = ranks.new_tier
from ranks
where milestone.tier = ranks.old_tier;

with ranks(old_tier, new_tier) as (
  values ('Foundation', 'E'), ('Active', 'D'), ('Consistent', 'C'),
         ('Advanced', 'B'), ('Peak', 'A'), ('Elite', 'S')
)
update notifications as notification
set event_key = 'tier:' || ranks.new_tier,
    message = ranks.new_tier || ' Rank unlocked'
from ranks
where notification.event_key = 'tier:' || ranks.old_tier;
