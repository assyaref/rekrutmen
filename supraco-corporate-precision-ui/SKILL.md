---
name: supraco-corporate-precision-ui
description: Maintain a consistent SUPRACO Corporate Precision UI across all pages and components. Use when creating, redesigning, reviewing, or fixing any SUPRACO UI/UX.
---

# SUPRACO Corporate Precision UI

## Mission
Make every SUPRACO screen feel like one coherent, professionally engineered enterprise recruitment product. The design direction is **Premium Modern Enterprise SaaS / Corporate Minimalism**, branded as **SUPRACO Corporate Precision UI**.

Applies to Dashboard, Lowongan, Kandidat, Interview, Ujian Online, Question Bank, Import Center, Answer Verification, Answer Review, Scoring, Reports, Settings, authentication, public career pages, and candidate exam screens.

## Non-negotiable rules
1. Audit the existing stack, routes, components, tokens, and styling before changing code.
2. Preserve business logic, API contracts, database behavior, authentication, permissions, validation, and workflows.
3. Reuse shared components and tokens. Do not create duplicate page-specific versions without a clear reason.
4. Every new page/component must follow this system.
5. Avoid generic AI-dashboard patterns: oversized gradient hero banners, decorative blobs, excessive rounded cards, glassmorphism, gratuitous shadows, rainbow icon tiles, giant numbers, and decorative whitespace.
6. Never invent metrics, trends, candidate data, or statuses. Use real data or intentional empty states.
7. Design responsively. Candidate exam flows must be especially usable on mobile.
8. Maintain semantic HTML, keyboard access, visible focus, sufficient contrast, labels, and clear errors.
9. Do not claim completion without testing and visual inspection.
10. Orange is the SUPRACO signature accent, not a dominant page background.

## Brand identity
- Name: SUPRACO Corporate Precision UI
- Category: Modern Enterprise SaaS, Corporate Minimalism
- Personality: precise, calm, capable, professional, understated, trustworthy
- Reference qualities, not copies: Linear clarity, Stripe polish, Vercel functional density, mature enterprise ATS products.

## Canonical design tokens
Use existing equivalent project tokens if present. Otherwise centralize these values:

| Token | Value | Purpose |
|---|---|---|
| Navy | #172B4D | Navigation, strong brand surfaces |
| Navy secondary | #243B5A | Secondary navy |
| Orange | #F28C28 | Restrained brand accent |
| Blue | #2864B4 | Primary actions and links |
| Background | #F5F6F8 | App background |
| Surface | #FFFFFF | Panels and cards |
| Border | #E5E7EB | Dividers and outlines |
| Text | #202938 | Main text |
| Muted | #6B7280 | Supporting text |
| Success | #16865B | Success |
| Warning | #D99A21 | Warning |
| Danger | #D64545 | Errors/destructive |
| Info | #3478C7 | Information |

Rules:
- Use semantic tokens, not scattered arbitrary hex values.
- Pair status colors with text or icons; never rely on color alone.
- Use orange sparingly.
- Avoid large gold gradients.

## Typography
Prefer Inter or Geist, but retain the existing font if replacement adds risk or unnecessary dependencies.
- Page titles: 24–30px, weight 600–700.
- Section titles: 16–18px, weight 600.
- Body: 14–15px.
- Table body: 13–14px.
- Labels/helper text: 12–13px.
- Use tabular numerals for metrics, dates, IDs, timers, and scores.
- Avoid oversized marketing typography in operational screens.

## Layout, spacing, and surfaces
Use a 4px-based scale: 4, 8, 12, 16, 20, 24, 32, 40, 48px.
- Use 8–12px radii for panels/cards.
- Prefer subtle borders over heavy shadows.
- Avoid nested cards without a clear information-architecture reason.
- Align page headings, toolbars, panels, and tables to a consistent grid.
- Keep operational screens information-dense but breathable.
- Do not leave large empty areas for decoration.

## Application shell
### Sidebar
- Deep navy, approximately 224–240px on desktop, adapted to existing layout.
- Correct logo proportions and clear space.
- Group navigation meaningfully (Workspace, System, Public).
- Use one consistent icon family, preferably the existing Lucide setup.
- Active item: subtle surface contrast plus a restrained orange indicator.
- Quiet but visible hover/focus states.
- Keep profile/sign-out at bottom where practical.
- Collapse or convert to mobile navigation on small screens.

### Header and page heading
- Prefer clean white/surface header.
- Use breadcrumbs when they clarify hierarchy.
- Standard page heading: breadcrumb, title, concise subtitle (optional), primary action.
- Remove oversized gradient welcome banners from operational pages.
- Keep refresh/date/utility actions secondary.

### Main content
- Neutral background and white work surfaces.
- Consistent panel headers, toolbars, filters, tables, and empty states.
- Avoid excessive card fragmentation.
- Use a consistent responsive grid.

## Shared component standards
Extend existing architecture; do not blindly add duplicates. Standardize patterns for:
AppShell, AppSidebar, AppHeader, PageHeader, Breadcrumbs, MetricCard, SectionPanel, DataTable, TableToolbar, Pagination, SearchInput, FilterSelect, StatusBadge, FormField, buttons, Dialog, ConfirmDialog, DropdownMenu, Toast, InlineAlert, EmptyState, LoadingSkeleton, ErrorState, Tabs, Stepper, and ProgressIndicator.

