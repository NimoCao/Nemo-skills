---
name: daily-todo-manager
description: Plan outcome and process goals, coach the user through annual or quarterly priorities, and manage the resulting todos and schedule in a designated Feishu document through lark-cli. Use for goal setting, focus and accountability, daily or weekly planning, todo updates, realistic time blocks, reminders, meetings, reviews, and proactive next-action recommendations. Keep the Feishu document as the only live todo source; create Feishu Task reminders or Calendar events only when the user explicitly requests them.
---

# Daily Todo Manager

## Route goal planning and execution

- For annual, quarterly, or strategic goal setting; process-goal conversion; focus coaching; or accountability design, read [references/goal-planning.md](references/goal-planning.md) and [references/strategic-objectives.md](references/strategic-objectives.md). Reconcile the request with the existing objectives instead of starting from a blank slate unless the user explicitly asks to reset them.
- For todo, reminder, scheduling, daily review, or weekly review requests, follow this file and load the existing reference required by that operation.
- A combined request should move from goal clarification to proposed process goals and only then to confirmed Feishu actions. Never write proposed goals or tasks before the user approves them.

## Source of truth

- Use the Feishu document recorded in `references/todo-document.md` as the only live todo source.
- Treat Feishu Task entries as notification companions for marked document items, not as a second independent backlog.
- Use `Asia/Shanghai`; resolve relative dates to absolute `YYYY-MM-DD` when writing.
- Never maintain or update a local todo list. Treat any local todo file as a retired migration snapshot only.
- `references/strategic-objectives.md` may hold approved durable goal context for recommendations, but it is not a task database. All live action items remain in the Feishu Todo document.
- Use `lark-cli` with `--as user` and Docs API v2.

## Required CLI guidance

Before any Feishu operation, run `lark-cli skills read lark-doc` and follow its required references. At minimum:

- Read `lark-shared` guidance for authentication and permissions.
- Before fetching, read `lark-doc/references/lark-doc-fetch.md`.
- Before editing, read the current XML and update workflow references required by `lark-doc`.

Do not infer flags from memory. Keep the workflow compatible with the installed CLI version.

For a reminder-backed task, also read `lark-task`, `lark-shared`, and the current
`lark-task-create` and `lark-task-reminder` references before acting. For a calendar
event, read `lark-calendar` and its required scheduling reference.

## Weekly structure

- Organize the document as calendar weeks running Monday through Sunday.
- Use an `h1` heading such as `本周｜2026-07-13—2026-07-19` or `下周｜2026-07-20—2026-07-26`.
- Under each week, use an `h2` heading for each relevant day, such as `星期六｜07-18`.
- Place each task under its due date. Create the week/day heading if it does not exist.
- Keep completed historical tasks under `历史已完成`, grouped by week and weekday.

## Time-block scheduling

Read `references/time-block-planning.md` whenever the user asks to assign task
durations, build a daily or weekly timeline, create a 15-minute or 96-cell view,
or judge whether a schedule is too tight.

- Use 15 minutes as both a valid task duration and the timeline resolution. Do
  not force every task into a 30–120 minute range.
- Estimate each block from the actual task, then add realistic uncertainty,
  transition, and recovery space. Do not schedule every awake cell merely
  because the view exposes it.
- Leave visible free cells before or after important, uncertain, or externally
  timed work. Preserve whole-day slack rather than hiding optional work inside
  the buffer.
- Treat a 96-cell view as a clock and capacity map. A task may occupy one cell or
  span many cells without creating a new task at every cell boundary.
- Draft schedules without writing to the Todo document or calendar unless the
  user confirms the proposed tasks or explicitly requests scheduling.

## Todo representation

Represent every task as a clean, human-readable Feishu checkbox. Infer its date from the enclosing week and weekday headings; never expose machine metadata such as `[due:...]` or `[time:...]` in the checkbox text.

```xml
<checkbox done="false">Task text</checkbox>
<checkbox done="false">13:00｜Task text</checkbox>
```

Use `done="true"` for completed tasks. Prefix a known time as `HH:MM｜`; use `上午｜` or `下午｜` only when the user specified that period without an exact time. Show no placeholder when time is unresolved. Split distinct meetings or actions when separate reminders are clearer.

Prefix a document item with `🔔` only when it has a corresponding Feishu Task
reminder. Preserve the returned task URL on that document item as a link when the
document format supports it, so later completion, rescheduling, or deletion can
target the exact task GUID without title-based guessing.

## Routing and reminders

- Ordinary todo, with no request for notification: create only the document checkbox.
- Explicit notification intent such as “提醒我”, “到点通知我”, or a requested
  reminder offset: create the document checkbox and a corresponding Feishu Task.
- Meeting, appointment, or time block: create a calendar event only when the user
  explicitly asks to schedule it or the request clearly reserves time on the calendar.
  A time-bearing todo does not automatically become a calendar event.
- Do not create a Feishu Task merely because a todo contains a date or time.

For a reminder-backed item:

1. Fresh-fetch the document and reconcile duplicates first.
2. Resolve the current user's `open_id` and assign the task to that user.
3. Create the Feishu Task with an idempotency key, the resolved due date/time, and
   a description linking back to the Todo document.
