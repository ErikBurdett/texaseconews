import { getCountyBySlug } from "../data/counties";
import { countyPlaces } from "../data/county-places";
import { placeSlug } from "../data/places";
import { getRegionBySlug } from "../data/regions";
import { getTopicBySlug } from "../data/topics";

export const canonicalOrigin = "https://texasbusiness.news";
export const siteName = "TexasBusiness.News";

const staticPages = new Map<string, [string, string]>([
  ["/", ["Texas Business News, Jobs & Investment", "Follow business openings, hiring, investment and economic development across Texas. Browse original publishers by county, community, region or industry."]],
  ["/counties", ["Texas County Business News Directory", "Browse business news and local sources for all 254 Texas counties. Search by county, city, metro area or region."]],
  ["/places", ["Texas Cities, Towns & Communities", "Find business news and local sources for Texas cities, towns and smaller communities. Search by place or county."]],
  ["/txse", ["Texas Stock Exchange", "Explore the Texas Stock Exchange and follow reporting on capital markets, listings and financial services in Texas."]],
  ["/mission", ["Our Mission", "Learn why TexasBusiness.News follows business growth, jobs and local investment and links readers to the publishers covering them."]],
  ["/advertise", ["Advertise with Texas Business News", "Explore advertising opportunities, placement options and how to inquire about reaching Texas business readers."]],
  ["/partners", ["Advertiser Partners", "Meet the businesses advertising on TexasBusiness.News and learn about their work in Texas."]],
  ["/contact", ["Contact Texas Business News", "Send a news source suggestion, correction, sponsorship inquiry or privacy request to TexasBusiness.News."]],
  ["/terms", ["Terms of Service", "Read the terms for using TexasBusiness.News, including publisher rights, advertising and how to request a correction."]],
  ["/privacy", ["Privacy Statement", "Learn how TexasBusiness.News handles contact messages, browser preferences, analytics and privacy requests."]],
  ["/methodology", ["Editorial and Source Methodology", "See how TexasBusiness.News selects publishers, checks the Texas business connection and distinguishes local reporting from regional coverage."]],
  ["/advertising-standards", ["Advertising Standards", "Read the standards for advertiser review, placement and disclosure on TexasBusiness.News."]],
  ["/accessibility", ["Accessibility Statement", "Learn about accessibility on TexasBusiness.News and how to report a barrier or request assistance."]],
]);

export const staticPaths = [...staticPages.keys()];

export function pageMetadata(pathname: string) {
  const path = pathname.toLowerCase().replace(/\/+$/, "") || "/";
  const page = (title: string, description: string, canonicalPath = path) => ({
    title: `${title} | ${siteName}`, description, canonical: canonicalOrigin + canonicalPath,
  });
  const fixed = staticPages.get(path);
  if (fixed) return page(...fixed);

  const [section, slug, sub, detail, suffix, ...extra] = path.slice(1).split("/");
  if (extra.length) return;
  if ((section === "industry" || section === "topic") && !sub) {
    const topic = getTopicBySlug(slug);
    if (topic) return page(`Texas ${topic.label} News`, topic.description, `/topic/${slug}`);
  }
  if (section === "region") {
    const region = getRegionBySlug(slug);
    if (!region) return;
    if (!sub) return page(`${region.label} Business News`, region.description);
    const topic = getTopicBySlug(detail);
    if (sub === "industry" && topic && !suffix) return page(`${region.label} ${topic.label} News`, `Follow ${topic.label.toLowerCase()} business news and investment in the ${region.label} region of Texas.`);
  }
  if (section !== "county") return;
  const county = getCountyBySlug(slug);
  if (!county) return;
  const name = county.displayName;
  if (!sub) return page(`${name} Business News`, `Follow business openings, jobs and investment in ${name}, Texas, with links to local sources and nearby coverage.`);
  if (sub === "sources" && !detail) return page(`${name} News Sources`, `Find local newsrooms, regional reporting and official sources covering ${name}, Texas.`);
  if (sub === "topic" && !suffix) {
    const topic = getTopicBySlug(detail);
    if (topic) return page(`${name} ${topic.label} News`, `Explore ${topic.label.toLowerCase()} business news for ${name}, Texas, and related statewide coverage.`);
  }
  if (sub !== "city") return;
  const city = countyPlaces[county.fips]?.find(name => placeSlug(name) === detail);
  if (!city) return;
  if (!suffix) return page(`${city}, ${name} Business News`, `Browse business openings, jobs, investment and public projects connected to ${city} in ${name}, Texas.`);
  if (suffix === "sources") return page(`${city}, ${name} News Sources`, `Find newsrooms and official sources serving ${city} in ${name}, Texas.`);
}
