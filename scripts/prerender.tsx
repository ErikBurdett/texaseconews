import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import App from "../src/App";
import { pageMetadata, siteName } from "../src/lib/page-metadata";

const template = readFileSync("dist/index.html", "utf8");
const sitemap = readFileSync("dist/sitemap.xml", "utf8");
const paths = Array.from(sitemap.matchAll(/<loc>([^<]+)<\/loc>/g), match => new URL(match[1]).pathname);

function writePage(path: string, output: string) {
  const page = pageMetadata(path);
  if (path !== "/404" && !page) throw new Error(`Missing metadata for ${path}`);
  const head = renderToStaticMarkup(<>
    <title>{page?.title ?? `Page not found | ${siteName}`}</title>
    <meta name="description" content={page?.description ?? "Find Texas business news by county, region or industry."} />
    {page ? <link rel="canonical" href={page.canonical} /> : <meta name="robots" content="noindex" />}
  </>);
  const body = renderToStaticMarkup(<StaticRouter location={path}><App /></StaticRouter>);
  if (!body.includes("<h1")) throw new Error(`Missing page heading for ${path}`);
  const document = template.replace(/<meta name="description"[^>]*>/, "")
    .replace(/<title>[^<]*<\/title>/, () => head)
    .replace('<div id="root"></div>', () => `<div id="root">${body}</div>`);
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, document);
}

// Unsitemapped filter routes get their canonical URL once React resolves the selection.
writeFileSync("dist/filters.html", template);
for (const path of paths) {
  const output = path === "/" ? "dist/index.html" : join("dist", `${path}.html`);
  writePage(path, output);
  // Amplify resolves /page and /page/ to different files.
  if (path !== "/") {
    const directory = join("dist", path);
    mkdirSync(directory, { recursive: true });
    copyFileSync(output, join(directory, "index.html"));
  }
}
writePage("/404", "dist/404.html");
console.log(`Rendered ${paths.length} sitemap pages and the 404 page.`);
