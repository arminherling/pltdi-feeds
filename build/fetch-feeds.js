import { DomUtils, parseDocument } from "htmlparser2";

const requestHeaders = { "User-Agent": "pltdi-feeds (+https://github.com/arminherling/pltdi-feeds)" };

function failureReason(error) {
    let innermostError = error;
    while (innermostError.cause instanceof Error) {
        innermostError = innermostError.cause;
    }
    if (innermostError.code !== undefined) {
        return innermostError.code;
    }
    return innermostError.message;
}

export async function fetchFeed(feed) {
    let response;
    try {
        response = await fetch(feed.url, { headers: requestHeaders });
    } catch (error) {
        return { feed, status: "failed", reason: failureReason(error) };
    }
    if (!response.ok) {
        await response.body?.cancel();
        return { feed, status: "failed", reason: `HTTP ${response.status}` };
    }
    const body = Buffer.from(await response.arrayBuffer());
    return { feed, status: "ok", body };
}

const iconTimeoutMilliseconds = 10_000;
const iconByteLimit = 64 * 1024;
const iconExtensionByContentType = {
    "image/svg+xml": "svg",
    "image/png": "png",
    "image/x-icon": "ico",
    "image/vnd.microsoft.icon": "ico",
    "image/gif": "gif",
    "image/jpeg": "jpg",
    "image/webp": "webp",
};

function isIconLink(element) {
    const relTokens = (element.attribs.rel ?? "").toLowerCase().split(/\s+/);
    return relTokens.includes("icon") && element.attribs.href !== undefined;
}

async function iconCandidateUrls(homeUrl) {
    const candidateUrls = [];
    try {
        const response = await fetch(homeUrl, { headers: requestHeaders, signal: AbortSignal.timeout(iconTimeoutMilliseconds) });
        if (response.ok) {
            const document = parseDocument(await response.text());
            for (const link of DomUtils.getElementsByTagName("link", document, true).filter(isIconLink)) {
                const iconUrl = URL.parse(link.attribs.href, response.url);
                if (iconUrl !== null) {
                    candidateUrls.push(iconUrl.href);
                }
            }
        } else {
            await response.body?.cancel();
        }
    } catch {
        // the website didnt answer
    }
    candidateUrls.push(new URL("/favicon.ico", homeUrl).href);
    return candidateUrls;
}

function hasSvgScript(svgText) {
    return /<script\b|\son[a-z]+\s*=/i.test(svgText);
}

async function downloadIcon(iconUrl) {
    try {
        const response = await fetch(iconUrl, { headers: requestHeaders, signal: AbortSignal.timeout(iconTimeoutMilliseconds) });
        const contentType = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
        const extension = iconExtensionByContentType[contentType];
        if (!response.ok || extension === undefined) {
            await response.body?.cancel();
            return null;
        }
        const bytes = Buffer.from(await response.arrayBuffer());
        if (bytes.length === 0 || bytes.length > iconByteLimit) {
            return null;
        }
        if (extension === "svg" && hasSvgScript(bytes.toString("utf8"))) {
            return null;
        }
        return { bytes, extension };
    } catch {
        return null;
    }
}

export async function fetchSiteIcon(homeUrl) {
    for (const iconUrl of await iconCandidateUrls(homeUrl)) {
        const icon = await downloadIcon(iconUrl);
        if (icon !== null) {
            return { homeUrl, status: "ok", bytes: icon.bytes, extension: icon.extension };
        }
    }
    return { homeUrl, status: "none" };
}
