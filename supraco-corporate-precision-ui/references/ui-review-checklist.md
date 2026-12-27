# SUPRACO UI Review Checklist

## Before implementation
- Identify route, user role, and primary task.
- Inspect existing components, tokens, and styles.
- Identify API/business behavior that must remain unchanged.

## During implementation
- Reuse shared components.
- Use semantic design tokens.
- Keep information hierarchy clear.
- Include loading, empty, error, success, and disabled states as applicable.
- Keep labels and actions consistent across modules.

## After implementation
- Verify desktop and mobile behavior.
- Check keyboard navigation, focus, contrast, and readable text.
- Check tables, forms, dialogs, and long content.
- Verify there are no fake metrics or production placeholders.
- Run repository lint, typecheck, tests, and build.
- Inspect screenshots if browser tooling is available.
- Report exact checks and unresolved issues.
