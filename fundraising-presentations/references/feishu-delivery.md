# PPT Feishu Delivery

Treat the Feishu PPT and its corresponding speaker-script Doc as one inseparable final deliverable.

## Finalization gate

Do not use Feishu for draft iteration. During review cycles, create and validate only the local HTML, PPTX, PDF, and speaker script. Uploading the PPTX, importing a Feishu Slides deck, or changing the Feishu script Doc requires an explicit user signal that the deck is final, approved, confirmed, ready to deliver, or should now be synced to Feishu.

When finalization intent is absent or ambiguous, stop after local QA and hand back the local draft for review. A request to revise, optimize, continue editing, or apply feedback does not by itself open the Feishu delivery gate.

## Required workflow

1. Resolve the output filename and version according to the versioning rules below.
2. Finish the local PPTX and complete the presentation skill's visual and structural QA.
3. Inspect the final rendered deck, not an earlier draft. Write one script section for every final slide.
4. Upload the final PPTX to Feishu Drive with `lark-cli` using user identity.
5. Create a new Feishu Doc for the script, or update the matching Doc already present in the current task.
6. Fetch or inspect both Feishu resources and return both canonical links.

Do not mark the presentation task complete until all six steps succeed.

## Keep version numbers stable

- Never increment, invent, or advance a PPT version number unless the user explicitly asks for a new version number or explicitly requests a separately versioned copy.
- If the input or current deliverable already has a version number, preserve that exact version through subsequent edits by default.
- If no version number exists, do not add one without an explicit request.
- During iterative work, use scratch filenames or overwrite the current working deliverable instead of exposing `V+1`, `V+2`, or similar versions to the user.
- When the user explicitly requests a version change, apply the requested number consistently to the local PPTX, Feishu filename, corresponding script Doc title, and all user-facing links or labels.

## Upload the final PPTX

- Use the current version of `lark-cli` and read its embedded `lark-drive` and shared instructions before choosing commands or flags.
- Default to `--as user`.
- Upload the exact final PPTX that passed QA. Never upload an earlier working copy.
- Preserve the deck's version number in the Feishu filename when one exists.
- Use the user-provided destination folder. Otherwise upload to the user's Drive root.
- Run `drive +inspect` on the returned URL and retain the canonical Feishu URL.
- Preserve older versions unless the user explicitly requests replacement or deletion.

## Write the corresponding script Doc

- Use `lark-cli docs` with the required v2 API and read the version-matched embedded `lark-doc`, shared, XML, style, create, update, and fetch instructions before writing.
- If the current task already contains a Doc URL or token for this exact deck, update that Doc in place. Otherwise create a new Doc whose title includes the deck name and version.
- Put a link or bookmark to the canonical Feishu PPT near the beginning of the Doc.
- Structure the Doc with:
  - deck/version metadata and recommended total duration;
  - one `h2` section per final slide;
  - the slide's narrative job or core takeaway;
  - natural, ready-to-say verbatim copy;
  - an explicit transition to the next slide, except on the final slide;
  - optional suggested timing when it improves delivery.
- Default to a concise investor-style script of roughly 12–15 minutes for a 12–16 slide pitch deck unless the user specifies another duration.
- Keep every number and factual claim consistent with the final slide. Do not invent traction, customers, outcomes, market data, quotes, or team credentials.
- Make the script sound spoken rather than written: short sentences, clear emphasis, and minimal jargon.
- Use structured Feishu blocks for readability, but keep the verbatim speech itself easy to copy and rehearse.
- Fetch the completed Doc and verify that every final slide has exactly one corresponding script section.

## Completion gates

Before responding, verify all of the following:

- The local PPTX passed the relevant presentation QA.
- The uploaded Feishu file matches the final local filename/version.
- The Doc refers to the same deck version and links to that PPT.
- The Doc contains every slide in final order with no missing or duplicated section.
- The transcript's metrics and claims match the final deck.
- Both Feishu URLs open as the expected resource types when inspected or fetched.

If authentication, permissions, or the CLI prevents either deliverable, state the exact blocker and do not claim completion. Follow an explicit user request for local-only delivery or no transcript, but do not infer that exception from silence.
