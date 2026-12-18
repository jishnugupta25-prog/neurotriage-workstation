<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- Triage rules (class→priority, manual-review thresholds) live in src/lib/triage.ts with tests in src/test/triage.test.ts; keep UI and PDF using those helpers so they never disagree.
- The browser talks to `prediction_logs` directly with the signed-in Supabase session. RLS is the real access control: patients read/insert only rows where user_id = auth.uid(); `has_role(uid,'staff')` (user_roles table) reads all and is the only role that may update (clinician verification); never delete. `/staff` is the staff portal (UI gate via has_role); `/workstation` is the patient portal; both render src/components/Workstation.tsx with a `portal` prop; staff see only the audit log, and clicking a row opens a per-case dialog holding the report, explainability, verification and that patient's private messages. The workstation lives under `_authenticated/` (client-only gate), `/` redirects to `/workstation`, sign-in/sign-up is `/auth` (email + password, email confirmation on).
- Simulator cases store `dicom_meta.seed`/`seed_num` so slices and HU windows are regenerated from a synthetic HU field instead of storing every image.
- jsPDF is imported dynamically inside the download handler to keep it out of SSR.
- PDF text goes through the report's measure-then-advance helpers (section/table/para) and WinAnsi glyph cleaning; never place raw text at fixed offsets, or lines collide.
- Image findings come from `analyzeArrays` (Grad-CAM region ∩ contralateral HU difference); report numbers must be computed, never hard-coded.
- The staff account staff@neurotriage.app was provisioned once from the STAFF_PASSWORD secret via the admin client; never put staff passwords in code or chat, and grant staff only by inserting into user_roles server-side.
- Patient and report IDs are assigned by the `prediction_logs` BEFORE INSERT trigger (`patient_code(user_id)`, `report_id` from case_number); the client never sends them, and `patientCode` in src/lib/portal-access.ts only mirrors the format for display. Why: IDs must be unique and unspoofable.
- Per-patient counts come from the security-invoker view `patient_report_summary`, not from client-side grouping of the 200-row log list.
- The inference engine choice (sim/live + server URL) is the single `app_settings` row, readable and editable by staff only; patient scans read it through `engineQuery`, which calls the `inference_engine()` function (server URL returned only in live mode); never keep it in browser storage. Why: patients run the scans but must not see or choose the engine.
- Verification messages are inserted by the `prediction_logs` AFTER UPDATE trigger (`staff_messages.kind = 'verification'`), and `verified_at` is stamped by the BEFORE UPDATE trigger; the client only updates the label and notes. Why: the patient message and the verified status can never drift apart.
- Timer, thrombolytic-window, verification-status and Grad-CAM region rules are pure helpers in src/lib/triage.ts (tested); viewer state lives in src/components/ScanViewer.tsx, not in Workstation.
- Upload acceptance rules (file types, DICOM modality, pixel pre-check, verdict threshold) are pure helpers in src/lib/ct-check.ts (tested); the image verdict comes from the `verifyCtImage` server function (Lovable AI Gateway SDK, auth required) and src/hooks/use-ct-upload.ts only exposes a file after it passed. Why: an unverified or unconfirmed file must never reach triage.
- The patient assistant is the `askAssistant` server function (auth required, Lovable AI Gateway SDK, stream read to the end server-side); its topic rules live in src/lib/assistant.server.ts and input limits in src/lib/assistant.ts (tested). It reads only the caller's own reports through RLS. Why: scope and privacy must be enforced on the server, not in the UI.
- Public reviews are read only through the `list_site_reviews()` function (anon + authenticated, never returns user_id); `site_reviews` rows are written by their owner under RLS, one per account, and validated by src/lib/reviews.ts (tested). Why: the sign-in screen shows reviews without exposing who wrote them.