### Buttons
- Primary: blue or navy.
- Secondary: white with subtle border.
- Destructive: red.
- Orange: restrained brand highlight, not every primary action.
- Include hover, active, focus-visible, disabled, and loading states.
- Use concise verb-led labels.

### Forms
- Persistent labels; placeholders are not labels.
- Logical field groups and consistent spacing/heights.
- Inline validation near fields.
- Explain constraints before submission.
- Preserve entered values after validation errors.
- Make required/optional status clear.
- Support keyboard and screen readers.

### Tables
- Clear headers, compact readable rows, subtle separators.
- Right-align numeric values.
- Predictable row actions.
- Search/filter/sort/pagination where appropriate.
- Provide loading, empty, error, and no-results states.
- On mobile, use responsive cards or controlled horizontal scrolling; never silently clip essential data.

### Badges, charts, and metrics
- Use restrained semantic badges with explicit text.
- Show only real application data.
- Label chart axes, units, and legends.
- Use restrained chart colors.
- If no data exists, show a purposeful empty state.
- Never fabricate trends or comparison percentages.

### Dialogs and notifications
- Clear title, consequences, and action labels.
- Confirm destructive actions.
- Toasts are concise and do not replace important inline errors.
- Avoid nested modal flows when a page or drawer is clearer.

## Module-specific guidance
### Dashboard
Compact header, metric row, recruitment activity, candidate sources, pipeline, and recent activity. Use intentional empty states when the database is empty.

### Lowongan
Search/filter toolbar, clear job status and metadata, consistent create/edit form, readable detail sections.

### Kandidat
Searchable/filterable table, clear identity and application status, structured candidate detail and activity history. Respect personal-data permissions.

### Interview
Clear date, time, interviewer, candidate, and status. Calendar/list views share the same visual language. Make timezone explicit where relevant.

### Ujian Online
Use a focused operational workspace with the same tokens/components:
- Exam Dashboard
- Exam Configuration
- Category Management
- Question Bank
- Import Questions
- Answer Key Verification
- Candidate Links
- Exam Monitoring
- Answer Review
- Scoring Configuration
- Results & Reports

Import workflow stages: upload, extraction, preview, mapping, validation, confirmation. Do not present nonfunctional upload controls as working.

Answer Review prioritizes candidate/category context, question navigation, question text/media, candidate answer, official key, correctness, points, reviewer notes, and audit history. Use explicit labels: Correct, Incorrect, Unanswered, Needs review.

### Candidate exam
Distraction-free and mobile-first. Readable questions, touch-friendly controls, clear timer/progress, visible autosave state, submit confirmation. Never expose answer keys or scoring internals.

### Settings/account
Group settings by topic, explain consequential changes, use consistent save/cancel patterns, and never expose secrets.

### Public career page
May feel more welcoming, but must retain SUPRACO typography, colors, spacing, buttons, forms, and brand consistency.

## Motion and accessibility
- Subtle transitions, generally 120–200ms.
- Motion communicates state, not decoration.
- Respect reduced-motion preferences.
- Provide visible focus and meaningful hover/disabled states.
- Ensure adequate contrast, semantic structure, keyboard operation, and accessible labels.

## Responsive breakpoints to inspect
At minimum: 1920, 1440, 1366, 1024, 768, 390, and 360px.
- Sidebar collapses/becomes mobile navigation.
- Toolbars wrap cleanly.
- Forms become single-column where appropriate.
- Tables adapt without losing essential information.
- Dialogs fit the viewport.
- Candidate exam remains usable on mobile.
- No accidental horizontal overflow.

## Required workflow for every task
1. Understand page, role, workflow, and data.
2. Inspect route, page component, shared components, styles, and tests.
3. Read existing tokens and patterns; reuse them.
4. Plan minimal safe changes.
5. Implement with shared tokens/components.
6. Preserve handlers, validation, APIs, permissions, loading states, and navigation.
7. Test responsive states.
8. Run the repository's actual lint, typecheck, test, and build scripts.
9. Visually inspect screenshots/browser output if tooling exists.
10. Report files changed, checks run, results, and unresolved limitations honestly.

## Completion checklist
- [ ] Uses shared SUPRACO tokens.
- [ ] Typography and spacing are consistent.
- [ ] Sidebar/header/page heading align with other pages.
- [ ] Buttons, inputs, badges, dialogs, and tables use shared patterns.
- [ ] No oversized gradients, decorative blobs, or gratuitous shadows.
- [ ] Real data only; no invented metrics.
- [ ] Loading, empty, error, and success states handled.
- [ ] Keyboard focus and labels work.
- [ ] Mobile layout is intentional.
- [ ] Existing functionality remains intact.
- [ ] Relevant checks pass or failures are reported.
- [ ] Visual inspection completed where possible.

## Existing-codebase rule
Do not assume the stack. Inspect package manifests, routing, source folders, and styles. Adapt to the current framework and styling method. If a design system already exists, map these tokens into it rather than creating a competing system. Consolidate duplicates incrementally and safely.

## Final standard
Every SUPRACO page should belong to the same product even when workflows differ. Consistency comes from shared tokens, components, predictable interactions, disciplined hierarchy, and responsive behavior.

**Do not merely describe the redesign. Implement it in the existing project, test it, inspect it, and report what is genuinely complete.**
