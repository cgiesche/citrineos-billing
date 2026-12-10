# PDF and e-invoice generation options in TypeScript

Research for [#5](https://github.com/cgiesche/citrineos-billing/issues/5). Snapshot date: 2026-12-10.

This is a comparison, not a decision. Everything here was read from the candidates' own repositories, docs and registry metadata; **nothing was installed or run**, so no generated file was validated by me. See [Not verified](#not-verified).

## The shape of the problem

Three separable jobs, and candidates cover different subsets of them:

1. **Render** a human-readable PDF (Invoice, Charging Receipt) from data, in German or English.
2. **Build the invoice XML** (UN/CEFACT CII for ZUGFeRD / Factur-X, CII or UBL for XRechnung) and check it against XSD and Schematron rules.
3. **Make the hybrid**: turn the PDF into PDF/A-3, attach the XML with the right relationship, write the Factur-X XMP metadata.

A Charging Receipt needs only job 1. A plain PDF Invoice needs only job 1. A ZUGFeRD Invoice needs all three. A standalone XRechnung needs only job 2 (it is XML with no PDF).

Standards status on the snapshot date:

- **ZUGFeRD 2.6** was published by FeRD on 2026-12-02; it requires PDF/A-3 (ISO 19005-3) and is free of charge. [FeRD](https://www.ferd-net.de/standards/zugferd)
- **XRechnung 3.0** (spec 3.0.2) is in force "until at least 31.07.2027"; a 4.0.0 pre-release appeared 2026-09-15, final expected spring 2027. [KoSIT / xeinkauf.de](https://xeinkauf.de/xrechnung/versionen-und-bundles/)

Both are moving targets: whichever library is used must be updated at least yearly.

## Job 1: rendering the PDF

| Candidate | Approach | Latest release | Licence | PDF/A-3 by itself | Attach XML by itself | Extra Docker footprint |
| --- | --- | --- | --- | --- | --- | --- |
| Playwright `page.pdf()` | HTML/CSS in headless Chromium | 1.65.2, 2026-12-01 | Apache-2.0 | No option documented | No | Official image ~993 MB compressed (amd64), Ubuntu only, no Alpine |
| Puppeteer | same | 26.1.0, 2026-12-09 | Apache-2.0 | No (same engine) | No | Chromium download; not measured |
| Gotenberg 9 (sidecar) | HTTP API around Chromium (+ LibreOffice) + its own PDF engine | 9.13.0, 2026-12-08 | MIT (see note) | Yes, `remediate` stage | Yes, `Factur-X` profile | `9-chromium` 473 MB, full `9` 652 MB compressed (amd64) |
| Typst | Own markup language and compiler | 0.15.1, 2026-07-17 | Apache-2.0 | Yes, `a-3b` export | Yes, `pdf.attach` with relationship | CLI binary ~17 MB compressed; Node binding ~52 MB unpacked |
| pdfmake | Declarative JSON document definition, pure JS | 0.3.16, 2026-12-04 | MIT | Yes, `subset: 'PDF/A-3b'` | Embedded files documented | none (12 MB package) |
| PDFKit | Imperative drawing API, pure JS | 0.21.0, 2026-11-20 | MIT | Yes, `subset: 'PDF/A-3b'` | Yes, `doc.file()` with `relationship` | none (5 MB package) |
| @react-pdf/renderer | React components, flexbox layout, on PDFKit | 4.9.2, 2026-11-26 | MIT | `conformance` prop exists in tests; undocumented depth | Open feature request | none |
| pdf-lib (original) | Low-level PDF editing | 1.17.1, **2021-11-06** | MIT | No | Attachments yes | none |
| @cantoo/pdf-lib (fork) | same, maintained | 2.11.1, 2026-09-15 | MIT | `convertToPDFA()` structural only | `embedFacturX()` | none |

Sources: npm registry (`registry.npmjs.org/<pkg>`), GitHub releases API, Docker Hub tags API, MCR manifest for `playwright:v1.65.2-noble`.

### Headless Chromium (Playwright, Puppeteer)

- Fidelity is that of a browser print: full CSS, web fonts, flexbox/grid, `@page`. Header and footer templates are restricted: "Script tags inside templates are not evaluated", "Page styles are not visible inside templates". [Playwright `page.pdf`](https://playwright.dev/docs/api/class-page#page-pdf)
- Bilingual templating is whatever HTML templating the service already uses; the template language is one the UI work shares.
- Docker: the official image "includes the Playwright browsers and browser system dependencies", the npm package "is not included in the image", Alpine is unsupported, and by default browsers run as root which disables the Chromium sandbox. `--ipc=host` and `--init` are recommended. [Playwright Docker docs](https://playwright.dev/docs/docker)
- The part of the `page.pdf` docs I could read does not mention PDF/A. Chromium output therefore needs a post-processor for job 3.
- Cost: a ~1 GB image (or Chromium inside the service image), a browser process to supervise, and a separate PDF/A-3 step for ZUGFeRD.

### Gotenberg 9

- "A Docker-based API for PDF": send HTML/CSS as multipart form data, get a PDF back; Chromium and fonts are managed in the container. [README](https://github.com/gotenberg/gotenberg)
- Covers jobs 1 and 3 in one request. The docs' e-invoice recipe posts `index.html`, `style.css` and `invoice.xml` with a stage `{"op":"remediate","profile":"Factur-X","xml":"invoice.xml","level":"EN 16931"}` and returns "a PDF/A-3 that carries `invoice.xml` as `factur-x.xml`". [e-invoice cookbook](https://github.com/gotenberg/gotenberg.dev/blob/main/docs/cookbook/e-invoice.mdx)
- It reports its own conformance: the `Gotenberg-Remediation-Residual` header "counts the violations left. `0` means the PDF conforms"; it "answers 200 even when violations remain", so the caller must check the header. `/forms/pdf/validate` with `profile: Factur-X` "covers the PDF/A-3b rules of the archival side and the Factur-X rules, the XML's included". [remediate](https://github.com/gotenberg/gotenberg.dev/blob/main/docs/pdf/remediate.mdx), [validate](https://github.com/gotenberg/gotenberg.dev/blob/main/docs/pdf/validate.mdx)
- It does **not** build the XML (job 2): "The XML is a Cross Industry Invoice (CII)", supplied by the caller.
- Image runs as non-root UID 1001; docs suggest at least 512Mi memory. [install docs](https://github.com/gotenberg/gotenberg.dev/blob/main/docs/getting-started/installation.mdx)
- **Licence note**: Gotenberg is MIT, but its PDF engine `litho` is AGPL-3.0 as a standalone library. The litho README states: "Gotenberg embeds litho and ships it under the MIT License, as its copyright owner allows... Any other use of litho follows the AGPL-3.0." Using the Gotenberg image is MIT; importing litho directly is not. [litho README](https://github.com/gotenberg/litho)
- **Maturity note**: litho was created 2026-03-08 and its "API is pre-1.0". The Factur-X remediation path is therefore under a year old. Gotenberg itself is long-established (13.7k stars, 10 open issues).
- Cost: one more Compose service (~470 MB), an HTTP hop, dependence on a young PDF/A engine maintained essentially by one sponsor-funded project.

### Typst

- A typesetting system with its own markup; output is typographically strong and deterministic, with no browser.
- PDF export accepts standards `a-1b` ... `a-3b`, `a-3u`, `a-3a`, `a-4`, `a-4f`, `a-4e`, `ua-1`. [Typst PDF reference](https://typst.app/docs/reference/pdf/)
- `pdf.attach` exists for exactly this use: "Some international standards use this mechanism to attach machine-readable data (e.g., ZUGFeRD/Factur-X for invoices)". It takes `relationship` (`"source"`, `"data"`, `"alternative"`, `"supplement"`), `mime-type`, `description`; relationship is "Ignored if export doesn't target PDF/A-3". [pdf.attach](https://typst.app/docs/reference/pdf/attach/)
- From Node: either shell out to the CLI (Docker image `ghcr.io/typst/typst`) or use `@myriaddreamin/typst-ts-node-compiler` (0.7.0, 2026-05-31, Apache-2.0, native binaries per platform including musl), whose `PdfStandard` enum includes `a-3b`. [typst.ts](https://github.com/Myriad-Dreamin/typst.ts)
- Cost: templates are written in a language nobody on a TypeScript project already knows and that shares nothing with the web UI; Typst is pre-1.0 (0.15.x) and breaks syntax between minor versions; the Node binding is a third-party project that last released six months ago and trails the compiler. Whether Typst writes the Factur-X XMP extension schema is not stated in the docs I read.

### pdfmake, PDFKit, @react-pdf/renderer

- **PDFKit**: "aims to support PDF/A-1b, PDF/A-2b, PDF/A-3b and PDF/A-1a, PDF/A-2a, PDF/A-3a"; "PDF/A requires fonts to be embedded, as such the standard fonts PDFKit comes with cannot be used"; recommends veraPDF to verify. `doc.file()` embeds files with a `relationship` option ('Alternative', 'Data', 'Source', 'Supplement', 'Unspecified'). [getting_started.md](https://github.com/foliojs/pdfkit/blob/master/docs/getting_started.md), [attachments.md](https://github.com/foliojs/pdfkit/blob/master/docs/attachments.md). Layout is imperative (you position text and tables yourself).
- **pdfmake**: builds on PDFKit with a declarative model (tables, columns, headers/footers, page breaks). Documents `subset: 'PDF/A-3a'`/`'PDF/A-3b'` with `tagged`, and embedded files. [pdfa.md](https://github.com/pdfmake/docs/blob/master/content/document-definition-object/pdfa.md), [attachments.md](https://github.com/pdfmake/docs/blob/master/content/document-definition-object/attachments.md). Its docs do not mention Factur-X XMP metadata, so the hybrid step would still need a post-processor or hand-written XMP.
- **@react-pdf/renderer**: JSX with a flexbox subset; a `conformance` prop (`PDF/A-1b`, `-2b`, `-3b`) is exercised in the repo's tests, but those tests only assert the XMP markers and OutputIntent, and an issue asking for data-file attachments (#1751) is still open. [conformance.test.jsx](https://github.com/diegomura/react-pdf/blob/master/packages/renderer/tests/conformance.test.jsx)
- Bilingual templating in all three is plain TypeScript: the template is code, labels come from a dictionary. No template language, but also no designer-editable template.
- Fidelity: good for structured business documents; anything beyond tables, text and images is manual work. Fonts must be shipped as TTF/OTF files in the image (mandatory for PDF/A anyway).
- Cost: zero infrastructure, but layout work is more laborious than HTML/CSS, and PDF/A conformance of the result is the library's claim, to be checked with veraPDF.

### pdf-lib and its fork

- The original `pdf-lib` has had no release since 2021-11-06 and no push since 2024-07; treat as unmaintained.
- `@cantoo/pdf-lib` is "an actively maintained fork", with the caveat "We maintain this project for our own product needs and cannot guarantee support for every issue outside that roadmap". It adds `convertToPDFA()` and `embedFacturX()`. `convertToPDFA()` "does **not** rewrite arbitrary content to make it compliant", so the input must already be clean (embedded fonts, no transparency problems). `embedFacturX()` "does **not** generate or validate the Cross Industry Invoice XML". [README](https://github.com/cantoo-scribe/pdf-lib)
- Role: a post-processor for job 3 on a PDF that is already nearly PDF/A (for example pdfmake or PDFKit output), not a renderer. It cannot repair arbitrary Chromium output.

## Jobs 2 and 3: e-invoice libraries and tools

| Candidate | Runtime | Builds XML | Formats | Makes PDF/A-3 hybrid | Validates | Latest | Licence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| node-zugferd | Node | Yes, typed per profile | ZUGFeRD/Factur-X CII: Minimum ... Extended, XRechnung | `toPDF()`, structural, via original pdf-lib | Plugins: XSD, Schematron (SaxonJS, in-process), Mustang (needs Java) | `latest` 0.1.1-beta.1 (2025-08-07); `beta` 1.0.0-beta.2 (2026-12-01) | MIT |
| @e-invoice-eu/core | Node, browser | Yes, from typed JSON | CII, UBL, Factur-X/ZUGFeRD all profiles, XRechnung CII and UBL | Yes, via @cantoo/pdf-lib | JSON Schema on input; recommends external validator | 3.4.4, 2026-11-16 | WTFPL |
| @stafyniaksacha/facturx | Node >= 20.11 | Yes | Factur-X 1.09 / ZUGFeRD 2.5, five profiles | Attaches only: "does not convert to PDF/A-3" | XSD + Schematron in-process (libxml2-wasm) | 0.6.1, 2026-08-28 | MIT |
| Mustang (sidecar/CLI) | Java (JDK 21 recommended) | Yes (Java API) | ZUGFeRD 1/2, Factur-X, XRechnung 3 | `combine`, but source "has to be a PDF/A-1" | Yes, incl. embedded veraPDF and Schematron | GitHub release core-2.26.0 (2026-08-25); History.md lists 2.28.0 dated 2026-12-10 with ZUGFeRD 2.6 | Apache-2.0 |
| KoSIT Validator + XRechnung config | Java >= 11 | No | XRechnung (and any configured scenario) | No (XML only) | Yes, the reference XRechnung validation; CLI, library, HTTP daemon | 1.6.3 (2026-08-20); config 2026-08-31 | Apache-2.0 |
| Gotenberg 9 | Go sidecar | No | Factur-X levels MINIMUM ... EXTENDED, accepts XRECHNUNG | Yes | Yes (`/forms/pdf/validate`) | 9.13.0 | MIT |

### node-zugferd

- Goal stated in its README: "implement ZUGFeRD and Factur-X support without introducing an entirely separate Java service". Typed input per profile; profiles Minimum, Basic WL, Basic, EN 16931, Extended, XRechnung (CII). [README](https://github.com/jslno/node-zugferd)
- PDF step: `invoice.toPDF(pdfBytes)`. The source (`packages/node-zugferd/src/pdf/pdfa.ts`) loads the PDF with the original `pdf-lib` (catalog pin `^1.17.1`), sets metadata, writes XMP, attaches files and a colour profile. It does not re-render content, so like the cantoo fork it depends on a clean input PDF. [pdfa.ts](https://github.com/jslno/node-zugferd/blob/main/packages/node-zugferd/src/pdf/pdfa.ts)
- Validation plugins: Schematron "with SaxonJS HE. It runs in the current JavaScript process, with no Java runtime"; a Mustang plugin that "runs `java -jar`". [sch](https://github.com/jslno/node-zugferd/blob/main/docs/content/docs/plugins/validators/sch.mdx), [mustang](https://github.com/jslno/node-zugferd/blob/main/docs/content/docs/plugins/validators/mustang.mdx)
- Own disclaimer: "it does not guarantee compliance with any standard... Always validate generated documents with the official validation tools".
- Maintenance: active (commits 2026-12-05, 77 stars, single main author). But the npm `latest` tag is still `0.1.1-beta.1` from August 2025 and the current line is `1.0.0-beta.2`, with a breaking field rename merged five days before this snapshot. It depends on the unmaintained original pdf-lib. ~34k downloads in the week of 2026-11-30.
- No UBL output, so no XRechnung-UBL.

### @e-invoice-eu/core

- Formats: CII, UBL, all Factur-X/ZUGFeRD profiles, `XRECHNUNG-CII`, `XRECHNUNG-UBL` (customization id `...xrechnung_3.0`). Input is an `Invoice` object in an "internal format" that follows UBL naming, validated by JSON Schema. [README](https://github.com/gflohr/e-invoice-eu), [core README](https://github.com/gflohr/e-invoice-eu/blob/main/packages/core/README.md)
- You pass your own PDF via the `pdf` option; the LibreOffice-based PDF generation is only for the spreadsheet workflow and is not needed.
- Own caveat on PDF/A: "This library creates PDFs solely with `pdf-lib` and does some pretty complicated transformations on the PDF to achieve PDF/A compliance. This is not battle-tested and may fail." Fallbacks suggested are Ghostscript or LibreOffice. A separate `pdfa-lab` project is "expected to be production-ready by the end of 2026" (last push 2026-09-17).
- Validation is external: "It is strongly recommended that you validate all incoming and outgoing e-invoices"; sister project `e-invoice-eu-validator` is a "Minimal API wrapper around the MustangProject validator" (Java server).
- Maintenance: 44 versions since 2025-03, release 2026-11-16, 394 stars, single author. ~92k downloads in the week of 2026-11-30.
- Licence is WTFPL, which is permissive but not OSI-approved; some organisations' licence policies reject it. Worth a conscious yes/no.

### Mustang as a sidecar

- The reference open-source implementation in the ZUGFeRD world (Apache-2.0, 511 stars, very active). CLI actions: extract, combine, validate, visualize, pdf, a3only, ubl, upgrade. [Mustang command line](https://www.mustangproject.org/commandline/)
- `combine` requires that the source PDF "has to be a PDF/A-1". Chromium output is not PDF/A-1, so Mustang does not by itself turn an HTML-rendered PDF into ZUGFeRD; a converter (Ghostscript, LibreOffice, Gotenberg) would have to sit in front. pdfmake/PDFKit can emit PDF/A-1b directly.
- Validation of PDF input is "additionally validated using an embedded VeraPDF", plus EN 16931 and XRechnung Schematron. This is the strongest single validator among the candidates for hybrid files.
- No first-party HTTP server found in the repo (`Mustang-CLI`, `library`, `validator` modules only); the CLI "starts up very slowly" according to the e-invoice-eu-validator README, which exists to wrap it as a server.
- Cost: a JVM image in Compose (size not measured), or a JRE inside the service image; process spawning or a thin wrapper service.

### KoSIT Validator

- "an XML validation engine"; "just an engine and does not know anything about XML documents"; rules come from the separately released `validator-configuration-xrechnung` (release 2026-08-31, "compatible with XRechnung 3.0", CEN Schematron 1.3.16). Runs as CLI, Java library or HTTP daemon (`-D`). [validator](https://github.com/itplr-kosit/validator), [configuration](https://github.com/itplr-kosit/validator-configuration-xrechnung)
- Validates XML only: it says nothing about PDF/A-3 or the embedding.
- Roadmap: 1.6.x is maintenance-only; 2.0.0 with "major API incompatibilities" was announced for "Winter 2025" and has not been released as of this snapshot.
- Natural role: a CI/test-time oracle for the XML, rather than a runtime dependency. Same for veraPDF (PDF/A side; GPL-3.0 per GitHub metadata, used as a separate program).

## Answers to the ticket's three bullets

**PDF generation approaches.** Three families exist and are all maintained. HTML-to-PDF through Chromium gives the highest layout fidelity and shares HTML/CSS and i18n with the web UI, at the price of 0.5 to 1 GB of image and a browser process, and it cannot produce PDF/A. Declarative JS libraries (pdfmake, PDFKit, @react-pdf/renderer) add nothing to the deployment and can emit PDF/A-3 themselves, at the price of more manual layout and templates-as-code. Typst sits between: small, precise, PDF/A-3 capable, but a foreign template language and a pre-1.0 toolchain. German and English are equally easy in all of them (Latin script, no shaping problems); the one hard requirement is to ship and embed real font files, because the 14 standard PDF fonts are not allowed in PDF/A.

**PDF/A-3, embedding, XRechnung.** Producing the hybrid is the fragile step. Options: (a) Gotenberg 9 does render + PDF/A-3 + embed + validate in one call but its engine is under a year old; (b) pdfmake/PDFKit emit PDF/A-3 and a library (node-zugferd, @e-invoice-eu/core, @cantoo/pdf-lib) adds XML and XMP, all of which are "structural" converters that rely on a clean input; (c) Mustang, the most established, needs Java and a PDF/A-1 input. XML building in TypeScript is available from node-zugferd (CII only, 1.0 still in beta) and @e-invoice-eu/core (CII and UBL, stable releases). Standalone XRechnung is XML-only and both produce it; only @e-invoice-eu/core does the UBL syntax. Every TypeScript library disclaims conformance and tells you to validate with external tools; the authoritative validators (Mustang, KoSIT, veraPDF) are all Java.

**Licensing and maintenance.** All candidates are permissively licensed (MIT / Apache-2.0) except: @e-invoice-eu/core (WTFPL), litho as a standalone library (AGPL-3.0, MIT only when used through Gotenberg), veraPDF (GPL-3.0, separate program). Unmaintained: original `pdf-lib` (last release 2021), which node-zugferd still depends on. Single-maintainer risk: node-zugferd, @e-invoice-eu/core, @stafyniaksacha/facturx, Gotenberg/litho. Everything else released within the last six months.

## What each combination would cost

| Combination | Compose services added | Java at runtime | Main risk |
| --- | --- | --- | --- |
| Chromium (Playwright) for PDFs only, no e-invoice | 0 (browser in service image) or 1 | No | Image size; e-invoices would need a later retrofit |
| Gotenberg for render + Factur-X; TS library for XML | 1 (~470 MB) | No | Young PDF/A engine; trusting its self-validation |
| pdfmake or PDFKit (PDF/A-3) + TS e-invoice library | 0 | No | Layout effort; hybrid conformance rests on young TS code |
| Any renderer + Mustang for combine/validate | 1 (JVM) | Yes | Needs PDF/A-1 input; two runtimes |
| Typst + `pdf.attach` + TS library for XML | 0 (native binding) | No | Template language; unverified Factur-X XMP |

In every row, a Java validator (Mustang, KoSIT, veraPDF) can be confined to CI and tests instead of running in production, if validating a fixed set of sample documents per release is judged enough.

## Not verified

- **No output was validated.** I did not generate a single PDF or XML, so none of the PDF/A-3 or Factur-X conformance claims above (pdfmake, PDFKit, @react-pdf, Typst, Gotenberg, cantoo, node-zugferd, e-invoice-eu) has been checked against veraPDF, Mustang or KoSIT. A prototype would have to do that.
- **Chromium and PDF/A**: I read only the first third of the Playwright API page; no PDF/A option appeared and I know of none, but I did not confirm absence in Chromium's own documentation.
- **ZUGFeRD 2.6 contents**: FeRD's page gave the date only. Which Factur-X version it corresponds to, what changed from 2.5, and which libraries already support it is unverified, except that Mustang's History.md lists "Support ZUGFeRD 2.6" under an entry dated today that is not yet a GitHub release.
- **Typst and Factur-X XMP**: the docs name ZUGFeRD as a use case for `pdf.attach` but do not say whether the required `fx:` XMP metadata is written.
- **@react-pdf/renderer PDF/A**: seen only in a test file; not found in documentation.
- **npm download trend**: registry API reports, for week 2025-12-01 vs week 2026-11-30: pdfmake 1.17M to 5.66M, PDFKit 1.43M to 21.2M, @react-pdf/renderer 1.37M to 10.7M, pdf-lib 2.44M to 38.0M, @cantoo/pdf-lib 85k to 5.08M, node-zugferd 374 to 34k, @e-invoice-eu/core 1.0k to 92k, playwright 25.4M to 194M. The uniform multiple across unrelated packages suggests registry-wide automated traffic; I would not read adoption into these numbers.
- **Image sizes** are compressed registry sizes for amd64; a JVM sidecar image, Puppeteer's Chromium and memory use at runtime were not measured.
- **Not examined**: pdfme, jsPDF, WeasyPrint, Ghostscript and LibreOffice as PDF/A converters; whether German law requires an e-invoice for this Operator's Customers at all (legal research ticket, not this one).
