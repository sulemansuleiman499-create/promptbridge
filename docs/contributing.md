# Contributing

Thanks for improving PromptBridge. This repository is a small npm workspace with
two packages and a Next.js playground.

## Setup

Requirements:

- Node.js 20.9+ (Next.js 16)
- npm with workspace support

```bash
npm install
npm run build
```

`npm install` links the workspace packages. The build produces `dist/` artifacts
that the playground and the example type-check consume.

## Repository layout

```text
packages/core     promptbridge core SDK
packages/react    promptbridge-react UI layer
apps/playground   local Next.js demo
docs/             guides
examples/         minimal reference integrations
```

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run build` | Build Core, then React. |
| `npm run typecheck` | Type-check Core, then React. |
| `npm test` | Build Core, then run Core and React tests. |
| `npm run test:playground` | Run the playground Vitest suite. |
| `npm run typecheck:playground` | Build packages, run `next typegen`, type-check the playground. |
| `npm run build:playground` | Build packages, then run `next build`. |
| `npm run typecheck:examples` | Build packages, then type-check `examples/`. |
| `npm run verify` | Full build, typecheck, tests, playground, and examples. |

The playground `predev`, `prebuild`, `pretest`, and `pretypecheck` hooks build Core
and React first. Keep that ordering intact when changing workspace scripts.

## Code conventions

- TypeScript with strict mode and `verbatimModuleSyntax`.
- Use `import type` for type-only imports.
- Keep Core free of React and environment-specific assumptions.
- Keep provider-specific behavior inside a `ProviderAdapter`.
- Do not add runtime dependencies without a clear reason.
- Do not change public types or exports without updating the READMEs, guides, and
  tests.
- Keep error messages safe: no secrets, credentials, or raw upstream bodies.
- Match the existing file and naming style.

## Testing

- Core tests live in `packages/core/tests/`.
- React tests live in `packages/react/tests/` and use Testing Library + jsdom.
- Playground route tests live in `apps/playground/tests/`.
- Add tests for validation, error mapping, cancellation, and response
  normalization when behavior changes.
- Prefer deterministic tests with the mock provider or an injected `AIClient`.

Before opening a pull request, run:

```bash
npm run verify
```

If you change documentation only, still run the type-check and link checks that
apply. See [Documentation changes](#documentation-changes).

## Documentation changes

- Keep examples consistent with the actual exported APIs.
- Use the package names from `package.json`.
- Use relative links that point to files that exist.
- Do not add marketing claims, badges, download counts, or npm/GitHub release
  links that the repository cannot verify.
- Explain limitations honestly.
- When changing behavior, update the relevant README and guide in the same
  change.

## Examples

`examples/` contains reference code that is type-checked by
`npm run typecheck:examples`. Examples may be minimal, but their imports and types
must match the packages. Do not add frameworks or providers that the SDK does not
support.

## Security

- Never commit API keys, `.env.local`, tokens, or credentials.
- Do not log secrets or raw provider responses.
- Keep browser code free of provider credentials.
- Treat authentication, authorization, rate limiting, and persistence as
  application responsibilities, not SDK features.
- Report security issues privately rather than in a public pull request if the
  repository provides a private channel; otherwise avoid publishing exploit
  details.

Read [`security.md`](security.md) before changing the API route or provider
handling.

## Pull request checklist

- [ ] The change is scoped and documented.
- [ ] `npm run build` passes.
- [ ] `npm run typecheck` passes.
- [ ] `npm test` passes.
- [ ] `npm run test:playground` passes when the playground is affected.
- [ ] `npm run typecheck:playground` passes when the playground is affected.
- [ ] `npm run typecheck:examples` passes when examples or public types change.
- [ ] Documentation links resolve.
- [ ] No secrets or generated build output are included.

## Publishing

Do not publish packages, deploy the playground, or push release tags as part of a
normal contribution. Release and publication steps are maintainer decisions.

## License

By contributing, you agree that your contributions are licensed under the MIT
license in [`LICENSE`](../LICENSE).
