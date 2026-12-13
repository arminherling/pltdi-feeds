import { DomUtils, parseDocument } from "htmlparser2";

const requestHeaders = { "User-Agent": "pltdi-feeds (+https://github.com/arminherling/pltdi-feeds)" };

const feedByteLimit = 8 * 1024 * 1024;

function failureReason(error, timeoutMilliseconds) {
    if (error.name === "TimeoutError") {
        return `timeout after ${timeoutMilliseconds / 1000} s`;
    }
    let innermostError = error;
    while (innermostError.cause instanceof Error) {
        innermostError = innermostError.cause;
    }
    if (innermostError.code !== undefined) {
        return innermostError.code;
    }
    return innermostError.message;
}

async function readBodyWithin(response, byteLimit) {
    const chunks = [];
    let byteCount = 0;
    for await (const chunk of response.body) {
        byteCount += chunk.length;
        if (byteCount > byteLimit) {
            return null;
        }
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
}

function conditionalHeaders(feedState) {
    const headers = { ...requestHeaders };
    if (feedState === undefined) {
        return headers;
    }
    if (feedState.etag !== null) {
        headers["If-None-Match"] = feedState.etag;
    }
    if (feedState.lastModified !== null) {
        headers["If-Modified-Since"] = feedState.lastModified;
    }
    return headers;
}

export async function fetchFeed(feed, { feedState, timeoutMilliseconds = 10_000 } = {}) {
    let response;
    let body;
    try {
        response = await fetch(feed.url, { headers: conditionalHeaders(feedState), signal: AbortSignal.timeout(timeoutMilliseconds) });
        if (response.status === 304) {
            await response.body?.cancel();
            return { feed, status: "notModified" };
        }
        if (!response.ok) {
            await response.body?.cancel();
            return { feed, status: "failed", reason: `HTTP ${response.status}` };
        }
        body = await readBodyWithin(response, feedByteLimit);
    } catch (error) {
        return { feed, status: "failed", reason: failureReason(error, timeoutMilliseconds) };
    }
    if (body === null) {
        return { feed, status: "failed", reason: "larger than 8 MB" };
    }
    return { feed, status: "ok", body, etag: response.headers.get("etag"), lastModified: response.headers.get("last-modified") };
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
