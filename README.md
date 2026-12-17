This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Customer Master

The Customer Master lives at `/customers`. Existing Customer codes, user IDs, and validation-request history carry over through the data-preserving migration. Older bookmarks redirect to the Customer routes.

To provision the two test logins in a development or test database, set `NODE_ENV` to `development` or `test`, configure the admin seed settings in `.env.example`, and run:

```bash
npx prisma migrate deploy --config prisma7.config.ts
npx prisma generate --config prisma7.config.ts
npx prisma db seed --config prisma7.config.ts
```


## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Browser tests

Create a dedicated local PostgreSQL database with a name ending in `_test` and set `DATABASE_URL_TEST` in `.env`. See `.env.example` for the URL format. Install Chromium with `npx playwright-core install chromium-headless-shell`, then run `npm run test:e2e`. Set `E2E_CHROMIUM_PATH` if you use a system Chromium.

Each run starts its own app and applies all migrations and seed fixtures to a fresh schema in the test database. The runner removes that schema and its temporary uploads after the run.

To refresh the agreement screenshots at 375, 768 and 1440 px, run `E2E_SCREENSHOT_DIR=artifacts/agreements npm run test:e2e`.
