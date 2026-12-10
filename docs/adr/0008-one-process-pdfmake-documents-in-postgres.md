# One Node.js process, documents rendered by pdfmake and stored in Postgres

The billing service is a single Node.js process in a single Docker image: Fastify serves the API (tRPC), the built React single-page app, the background poll and PDF rendering. It brings its own Postgres container. Issued PDFs are stored in that database next to their content hash, and document layouts are code rendered in-process by pdfmake. The service is built for one Operator with tens of Customers, self-hosted next to CitrineOS, often on a small machine, and issued documents carry a retention duty of 8 to 10 years.

The alternatives were real. Separate frontend and backend containers, as CitrineOS ships its Operator UI, would allow independent scaling that nobody needs here. A full-stack page framework (Next.js, React Router) would merge UI and server code, but a long-running service with a scheduler and a poll adapter fits a plain server better and keeps the billing rules testable without a UI. PDFs on a file volume would keep the database small, but split the backup in two. Headless Chromium gives the best layout fidelity and shares HTML with the UI, at 0.5 to 1 GB of image and with no PDF/A path; Typst is small and PDF/A-capable but pre-1.0 and a second template language. pdfmake has no footprint, repeats table headers across pages and has a documented PDF/A-3 path, which ADR 0005 requires to stay open.

## Consequences

- Exactly one instance of the service runs. The poll is an in-process timer guarded by a Postgres advisory lock; there is no job queue and no Redis.
- One dump of the billing database is the complete backup, including every issued document. Backup itself is the Operator's job and is documented, not built.
- Document layouts change only with a release. The Operator configures logo, company master data and footer texts, nothing else.
- The Draft preview is the same pdfmake rendering with a watermark and no number, produced on demand and never stored.
- Login runs on the server (Authorization Code with PKCE through `openid-client`, discovery from the issuer URL); the browser holds only a session cookie and sessions live in Postgres.
- v1 contains no Java and no e-invoice library; both questions return with the later e-invoice effort.
- The API has no published contract. A later Customer portal or third-party client would need one.
