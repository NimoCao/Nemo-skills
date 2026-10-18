# Time-block planning standard

## Personal defaults

- Timezone: `Asia/Shanghai`.
- Unless the user overrides them, use 09:00 wake-up and 01:30 sleep.
- A requested 24-hour view uses 96 cells of 15 minutes each. With the default
  sleep window, 30 cells are sleep and 66 cells are awake.

## Core model

Use 15 minutes as the smallest planning increment, not as a forced task length.
A task can use 1, 2, 3, or more cells. Match duration to credible effort and
uncertainty.

Examples, not mandatory ranges:

- 15 minutes: meditate, confirm an appointment, send one prepared follow-up,
  capture a decision, or perform a short closed action.
- 30–60 minutes: bounded admin, outreach batch, exercise, review, or preparation.
- 60–90 minutes: customer conversation, focused analysis, or a defined work pass.
- 90–120 minutes: deep work with a concrete deliverable.

Do not split a coherent task only to make the view look detailed. Do not inflate
a genuinely short task merely to satisfy a preferred range.

## Slack and spacing

- For an important fixed meeting or external commitment, prefer 15 minutes free
  before and 15–30 minutes free after.
- For uncertain or cognitively heavy work, prefer at least 15 minutes free after;
  add 15 minutes before when setup or context switching is meaningful.
- Group several related 15-minute actions into one cluster when that reduces
  switching. Put slack around the cluster instead of padding every tiny action.
- Keep some cells genuinely unassigned. Do not fill them with optional tasks in
  disguise.
- Reserve roughly 15–25% of awake time as free or low-commitment capacity. For
  the default 66 awake cells, leave about 10–16 cells, or 2.5–4 hours, available.
- Avoid more than two hours of continuous focused work without a break.

These are defaults, not rigid quotas. Reduce slack only for a genuinely fixed,
short-lived deadline and state the tradeoff.

## Construction order

1. Place sleep, wake-up, meals, personal care, and recovery.
2. Place confirmed external commitments with surrounding free space.
3. Place no more than three major outcome blocks for the day.
4. Place smaller actions, habits, and admin around those outcomes.
5. Leave explicit free cells and at least one larger recovery or overrun window.
6. Check that the plan can survive one 30–60 minute overrun without shifting the
   rest of the day.

For an unconfirmed customer or meeting window, label it `reserved`, state the
fallback action, and do not represent it as a confirmed appointment.

## Overrun behavior

- Consume the adjacent free cells first.
- Do not cascade-shift the entire day after one overrun.
- If the buffer is exhausted, defer or drop the lowest-priority flexible block.
- Never steal sleep or a confirmed external commitment to preserve an optional
  task.

## Output standard

When presenting a schedule, use 15-minute-aligned start and end times. Show:

- time range and cell count;
- task or reserved purpose;
- concrete completion criterion for important work;
- nearby slack when it materially affects feasibility;
- confirmed versus proposed or reserved status.

For a 96-cell view, highlight the current real-time cell and show tasks as bars
spanning cells. Keep free cells visibly free so the user can see remaining
capacity and absorb delays.

Before delivery, verify that the schedule has no deliberate underestimation, no
back-to-back chain that depends on perfect timing, and enough free capacity for
the day's uncertainty.