4. If the user specified a reminder offset, set it with `task +reminder`. If the
   user said “到点提醒” or gave a reminder time with no offset, use a zero-minute
   offset when supported by the current CLI/API. Never silently substitute a
   different reminder time.
5. Add or update the document checkbox with the `🔔` marker and returned task URL.
6. Verify both writes. If task creation or reminder setup fails, keep the document
   todo but remove the `🔔` marker and clearly report that no active reminder exists.

If a requested reminder lacks enough timing information to produce a reliable
notification, keep the todo in the document and ask for the missing time rather
than inventing one.

## Daily recurring task

- Treat `冥想` as a permanent daily recurring task starting 2026-07-18.
- On every read or update, ensure one and only one open `冥想` checkbox exists for
  every date from today through the next seven calendar days.
- Generate missing week and weekday headings as needed. Never create duplicate meditation tasks for the same date.
- Do not infer completion for past meditation tasks. Only mark them done when the user says so or the remote checkbox is already checked.

## Proactive todo recommendations

Read `references/strategic-objectives.md` whenever reviewing, summarizing, or
recommending work.

On every substantive read, update, daily review, or weekly review:

1. Inspect the Todo document and the relevant recent/upcoming calendar window.
2. Classify concrete evidence against O1 customer, O2 VC, and O3 product. Count
   meetings, completed work, observations, decisions, and follow-ups; do not count
   generic recurring placeholders as progress.
3. Detect neglected objectives using the cadences in the reference. Distinguish
   absence of recorded evidence from proof that no work happened.
4. Recommend at most three specific, schedulable todos, ordered by the strategic
   priority O1 customer, O2 VC, O3 product and adjusted for urgency.
5. Explain each recommendation in one short sentence tied to the observed gap or
   recent event.
6. Recommend first; never write a suggested todo, create a reminder, or reserve
   calendar time until the user confirms.

Prefer event-driven recommendations over repetitive daily study:

- After a customer conversation, recommend capturing evidence, updating the
  problem hypothesis, or scheduling the next validation step.
- If no customer interview, visit, workflow observation, or meaningful customer
  feedback is recorded for seven days, recommend scheduling two or three customer
  contacts in the next week.
- After a VC meeting, recommend recording the person's name, fund, thesis,
  objections, next step, and a dated follow-up.
- When VC mapping or relationship work has been idle, recommend one bounded map,
  memory, outreach, or narrative task rather than a generic “learn VC” checkbox.
- After product/customer evidence changes, recommend one focused product decision
  or experiment. Do not recommend broad product study without a decision it serves.

## Read workflow

1. Fetch the remote document before answering or editing. Use `--detail full` for edits; use the smallest useful scope for read-only requests.
2. Derive each task date from its nearest preceding weekday heading plus the enclosing week range. Parse an optional leading `HH:MM｜`, `上午｜`, or `下午｜` as its time. Do not invent status, dates, or completion.
3. For reminders, include today's open tasks, overdue open tasks, and open tasks due in the next seven calendar days. Call out unresolved times.
4. Treat `🔔` items as reminder-backed. When the user asks to audit reminders,
   follow their stored task URLs and verify the Feishu Task due time, reminder,
   and completion state.
5. When appropriate, add a short `建议 Todo` section following the proactive
   recommendation rules. Keep facts from the source separate from suggestions.

## Update workflow

1. Start every add, delete, complete, reschedule, move, or rewrite operation with a fresh remote fetch using `--detail full`. Never use cached content, a previous conversation's fetch, a local snapshot, or remembered block IDs as the write baseline.
2. Treat the freshly fetched Feishu content as authoritative, including edits the user made directly without telling Codex. Reconcile the requested change against that content before planning the write; never restore older content over it.
3. Record the fetched `revision_id` and target block IDs. Perform the write immediately. If the write is delayed, interrupted, or the remote revision may have changed, fetch again and rebuild the operation with the new revision and block IDs.
4. Prefer precise block operations and pass the fetched revision when the CLI supports revision preconditions. Do not use `overwrite` for ordinary task changes.
5. Add tasks under the matching week and weekday; mark completed tasks `done="true"` and move them into the corresponding week/day under `历史已完成` when practical.
6. Preserve unrelated blocks and all content the user edited directly in Feishu.
7. Fetch the changed section after writing and verify task text, checkbox state, date, optional visible time prefix, and week/day placement. Reject any accidental `[due:...]` or `[time:...]` text.
8. If authentication, permission, network, or revision checks fail, report the failure and do not silently fall back to a local file.
9. For a `🔔` item, synchronize the companion Feishu Task when completing,
   reopening, rescheduling, renaming, or deleting the document todo. Use the
   stored task URL/GUID; never select a task by title alone when multiple matches
   are possible. Verify both sides and report any partial update.

## Scheduling boundary

The Feishu document is the todo database. Feishu Tasks provide notifications only
for explicitly marked items. Create a Feishu Calendar event only when the user
explicitly asks for a calendar event or meeting entry; ordinary todos remain
checkboxes in the document.
