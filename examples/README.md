# Examples

Minimal reference integrations that use the same public APIs as the packages.
They are intentionally smaller than the playground.

```text
core-minimal/       Run the core SDK with the offline mock provider
react-integration/  AIChat + a browser-safe endpoint adapter
nextjs-route/       A validated Next.js App Router endpoint
```

The React and Next.js examples are complementary: copy the UI from
`react-integration/` and the server route from `nextjs-route/` into the same app.

## Type-check

From the repository root:

```bash
npm run build
npm run typecheck:examples
```

`typecheck:examples` builds Core and React first, then runs `tsc` over this
directory using `examples/tsconfig.json`.

## Run the core example

```bash
npm install
npm run build:core
node examples/core-minimal/index.ts
```

Node.js 24 runs TypeScript directly. On older Node versions, use your preferred
TypeScript runner (for example `tsx` or `ts-node`) or Node 22.6+ with
`--experimental-strip-types`.

## Use the React and Next.js examples

These are reference files, not a standalone app. Copy them into a Next.js App
Router project and follow each README:

- [`react-integration/README.md`](react-integration/README.md)
- [`nextjs-route/README.md`](nextjs-route/README.md)

For a complete runnable app, see
[`apps/playground`](../apps/playground/README.md).

## Related reading

- [Core SDK README](../packages/core/README.md)
- [React SDK README](../packages/react/README.md)
- [Next.js integration](../docs/nextjs-integration.md)
- [Security](../docs/security.md)
